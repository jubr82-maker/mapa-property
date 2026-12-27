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
import { chargerReglages } from "@/lib/estimation/avis-donnees";
import { envoyerUneFois } from "@/lib/estimation/envoi-unique";
import { tarifsDepuis } from "@/lib/estimation/tarifs-visite";

type RefinementResult =
  | { ok: true; sentAt: string }
  | { ok: false; reason: "unauthorized" }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "no_email" }
  | { ok: false; reason: "no_consent" }
  | { ok: false; reason: "tarifs" | "send_failed" | "unconfirmed" }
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
 *  - tarifs illisibles et e-mail avec un prix -> tarifs
 *
 * Meme protection que l'avis et les relances (envoyerUneFois) : la date
 * refinement_sent_at est posee AVANT l'e-mail et rendue seulement si le
 * serveur d'e-mail a refuse a coup sur (27 dec. 2026).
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

  // La date est posee AVANT l'e-mail, par un seul clic gagnant : jamais deux envois.
  const sentAt = new Date().toISOString();
  let updateError: { code?: string; message: string } | null = null;
  const issue = await envoyerUneFois({
    reserver: async () => {
      const { data: pris, error: refus } = await sb.from("estimation_requests").update({ refinement_sent_at: sentAt }).eq("id", id).is("refinement_sent_at", null).select("id");
      updateError = refus;
      return refus ? "echec" : pris.length === 1 ? "ok" : "deja";
    },
    envoyer: () => sendMail(mail),
    liberer: () => sb.from("estimation_requests").update({ refinement_sent_at: null }).eq("id", id).eq("refinement_sent_at", sentAt),
  });
  if (updateError) return { ok: false, reason: "db_error", error: (await dbFailure(updateError, "estimations")).message };
  revalidatePath(`/admin/estimations/${id}`);
  revalidatePath("/admin/estimations");
  if (issue === "deja") return { ok: false, reason: "already_sent", sentAt };
  if (issue === "echec") return { ok: false, reason: "send_failed" };
  await logSensitive({ actor: admin.user.email, action: "email", detail: "estimation_refinement", target: "estimation_requests", id });
  return issue === "ok" ? { ok: true, sentAt } : { ok: false, reason: "unconfirmed" };
}
