// Couche d'envoi email unique, par SMTP IONOS. Remplace Resend.
// Utilisee par tous les flux publics (lib/email/lead-emails.ts,
// lib/email/estimation-emails.ts) et donc par toutes les routes qui
// les appellent.
//
// Connexion : port 465, TLS implicite (secure: true), authentification
// PLAIN via SMTP_USER/SMTP_PASSWORD. Verifie manuellement par Julien
// avant cette mission, voir rapport.
//
// Regles :
//   - Ne bloque jamais la reponse au visiteur : ne throw jamais, retourne
//     toujours un resultat { ok, error? }.
//   - Une nouvelle tentative apres un court delai seulement si l'erreur est
//     passagere et que rien n'est parti (ou si l'e-mail est interne), puis
//     abandon journalise.
//   - Limite par heure comptee dans la base, commune a toutes les instances
//     (lib/rate-limit.ts), avec une part reservee aux demandes et aux alertes.
//   - Delais courts partout : une messagerie ou une base muette ne bloque
//     jamais le visiteur.
//   - Aucune donnee personnelle dans les journaux : uniquement des
//     compteurs, codes de statut/erreur techniques, jamais d'adresse,
//     de nom ou de contenu de message.

import { randomUUID } from "node:crypto";
import { contientPiege } from "@/lib/security/piege";
import nodemailer, { type Transporter } from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { emailClient, emailHtml } from "@/lib/email/layout";
import { copierEnvoye, type OptionsImap } from "@/lib/email/outlook";
import { CONTEXTE_ADRESSE, ensurePreferenceToken, preferencesUrl, PREFERENCES_FOOTER } from "@/lib/email/preferences";
import { hitLimit } from "@/lib/rate-limit";
import { decryptField, isEncryptedField } from "@/lib/security/field-crypto";

const FROM_NAME = "MAPA Property";
const FROM_ADDRESS = "site@mapagroup.org";
// Adresse de reponse (Reply-To) : volontairement fixe, inchangee par la
// configuration des destinataires internes ci-dessous : une reponse du
// prospect part toujours vers cette adresse, quel que soit le nombre de
// personnes notifiees en interne.
export const SMTP_REPLY_TO = "j.brebion@mapagroup.org";

// Destinataires des notifications internes (lead recu), pour tous les
// flux qui utilisent cette couche d'envoi (formulaires, chatbot, liste
// d'attente, estimations). Configurable via la variable d'environnement
// MAPA_NOTIFICATION_EMAILS (plusieurs adresses separees par des virgules).
// Absente ou vide -> repli sur l'adresse historique, pour ne rien casser
// avant que la variable soit renseignee dans Vercel.
const DEFAULT_INTERNAL_RECIPIENT = "j.brebion@mapagroup.org";

/** Nettoie une liste d'adresses : espaces superflus, entrees vides, doublons
 * (comparaison insensible a la casse, casse de la premiere occurrence conservee). */
function parseRecipients(raw: string | undefined, fallback: string[]): string[] {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const part of (raw ?? "").split(",")) {
    const email = part.trim();
    if (!email) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(email);
  }
  return cleaned.length > 0 ? cleaned : fallback;
}

export const INTERNAL_NOTIFICATION_RECIPIENTS: string[] = parseRecipients(
  process.env.MAPA_NOTIFICATION_EMAILS,
  [DEFAULT_INTERNAL_RECIPIENT],
);

// Retenu : 50 emails/heure la premiere semaine d'usage du serveur IONOS,
// puis 500/heure ensuite. Ajustable sans redeploiement de code via la
// variable d'environnement EMAIL_RATE_LIMIT_PER_HOUR (Vercel), pour que
// Julien puisse relever la limite lui-meme apres la premiere semaine
// sans repasser par une session de code.
const DEFAULT_RATE_LIMIT_PER_HOUR = 50;
const RETRY_DELAY_MS = 2000;

let cachedTransporter: Transporter | null = null;
let cachedConfigKey = "";

function configKey(): string {
  return [
    process.env.SMTP_HOST,
    process.env.SMTP_PORT,
    process.env.SMTP_USER,
  ].join("|");
}

function getTransporter(): Transporter | null {
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  if (!host || !port || !user || !pass) return null;

  const key = configKey();
  if (cachedTransporter && cachedConfigKey === key) return cachedTransporter;

  cachedTransporter = nodemailer.createTransport({
    host,
    port: Number(port),
    secure: true,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  cachedConfigKey = key;
  return cachedTransporter;
}

const HEURE_MS = 60 * 60 * 1000;
/** E-mails de service recus par une meme adresse en une heure (F15 : une adresse inscrite par un robot) ; 1 % de la limite si elle est tres haute. */
const MAX_PAR_DESTINATAIRE = 6;
/** Alertes et rapports du site : hors de la limite des autres e-mails, avec leur propre plafond. */
const MAX_ALERTES = 30;

/**
 * Limite par heure (audit du 28 dec. 2026, G13), dans l'ordre : la prospection
 * a la moitie de la limite, tous les e-mails aux clients 80 %, les demandes
 * internes le reste. Les alertes ne sont jamais arretees par les autres. Rend
 * le code du refus, ou null.
 */
async function limiteAtteinte(args: SendMailArgs): Promise<"rate_limit_exceeded" | "recipient_limit" | null> {
  const max = Number(process.env.EMAIL_RATE_LIMIT_PER_HOUR) || DEFAULT_RATE_LIMIT_PER_HOUR;
  const passe = async (value: string, part: number) => (await hitLimit(value, { windowMs: HEURE_MS, max: Math.max(1, Math.floor(part)), namespace: "emails" })).ok;
  const kind = args.kind ?? "other";
  if (ALERTES.includes(kind)) return (await passe("alertes", MAX_ALERTES)) ? null : "rate_limit_exceeded";
  if (PROSPECTION.includes(kind) && !(await passe("prospection", max * 0.5))) return "rate_limit_exceeded";
  if (PROSPECTION.includes(kind) || SERVICE.includes(kind)) {
    if (SERVICE.includes(kind)) for (const a of [args.to].flat()) if (!(await passe(`a:${String(a).trim().toLowerCase()}`, Math.max(MAX_PAR_DESTINATAIRE, max / 100)))) return "recipient_limit";
    if (!(await passe("clients", max * 0.8))) return "rate_limit_exceeded";
  }
  return (await passe("tous", max)) ? null : "rate_limit_exceeded";
}

function stripHeaderBreaks(value: string | undefined): string | undefined {
  return value?.replace(/[\r\n]+/g, " ").trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Ne remonte jamais le message brut d'une erreur SMTP dans les journaux :
// certaines reponses serveur (ex. destinataire rejete) peuvent contenir
// l'adresse email fautive. On ne journalise que le code technique fourni
// par nodemailer, ou un libelle generique sinon.
function errorCode(e: unknown): string {
  const withCode = e as { code?: string; responseCode?: number };
  if (withCode?.code) return String(withCode.code);
  if (withCode?.responseCode) return `smtp_${withCode.responseCode}`;
  return "unknown_error";
}

export interface SendMailArgs {
  to: string | string[];
  subject: string;
  text: string;
  replyTo?: string;
  /** Type d'e-mail pour le journal des envois (jamais le contenu). */
  kind?: EmailKind;
  /** Langue du destinataire (mise en page, lien de preferences). */
  locale?: string;
  /** HTML deja mis en page ; sinon construit depuis le texte (lib/email/layout.ts). */
  html?: string;
  /** Pieces jointes (chantier 2A : documents client envoyes a Julien seulement). */
  attachments?: { filename: string; content: Buffer; contentType: string }[];
  /** Lancement (dec. 2026) : adresse de la page de preferences, en-tete
   *  List-Unsubscribe (lien « Se desinscrire » des messageries). Pose par
   *  withLayout pour les e-mails externes seulement. */
  listUnsubscribe?: string;
  /** 16 dec. 2026 : adresse https qui accepte le POST « One-Click » (RFC 8058) ;
   *  avec elle, l'en-tete List-Unsubscribe porte aussi le mailto et
   *  List-Unsubscribe-Post est ajoute. */
  listUnsubscribeUnClic?: string;
  /** Etape 11 : e-mail client. Contenu propre a l'e-mail (sans salutation,
   *  formule de fin ni signature) ; withLayout construit le texte et le HTML
   *  par le modele unique (lib/email/layout.ts, emailClient). */
  corpsClient?: string;
  /** 27 dec. 2026 : ligne avant la signature, a la place de la formule de fin du modele. */
  finClient?: string;
  /** 27 dec. 2026 : jamais de seconde tentative si le premier essai a peut-etre abouti (avis, rapport). */
  unique?: boolean;
}

/**
 * E-mails envoyes a un contact externe (etape 0, dec. 2026) : lien personnel
 * de preferences en bas. Les e-mails internes (alertes, rapports) n'en ont pas.
 */
export const EXTERNAL_EMAIL_KINDS: readonly EmailKind[] = ["lead_client", "estimation_client", "estimation_refinement", "relance_vendeur"];

/** E-mails que le client n'a pas demandes : jamais sans lien de desinscription. */
const PROSPECTION: readonly EmailKind[] = ["campagne_client", "estimation_refinement", "relance_vendeur"];
/** Reponses a une demande du client. */
const SERVICE: readonly EmailKind[] = ["lead_client", "estimation_client", "espace_vendeur"];
/** Alertes et rapports du site, pour Julien seulement. */
const ALERTES: readonly EmailKind[] = ["security_alert", "weekly_summary", "backup_report", "controle_report", "claude_reminder", "claude_overuse", "daily_report"];
/** Code note au journal quand le lien personnel n'a pas pu etre cree (G6). */
const SANS_LIEN = "no_preferences_link";

/** Ajoute le lien de preferences (externe) et la version HTML. */
export async function withLayout(args: SendMailArgs): Promise<SendMailArgs> {
  const lang = args.locale === "en" || args.locale === "de" ? args.locale : "fr";
  // E-mail deja mis en page par le modele client (envois depuis l'admin) : rien a ajouter.
  if (args.kind === "campagne_client" && args.html) return args;
  let text = args.text;
  let preferences: { url: string; label: string; note: string } | null = null;
  const to = Array.isArray(args.to) ? args.to : [args.to];
  if (args.kind && EXTERNAL_EMAIL_KINDS.includes(args.kind) && to.length === 1) {
    const token = await ensurePreferenceToken(String(to[0]));
    if (token) {
      const f = PREFERENCES_FOOTER[lang];
      // Relance : la personne vient parfois du CRM, sans demande sur le site. Le lien seul, sans la phrase « suite a votre demande » (G40).
      const note = PROSPECTION.includes(args.kind) ? "" : f.note;
      preferences = { url: preferencesUrl(token, lang), label: f.label, note };
      text = `${text}\n\n${note ? `${note}\n` : ""}${f.label} : ${preferences.url}`;
    } else {
      // Suite dans sendMail : prospection arretee, service envoye et signale.
      console.warn("[email/smtp] lien de preferences indisponible (SQL 44 a executer ?)");
    }
  }
  if (args.corpsClient !== undefined) {
    // Luxembourgeois accepte pour l'e-mail ; la page de preferences reste en francais.
    const m = emailClient({ lang: args.locale === "lb" ? "lb" : lang, corps: args.corpsClient, preferences, fin: args.finClient });
    return { ...args, text: m.text, html: m.html, ...(preferences ? { listUnsubscribe: preferences.url, listUnsubscribeUnClic: unClicPreferences(preferences.url) } : {}) };
  }
  return { ...args, text, html: args.html ?? emailHtml({ text: args.text, lang, preferences }), ...(preferences ? { listUnsubscribe: preferences.url, listUnsubscribeUnClic: unClicPreferences(preferences.url) } : {}) };
}

/** Desinscription en un clic des e-mails du site : POST sur /api/email-preferences/un-clic/<jeton>. */
function unClicPreferences(url: string): string | undefined {
  const m = /^(https?:\/\/[^/]+)\/(?:fr|en|de)\/preferences-email\/([A-Za-z0-9_-]{32})$/.exec(url);
  return m ? `${m[1]}/api/email-preferences/un-clic/${m[2]}` : undefined;
}

/** Adresse mailto de desinscription (reponses lues par Julien). */
export const MAILTO_DESINSCRIPTION = `mailto:${SMTP_REPLY_TO}?subject=Unsubscribe`;

/** En-tetes de desinscription : mailto et https, et One-Click quand l'adresse https accepte le POST. */
export function entetesDesinscription(args: Pick<SendMailArgs, "listUnsubscribe" | "listUnsubscribeUnClic">): Record<string, string> {
  const unClic = stripHeaderBreaks(args.listUnsubscribeUnClic);
  if (unClic) return { "List-Unsubscribe": `<${MAILTO_DESINSCRIPTION}>, <${unClic}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
  const lien = stripHeaderBreaks(args.listUnsubscribe);
  return lien ? { "List-Unsubscribe": `<${lien}>` } : {};
}

export type EmailKind =
  | "lead_client"
  | "lead_internal"
  | "estimation_client"
  | "estimation_internal"
  | "estimation_refinement"
  | "relance_vendeur"
  | "security_alert"
  | "weekly_summary"
  | "backup_report"
  | "controle_report"
  | "claude_reminder"
  | "claude_overuse"
  | "test"
  | "documents_client"
  | "campagne_client"
  | "daily_report"
  | "espace_vendeur"
  | "other";

export interface SendMailResult {
  ok: boolean;
  error?: string;
  /** Echec sans preuve que rien n'est parti : la reponse du serveur s'est perdue. */
  incertain?: boolean;
  /** Echec passager (serveur occupe ou injoignable) : un second essai peut reussir. */
  passager?: boolean;
}

/** Pour un envoi lance en parallele d'un autre : une exception imprevue devient un echec, jamais une page en erreur. */
export const echecInattendu = (): SendMailResult => ({ ok: false, error: "unknown_error" });

/**
 * Codes de nodemailer qui prouvent que l'e-mail n'est PAS parti : refus du
 * compte, de l'adresse ou du message par le serveur, ou connexion jamais
 * ouverte. Tout le reste (coupure, delai depasse) peut arriver apres que le
 * serveur a accepte le message : l'envoi est alors incertain.
 */
const REFUS_CERTAINS = new Set(["EAUTH", "ENOAUTH", "EDNS", "EENVELOPE", "EMESSAGE", "EREQUIRETLS"]);
function nonParti(e: unknown): boolean {
  const x = e as { code?: string; syscall?: string; message?: string } | null;
  return REFUS_CERTAINS.has(x?.code ?? "") || x?.syscall === "connect" || x?.message === "Connection timeout" || x?.message === "Greeting never received";
}

/** Reponse 4xx du serveur, ou serveur jamais joint. Un compte ou une adresse refuses (5xx) le seront encore 2 secondes plus tard. */
function estPassager(e: unknown): boolean {
  const x = e as { code?: string; responseCode?: number } | null;
  if (x?.responseCode) return x.responseCode >= 400 && x.responseCode < 500;
  return !["EAUTH", "ENOAUTH", "EENVELOPE", "EMESSAGE", "EREQUIRETLS"].includes(x?.code ?? "");
}

/** Le message complet. Numero et date fixes : la copie dans « Elements envoyes » est le meme e-mail que celui du client. */
const messageDe = (args: SendMailArgs, date: Date) => ({
  from: `"${FROM_NAME}" <${FROM_ADDRESS}>`,
  to: args.to,
  replyTo: stripHeaderBreaks(args.replyTo ?? SMTP_REPLY_TO),
  // En-tetes sans retour a la ligne (injection d'en-tetes, OWASP ASVS
  // 5.2.3) : le sujet contient des donnees saisies par les visiteurs.
  subject: stripHeaderBreaks(args.subject),
  text: args.text,
  ...(args.html ? { html: args.html } : {}),
  ...(args.attachments?.length ? { attachments: args.attachments } : {}),
  ...(args.listUnsubscribe || args.listUnsubscribeUnClic ? { headers: entetesDesinscription(args) } : {}),
  messageId: `<${randomUUID()}@${FROM_ADDRESS.split("@")[1]}>`,
  date,
});

async function attemptSend(
  transporter: Transporter,
  message: ReturnType<typeof messageDe>,
): Promise<SendMailResult> {
  try {
    await transporter.sendMail(message);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorCode(e), incertain: !nonParti(e), passager: estPassager(e) };
  }
}

/**
 * Adresse masquee pour le journal des envois : premiere lettre, domaine
 * reduit a sa premiere lettre, extension conservee (j***@g***.com). Une
 * adresse chiffree des preferences (SQL 81) est ouverte ici, puis masquee.
 */
export function maskEmail(email: string): string {
  if (isEncryptedField(email)) {
    try {
      return maskEmail(decryptField(email, { context: CONTEXTE_ADRESSE }));
    } catch {
      return "***";
    }
  }
  const [local, domain] = String(email).trim().toLowerCase().split("@");
  if (!local || !domain) return "***";
  const dot = domain.lastIndexOf(".");
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : "";
  return `${local[0]}***@${host[0] ?? ""}***${tld}`;
}

// Journal des envois (oct. 2026) : destinataire masque, type, resultat,
// code d'echec. Jamais le sujet ni le contenu. Best effort.
// copie : copie dans « Elements envoyes » faite (true), echouee (false), ou
// interrupteur eteint (null), colonne du SQL 74.
const DELAI_JOURNAL_MS = 3000;
async function logEmail(args: SendMailArgs, result: SendMailResult, copie: boolean | null = null): Promise<void> {
  try {
    const to = Array.isArray(args.to) ? args.to : [args.to];
    const { supabaseService } = await import("@/lib/supabase-service");
    const row = {
      recipient_masked: to.map(maskEmail).join(", ").slice(0, 300),
      kind: args.kind ?? "other",
      success: result.ok,
      // Envoi reussi : seul motif possible, le lien de desinscription absent (G6).
      failure_reason: result.ok ? (result.error ?? null) : (result.error ?? "unknown_error").slice(0, 100),
    };
    // Origine de l'envoi (SQL 46) : une preversion ou un essai local ne doit
    // jamais faire croire que les e-mails du site en ligne repartent.
    const source = process.env.VERCEL_ENV ?? "local";
    const versions = [...(copie === null ? [] : [{ ...row, source, copie_envoyes: copie }]), { ...row, source }, row];
    let error: { code?: string } | null = null;
    for (const v of versions) {
      ({ error } = await supabaseService().from("email_log").insert(v).abortSignal(AbortSignal.timeout(DELAI_JOURNAL_MS)));
      // Colonne pas encore ajoutee : la meme ligne sans elle.
      if (error?.code !== "PGRST204" && error?.code !== "42703") break;
    }
    if (error) console.warn("[email/smtp] journal des envois indisponible", { code: error.code });
  } catch {
    console.warn("[email/smtp] journal des envois indisponible");
  }
}

/** Lien de desinscription impossible a creer : l'agence l'apprend, une fois par jour au plus (G6). */
async function prevenirSansLien(): Promise<void> {
  if (!(await hitLimit("sans-lien", { windowMs: 24 * HEURE_MS, max: 1, namespace: "emails" })).ok) return;
  await sendMail({
    to: INTERNAL_NOTIFICATION_RECIPIENTS,
    subject: "Alerte : lien de désinscription absent des e-mails",
    text: "Le site n'a pas pu créer le lien de désinscription d'un e-mail client (table email_preferences absente ou en panne).\n\nLes réponses aux demandes partent quand même, sans ce lien. Les relances et les campagnes ne partent pas.\n\nÀ vérifier dans l'admin, page Santé.",
    kind: "security_alert",
  });
}

/**
 * Envoie un email via le serveur SMTP IONOS. Best effort : ne throw jamais.
 * `imap` : faux client IMAP des controles ; en ligne, le vrai (lib/email/outlook.ts).
 */
export async function sendMail(args: SendMailArgs, imap?: OptionsImap): Promise<SendMailResult> {
  // Preversion Vercel : jamais d'e-mail a un visiteur, seulement aux
  // destinataires internes configures (audit de securite, oct. 2026).
  if (process.env.VERCEL_ENV === "preview") {
    const internal = new Set(INTERNAL_NOTIFICATION_RECIPIENTS.map((r) => r.toLowerCase()));
    const kept = (Array.isArray(args.to) ? args.to : [args.to]).filter((r) =>
      internal.has(String(r).trim().toLowerCase()),
    );
    if (kept.length === 0) {
      console.info("[email] preversion : envoi a un destinataire externe ignore");
      // Rien n'est parti : jamais annonce ni note « envoye » (G14).
      const res = { ok: false, error: "preview" };
      await logEmail(args, res);
      return res;
    }
    args = { ...args, to: kept };
  }
  const recipients = Array.isArray(args.to) ? args.to.length : 1;
  // Barriere IA (15 dec. 2026) : la fiche piege dans un e-mail = alerte
  // immediate (valeurs seulement : l'alerte elle-meme cite la reference).
  if (contientPiege(`${args.subject}\n${args.text}\n${args.html ?? ""}\n${args.corpsClient ?? ""}\n${Array.isArray(args.to) ? args.to.join(",") : args.to}`)) {
    const { signalerPiege } = await import("@/lib/security/alertes-securite");
    await signalerPiege("piege_email", args.kind ?? "other");
  }
  // Etape 0 : version HTML (fond creme) et lien de preferences si externe.
  // Etape 11 : e-mail client (corpsClient) par le modele unique, fond blanc.
  args = await withLayout(args);
  const sansLien = !!args.kind && EXTERNAL_EMAIL_KINDS.includes(args.kind) && !args.listUnsubscribe;
  if (sansLien) {
    await prevenirSansLien();
    if (PROSPECTION.includes(args.kind!)) {
      const res = { ok: false, error: SANS_LIEN };
      await logEmail(args, res);
      return res;
    }
  }
  const transporter = getTransporter();
  if (!transporter) {
    console.warn("[email/smtp] configuration SMTP absente", { recipients });
    const res = { ok: false, error: "smtp_not_configured" };
    await logEmail(args, res);
    return res;
  }
  const limite = await limiteAtteinte(args);
  if (limite) {
    console.error("[email/smtp] limite horaire atteinte", { recipients, code: limite });
    const res = { ok: false, error: limite };
    await logEmail(args, res);
    return res;
  }

  const date = new Date();
  const message = messageDe(args, date);
  let result = await attemptSend(transporter, message);
  // Reponse perdue : jamais de double a un client ; une demande ou une alerte interne recue deux fois vaut mieux que perdue.
  const client = args.unique || [...PROSPECTION, ...SERVICE].includes(args.kind ?? "other");
  if (!result.ok && result.passager && !(client && result.incertain)) {
    console.error("[email/smtp] premier envoi echoue, nouvelle tentative", {
      recipients,
      error: result.error,
    });
    await sleep(RETRY_DELAY_MS);
    result = await attemptSend(transporter, message);
  }

  if (!result.ok) {
    console.error("[email/smtp] envoi abandonne", {
      recipients,
      error: result.error,
    });
  } else {
    console.log("[email/smtp] envoi reussi", { recipients });
  }
  // L'e-mail est parti : une copie ratee est notee au journal et montree dans l'admin, elle ne change jamais le resultat.
  // Lien d'acces a l'espace vendeur, valable des mois : jamais copie (G34).
  const copie = result.ok && args.kind !== "espace_vendeur" ? await copierEnvoye(() => new MailComposer({ ...message, disableFileAccess: true, disableUrlAccess: true }).compile().build(), date, imap) : null;
  await logEmail(args, result.ok && sansLien ? { ok: true, error: SANS_LIEN } : result, copie);
  return result;
}
