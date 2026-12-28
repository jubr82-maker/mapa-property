// Suivi des demandes et des mandats (audit du 28 dec. 2026, IA81) : ajoute une
// ligne a l'historique, sans jamais en perdre une. Avant, chaque module lisait
// l'historique sans regarder l'erreur : une lecture en panne passait pour un
// historique vide, et l'enregistrement le remplacait par la seule derniere ligne.
//
// Regles :
//   - lecture en panne, fiche absente ou historique dans un format inconnu :
//     rien n'est ecrit, l'echec est rendu a l'ecran ;
//   - l'ecriture ne passe que si l'historique n'a pas grandi depuis la lecture ;
//     sinon il est relu, et la ligne ajoutee a la suite des nouvelles.
//
// L'historique lu n'est pas dechiffre : ses anciennes lignes sont deja
// scellees, et une cle absente ne peut donc pas les abimer.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { ActionFailure, dbFailure } from "@/lib/admin/action-result";
import { scellerFormulaire } from "@/lib/security/formulaires-crypto";

export type TableSuivi = "leads" | "mandats" | "offmarket_requests" | "arcova_waitlist";
export type AjoutSuivi = { statut: string; raison?: string } | { note: string };

const ESSAIS = 3;

/** Rend la ligne lue (colonnes `colonnes` comprises) ; leve ActionFailure si rien n'a ete ecrit. */
export async function ajouterAuSuivi(
  sb: SupabaseClient,
  table: TableSuivi,
  id: string,
  ajout: AjoutSuivi,
  { type, colonnes = [] }: { type?: string; colonnes?: string[] } = {},
): Promise<Record<string, unknown>> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_protection" });
  for (let essai = 0; essai < ESSAIS; essai++) {
    let lecture = sb.from(table).select(["workflow_status", "workflow_history", ...colonnes].join(", ")).eq("id", id);
    if (type) lecture = lecture.eq("type", type);
    const { data, error } = await lecture.maybeSingle();
    if (error) throw await dbFailure(error, `${table}:lecture du suivi`);
    if (!data) throw new ActionFailure(t("followup_not_found"));
    const lue = data as unknown as Record<string, unknown>;
    const ancien = lue.workflow_history ?? [];
    if (!Array.isArray(ancien)) throw new ActionFailure(t("followup_unreadable"));

    const at = new Date().toISOString();
    const valeurs =
      "note" in ajout
        ? { workflow_history: [...ancien, { at, note: ajout.note }], admin_notes: ajout.note }
        : { workflow_history: [...ancien, { at, from: lue.workflow_status ?? "unknown", to: ajout.statut, reason: ajout.raison ?? null }], workflow_status: ajout.statut };
    // Aucune ligne a la place ou la notre s'ajoute : personne n'a ecrit entre-temps.
    let ecriture = sb.from(table).update(scellerFormulaire(table, valeurs)).eq("id", id).is(`workflow_history->>${ancien.length}`, null);
    if (type) ecriture = ecriture.eq("type", type);
    const { data: ecrites, error: echec } = await ecriture.select("id");
    if (echec) throw await dbFailure(echec, `${table}:suivi`);
    if (ecrites?.length) return lue;
  }
  throw new ActionFailure(t("followup_busy"));
}
