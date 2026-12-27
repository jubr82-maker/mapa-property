// Suivi d'une visite d'estimation (27 dec. 2026, SQL 74) : paiement note a la
// main par Julien, devis envoye, rapport ecrit envoye. Journal date, jamais
// modifie. Serveur seulement, apres controle de la session admin.
// Regle : le rapport ecrit d'une demande sans projet de vente ne part jamais
// avant le paiement. Base illisible ou SQL 74 absent : considere non paye.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import type { Parcours } from "@/lib/estimation/tarifs-visite";

export const EVENEMENTS_VISITE = ["paye", "non_paye", "devis_envoye", "rapport_envoye"] as const;
export type EvenementVisite = (typeof EVENEMENTS_VISITE)[number];

export interface SuiviVisite {
  paye: boolean;
  /** Date du dernier changement de paiement ; null : jamais touche. */
  paiementLe: string | null;
  devisLe: string | null;
  rapportLe: string | null;
  /** false : SQL 74 pas encore lance, ou base illisible. */
  disponible: boolean;
}

/** Lignes de la plus recente a la plus ancienne. */
export function suiviDepuis(lignes: { evenement: string; le: string }[], disponible = true): SuiviVisite {
  const dernier = (...e: EvenementVisite[]) => lignes.find((l) => (e as string[]).includes(l.evenement));
  const paiement = dernier("paye", "non_paye");
  return {
    paye: paiement?.evenement === "paye",
    paiementLe: paiement?.le ?? null,
    devisLe: dernier("devis_envoye")?.le ?? null,
    rapportLe: dernier("rapport_envoye")?.le ?? null,
    disponible,
  };
}

/** Le rapport ecrit est-il bloque ? Seulement pour une demande sans projet de vente, tant qu'elle n'est pas payee. */
export const rapportBloque = (parcours: Parcours | null, suivi: Pick<SuiviVisite, "paye">): boolean => parcours === "convenance" && !suivi.paye;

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
