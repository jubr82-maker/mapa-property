// Preferences e-mail des contacts externes (etape 0, dec. 2026). Chaque
// e-mail envoye a un contact externe porte en bas un lien personnel vers sa
// page de preferences : /<langue>/preferences-email/<jeton>. Le jeton est
// impossible a deviner et propre a l'adresse.
// Table public.email_preferences (SQL 44, RLS admin) ; la page publique lit
// et ecrit par jeton seulement, via les fonctions serveur
// email_preferences_get et email_preferences_set (SQL 44, refaites au SQL 81).
// Audit du 28 dec. 2026 (A12) : apres le SQL 81, la base ne garde que des
// empreintes de jetons. Le site recalcule alors le lien d'une adresse avec la
// cle des champs ; les liens deja envoyes marchent toujours. Apres le SQL 81b,
// l'adresse n'est plus en clair : empreinte (h1:) et texte chiffre (f1:).
// Best effort : table absente, l'e-mail part sans le lien.
import { createHmac, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleEmpreinte, empreinteEmail } from "@/lib/conformite/chiffrement";
import { baseSite } from "@/lib/email/jetons";
import { encryptField } from "@/lib/security/field-crypto";
import { supabaseService } from "@/lib/supabase-service";
import { EMAIL_TOPICS, type EmailTopic } from "@/lib/email/preference-topics";

export { EMAIL_TOPICS, type EmailTopic, type PreferenceView } from "@/lib/email/preference-topics";

export const PREFERENCES_PATH = "/preferences-email";

export function newPreferenceToken(): string {
  return randomBytes(24).toString("base64url");
}

export function isPreferenceToken(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{32}$/.test(v);
}

export function preferencesUrl(token: string, locale: string): string {
  const l = locale === "en" || locale === "de" ? locale : "fr";
  return `${baseSite()}/${l}${PREFERENCES_PATH}/${token}`;
}

export function cleanTopics(v: unknown): EmailTopic[] {
  return Array.isArray(v) ? EMAIL_TOPICS.filter((t) => v.includes(t)) : [];
}

/** Une base muette ne retient jamais la reponse au visiteur. */
const DELAI_MS = 3000;
const delai = () => AbortSignal.timeout(DELAI_MS);
/** Contexte de l'adresse chiffree (lib/security/field-crypto.ts). */
export const CONTEXTE_ADRESSE = "email_preferences.email";

const nettoyer = (email: string) => String(email ?? "").trim().toLowerCase();
/** Colonne du SQL 81 pas encore ajoutee. */
const colonneAbsente = (e: { code?: string } | null) => e?.code === "42703" || e?.code === "PGRST204";
/** Sans la cle : null, jamais une erreur. */
const sansCle = <T>(f: () => T): T | null => {
  try {
    return f();
  } catch {
    return null;
  }
};

/** Empreinte et texte chiffre d'une adresse, a ecrire a la place de l'adresse en clair. */
export function adresseProtegee(email: string): { email_empreinte: string; email_chiffre: string } | null {
  const a = nettoyer(email);
  const email_empreinte = sansCle(() => empreinteEmail(a));
  return email_empreinte ? { email_empreinte, email_chiffre: encryptField(a, { context: CONTEXTE_ADRESSE }) } : null;
}

type LignePreference = { token: string | null; topics: unknown; unsubscribed_all: boolean };
type Trouvee = { par: { colonne: "email" | "email_empreinte"; valeur: string }; ligne: LignePreference };

/** Lignes d'une adresse, en clair puis par empreinte (SQL 81). null : lecture impossible. */
async function lignesDe(db: SupabaseClient, adresse: string): Promise<Trouvee[] | null> {
  const out: Trouvee[] = [];
  for (const [colonne, valeur] of [["email", adresse], ["email_empreinte", sansCle(() => empreinteEmail(adresse))]] as const) {
    if (!valeur) continue;
    const { data, error } = await db.from("email_preferences").select("token,topics,unsubscribed_all").eq(colonne, valeur).limit(2).abortSignal(delai());
    if (error) {
      if (colonne === "email_empreinte" && colonneAbsente(error)) break;
      return null;
    }
    for (const ligne of (data ?? []) as LignePreference[]) out.push({ par: { colonne, valeur }, ligne });
  }
  return out;
}

/** Jeton d'une ligne : celui de la base, ou (SQL 81, jeton efface) celui calcule pour l'adresse, dont la base garde l'empreinte. */
async function jetonDe(db: SupabaseClient, adresse: string, t: Trouvee): Promise<string | null> {
  if (isPreferenceToken(t.ligne.token)) return t.ligne.token;
  const token = sansCle(() => createHmac("sha256", cleEmpreinte()).update(`preferences:${adresse}`, "utf8").digest().subarray(0, 24).toString("base64url")) ?? newPreferenceToken();
  const { error } = await db.from("email_preferences").update({ token }).eq(t.par.colonne, t.par.valeur).abortSignal(delai());
  return error ? null : token;
}

/** Jeton de l'adresse (cree a la premiere utilisation), ou null. */
export async function ensurePreferenceToken(email: string, svc?: SupabaseClient): Promise<string | null> {
  const address = nettoyer(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return null;
  try {
    const db = svc ?? supabaseService();
    const found = await lignesDe(db, address);
    if (!found) return null;
    if (found.length) return await jetonDe(db, address, found[0]);
    const token = newPreferenceToken();
    const ligne = { email: address, token, topics: [...EMAIL_TOPICS] };
    const protegee = adresseProtegee(address);
    let ins = await db.from("email_preferences").insert(protegee ? { ...ligne, ...protegee } : ligne).abortSignal(delai());
    if (protegee && colonneAbsente(ins.error)) ins = await db.from("email_preferences").insert(ligne).abortSignal(delai());
    if (!ins.error) return token;
    // Cree entre-temps par un autre envoi : on relit.
    const again = await lignesDe(db, address);
    return again?.length ? await jetonDe(db, address, again[0]) : null;
  } catch {
    return null;
  }
}

/**
 * Preferences d'une adresse, relues juste avant un envoi : desinscrite de
 * tout, et sujets gardes (tous si elle n'a jamais choisi). « illisible » : dans
 * le doute, rien ne part (sans la cle, une ligne chiffree ne se trouve pas).
 */
export async function lirePreference(svc: SupabaseClient, email: string): Promise<{ desinscrit: boolean; sujets: EmailTopic[] } | "illisible"> {
  const adresse = nettoyer(email);
  const lignes = await lignesDe(svc, adresse).catch(() => null);
  if (!lignes) return "illisible";
  if (lignes.some((l) => l.ligne.unsubscribed_all)) return { desinscrit: true, sujets: [] };
  if (!sansCle(() => empreinteEmail(adresse))) return "illisible";
  return { desinscrit: false, sujets: EMAIL_TOPICS.filter((s) => lignes.every((l) => cleanTopics(l.ligne.topics).includes(s))) };
}

/** Cette adresse refuse-t-elle ce sujet (null : seulement la desinscription totale) ? */
export async function sujetRefuse(svc: SupabaseClient, email: string, sujet: EmailTopic | null): Promise<boolean | "illisible"> {
  const p = await lirePreference(svc, email);
  return p === "illisible" ? p : p.desinscrit || (sujet !== null && !p.sujets.includes(sujet));
}

/** Adresses qui refusent tout, ou ce sujet : en clair, et en empreintes (SQL 81). null : lecture impossible. */
export async function lireRefus(svc: SupabaseClient, sujet: EmailTopic | null = null): Promise<{ clair: Set<string>; empreintes: Set<string> } | null> {
  const clair = new Set<string>();
  const empreintes = new Set<string>();
  let sql81 = true;
  for (let de = 0; ; de += 1000) {
    const page = () => {
      const q = svc.from("email_preferences").select(sql81 ? "email,email_empreinte" : "email");
      const f = sujet ? q.or(`unsubscribed_all.is.true,topics.not.cs.{${sujet}}`) : q.eq("unsubscribed_all", true);
      return (sql81 ? f.order("email_empreinte").order("email") : f.order("email")).range(de, de + 999);
    };
    let { data, error } = await page();
    if (sql81 && colonneAbsente(error)) {
      sql81 = false;
      ({ data, error } = await page());
    }
    if (error) return null;
    const lignes = (data ?? []) as unknown as { email: string | null; email_empreinte?: string | null }[];
    for (const l of lignes) {
      if (l.email) clair.add(l.email);
      else if (l.email_empreinte) empreintes.add(l.email_empreinte);
    }
    if (lignes.length < 1000) break;
  }
  return { clair, empreintes };
}

/**
 * Toutes les adresses desinscrites, de tout ou de ce sujet (preparation d'un
 * envoi groupe). null : lecture impossible, rien ne doit etre prepare. Avant
 * chaque e-mail, le refus est relu un par un (aRefuse, sujetRefuse).
 */
export async function lireDesinscrits(svc: SupabaseClient, sujet: EmailTopic | null = null): Promise<((email: string) => boolean) | null> {
  const r = await lireRefus(svc, sujet);
  if (!r || (r.empreintes.size && !sansCle(cleEmpreinte))) return null;
  return (email) => r.clair.has(nettoyer(email)) || (r.empreintes.size > 0 && r.empreintes.has(empreinteEmail(email) ?? ""));
}

/** Phrase et lien ajoutes en bas des e-mails externes (texte et HTML). */
export const PREFERENCES_FOOTER: Record<"fr" | "en" | "de", { note: string; label: string }> = {
  fr: { note: "Vous recevez cet e-mail suite à votre demande sur mapaproperty.lu.", label: "Gérer mes préférences ou me désinscrire" },
  en: { note: "You receive this e-mail following your request on mapaproperty.lu.", label: "Manage my preferences or unsubscribe" },
  de: { note: "Sie erhalten diese E-Mail aufgrund Ihrer Anfrage auf mapaproperty.lu.", label: "Einstellungen verwalten oder abmelden" },
};
