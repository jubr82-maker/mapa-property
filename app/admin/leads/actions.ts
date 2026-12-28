"use server";

import { ouvrirFormulaire, saisieIllisible, scellerFormulaire } from "@/lib/security/formulaires-crypto";
import { insertScelle } from "@/lib/lead-insert";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdmin } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { ActionFailure, dbFailure, runAction, sessionFailure, type ActionResult } from "@/lib/admin/action-result";
import type { DbError } from "@/lib/admin/db-error";
import { getTranslations } from "next-intl/server";
import { checkInput } from "@/lib/admin/input-guard";
import { isRowId } from "@/lib/validators/input";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { LEAD_LOCKED, openLead } from "@/lib/security/lead-crypto";
import { safeError } from "@/lib/security/safe-log";

// Messages d'erreur affiches a l'ecran (namespace "admin_leads").
function actionT() {
  return getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_leads" });
}

// Erreur Supabase : motif reel a l'ecran (lib/admin/action-result.ts).
async function saveError(scope: string, error: DbError): Promise<ActionFailure> {
  return dbFailure(error, scope);
}

async function updateLeadNotesImpl(id: string, notes: string) {
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await actionT())("error_unauthorized"));
  const supabase = supabaseService();
  const { data, error } = await supabase
    .from("leads")
    .update(scellerFormulaire("leads", { notes }))
    .eq("id", id)
    .select("id");
  if (error) throw await saveError("update", error);
  if (!data || data.length === 0) throw new ActionFailure((await actionT())("error_not_found"));
  revalidatePath("/admin/leads");
}

// ---------- Suivi (statut, historique, notes, relance) ----------

type HistoryEntry = {
  at: string;
  from?: string;
  to?: string;
  reason?: string | null;
  note?: string;
};

/**
 * Met à jour le statut workflow d'un lead et trace le changement dans
 * `workflow_history`. Dégrade gracieusement si la migration n'est pas
 * appliquée : remonte l'erreur Supabase telle quelle pour que l'UI affiche
 * le message.
 */
async function updateWorkflowStatusImpl(
  leadId: string,
  newStatus: string,
  reason?: string,
) {
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await actionT())("error_unauthorized"));
  const sb = supabaseService();

  // Lecture défensive : si les colonnes n'existent pas, on récupère null
  const { data: lead } = await sb
    .from("leads")
    .select("workflow_status, workflow_history")
    .eq("id", leadId)
    .maybeSingle();

  const history: HistoryEntry[] = Array.isArray(
    (lead as { workflow_history?: unknown } | null)?.workflow_history,
  )
    ? ((lead as { workflow_history: HistoryEntry[] }).workflow_history)
    : [];

  history.push({
    at: new Date().toISOString(),
    from:
      (lead as { workflow_status?: string } | null)?.workflow_status ?? "unknown",
    to: newStatus,
    reason: reason ?? null,
  });

  const { data: updated, error } = await sb
    .from("leads")
    .update(scellerFormulaire("leads", { workflow_status: newStatus, workflow_history: history }))
    .eq("id", leadId)
    .select("id");

  if (error) throw await saveError("update", error);
  if (!updated || updated.length === 0) throw new ActionFailure((await actionT())("error_not_found"));

  revalidatePath("/admin/leads");
  revalidatePath(`/admin/leads/${leadId}`);
}

/**
 * Ajoute une note libre à `workflow_history` (entrée { at, note }).
 * Persiste également la dernière note dans `admin_notes` pour l'affichage
 * rapide dans la table.
 */
async function addAdminNoteImpl(leadId: string, noteText: string) {
  const trimmed = noteText.trim();
  if (!trimmed) return;

  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await actionT())("error_unauthorized"));
  const sb = supabaseService();

  const { data: lead } = await sb
    .from("leads")
    .select("workflow_history")
    .eq("id", leadId)
    .maybeSingle();

  const history: HistoryEntry[] = Array.isArray(
    (lead as { workflow_history?: unknown } | null)?.workflow_history,
  )
    ? ((lead as { workflow_history: HistoryEntry[] }).workflow_history)
    : [];

  history.push({ at: new Date().toISOString(), note: trimmed });

  const { data: updated, error } = await sb
    .from("leads")
    .update(scellerFormulaire("leads", { workflow_history: history, admin_notes: trimmed }))
    .eq("id", leadId)
    .select("id");

  if (error) throw await saveError("update", error);
  if (!updated || updated.length === 0) throw new ActionFailure((await actionT())("error_not_found"));

  revalidatePath(`/admin/leads/${leadId}`);
}

/**
 * Met à jour la date de prochain follow-up (format ISO date "YYYY-MM-DD").
 * Passer `null` pour effacer.
 */
async function setNextFollowUpImpl(leadId: string, date: string | null) {
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await actionT())("error_unauthorized"));
  const sb = supabaseService();
  const { data, error } = await sb
    .from("leads")
    .update({ next_follow_up: date })
    .eq("id", leadId)
    .select("id");
  if (error) throw await saveError("update", error);
  if (!data || data.length === 0) throw new ActionFailure((await actionT())("error_not_found"));
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath("/admin/leads");
}

// ---------- Suppression RGPD (droit a l'oubli) ----------

/**
 * Suppression définitive d'un lead (DELETE FROM leads WHERE id = ?).
 *
 * Effet de bord FK (mandats_lead_id_fkey ON DELETE SET NULL) : si ce lead
 * a déjà été converti en mandat, mandat.lead_id passe automatiquement à
 * NULL : le mandat survit comme document commercial autonome (correct
 * RGPD : on efface le prospect, pas la trace contractuelle).
 *
 * Confirmation utilisateur portée côté UI (DeleteLeadButton). Redirige
 * vers /admin/leads après succès.
 */
async function deleteLeadImpl(id: string) {
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await actionT())("error_unauthorized"));
  const sb = supabaseService();
  const { data, error } = await sb.from("leads").delete().eq("id", id).select("id");
  if (error) throw await saveError("update", error);
  if (!data || data.length === 0) throw new ActionFailure((await actionT())("error_not_found"));
  await logSensitive({ actor: admin.user.email, action: "delete", target: "leads", id });
  revalidatePath("/admin/leads");
  redirect("/admin/leads");
}

// ---------- Conversion lead vers mandat ----------

type ConvertResult =
  | { ok: true; mandatId: string; alreadyExisted: boolean }
  | { ok: false; error: string };

const TYPE_MANDAT_MAP: Record<string, string> = {
  mandate_exclusive: "exclusif",
  mandate_semi: "semi-exclusif",
  mandate_simple: "simple",
  mandate_autonomous: "autonome",
};

/**
 * Convertit un lead en mandat (table `mandats`).
 *
 * Anti-doublon : si un mandat existe déjà avec ce `lead_id`, on retourne
 * `alreadyExisted: true` et l'id du mandat existant, sans INSERT.
 *
 * Déductions :
 *  - type_transaction : 'recherche' si type=search_mandate ou subject contient
 *    "recherche" ; 'location' si subject contient "location"/"mise_en_location" ;
 *    'vente' sinon.
 *  - type_mandat : mapping strict depuis lead.type (mandate_exclusive→exclusif,
 *    etc.). null si non déductible (search_mandate, general_contact, etc.),
 *    à compléter à la main dans la fiche mandat.
 */
export async function convertLeadToMandat(
  leadId: string,
): Promise<ConvertResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, error: "unauthorized" };
  if (!isRowId(leadId)) return { ok: false, error: "lead_not_found" };
  // mandats passe par la session de l'administrateur (règles d'accès de la
  // base), leads par service_role (cf. plus haut). Le mandat est écrit
  // chiffré, comme le lead (insertScelle).
  const sb = admin.supabase;

  // 1. Charger le lead.
  const { data: lead, error: leadError } = await supabaseService()
    .from("leads")
    .select(
      "id,first_name,last_name,email,phone,country,city,type,subject,message",
    )
    .eq("id", leadId)
    .maybeSingle();

  if (leadError) {
    console.error("[admin/leads] convertLeadToMandat", safeError(leadError));
    return { ok: false, error: (await dbFailure(leadError, "leads")).message };
  }
  if (!lead) return { ok: false, error: "lead_not_found" };

  type LeadRow = {
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string;
    phone: string | null;
    country: string | null;
    city: string | null;
    type: string | null;
    subject: string | null;
    message: string | null;
  };
  const l = openLead(lead as LeadRow);
  // Un seul champ illisible (cle absente ou differente) : rien n'est recopie.
  if (saisieIllisible(l.first_name, l.last_name, l.email, l.phone, l.message)) return { ok: false, error: LEAD_LOCKED };

  // 2. Anti-doublon : un mandat existe-t-il déjà pour ce lead_id ?
  const { data: existing, error: existingError } = await sb
    .from("mandats")
    .select("id")
    .eq("lead_id", leadId)
    .maybeSingle();

  if (existingError) {
    console.error("[admin/leads] convertLeadToMandat", safeError(existingError));
    return { ok: false, error: (await dbFailure(existingError, "leads")).message };
  }
  if (existing) {
    return {
      ok: true,
      mandatId: (existing as { id: string }).id,
      alreadyExisted: true,
    };
  }

  // 3. Déduction type_transaction depuis le lead.
  const leadType = (l.type ?? "").toLowerCase();
  const leadSubject = (l.subject ?? "").toLowerCase();
  const isSearch =
    leadType === "search_mandate" || leadSubject.includes("recherche");
  const isRental =
    leadSubject.includes("mise_en_location") ||
    leadSubject.includes("location");
  const type_transaction: "vente" | "recherche" | "location" = isSearch
    ? "recherche"
    : isRental
      ? "location"
      : "vente";

  // 4. Déduction type_mandat depuis lead.type (mapping strict).
  const type_mandat = TYPE_MANDAT_MAP[l.type ?? ""] ?? null;

  // 5. Construire client_name (priorité : first+last > email).
  const composedName = [l.first_name, l.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  const client_name = composedName || l.email;

  // 6. INSERT dans mandats.
  const payload = {
    lead_id: leadId,
    client_name,
    client_email: l.email,
    client_phone: l.phone,
    client_country: l.country,
    client_city: l.city,
    bien_adresse: l.city,
    notes: l.message,
    type_transaction,
    type_mandat,
    status: "actif",
    workflow_status: "new",
  };

  const { data: inserted, error: insertError } = await insertScelle(sb, "mandats", payload, "id");

  if (insertError) {
    console.error("[admin/leads] convertLeadToMandat", safeError(insertError));
    return { ok: false, error: (await dbFailure(insertError, "leads")).message };
  }

  revalidatePath("/admin/leads");
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath("/admin/mandats");

  return {
    ok: true,
    mandatId: (inserted as { id: string }).id,
    alreadyExisted: false,
  };
}

// ---------- Export RGPD : droit d'acces et portabilite ----------

/**
 * Exporte toutes les donnees d'un lead + le mandat associe eventuel
 * (via mandats.lead_id) au format JSON. Cote client, l'appelant transforme
 * en Blob et declenche le telechargement (cf. lib/admin/download.ts).
 *
 * Retour structure ({ok,data,filename} ou {ok,error}), jamais de throw
 * cote UI. Le bouton est non destructif : pas de write DB.
 */
export async function exportLead(
  id: string,
): Promise<
  | { ok: true; data: object; filename: string }
  | { ok: false; error: string }
> {
  try {
    const admin = await requireAdmin();
    if (!admin.ok) return { ok: false, error: "unauthorized" };
    if (!isRowId(id)) return { ok: false, error: "not_found" };
    const sb = admin.supabase;

    const { data: lead, error: leadError } = await supabaseService()
      .from("leads")
      .select("*")
      .eq("id", id)
      .single();
    if (leadError || !lead) return { ok: false, error: "not_found" };

    // Mandat associe eventuel (0 ou 1, anti-doublon dans convertLeadToMandat).
    const { data: mandats, error: mandatsError } = await sb
      .from("mandats")
      .select("*")
      .eq("lead_id", id);
    if (mandatsError) return { ok: false, error: (await dbFailure(mandatsError, "leads")).message };
    const mandat_associe =
      Array.isArray(mandats) && mandats.length > 0 ? ouvrirFormulaire("mandats", mandats[0] as object) : null;

    const exported_at = new Date().toISOString();
    const data = {
      export_type: "lead",
      exported_at,
      source: "MAPA Property - export RGPD",
      lead: openLead(lead as object),
      mandat_associe,
    };

    const datePart = exported_at.slice(0, 10);
    const filename = `mapa-lead-${id.slice(0, 8)}-${datePart}.json`;
    await logSensitive({ actor: admin.user.email, action: "export", detail: "file_json", target: "leads", id });
    return { ok: true, data, filename };
  } catch (e) {
    console.error("[exportLead]", safeError(e));
    return { ok: false, error: (await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_notices" }))("err_unexpected", { detail: (e as Error)?.message ?? String(e) }) };
  }
}

// Actions exportees : resultat { ok, error } avec le motif reel, jamais une
// exception (dont Next.js masque le texte en production).
export async function updateLeadNotes(id: string, notes: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id, note: notes });
    await updateLeadNotesImpl(id, notes);
  });
}

export async function updateWorkflowStatus(leadId: string, newStatus: string, reason?: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id: leadId, status: newStatus ?? null, reason });
    await updateWorkflowStatusImpl(leadId, newStatus, reason);
  });
}

export async function addAdminNote(leadId: string, noteText: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id: leadId, note: noteText });
    await addAdminNoteImpl(leadId, noteText);
  });
}

export async function setNextFollowUp(leadId: string, date: string | null): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id: leadId, date });
    await setNextFollowUpImpl(leadId, date || null);
  });
}

export async function deleteLead(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id });
    await deleteLeadImpl(id);
  });
}
