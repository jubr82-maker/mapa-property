// Calendrier de la semaine (D3, 27 dec. 2026) : jour, heure, format, mode,
// etapes et resultats de story notes a la main. Rien n'est envoye a un reseau
// social. Serveur seulement (sauf les fonctions pures du haut).
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { luxembourgIsoDate } from "@/lib/datetime";
import { codeAleatoire } from "@/lib/quiz/donnees";
import { estLangueQuiz, PIECES_DE, type FormatPublication, type LangueQuiz } from "@/lib/quiz/quiz";
import { ajouterJours } from "@/lib/reseaux/catalogue";
import { isRowId } from "@/lib/validators/input";

export const FORMATS = Object.keys(PIECES_DE) as FormatPublication[];
export const MODES = ["business_suite", "instagram_main"] as const;
export type Mode = (typeof MODES)[number];
export const ETAPES = ["telecharger", "copier", "publier"] as const;
export type Etape = (typeof ETAPES)[number];
/** Story avec sticker Quiz : Business Suite ne sait pas la programmer. */
export const modeParDefaut = (f: FormatPublication): Mode => (f === "story_quiz" ? "instagram_main" : "business_suite");

export interface PublicationSemaine {
  id: string;
  code: string;
  quiz_id: string | null;
  titre: string;
  format: FormatPublication;
  langue: LangueQuiz;
  mode: Mode;
  jour: string;
  heure: string;
  etapes: Etape[];
  publiee_le: string | null;
  resultats: { pcts: number[] } | null;
  resultats_le: string | null;
}
const COLONNES = "id,code,quiz_id,titre,format,langue,mode,jour,heure,etapes,publiee_le,resultats,resultats_le";

/** Lundi de la semaine d'un jour AAAA-MM-JJ. */
export const lundiDe = (jour: string): string => ajouterJours(jour, -((new Date(`${jour}T00:00:00Z`).getUTCDay() + 6) % 7));
export const estJour = (v: unknown): v is string => typeof v === "string" && /^20\d{2}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

const JOUR_MS = 86_400_000;
/** Une story disparait 24 heures apres sa publication : ses resultats aussi. */
export const expireLe = (p: Pick<PublicationSemaine, "publiee_le">): Date | null => (p.publiee_le ? new Date(Date.parse(p.publiee_le) + JOUR_MS) : null);
export const resultatANoter = (p: PublicationSemaine, maintenant: Date): boolean => p.format === "story_quiz" && !p.resultats && !!p.publiee_le && expireLe(p)! > maintenant;

/** Pourcentages lus dans Instagram : 2 a 4 nombres entiers, total de 100 a l'arrondi pres. */
export function lirePourcentages(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length < 2 || v.length > 4) return null;
  const n = v.map((x) => (typeof x === "number" ? x : Number.NaN));
  if (n.some((x) => !Number.isInteger(x) || x < 0 || x > 100)) return null;
  const total = n.reduce((s, x) => s + x, 0);
  return total >= 98 && total <= 102 ? n : null;
}

export async function chargerSemaine(sb: SupabaseClient, du: string, au: string): Promise<{ publications: PublicationSemaine[]; disponible: boolean; erreur: { code?: string } | null }> {
  const { data, error } = await sb.from("publications_semaine").select(COLONNES).gte("jour", du).lte("jour", au).order("jour", { ascending: true }).limit(500);
  const p = ((data ?? []) as PublicationSemaine[]).sort((a, b) => (a.jour + a.heure).localeCompare(b.jour + b.heure));
  return { publications: p, disponible: !error, erreur: error };
}
/** null : n'existe pas. undefined : lecture impossible, trace avec son code (I139). */
async function lireUne(sb: SupabaseClient, colonne: "id" | "code", v: string): Promise<PublicationSemaine | null | undefined> {
  const { data, error } = await sb.from("publications_semaine").select(COLONNES).eq(colonne, v).maybeSingle();
  if (!error) return (data as PublicationSemaine | null) ?? null;
  console.error("[semaine] publication illisible", { code: error.code });
  return undefined;
}
export const lirePublication = async (sb: SupabaseClient, id: string) => (isRowId(id) ? lireUne(sb, "id", id) : null);
export const publicationParCode = (sb: SupabaseClient, code: string) => lireUne(sb, "code", code);

export type ErreurSemaine = "valeurs" | "sql72" | "enregistrement" | "introuvable" | "pourcentages" | "pas_publiee";
export type ResultatSemaine = { ok: true } | { ok: false; erreur: ErreurSemaine };
/** Aucune ligne changee : la publication n'existe plus (C11). */
const ecrit = (r: { data: unknown[] | null; error: unknown }): ResultatSemaine => (r.error ? { ok: false, erreur: "enregistrement" } : r.data?.length ? { ok: true } : { ok: false, erreur: "introuvable" });

export async function ajouterPublication(sb: SupabaseClient, brut: unknown): Promise<ResultatSemaine> {
  const x = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const titre = typeof x.titre === "string" ? x.titre.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 120) : "";
  const quiz = x.quiz_id ? String(x.quiz_id) : null;
  if (!FORMATS.includes(x.format as FormatPublication) || !MODES.includes(x.mode as Mode) || !estLangueQuiz(x.langue) || !estJour(x.jour) || typeof x.heure !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(x.heure)) return { ok: false, erreur: "valeurs" };
  if ((quiz && !isRowId(quiz)) || (!quiz && !titre)) return { ok: false, erreur: "valeurs" };
  const { error } = await sb.from("publications_semaine").insert({ code: codeAleatoire(7), quiz_id: quiz, titre, format: x.format, langue: x.langue, mode: x.mode, jour: x.jour, heure: x.heure });
  return error ? { ok: false, erreur: sqlAbsent(error) ? "sql72" : "enregistrement" } : { ok: true };
}

/** Coche ou decoche une etape. « Publier » cochee : la publication est faite, l'heure est gardee. */
export async function cocherEtape(sb: SupabaseClient, id: string, etape: Etape, faite: boolean, maintenant = new Date()): Promise<ResultatSemaine> {
  const p = await lirePublication(sb, id);
  if (p === undefined) return { ok: false, erreur: "enregistrement" };
  if (!p || !ETAPES.includes(etape)) return { ok: false, erreur: "introuvable" };
  const etapes = ETAPES.filter((e) => (e === etape ? faite : (p.etapes ?? []).includes(e)));
  const publiee_le = etapes.includes("publier") ? (p.publiee_le ?? maintenant.toISOString()) : null;
  return ecrit(await sb.from("publications_semaine").update({ etapes, publiee_le }).eq("id", id).select("id"));
}

export async function noterResultat(sb: SupabaseClient, id: string, pcts: unknown, maintenant = new Date()): Promise<ResultatSemaine> {
  const p = await lirePublication(sb, id);
  if (p === undefined) return { ok: false, erreur: "enregistrement" };
  if (!p || p.format !== "story_quiz") return { ok: false, erreur: "introuvable" };
  if (!p.publiee_le) return { ok: false, erreur: "pas_publiee" };
  const n = lirePourcentages(pcts);
  if (!n) return { ok: false, erreur: "pourcentages" };
  return ecrit(await sb.from("publications_semaine").update({ resultats: { pcts: n }, resultats_le: maintenant.toISOString() }).eq("id", id).select("id"));
}

export async function retirerPublication(sb: SupabaseClient, id: string): Promise<ResultatSemaine> {
  const p = await lirePublication(sb, id);
  if (p === undefined) return { ok: false, erreur: "enregistrement" };
  if (!p) return { ok: false, erreur: "introuvable" };
  // Deja publiee : elle reste, ses clics et ses resultats en dependent.
  if (p.publiee_le) return { ok: false, erreur: "valeurs" };
  return ecrit(await sb.from("publications_semaine").delete().eq("id", id).select("id"));
}

export const aujourdhuiLuxembourg = (maintenant = new Date()): string => luxembourgIsoDate(maintenant);
