// Envoi unique de l'avis de valeur et du rapport ecrit (27 dec. 2026, SQL 74).
// UNE seule regle pour les deux documents : avant tout e-mail, la ligne passe
// de « pret » a « en_cours » par une mise a jour conditionnelle. La base
// n'accorde ce passage qu'une fois : deux clics, deux onglets ou une nouvelle
// tentative ne peuvent pas envoyer deux e-mails.
//
//   pret : rien n'est parti.
//   brouillon : un brouillon attend dans Outlook, le site n'envoie plus.
//   en_cours : reserve. Reste ainsi si le serveur d'e-mail n'a pas confirme :
//     l'e-mail est peut-etre arrive, donc rien ne repart.
//   envoye : parti.
//
// Base illisible ou SQL 74 absent : aucun envoi. Serveur seulement, apres
// controle de la session admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { ADMIN_LOCALE, formatDateOnly, formatTime } from "@/lib/datetime";
import type { SendMailResult } from "@/lib/email/smtp";

export type GenreEnvoi = "avis" | "rapport";
export type EtatEnvoi = "pret" | "brouillon" | "en_cours" | "envoye";
export interface Envoi {
  etat: EtatEnvoi;
  /** Date du dernier changement d'etat ; null : jamais touche. */
  le: string | null;
  /** false : SQL 74 pas encore lance, ou base illisible. */
  disponible: boolean;
}
export type Quand = { date: string; heure: string };
export type Refus = { ok: false; erreur: string; quand?: Quand };

export const quandEnvoye = (le: string | null): Quand | undefined => (le ? { date: formatDateOnly(le, ADMIN_LOCALE), heure: formatTime(le, ADMIN_LOCALE) } : undefined);
const TABLE = "estimation_envois";

export async function lireEnvoi(sb: SupabaseClient, estimationId: string, genre: GenreEnvoi): Promise<Envoi> {
  const { data, error } = await sb.from(TABLE).select("etat, le").eq("estimation_id", estimationId).eq("genre", genre).maybeSingle();
  if (error && !sqlAbsent(error)) console.error("[estimation_envois] lecture impossible", { code: error.code });
  const l = data as { etat: EtatEnvoi; le: string } | null;
  return { etat: l?.etat ?? "pret", le: l?.le ?? null, disponible: !error };
}

/** Brouillon depose avant le SQL 74 (aucune ligne d'envoi) : il compte aussi, le site n'envoie pas en plus. */
export const envoiDeAvis = (e: Envoi, statut: string, valideLe: string | null): Envoi =>
  e.etat === "pret" && statut === "brouillon_outlook" ? { ...e, etat: "brouillon", le: valideLe } : e;

/** Reserve depuis moins de 3 minutes : l'autre onglet envoie peut-etre encore, il ne faut surtout pas envoyer a la main. */
export const envoiRecent = (e: Envoi): boolean => e.etat === "en_cours" && !!e.le && Date.now() - Date.parse(e.le) < 180_000;

/** Pourquoi rien ne part : « Deja envoye le [date] a [heure]. », brouillon en attente, envoi en cours ou non confirme. null : pret. */
export function refusEnvoi(e: Envoi): Refus | null {
  if (!e.disponible) return { ok: false, erreur: "sql74" };
  if (e.etat === "pret") return null;
  return { ok: false, erreur: e.etat === "envoye" ? "deja_envoye" : e.etat === "brouillon" ? "brouillon_existe" : envoiRecent(e) ? "envoi_en_cours" : "non_confirme", quand: quandEnvoye(e.le) };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Cree la ligne si elle n'existe pas ; une ligne existante n'est jamais touchee. */
async function creerLigne(sb: SupabaseClient, estimationId: string, genre: GenreEnvoi): Promise<boolean> {
  const { error } = await sb.from(TABLE).upsert({ estimation_id: estimationId, genre, etat: "pret" }, { onConflict: "estimation_id,genre", ignoreDuplicates: true });
  return !error;
}

/** Une seule demande gagne. Les autres attendent la fin d'un envoi tout juste commence, puis recoivent la raison. */
export async function reserverEnvoi(sb: SupabaseClient, estimationId: string, genre: GenreEnvoi): Promise<{ ok: true } | Refus> {
  if (!(await creerLigne(sb, estimationId, genre))) return { ok: false, erreur: "sql74" };
  const { data, error } = await sb.from(TABLE).update({ etat: "en_cours", le: new Date().toISOString() }).eq("estimation_id", estimationId).eq("genre", genre).eq("etat", "pret").select("etat");
  if (error) return { ok: false, erreur: "enregistrement" };
  if (data.length === 1) return { ok: true };
  let e = await lireEnvoi(sb, estimationId, genre);
  for (let i = 0; i < 20 && e.etat === "en_cours" && e.le && Date.now() - Date.parse(e.le) < 15_000; i++) {
    await pause(400);
    e = await lireEnvoi(sb, estimationId, genre);
  }
  return refusEnvoi(e) ?? { ok: false, erreur: "envoi" };
}

/** Change l'etat seulement s'il est encore l'un de ceux attendus. false : rien n'a change. */
export async function passerEnvoi(sb: SupabaseClient, estimationId: string, genre: GenreEnvoi, de: EtatEnvoi[], vers: EtatEnvoi): Promise<boolean> {
  const { data, error } = await sb.from(TABLE).update({ etat: vers, le: new Date().toISOString() }).eq("estimation_id", estimationId).eq("genre", genre).in("etat", de).select("etat");
  if (error) console.error("[estimation_envois] changement refuse", { code: error.code });
  return !error && data.length === 1;
}

/** Document note envoye a la main (Outlook) : la ligne est creee au besoin. */
export async function noterEnvoye(sb: SupabaseClient, estimationId: string, genre: GenreEnvoi): Promise<boolean> {
  return (await creerLigne(sb, estimationId, genre)) && passerEnvoi(sb, estimationId, genre, ["pret", "brouillon", "en_cours"], "envoye");
}

/**
 * Suite d'un envoi reserve. Refus certain du serveur : de nouveau « pret ».
 * Reponse perdue : l'etat reste « en_cours », rien ne repart jamais seul.
 */
export async function conclureEnvoi(sb: SupabaseClient, estimationId: string, genre: GenreEnvoi, r: SendMailResult): Promise<{ ok: true } | Refus> {
  if (r.ok) return (await passerEnvoi(sb, estimationId, genre, ["en_cours"], "envoye")) ? { ok: true } : { ok: false, erreur: "parti_non_note" };
  if (!r.incertain && (await passerEnvoi(sb, estimationId, genre, ["en_cours"], "pret"))) return { ok: false, erreur: "envoi" };
  return { ok: false, erreur: "non_confirme", quand: quandEnvoye(new Date().toISOString()) };
}
