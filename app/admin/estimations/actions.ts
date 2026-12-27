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
import { sendEstimationRefinementEmail } from "@/lib/email/estimation-emails";
import { chargerReglages } from "@/lib/estimation/avis-donnees";
import { tarifsDepuis } from "@/lib/estimation/tarifs-visite";

type RefinementResult =
  | { ok: true; sentAt: string }
  | { ok: false; reason: "unauthorized" }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "no_email" }
  | { ok: false; reason: "no_consent" }
  | { ok: false; reason: "already_sent"; sentAt: string }
  | { ok: false; reason: "db_error"; error: string };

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
 * No-op silencieux si le SMTP n'est pas configure (cf.
 * sendEstimationRefinementEmail). Le UPDATE refinement_sent_at est posee
 * APRES l'envoi best-effort, ce qui veut dire qu'en cas de stub local
 * (clef absente), on marque quand meme comme "envoye" pour eviter de
 * relancer en prod plus tard : comportement defendable cote dev local.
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

  await sendEstimationRefinementEmail({
    contactEmail: row.contact_email,
    locale: row.locale ?? undefined,
    inputs: row.inputs ?? undefined,
    tarifs: tarifsDepuis((await chargerReglages(sb)).reglages),
  });

  await logSensitive({ actor: admin.user.email, action: "email", detail: "estimation_refinement", target: "estimation_requests", id });
  const sentAt = new Date().toISOString();
  const { data: updated, error: updateError } = await sb
    .from("estimation_requests")
    .update({ refinement_sent_at: sentAt })
    .eq("id", id)
    .select("id");

  if (updateError) {
    return { ok: false, reason: "db_error", error: (await dbFailure(updateError, "estimations")).message };
  }
  if (!updated || updated.length === 0) {
    return { ok: false, reason: "not_found" };
  }

  revalidatePath(`/admin/estimations/${id}`);
  revalidatePath("/admin/estimations");
  return { ok: true, sentAt };
}
