import { ouvrirFormulaire } from "@/lib/security/formulaires-crypto";
import { notFound } from "next/navigation";
import { supabaseService } from "@/lib/supabase-service";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { WorkflowSelect } from "@/components/admin/WorkflowSelect";
import { AdminNotes } from "@/components/admin/AdminNotes";
import {
  WorkflowBadge,
  workflowLabelKey,
  type WorkflowStatus,
} from "@/components/admin/WorkflowBadge";
import {
  updateWorkflowStatus,
  addAdminNote,
  setNextFollowUp,
} from "@/app/admin/arcova/actions";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { TexteSaisi } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

export const dynamic = "force-dynamic";

type HistoryEntry = {
  at: string;
  from?: string;
  to?: string;
  reason?: string | null;
  note?: string;
};

type ArcovaFull = {
  id: string;
  created_at: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  company: string | null;
  role: string | null;
  message: string | null;
  status: string | null;
  notes: string | null;
  workflow_status?: string | null;
  admin_notes?: string | null;
  next_follow_up?: string | null;
  workflow_history?: HistoryEntry[] | null;
};

const FULL_SELECT =
  "id,created_at,email,first_name,last_name,phone,company,role,message,status,notes,workflow_status,admin_notes,next_follow_up,workflow_history";

const FALLBACK_SELECT =
  "id,created_at,email,first_name,last_name,phone,company,role,message,status,notes";


export default async function AdminArcovaDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user } = await requireAdminPage();
  const supabase = supabaseService();

  let migrationApplied = true;
  let item: ArcovaFull | null = null;

  const tryFull = await supabase
    .from("arcova_waitlist")
    .select(FULL_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (tryFull.error) {
    migrationApplied = false;
    const fallback = await supabase
      .from("arcova_waitlist")
      .select(FALLBACK_SELECT)
      .eq("id", id)
      .maybeSingle();
    // IA8 : une panne de lecture n'est pas une inscription introuvable.
    if (fallback.error) return <><AidePage route="/admin/arcova/[id]" /><LectureImpossible parent="/admin/arcova" erreur={fallback.error} /></>;
    if (!fallback.data) notFound();
    item = ouvrirFormulaire("arcova_waitlist", fallback.data as ArcovaFull);
  } else {
    if (!tryFull.data) notFound();
    item = ouvrirFormulaire("arcova_waitlist", tryFull.data as ArcovaFull);
  }
  await logSensitive({ actor: user.email, action: "view", target: "arcova_waitlist", id });

  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_arcova" });
  const tw = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_workflow" });
  const notProvided = tw("not_provided");
  // Ancienne colonne `status` : libelle de suivi si la valeur est connue.
  const legacyStatus = (v: string | null) => {
    if (!v) return null;
    const key = workflowLabelKey(v);
    return key === "status_unknown" ? v : tw(key);
  };

  const fullName =
    [item.first_name, item.last_name].filter(Boolean).join(" ") || item.email;
  const ws = (item.workflow_status as WorkflowStatus | null) ?? "new";
  const history: HistoryEntry[] = Array.isArray(item.workflow_history)
    ? item.workflow_history
    : [];

  return (
    <>
    <AidePage route="/admin/arcova/[id]" />
    <div className="space-y-8">
      <Retour parent="/admin/arcova" />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            {t("detail_eyebrow")}
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
            {fullName}
          </h1>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
            {t("registered_on", { date: formatDateTime(item.created_at) })}
          </p>
        </div>
        <WorkflowBadge status={ws} size="md" />
      </header>

      {!migrationApplied && (
        <AdminNotice kind="workflow_partial" />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
              {tw("section_contact")}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Field label={tw("field_email")} value={item.email} empty={notProvided} />
              <Field label={tw("field_phone")} value={item.phone} empty={notProvided} />
              <Field label={t("field_company")} value={item.company} empty={notProvided} />
              <Field label={t("field_role")} value={item.role} empty={notProvided} />
              <Field label={tw("field_legacy_status")} value={legacyStatus(item.status)} empty={notProvided} />
            </dl>
          </div>

          {item.message && (
            <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
                {tw("field_message")}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#1A1F2A]">
                <TexteSaisi texte={item.message} />
              </p>
            </div>
          )}

          {item.notes && (
            <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
                {tw("legacy_notes")}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#1A1F2A]">
                <TexteSaisi texte={item.notes} />
              </p>
            </div>
          )}

          {item.admin_notes && (
            <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
                {tw("last_note")}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#1A1F2A]">
                <TexteSaisi texte={item.admin_notes} />
              </p>
            </div>
          )}

        </div>

        <aside className="space-y-5">
          <WorkflowSelect
            leadId={item.id}
            initialStatus={ws}
            action={updateWorkflowStatus}
          />
          <AdminNotes
            leadId={item.id}
            history={history}
            initialFollowUp={item.next_follow_up ?? null}
            addNoteAction={addAdminNote}
            setFollowUpAction={setNextFollowUp}
          />
        </aside>
      </div>
    </div>
    </>
  );
}

function Field({
  label,
  value,
  empty,
}: {
  label: string;
  value: string | null | undefined;
  empty: string;
}) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm text-[#1A1F2A]">
        {value && value.trim() ? value : empty}
      </dd>
    </div>
  );
}
