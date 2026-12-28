// Envoi unique des e-mails valides par Julien (27 dec. 2026, SQL 74) : avis de
// valeur, rapport ecrit, e-mail d'affinage, relances des vendeurs et du CRM.
// UNE seule regle pour tous : avant tout e-mail, la ligne passe de « pret » a
// « en_cours » par une mise a jour conditionnelle. La base n'accorde ce passage
// qu'une fois : deux clics, deux onglets ou une nouvelle tentative ne peuvent
// pas envoyer deux e-mails.
//
//   pret : rien n'est parti.
//   brouillon : un brouillon attend dans Outlook, le site n'envoie plus.
//   en_cours : reserve, l'envoi n'est pas termine. Rien ne le rouvre jamais,
//     ni un delai ni un bouton. S'il dure depuis plus de 15 minutes (serveur
//     arrete au milieu), Julien peut seulement dire qu'il est bien parti.
//   non_confirme : l'envoi est termine, mais le serveur d'e-mail n'a pas
//     repondu. L'e-mail est peut-etre arrive. Julien tranche apres
//     verification (trancherEnvoi) : parti, ou rouvert, une seule fois.
//   envoye : parti.
//
// Refus certain du serveur d'e-mail : rien n'est parti, la ligne redevient
// « pret ». Base illisible ou SQL 74 absent : aucun envoi. Serveur seulement,
// apres controle de la session admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { ADMIN_LOCALE, formatDateOnly, formatTime } from "@/lib/datetime";
import type { SendMailResult } from "@/lib/email/smtp";

/** Meme liste que les contraintes du SQL 74. « crm_... » : relance d'un contact du CRM. */
export const GENRES_ENVOI = ["avis", "rapport", "affinage", "relance_annee_3m", "relance_plus_tard_6m", "relance_valeur_6m", "relance_parti_3m", "relance_parti_6m", "crm_parti_3m", "crm_parti_6m"] as const;
export type GenreEnvoi = (typeof GENRES_ENVOI)[number];
export const estGenreEnvoi = (v: unknown): v is GenreEnvoi => (GENRES_ENVOI as readonly unknown[]).includes(v);
export type EtatEnvoi = "pret" | "brouillon" | "en_cours" | "non_confirme" | "envoye";
export interface Envoi {
  etat: EtatEnvoi;
  /** Date du dernier changement d'etat ; null : jamais touche. */
  le: string | null;
  /** Date de la seule reouverture permise (envoi non confirme, ou brouillon supprime) ; null : jamais rouvert. */
  rouvertLe: string | null;
  /** false : SQL 74 pas encore lance, ou base illisible. */
  disponible: boolean;
}
export type Quand = { date: string; heure: string };
/** `texte` : texte a valider trouve dans le PDF (audit A44). */
export type Refus = { ok: false; erreur: string; quand?: Quand; texte?: string };
/** Ce que les ecrans montrent d'un envoi ; null : SQL 74 pas encore lance. */
export type VueEnvoi = { etat: EtatEnvoi; quand: Quand | null; interrompu?: boolean; rouvert?: boolean } | null;

export const quandEnvoye = (le: string | null): Quand | undefined => (le ? { date: formatDateOnly(le, ADMIN_LOCALE), heure: formatTime(le, ADMIN_LOCALE) } : undefined);
/** Demandes d'estimation d'un cote, contacts du CRM de l'autre : memes colonnes, autre cle. */
const ou = (genre: GenreEnvoi) => (genre.startsWith("crm_") ? { table: "crm_envois", cle: "contact_id" } : { table: "estimation_envois", cle: "estimation_id" });

type LigneEnvoi = { etat: EtatEnvoi; le: string; rouvert_le: string | null };
export async function lireEnvoi(sb: SupabaseClient, id: string, genre: GenreEnvoi): Promise<Envoi> {
  const { table, cle } = ou(genre);
  const { data, error } = await sb.from(table).select("etat, le, rouvert_le").eq(cle, id).eq("genre", genre).maybeSingle();
  if (error && !sqlAbsent(error)) console.error("[envois] lecture impossible", { code: error.code });
  const l = data as LigneEnvoi | null;
  return { etat: l?.etat ?? "pret", le: l?.le ?? null, rouvertLe: l?.rouvert_le ?? null, disponible: !error };
}

/** Envois de plusieurs relances, par « id|genre ». null : SQL 74 pas encore lance, ou base illisible. */
export async function lireEnvois(sb: SupabaseClient, source: "estimation" | "crm", genres: readonly GenreEnvoi[]): Promise<Map<string, Envoi> | null> {
  const cle = source === "crm" ? "contact_id" : "estimation_id";
  const { data, error } = await sb.from(source === "crm" ? "crm_envois" : "estimation_envois").select(`${cle}, genre, etat, le, rouvert_le`).in("genre", [...genres]).neq("etat", "pret").limit(5000);
  if (error) {
    if (!sqlAbsent(error)) console.error("[envois] lecture impossible", { code: error.code });
    return null;
  }
  const lignes = (data ?? []) as unknown as (LigneEnvoi & { genre: string } & Record<string, string>)[];
  return new Map(lignes.map((l) => [`${l[cle]}|${l.genre}`, { etat: l.etat, le: l.le, rouvertLe: l.rouvert_le, disponible: true }]));
}

/** Brouillon depose avant le SQL 74 (aucune ligne d'envoi) : il compte aussi, le site n'envoie pas en plus. */
export const envoiDeAvis = (e: Envoi, statut: string, valideLe: string | null): Envoi =>
  e.etat === "pret" && statut === "brouillon_outlook" ? { ...e, etat: "brouillon", le: valideLe } : e;

const INTERROMPU_MS = 15 * 60_000;
/** « En cours » depuis plus de 15 minutes : le serveur s'est arrete au milieu. Ne rouvre RIEN, permet seulement « Il est bien parti ». */
export const envoiInterrompu = (e: Envoi): boolean => e.etat === "en_cours" && !!e.le && Date.now() - Date.parse(e.le) > INTERROMPU_MS;
export const vueEnvoi = (e: Envoi, sinonLe: string | null = null): VueEnvoi =>
  e.disponible ? { etat: e.etat, quand: quandEnvoye(e.etat === "pret" ? sinonLe : e.le) ?? null, interrompu: envoiInterrompu(e), rouvert: e.rouvertLe !== null } : null;

/** Pourquoi rien ne part : « Deja envoye le [date] a [heure]. », brouillon en attente, envoi en cours ou non confirme. null : pret. */
export function refusEnvoi(e: Envoi): Refus | null {
  if (!e.disponible) return { ok: false, erreur: "sql74" };
  if (e.etat === "pret") return null;
  const erreur = e.etat === "envoye" ? "deja_envoye" : e.etat === "brouillon" ? "brouillon_existe" : e.etat === "non_confirme" ? "non_confirme" : envoiInterrompu(e) ? "interrompu" : "envoi_en_cours";
  return { ok: false, erreur, quand: quandEnvoye(e.le) };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Cree la ligne si elle n'existe pas ; une ligne existante n'est jamais touchee. */
async function creerLigne(sb: SupabaseClient, id: string, genre: GenreEnvoi): Promise<boolean> {
  const { table, cle } = ou(genre);
  const { error } = await sb.from(table).upsert({ [cle]: id, genre, etat: "pret" }, { onConflict: `${cle},genre`, ignoreDuplicates: true });
  return !error;
}

/** Une seule demande gagne. Les autres attendent la fin d'un envoi tout juste commence, puis recoivent la raison. */
export async function reserverEnvoi(sb: SupabaseClient, id: string, genre: GenreEnvoi): Promise<{ ok: true } | Refus> {
  if (!(await creerLigne(sb, id, genre))) return { ok: false, erreur: "sql74" };
  const { table, cle } = ou(genre);
  const { data, error } = await sb.from(table).update({ etat: "en_cours", le: new Date().toISOString() }).eq(cle, id).eq("genre", genre).eq("etat", "pret").select("etat");
  if (error) return { ok: false, erreur: "enregistrement" };
  if (data.length === 1) return { ok: true };
  let e = await lireEnvoi(sb, id, genre);
  for (let i = 0; i < 20 && e.etat === "en_cours" && e.le && Date.now() - Date.parse(e.le) < 15_000; i++) {
    await pause(400);
    e = await lireEnvoi(sb, id, genre);
  }
  return refusEnvoi(e) ?? { ok: false, erreur: "envoi" };
}

/** Change l'etat seulement s'il est encore l'un de ceux attendus. false : rien n'a change. */
export async function passerEnvoi(sb: SupabaseClient, id: string, genre: GenreEnvoi, de: EtatEnvoi[], vers: EtatEnvoi): Promise<boolean> {
  const { table, cle } = ou(genre);
  const { data, error } = await sb.from(table).update({ etat: vers, le: new Date().toISOString() }).eq(cle, id).eq("genre", genre).in("etat", de).select("etat");
  if (error) console.error("[envois] changement refuse", { code: error.code });
  return !error && data.length === 1;
}

/** Document note envoye a la main (Outlook) : la ligne est creee au besoin. Un envoi non confirme passe par trancherEnvoi. */
export async function noterEnvoye(sb: SupabaseClient, id: string, genre: GenreEnvoi): Promise<boolean> {
  return (await creerLigne(sb, id, genre)) && passerEnvoi(sb, id, genre, ["pret", "brouillon"], "envoye");
}

/**
 * Fin d'un envoi reserve. Refus certain du serveur : de nouveau « pret », rien
 * n'est parti. Reponse perdue : « non_confirme », rien ne repart jamais seul.
 * L'etat ne quitte « en_cours » qu'ici, ou par « Il est bien parti ».
 */
export async function conclureEnvoi(sb: SupabaseClient, id: string, genre: GenreEnvoi, r: SendMailResult): Promise<{ ok: true } | Refus> {
  if (r.ok) {
    if (await passerEnvoi(sb, id, genre, ["en_cours"], "envoye")) return { ok: true };
    // Deja note parti par Julien pendant un envoi tres long : rien a corriger.
    return (await lireEnvoi(sb, id, genre)).etat === "envoye" ? { ok: true } : { ok: false, erreur: "parti_non_note" };
  }
  if (!r.incertain && (await passerEnvoi(sb, id, genre, ["en_cours"], "pret"))) return { ok: false, erreur: "envoi" };
  await passerEnvoi(sb, id, genre, ["en_cours"], "non_confirme");
  return { ok: false, erreur: "non_confirme", quand: quandEnvoye(new Date().toISOString()) };
}

/** Reserve, envoie, conclut : pour les e-mails sans etape entre les deux (affinage, relances). L'e-mail doit porter « unique: true » (jamais deux essais). */
export async function envoyerUneFois(sb: SupabaseClient, id: string, genre: GenreEnvoi, envoyer: () => Promise<SendMailResult>): Promise<{ ok: true } | Refus> {
  const place = await reserverEnvoi(sb, id, genre);
  if (!place.ok) return place;
  return conclureEnvoi(sb, id, genre, await envoyer().catch((): SendMailResult => ({ ok: false, incertain: true })));
}

// --- Envoi non confirme : le choix de Julien, date dans le journal ---------------

/** SQL 74 pas encore lance : la fonction (ou sa table) n'existe pas. */
export const fonctionAbsente = (e: { code?: string }): boolean => sqlAbsent(e) || e.code === "PGRST202" || e.code === "42883";

export type EvenementEnvoi = "confirme_parti" | "rouvert";
/** « brouillon_abandonne » : brouillon de l'avis supprime dans Outlook sans etre envoye. */
export type ChoixEnvoi = EvenementEnvoi | "brouillon_abandonne";
export interface LigneJournalEnvoi {
  genre: GenreEnvoi;
  evenement: ChoixEnvoi;
  le: string;
}

/** Du plus recent au plus ancien ; illisible : liste vide. */
export async function lireJournalEnvois(sb: SupabaseClient, estimationId: string): Promise<LigneJournalEnvoi[]> {
  const { data, error } = await sb.from("estimation_envois_journal").select("genre, evenement, le").eq("estimation_id", estimationId).order("id", { ascending: false }).limit(50);
  if (error && !sqlAbsent(error)) console.error("[estimation_envois_journal] lecture impossible", { code: error.code });
  return (data ?? []) as LigneJournalEnvoi[];
}

/**
 * « Il est bien parti » : note envoye, a la date de l'envoi. « Rien n'est
 * parti », ou brouillon supprime sans etre envoye : l'envoi redevient
 * possible, une seule fois en tout. Le choix et sa ligne de journal sont ecrits ensemble par la base (envoi_trancher, SQL 74) : si l'un
 * echoue, l'autre n'existe pas.
 */
export async function trancherEnvoi(sb: SupabaseClient, id: string, genre: GenreEnvoi, choix: ChoixEnvoi): Promise<{ ok: true } | Refus> {
  const { data, error } = await sb.rpc("envoi_trancher", { p_id: id, p_genre: genre, p_choix: choix });
  if (error) {
    console.error("[envoi_trancher] refuse", { code: error.code });
    return { ok: false, erreur: fonctionAbsente(error) ? "sql74" : "journal" };
  }
  return data === "ok" ? { ok: true } : { ok: false, erreur: typeof data === "string" ? data : "enregistrement" };
}
