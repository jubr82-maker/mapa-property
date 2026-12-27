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
//   - Une nouvelle tentative apres un court delai si le premier envoi
//     echoue, puis abandon journalise.
//   - Limite de debit best effort en memoire (par instance serverless,
//     donc non garantie de facon globale entre toutes les instances
//     Vercel : voir le rapport de mission pour le detail de la limite).
//   - Aucune donnee personnelle dans les journaux : uniquement des
//     compteurs, codes de statut/erreur techniques, jamais d'adresse,
//     de nom ou de contenu de message.

import { randomUUID } from "node:crypto";
import { contientPiege } from "@/lib/security/piege";
import nodemailer, { type Transporter } from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { emailClient, emailHtml } from "@/lib/email/layout";
import { copierEnvoye, type OptionsImap } from "@/lib/email/outlook";
import { ensurePreferenceToken, preferencesUrl, PREFERENCES_FOOTER } from "@/lib/email/preferences";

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
  });
  cachedConfigKey = key;
  return cachedTransporter;
}

let windowStartedAt = Date.now();
let windowSentCount = 0;

function withinRateLimit(): boolean {
  const limit =
    Number(process.env.EMAIL_RATE_LIMIT_PER_HOUR) || DEFAULT_RATE_LIMIT_PER_HOUR;
  const now = Date.now();
  if (now - windowStartedAt > 60 * 60 * 1000) {
    windowStartedAt = now;
    windowSentCount = 0;
  }
  if (windowSentCount >= limit) return false;
  windowSentCount += 1;
  return true;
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
export const EXTERNAL_EMAIL_KINDS: readonly EmailKind[] = ["lead_client", "estimation_client", "estimation_refinement"];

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
      preferences = { url: preferencesUrl(token, lang), label: f.label, note: f.note };
      text = `${text}\n\n${f.note}\n${f.label} : ${preferences.url}`;
    } else {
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
}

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
    return { ok: false, error: errorCode(e), incertain: !nonParti(e) };
  }
}

/**
 * Envoie un email via le serveur SMTP IONOS. Best effort : ne throw
 * jamais. Une tentative, puis une seconde apres un court delai si la
 * premiere echoue, puis abandon journalise (code technique uniquement,
 * jamais d'adresse ni de contenu).
 */
/**
 * Adresse masquee pour le journal des envois : premiere lettre, domaine
 * reduit a sa premiere lettre, extension conservee (j***@g***.com).
 */
export function maskEmail(email: string): string {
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
async function logEmail(args: SendMailArgs, result: SendMailResult, copie: boolean | null = null): Promise<void> {
  try {
    const to = Array.isArray(args.to) ? args.to : [args.to];
    const { supabaseService } = await import("@/lib/supabase-service");
    const row = {
      recipient_masked: to.map(maskEmail).join(", ").slice(0, 300),
      kind: args.kind ?? "other",
      success: result.ok,
      failure_reason: result.ok ? null : (result.error ?? "unknown_error").slice(0, 100),
    };
    // Origine de l'envoi (SQL 46) : une preversion ou un essai local ne doit
    // jamais faire croire que les e-mails du site en ligne repartent.
    const source = process.env.VERCEL_ENV ?? "local";
    const versions = [...(copie === null ? [] : [{ ...row, source, copie_envoyes: copie }]), { ...row, source }, row];
    let error: { code?: string } | null = null;
    for (const v of versions) {
      ({ error } = await supabaseService().from("email_log").insert(v));
      // Colonne pas encore ajoutee : la meme ligne sans elle.
      if (error?.code !== "PGRST204" && error?.code !== "42703") break;
    }
    if (error) console.warn("[email/smtp] journal des envois indisponible", { code: error.code });
  } catch {
    console.warn("[email/smtp] journal des envois indisponible");
  }
}

/** `imap` : faux client IMAP des controles ; en ligne, le vrai (lib/email/outlook.ts). */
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
      // Envoi unique (avis, rapport) : rien n'est parti, il ne doit pas etre note « envoye ».
      return args.unique ? { ok: false, error: "preview" } : { ok: true };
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
  const transporter = getTransporter();
  if (!transporter) {
    console.warn("[email/smtp] configuration SMTP absente", { recipients });
    const res = { ok: false, error: "smtp_not_configured" };
    await logEmail(args, res);
    return res;
  }
  if (!withinRateLimit()) {
    console.error("[email/smtp] limite horaire atteinte", { recipients });
    const res = { ok: false, error: "rate_limit_exceeded" };
    await logEmail(args, res);
    return res;
  }

  const date = new Date();
  const message = messageDe(args, date);
  let result = await attemptSend(transporter, message);
  if (!result.ok && !(args.unique && result.incertain)) {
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
  const copie = result.ok ? await copierEnvoye(() => new MailComposer({ ...message, disableFileAccess: true, disableUrlAccess: true }).compile().build(), date, imap) : null;
  await logEmail(args, result, copie);
  return result;
}
