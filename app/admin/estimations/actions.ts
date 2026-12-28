"use server";
import { ouvrirFormulaire } from "@/lib/security/formulaires-crypto";
import { dbFailure } from "@/lib/admin/action-result";

// Server action manuelle declenchee depuis
// /admin/estimations/[id] pour proposer un Avis de Valeur detaille au
// prospect. Pattern aligne sur app/admin/leads/actions.ts et
// app/admin/mandats/actions.ts (auth check, retour structure, no throw).

import { revalidatePath } from "next/cache";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdmin } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { isRowId } from "@/lib/validators/input";
import { mailAffinageEstimation } from "@/lib/email/estimation-emails";
import { sendMail } from "@/lib/email/smtp";
import { empreinteEmail } from "@/lib/conformite/chiffrement";
import { aRefuse } from "@/lib/crm/vendeurs";
import { chargerReglages } from "@/lib/estimation/avis-donnees";
import { envoyerUneFois, lireEnvoi } from "@/lib/estimation/envoi-unique";
import { tarifsDepuis } from "@/lib/estimation/tarifs-visite";

type RefinementResult =
  | { ok: true; sentAt: string }
  | { ok: false; reason: "unauthorized" }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "no_email" }
  | { ok: false; reason: "no_consent" }
  | { ok: false; reason: "opted_out" | "refusal_unreadable" }
  | { ok: false; reason: "tarifs" | MotifEnvoi }
  | { ok: false; reason: "already_sent"; sentAt: string };

type MotifEnvoi = "send_failed" | "unconfirmed" | "in_progress" | "sql74" | "not_noted";
const MOTIFS = new Map<string, MotifEnvoi>([["non_confirme", "unconfirmed"], ["interrompu", "unconfirmed"], ["envoi_en_cours", "in_progress"], ["sql74", "sql74"], ["parti_non_note", "not_noted"]]);

/**
 * Envoie un mail d'affinage au prospect d'une estimation et trace l'envoi
 * dans estimation_requests.refinement_sent_at pour eviter le spam.
 *
 * Garde-fous (retour structure, jamais de throw pour l'UI) :
 *  - non-authentifie -> unauthorized
 *  - estimation introuvable -> not_found
 *  - pas d'email -> no_email
 *  - consent != true -> no_consent
 *  - refinement_sent_at deja rempli -> already_sent + date
 *
 *  - tarifs illisibles et e-mail avec un prix -> tarifs
 *  - personne desinscrite ou en refus dans le CRM -> opted_out
 *  - refus impossible a verifier (panne, cle) -> refusal_unreadable
 *
 * Meme protection que l'avis, le rapport et les relances (envoyerUneFois,
 * SQL 74) : l'envoi est reserve AVANT l'e-mail. Un envoi non confirme se
 * tranche avec les deux boutons de la fiche (envoi-actions.ts).
 */
export async function sendRefinement(
  id: string,
): Promise<RefinementResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, reason: "unauthorized" };
  if (!isRowId(id)) return { ok: false, reason: "not_found" };
  const sb = supabaseService();

  const { data, error } = await sb
    .from("estimation_requests")
    .select("contact_email,consent,locale,refinement_sent_at,inputs")
    .eq("id", id)
    .single();

  if (error || !data) return { ok: false, reason: "not_found" };

  const row = ouvrirFormulaire("estimation_requests", data) as {
    contact_email: string | null;
    inputs: Record<string, unknown> | null;
    consent: boolean | null;
    locale: string | null;
    refinement_sent_at: string | null;
  };

  if (!row.contact_email) return { ok: false, reason: "no_email" };
  if (row.consent !== true) return { ok: false, reason: "no_consent" };
  if (row.refinement_sent_at) {
    return {
      ok: false,
      reason: "already_sent",
      sentAt: row.refinement_sent_at,
    };
  }

  // Tarifs illisibles et e-mail qui contient un prix : rien ne part, rien n'est note.
  const mail = mailAffinageEstimation({
    contactEmail: row.contact_email,
    locale: row.locale ?? undefined,
    inputs: row.inputs ?? undefined,
    tarifs: tarifsDepuis((await chargerReglages(sb)).reglages),
  });
  if (!mail) return { ok: false, reason: "tarifs" };

  // Refus donne apres la demande (lien de l'e-mail ou fiche du contact), relu juste avant l'envoi.
  const refuse = await aRefuse(sb, row.contact_email, empreinteEmail);
  if (refuse) return { ok: false, reason: refuse === "illisible" ? "refusal_unreadable" : "opted_out" };

  const envoi = await envoyerUneFois(sb, id, "affinage", () => sendMail(mail));
  const sentAt = new Date().toISOString();
  if (envoi.ok || envoi.erreur === "parti_non_note") {
    // estimation_envois fait foi ; la date de la demande sert a la liste et a la fiche.
    const { error: refus } = await sb.from("estimation_requests").update({ refinement_sent_at: sentAt }).eq("id", id).is("refinement_sent_at", null);
    if (refus) await dbFailure(refus, "estimations");
    await logSensitive({ actor: admin.user.email, action: "email", detail: "estimation_refinement", target: "estimation_requests", id });
  }
  revalidatePath(`/admin/estimations/${id}`);
  revalidatePath("/admin/estimations");
  if (envoi.ok) return { ok: true, sentAt };
  if (envoi.erreur === "deja_envoye") return { ok: false, reason: "already_sent", sentAt: (await lireEnvoi(sb, id, "affinage")).le ?? sentAt };
  return { ok: false, reason: MOTIFS.get(envoi.erreur) ?? "send_failed" };
}
