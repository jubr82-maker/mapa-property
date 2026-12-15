"use server";

import { scellerFormulaire } from "@/lib/security/formulaires-crypto";
import { revalidatePath } from "next/cache";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdmin } from "@/lib/admin/require-admin";
import { ActionFailure, dbFailure, runAction, sessionFailure, type ActionResult } from "@/lib/admin/action-result";
import type { DbError } from "@/lib/admin/db-error";
import { getTranslations } from "next-intl/server";
import { checkInput } from "@/lib/admin/input-guard";
import { ADMIN_LOCALE } from "@/lib/datetime";

// Messages d'erreur affiches a l'ecran (namespace "admin_arcova").
function actionT() {
  return getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_arcova" });
}

// Erreur Supabase : motif reel a l'ecran (lib/admin/action-result.ts).
async function saveError(scope: string, error: DbError): Promise<ActionFailure> {
  return dbFailure(error, scope);
}

// ============================================================================
// Suivi admin generique sur la table `arcova_waitlist`.
// Aligne exactement sur app/admin/leads/actions.ts. Si les colonnes de
// suivi manquent, l'erreur est journalisee et un message traduit s'affiche.
// ============================================================================

const TABLE = "arcova_waitlist";
const ROUTE = "/admin/arcova";

type HistoryEntry = {
  at: string;
  from?: string;
  to?: string;
  reason?: string | null;
  note?: string;
};

async function updateWorkflowStatusImpl(
  id: string,
  newStatus: string,
  reason?: string,
) {
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await actionT())("error_unauthorized"));
  const sb = supabaseService();

  const { data: current } = await sb
    .from(TABLE)
    .select("workflow_status, workflow_history")
    .eq("id", id)
    .maybeSingle();

  const history: HistoryEntry[] = Array.isArray(
    (current as { workflow_history?: unknown } | null)?.workflow_history,
  )
    ? ((current as { workflow_history: HistoryEntry[] }).workflow_history)
    : [];

  history.push({
    at: new Date().toISOString(),
    from:
      (current as { workflow_status?: string } | null)?.workflow_status ??
      "unknown",
    to: newStatus,
    reason: reason ?? null,
  });

  const { data: updated, error } = await sb
    .from(TABLE)
    .update(scellerFormulaire("arcova_waitlist", { workflow_status: newStatus, workflow_history: history }))
    .eq("id", id)
    .select("id");

  if (error) throw await saveError("update", error);
  if (!updated || updated.length === 0) throw new ActionFailure((await actionT())("error_not_found"));

  revalidatePath(ROUTE);
  revalidatePath(`${ROUTE}/${id}`);
}

async function addAdminNoteImpl(id: string, noteText: string) {
  const trimmed = noteText.trim();
  if (!trimmed) return;

  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await actionT())("error_unauthorized"));
  const sb = supabaseService();

  const { data: current } = await sb
    .from(TABLE)
    .select("workflow_history")
    .eq("id", id)
    .maybeSingle();

  const history: HistoryEntry[] = Array.isArray(
    (current as { workflow_history?: unknown } | null)?.workflow_history,
  )
    ? ((current as { workflow_history: HistoryEntry[] }).workflow_history)
    : [];

  history.push({ at: new Date().toISOString(), note: trimmed });

  const { data: updated, error } = await sb
    .from(TABLE)
    .update(scellerFormulaire("arcova_waitlist", { workflow_history: history, admin_notes: trimmed }))
    .eq("id", id)
    .select("id");

  if (error) throw await saveError("update", error);
  if (!updated || updated.length === 0) throw new ActionFailure((await actionT())("error_not_found"));

  revalidatePath(`${ROUTE}/${id}`);
}

async function setNextFollowUpImpl(id: string, date: string | null) {
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await actionT())("error_unauthorized"));
  const sb = supabaseService();
  const { data, error } = await sb
    .from(TABLE)
    .update({ next_follow_up: date })
    .eq("id", id)
    .select("id");
  if (error) throw await saveError("update", error);
  if (!data || data.length === 0) throw new ActionFailure((await actionT())("error_not_found"));
  revalidatePath(`${ROUTE}/${id}`);
  revalidatePath(ROUTE);
}

// Actions exportees : resultat { ok, error } avec le motif reel, jamais une
// exception (dont Next.js masque le texte en production).
export async function updateWorkflowStatus(id: string, newStatus: string, reason?: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id: id, status: newStatus ?? null, reason });
    await updateWorkflowStatusImpl(id, newStatus, reason);
  });
}

export async function addAdminNote(id: string, noteText: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id: id, note: noteText });
    await addAdminNoteImpl(id, noteText);
  });
}

export async function setNextFollowUp(id: string, date: string | null): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id: id, date });
    await setNextFollowUpImpl(id, date || null);
  });
}
