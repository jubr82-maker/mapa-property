// Avis de valeur et reglages des prix en base (SQL 70, 27 dec. 2026). Serveur
// seulement, cle service_role, apres controle de la session admin (sauf la
// preparation a la reception d'une demande, appelee par /api/estimate).
// SQL 70 pas encore lance : listes vides, reglages d'origine, jamais d'erreur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { REPLY_LANGS, type ReplyLang } from "@/components/forms/estimate-questionnaire-logic";
import { echeanceAvis, preparerAvis, REGLAGES_VIDES, type Avis, type ReglagesPrix } from "@/lib/estimation/avis";
import type { GenrePrix, PrixImporte } from "@/lib/estimation/prix-reference";

export type StatutAvis = "a_faire" | "brouillon_outlook" | "envoye";
export interface AvisEnBase {
  estimation_id: string;
  avis: Avis;
  langue: ReplyLang;
  statut: StatutAvis;
  recu_le: string;
  echeance: string;
  valide_le: string | null;
}
const COLONNES_AVIS = "estimation_id, avis, langue, statut, recu_le, echeance, valide_le";

export const langueReponse = (v: unknown, secours: unknown = "fr"): ReplyLang =>
  (REPLY_LANGS as readonly unknown[]).includes(v) ? (v as ReplyLang) : (REPLY_LANGS as readonly unknown[]).includes(secours) ? (secours as ReplyLang) : "fr";

const GROUPE = { commune: "communes", ponderation: "ponderations", montant: "montants", divers: "divers", refus: "refus" } as const;
export type GenreReglage = keyof typeof GROUPE;

/** Vrai si la lecture a echoue pour une autre raison qu'un SQL pas encore lance ; notee au journal technique. */
function enPanne(table: string, error: { code?: string } | null): boolean {
  if (!error || sqlAbsent(error)) return false;
  console.error(`[${table}] lecture impossible`, { code: error.code });
  return true;
}

export interface ReglagesLus {
  reglages: ReglagesPrix;
  disponible: boolean;
  /** Lecture ratee : `reglages` sont les valeurs d'origine, pas celles de Julien. Aucun avis ne doit en sortir (I81). */
  panne: boolean;
}
export async function chargerReglages(sb: SupabaseClient): Promise<ReglagesLus> {
  const { data, error } = await sb.from("reglages_prix").select("genre, cle, valeur").limit(2000);
  if (error || !data) return { reglages: REGLAGES_VIDES, disponible: false, panne: enPanne("reglages_prix", error) };
  const reglages: ReglagesPrix = { communes: {}, ponderations: {}, montants: {}, divers: {}, refus: {} };
  for (const l of data as { genre: GenreReglage; cle: string; valeur: number | string }[]) {
    const g = GROUPE[l.genre];
    if (g && Number.isFinite(Number(l.valeur))) reglages[g][l.cle] = Number(l.valeur);
  }
  return { reglages, disponible: true, panne: false };
}

export interface LigneHistorique {
  id: number;
  genre: GenreReglage;
  cle: string;
  ancienne: number | null;
  nouvelle: number;
  motif: string | null;
  change_le: string;
}
/** null : lecture en panne. */
export async function chargerHistorique(sb: SupabaseClient, limite = 100): Promise<LigneHistorique[] | null> {
  const { data, error } = await sb.from("reglages_prix_historique").select("id, genre, cle, ancienne, nouvelle, motif, change_le").neq("genre", "refus").order("change_le", { ascending: false }).limit(limite);
  if (enPanne("reglages_prix_historique", error)) return null;
  return ((data ?? []) as LigneHistorique[]).map((l) => ({ ...l, ancienne: l.ancienne === null ? null : Number(l.ancienne), nouvelle: Number(l.nouvelle) }));
}

/** Change un reglage et garde la trace datee du changement. */
export async function ecrireReglage(sb: SupabaseClient, genre: GenreReglage, cle: string, valeur: number, motif: string | null, ancienne: number | null): Promise<{ ok: boolean; sqlAbsent?: boolean }> {
  const maintenant = new Date().toISOString();
  // Historique d'abord : jamais un changement sans trace.
  const { error: e1 } = await sb.from("reglages_prix_historique").insert({ genre, cle, ancienne, nouvelle: valeur, motif, change_le: maintenant });
  if (e1) return { ok: false, sqlAbsent: sqlAbsent(e1) };
  const { error: e2 } = await sb.from("reglages_prix").upsert({ genre, cle, valeur, maj_le: maintenant }, { onConflict: "genre,cle" });
  return e2 ? { ok: false, sqlAbsent: sqlAbsent(e2) } : { ok: true };
}

export interface ImportPrix {
  id: string;
  genre: GenrePrix;
  periode: string;
  source: string;
  fichier: string | null;
  nombre: number;
  importe_le: string;
}
/** null : lecture en panne. */
export async function listerImports(sb: SupabaseClient): Promise<ImportPrix[] | null> {
  const { data, error } = await sb.from("prix_officiels_imports").select("id, genre, periode, source, fichier, nombre, importe_le").order("importe_le", { ascending: false }).limit(50);
  if (enPanne("prix_officiels_imports", error)) return null;
  return (data ?? []) as ImportPrix[];
}

/** Lignes du dernier import de chaque genre (les precedents restent dans l'historique) ; null : lecture en panne. */
export async function lirePrixImportes(sb: SupabaseClient): Promise<PrixImporte[] | null> {
  const imports = await listerImports(sb);
  if (!imports) return null;
  const derniers = imports.filter((x, i) => imports.findIndex((y) => y.genre === x.genre) === i);
  if (!derniers.length) return [];
  const { data, error } = await sb.from("prix_officiels_lignes").select("import_id, commune, prix").in("import_id", derniers.map((d) => d.id)).limit(1000);
  if (enPanne("prix_officiels_lignes", error)) return null;
  const parId = new Map(derniers.map((d) => [d.id, d]));
  return ((data ?? []) as { import_id: string; commune: string; prix: number | string }[]).flatMap((l) => {
    const d = parId.get(l.import_id);
    return d ? [{ commune: l.commune, genre: d.genre, prix: Number(l.prix), periode: d.periode, source: d.source }] : [];
  });
}

/** Pour le repere de prix du client : en panne, les prix officiels du site servent (panne notee au journal). */
export const chargerPrixImportes = async (sb: SupabaseClient): Promise<PrixImporte[]> => (await lirePrixImportes(sb)) ?? [];

/**
 * Prepare l'avis d'une demande et le range (une seule fois par demande : une
 * ligne deja presente n'est jamais ecrasee). Ne bloque jamais la demande.
 * Reglages ou prix importes illisibles : un second essai, puis rien n'est
 * range ; la fiche calcule l'avis a l'ouverture (I81).
 */
export async function preparerEtRanger(sb: SupabaseClient, estimationId: string, inputs: Record<string, unknown>, langue: ReplyLang, recuLe: Date): Promise<boolean> {
  try {
    const lire = () => Promise.all([chargerReglages(sb), lirePrixImportes(sb)]);
    let [lus, imports] = await lire();
    if (lus.panne || !imports) [lus, imports] = await lire();
    if (lus.panne || !imports) return false;
    const avis = preparerAvis(inputs, lus.reglages, { annee: recuLe.getFullYear(), imports });
    if (!avis) return false;
    const { error } = await sb.from("estimation_avis").upsert(
      { estimation_id: estimationId, avis, langue, recu_le: recuLe.toISOString(), echeance: echeanceAvis(recuLe).toISOString() },
      { onConflict: "estimation_id", ignoreDuplicates: true },
    );
    if (error && !sqlAbsent(error)) console.error("[estimation_avis] preparation non enregistree", { code: error.code });
    return !error;
  } catch {
    console.error("[estimation_avis] preparation impossible");
    return false;
  }
}

export async function lireAvis(sb: SupabaseClient, estimationId: string): Promise<{ ligne: AvisEnBase | null; disponible: boolean; panne: boolean }> {
  const { data, error } = await sb.from("estimation_avis").select(COLONNES_AVIS).eq("estimation_id", estimationId).maybeSingle();
  return { ligne: (data as AvisEnBase | null) ?? null, disponible: !error, panne: enPanne("estimation_avis", error) };
}

/** Avis encore a envoyer, du plus urgent au moins urgent. Un brouillon Outlook reste a envoyer. */
export async function avisAFaire(sb: SupabaseClient, limite = 50): Promise<{ lignes: AvisEnBase[]; disponible: boolean }> {
  const { data, error } = await sb.from("estimation_avis").select(COLONNES_AVIS).neq("statut", "envoye").order("echeance", { ascending: true }).limit(limite);
  return { lignes: (data ?? []) as AvisEnBase[], disponible: !error };
}

/** Cinq derniers avis valides, pour l'apprentissage ; null : lecture en panne. */
export async function derniersAvisValides(sb: SupabaseClient, limite = 5): Promise<Avis[] | null> {
  const { data, error } = await sb.from("estimation_avis").select("avis").not("valide_le", "is", null).order("valide_le", { ascending: false }).limit(limite);
  if (enPanne("estimation_avis", error)) return null;
  return ((data ?? []) as { avis: Avis }[]).map((l) => l.avis);
}
