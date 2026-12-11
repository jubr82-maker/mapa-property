// Documents exacts (11 dec. 2026) : echeance de l'acte notarie (ou de
// l'entree dans les lieux) dans l'Espace conformite et le tableau de bord.
// Alerte 15 jours avant l'acte (ou sa date limite) si un client de
// l'affaire n'est pas « Client valide » (crm_contacts.valide_le).
// Lecture : client de la page, apres sa garde admin (jamais cree ici).
// Aucune donnee personnelle : references A-... et C-... seulement.
import { luxembourgIsoDate } from "@/lib/datetime";
import type { SupabaseClient } from "@supabase/supabase-js";

export const JOURS_ALERTE_ACTE = 15;

export type ActeAVenir = {
  affaire: string;
  date: string;
  precision: "le" | "au_plus_tard" | null;
  location: boolean;
  /** References des clients (hors mandataire) qui ne sont pas « Client valide ». */
  nonValides: string[];
};

/** Jour de Luxembourg (AAAA-MM-JJ). */
const jourLux = (d: Date) => luxembourgIsoDate(d);

const plusJours = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export type EcheanceActes = { etat: "todo" | "warn" | "ok" | "na"; statut: "alerte" | "prochain" | "aucun"; n: number; date: string | null; affaire: string | null };

/**
 * Actes a venir (date du jour comprise). Alerte (« todo ») : un acte dans
 * 15 jours ou moins avec un client non valide ; sinon le prochain acte.
 */
export function echeanceActes(actes: ActeAVenir[], maintenant = new Date()): EcheanceActes {
  const aujourdhui = jourLux(maintenant);
  const limite = plusJours(aujourdhui, JOURS_ALERTE_ACTE);
  const avenir = actes.filter((a) => a.date >= aujourdhui).sort((a, b) => a.date.localeCompare(b.date));
  const alertes = alertesActes(actes, maintenant);
  if (alertes.length) return { etat: "todo", statut: "alerte", n: alertes.length, date: alertes[0].date, affaire: alertes[0].affaire };
  if (!avenir.length) return { etat: "na", statut: "aucun", n: 0, date: null, affaire: null };
  return { etat: avenir[0].date <= limite ? "warn" : "ok", statut: "prochain", n: avenir.length, date: avenir[0].date, affaire: avenir[0].affaire };
}

/** Actes dans 15 jours ou moins (aujourd'hui compris) avec au moins un client non valide. */
export function alertesActes(actes: ActeAVenir[], maintenant = new Date()): ActeAVenir[] {
  const aujourdhui = jourLux(maintenant);
  const limite = plusJours(aujourdhui, JOURS_ALERTE_ACTE);
  return actes.filter((a) => a.date >= aujourdhui && a.date <= limite && a.nonValides.length > 0).sort((a, b) => a.date.localeCompare(b.date));
}

type Ligne = Record<string, unknown>;
const un = <T>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

/**
 * Affaires en cours avec une date d'acte (SQL 55). SQL absent ou lecture
 * impossible : null (aucune alerte inventee).
 */
export async function lireActesAVenir(svc: SupabaseClient, maintenant = new Date()): Promise<ActeAVenir[] | null> {
  const { data, error } = await svc
    .from("crm_affaires")
    .select("reference,type_affaire,statut,date_acte_prevue,acte_precision,crm_parties(role,contact:crm_contacts!crm_parties_contact_id_fkey(reference,valide_le))")
    .not("date_acte_prevue", "is", null)
    .gte("date_acte_prevue", jourLux(maintenant))
    .in("statut", ["en_cours", "compromis_signe", "bail_signe"])
    .limit(500);
  if (error || !data) return null;
  return (data as Ligne[]).map((a) => {
    const parties = (Array.isArray(a.crm_parties) ? a.crm_parties : []) as Ligne[];
    const nonValides = parties
      .filter((p) => p.role !== "mandataire")
      .map((p) => un(p.contact as Ligne | Ligne[] | null))
      .filter((c): c is Ligne => !!c && !c.valide_le)
      .map((c) => String(c.reference));
    return {
      affaire: String(a.reference),
      date: String(a.date_acte_prevue).slice(0, 10),
      precision: a.acte_precision === "le" || a.acte_precision === "au_plus_tard" ? a.acte_precision : null,
      location: a.type_affaire !== "vente",
      nonValides: [...new Set(nonValides)],
    };
  });
}
