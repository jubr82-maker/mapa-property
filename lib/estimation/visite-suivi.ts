// Suivi d'une visite d'estimation (27 dec. 2026, SQL 74) : facturation notee a
// la main par Julien, devis envoye, visite planifiee ou refusee, tarif accepte
// confirme, historique de la raison. Journaux dates, jamais modifies. Tout
// changement passe par changerDemande, donc par une seule fonction de la base.
// Serveur seulement, apres controle de la session admin.
// Regles : aucun rapport ecrit sans raison choisie ; celui d'une demande sans
// projet de vente ne part jamais avant le paiement. Base illisible ou SQL 74
// absent : considere non paye. L'envoi lui-meme : lib/estimation/envoi-unique.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { fonctionAbsente, type Envoi } from "@/lib/estimation/envoi-unique";
import { parcoursDe, type Parcours } from "@/lib/estimation/tarifs-visite";

export const EVENEMENTS_VISITE = ["facturee", "paye", "non_paye", "devis_envoye", "visite_planifiee", "visite_refusee", "visite_a_planifier", "tarif_confirme"] as const;
export type EvenementVisite = (typeof EVENEMENTS_VISITE)[number];
export type EtatVisite = "a_planifier" | "planifiee" | "refusee";
/** Demande sans projet de vente seulement ; une vente n'est jamais facturee. */
export type EtatFacturation = "a_facturer" | "facturee" | "payee";

export interface SuiviVisite {
  facturation: EtatFacturation;
  paye: boolean;
  /** Date du dernier changement de facturation ; null : jamais touche. */
  paiementLe: string | null;
  devisLe: string | null;
  /** Une visite demandee reste « a planifier » jusqu'au choix de Julien. */
  visite: EtatVisite;
  visiteLe: string | null;
  /** Julien a confirme le tarif accepte par le client (il differait du tarif en vigueur, ou n'avait pas pu etre verifie). */
  tarifConfirmeLe: string | null;
  /** false : SQL 74 pas encore lance, ou base illisible. */
  disponible: boolean;
}

/** Lignes de la plus recente a la plus ancienne. */
export function suiviDepuis(lignes: { evenement: string; le: string }[], disponible = true): SuiviVisite {
  const dernier = (...e: EvenementVisite[]) => lignes.find((l) => (e as string[]).includes(l.evenement));
  const facture = dernier("facturee", "paye", "non_paye");
  const visite = dernier("visite_planifiee", "visite_refusee", "visite_a_planifier");
  return {
    facturation: facture?.evenement === "paye" ? "payee" : facture?.evenement === "facturee" ? "facturee" : "a_facturer",
    paye: facture?.evenement === "paye",
    paiementLe: facture?.le ?? null,
    devisLe: dernier("devis_envoye")?.le ?? null,
    visite: visite?.evenement === "visite_planifiee" ? "planifiee" : visite?.evenement === "visite_refusee" ? "refusee" : "a_planifier",
    visiteLe: visite?.le ?? null,
    tarifConfirmeLe: dernier("tarif_confirme")?.le ?? null,
    disponible,
  };
}

/** Pourquoi le rapport ecrit est bloque : raison pas encore choisie, ou demande sans projet de vente non payee. null : libre. */
export const rapportBloque = (parcours: Parcours | null, suivi: Pick<SuiviVisite, "paye">): "raison" | "non_paye" | null =>
  !parcours ? "raison" : parcours === "convenance" && !suivi.paye ? "non_paye" : null;

/**
 * Pourquoi la raison ne peut pas devenir `nouvelle`. Rapport parti : raison
 * definitive. Rapport en cours d'envoi ou non confirme : il est peut-etre
 * parti, donc verrouillee aussi. Facture ou paiement note : jamais en Vente.
 * Sans SQL 74 : aucun changement, car l'historique ne serait pas garde.
 * Pour l'ecran seulement : la base refait ces controles (estimation_changer).
 */
export function raisonBloquee(nouvelle: unknown, rapport: Envoi, suivi: SuiviVisite): "sql74" | "raison_verrouillee" | "raison_envoi" | "raison_facturee" | null {
  if (!rapport.disponible || !suivi.disponible) return "sql74";
  if (rapport.etat === "envoye") return "raison_verrouillee";
  if (rapport.etat === "en_cours" || rapport.etat === "non_confirme") return "raison_envoi";
  return parcoursDe(nouvelle) === "vente" && suivi.facturation !== "a_facturer" ? "raison_facturee" : null;
}

export async function lireSuivi(sb: SupabaseClient, estimationId: string): Promise<SuiviVisite> {
  const { data, error } = await sb.from("estimation_visite_journal").select("evenement, le").eq("estimation_id", estimationId).order("id", { ascending: false }).limit(200);
  if (error && !sqlAbsent(error)) console.error("[estimation_visite_journal] lecture impossible", { code: error.code });
  return suiviDepuis((data ?? []) as { evenement: string; le: string }[], !error);
}

/**
 * Le seul chemin d'un choix de Julien sur une demande (SQL 74,
 * estimation_changer). La base verrouille la demande, compare `vu` (ce que
 * l'ecran montrait) a l'etat reel, puis ecrit le choix et sa ligne de journal
 * ensemble. null : c'est fait. Sinon la raison du refus, et rien n'a change :
 * « autre_onglet » (modifie ailleurs entre-temps), « journal » (erreur de la
 * base)...
 */
export async function changerDemande(sb: SupabaseClient, estimationId: string, quoi: "raison" | "facturation" | "visite" | "devis" | "tarif", vu: string, nouveau: string): Promise<string | null> {
  const { data, error } = await sb.rpc("estimation_changer", { p_id: estimationId, p_quoi: quoi, p_vu: vu, p_nouveau: nouveau });
  if (error) {
    console.error("[estimation_changer] refuse", { code: error.code });
    return fonctionAbsente(error) ? "sql74" : "journal";
  }
  return data === "ok" ? null : typeof data === "string" ? data : "enregistrement";
}

export interface ChangementRaison {
  /** null : la demande n'avait pas de raison. */
  ancienne: string | null;
  nouvelle: string;
  le: string;
}
/** Du plus recent au plus ancien ; illisible : liste vide. */
export async function lireRaisons(sb: SupabaseClient, estimationId: string): Promise<ChangementRaison[]> {
  const { data, error } = await sb.from("estimation_raisons_journal").select("ancienne, nouvelle, le").eq("estimation_id", estimationId).order("id", { ascending: false }).limit(50);
  if (error && !sqlAbsent(error)) console.error("[estimation_raisons_journal] lecture impossible", { code: error.code });
  return (data ?? []) as ChangementRaison[];
}
