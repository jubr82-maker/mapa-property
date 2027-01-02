import { adminLuPlaces } from "@/lib/admin/property-location";
import { criteresDuMessage } from "@/lib/crm/recherche-acquereur";
import { VersContact } from "./VersContact";
import { AdminDateCell } from "@/components/admin/AdminDateCell";
import { ADMIN_LOCALE, lastModifiedAt } from "@/lib/datetime";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Retour } from "@/app/admin/_k/Retour";
import { supabaseService } from "@/lib/supabase-service";
import { openLead } from "@/lib/security/lead-crypto";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { WorkflowSelect } from "@/components/admin/WorkflowSelect";
import { AdminNotes } from "@/components/admin/AdminNotes";
import {
  WorkflowBadge,
  sourceLabel,
  workflowLabelKey,
  type WorkflowStatus,
} from "@/components/admin/WorkflowBadge";
import {
  updateWorkflowStatus,
  addAdminNote,
  setNextFollowUp,
} from "@/app/admin/liste-attente/actions";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { TexteSaisi } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

type HistoryEntry = {
  at: string;
  from?: string;
  to?: string;
  reason?: string | null;
  note?: string;
};

type WaitlistFull = {
  id: string;
  created_at: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  message: string | null;
  source: string | null;
  status: string | null;
  workflow_status?: string | null;
  admin_notes?: string | null;
  next_follow_up?: string | null;
  workflow_history?: HistoryEntry[] | null;
};

const FULL_SELECT =
  "id,created_at,first_name,last_name,email,message,source,status,workflow_status,admin_notes,next_follow_up,workflow_history";

const FALLBACK_SELECT =
  "id,created_at,first_name,last_name,email,message,source,status";

// Parse les tags [CHAMP] inseres dans `message` par /api/liste-attente
// (cf. app/admin/liste-attente/page.tsx, meme logique).
function extractTag(message: string | null, tag: string): string | null {
  if (!message) return null;
  const inline = message.match(
    new RegExp(`\\[${tag}\\][ \\t]+([^\\n]+)`, "i"),
  );
  if (inline) return inline[1].trim();
  const block = message.match(
    new RegExp(`\\[${tag}\\]\\s*\\n([\\s\\S]*?)(?=\\n\\[[A-Z_]+\\]|$)`, "i"),
  );
  if (block) return block[1].trim();
  return null;
}


export default async function AdminWaitlistDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user } = await requireAdminPage();
  const supabase = supabaseService();

  let migrationApplied = true;
  let item: WaitlistFull | null = null;

  const tryFull = await supabase
    .from("leads")
    .select(FULL_SELECT)
    .eq("id", id)
    .eq("type", "waitlist")
    .maybeSingle();

  if (tryFull.error) {
    migrationApplied = false;
    const fallback = await supabase
      .from("leads")
      .select(FALLBACK_SELECT)
      .eq("id", id)
      .eq("type", "waitlist")
      .maybeSingle();
    // IA48 : une panne de lecture n'est pas une inscription introuvable.
    if (fallback.error) return <><AidePage route="/admin/liste-attente/[id]" /><LectureImpossible parent="/admin/liste-attente" erreur={fallback.error} /></>;
    if (!fallback.data) notFound();
    item = openLead(fallback.data as WaitlistFull);
  } else {
    if (!tryFull.data) notFound();
    item = openLead(tryFull.data as WaitlistFull);
  }
  await logSensitive({ actor: user.email, action: "view", target: "waitlist", id });

  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_waitlist" });
  const tw = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_workflow" });
  const notProvided = tw("not_provided");
  // Ancienne colonne `status` : libelle de suivi si la valeur est connue.
  const legacyStatus = (v: string | null) => {
    if (!v) return null;
    const key = workflowLabelKey(v);
    return key === "status_unknown" ? v : tw(key);
  };

  const fullName =
    [item.first_name, item.last_name].filter(Boolean).join(" ") ||
    item.email;
  const ws = (item.workflow_status as WorkflowStatus | null) ?? "new";
  const history: HistoryEntry[] = Array.isArray(item.workflow_history)
    ? item.workflow_history
    : [];

  const budget = extractTag(item.message, "BUDGET");
  const budgetValidated = extractTag(item.message, "BUDGET_VALIDE");
  const search = extractTag(item.message, "RECHERCHE");

  return (
    <>
    <AidePage route="/admin/liste-attente/[id]" />
    <div className="space-y-8">
      <Retour parent="/admin/liste-attente" />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            {t("title")}
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
            {fullName}
          </h1>
          <div className="mt-1 font-mono text-[11px] tracking-[0.1em] text-[#3D4F63]/60">
            <AdminDateCell
              createdAt={item.created_at}
              updatedAt={lastModifiedAt(item)}
              variant="long"
            />
          </div>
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
              <Field label={tw("field_source")} value={sourceLabel(tw, item.source)} empty={notProvided} />
              <Field label={t("budget")} value={budget} empty={notProvided} />
              <Field label={t("budget_validated")} value={budgetValidated} empty={notProvided} />
              <Field label={tw("field_legacy_status")} value={legacyStatus(item.status)} empty={notProvided} />
            </dl>
          </div>

          {search && (
            <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
                {t("search")}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#1A1F2A]">
                <TexteSaisi texte={search} />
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
          {criteresDuMessage(item.message, adminLuPlaces()) ? <VersContact id={item.id} /> : null}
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
