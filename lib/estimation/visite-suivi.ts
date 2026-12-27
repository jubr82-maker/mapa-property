// Suivi d'une visite d'estimation (27 dec. 2026, SQL 74) : paiement note a la
// main par Julien, devis envoye, visite planifiee ou refusee. Journal date,
// jamais modifie. Serveur seulement, apres controle de la session admin.
// Regles : aucun rapport ecrit sans raison choisie ; celui d'une demande sans
// projet de vente ne part jamais avant le paiement. Base illisible ou SQL 74
// absent : considere non paye. L'envoi lui-meme : lib/estimation/envoi-unique.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import type { Parcours } from "@/lib/estimation/tarifs-visite";

export const EVENEMENTS_VISITE = ["paye", "non_paye", "devis_envoye", "visite_planifiee", "visite_refusee", "visite_a_planifier"] as const;
export type EvenementVisite = (typeof EVENEMENTS_VISITE)[number];
export type EtatVisite = "a_planifier" | "planifiee" | "refusee";

export interface SuiviVisite {
  paye: boolean;
  /** Date du dernier changement de paiement ; null : jamais touche. */
  paiementLe: string | null;
  devisLe: string | null;
  /** Une visite demandee reste « a planifier » jusqu'au choix de Julien. */
  visite: EtatVisite;
  visiteLe: string | null;
  /** false : SQL 74 pas encore lance, ou base illisible. */
  disponible: boolean;
}

/** Lignes de la plus recente a la plus ancienne. */
export function suiviDepuis(lignes: { evenement: string; le: string }[], disponible = true): SuiviVisite {
  const dernier = (...e: EvenementVisite[]) => lignes.find((l) => (e as string[]).includes(l.evenement));
  const paiement = dernier("paye", "non_paye");
  const visite = dernier("visite_planifiee", "visite_refusee", "visite_a_planifier");
  return {
    paye: paiement?.evenement === "paye",
    paiementLe: paiement?.le ?? null,
    devisLe: dernier("devis_envoye")?.le ?? null,
    visite: visite?.evenement === "visite_planifiee" ? "planifiee" : visite?.evenement === "visite_refusee" ? "refusee" : "a_planifier",
    visiteLe: visite?.le ?? null,
    disponible,
  };
}

/** Pourquoi le rapport ecrit est bloque : raison pas encore choisie, ou demande sans projet de vente non payee. null : libre. */
export const rapportBloque = (parcours: Parcours | null, suivi: Pick<SuiviVisite, "paye">): "raison" | "non_paye" | null =>
  !parcours ? "raison" : parcours === "convenance" && !suivi.paye ? "non_paye" : null;

export async function lireSuivi(sb: SupabaseClient, estimationId: string): Promise<SuiviVisite> {
  const { data, error } = await sb.from("estimation_visite_journal").select("evenement, le").eq("estimation_id", estimationId).order("id", { ascending: false }).limit(200);
  if (error && !sqlAbsent(error)) console.error("[estimation_visite_journal] lecture impossible", { code: error.code });
  return suiviDepuis((data ?? []) as { evenement: string; le: string }[], !error);
}

export async function noterVisite(sb: SupabaseClient, estimationId: string, evenement: EvenementVisite): Promise<boolean> {
  const { error } = await sb.from("estimation_visite_journal").insert({ estimation_id: estimationId, evenement });
  if (error) console.error("[estimation_visite_journal] ajout refuse", { code: error.code });
  return !error;
}
