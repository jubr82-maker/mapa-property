import { ouvrirFormulaire } from "@/lib/security/formulaires-crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { REQUEST_STATUSES } from "@/lib/admin/offmarket";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { safeError } from "@/lib/security/safe-log";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { WorkflowSelect } from "@/components/admin/WorkflowSelect";
import { AdminNotes } from "@/components/admin/AdminNotes";
import {
  WorkflowBadge,
  type WorkflowStatus,
} from "@/components/admin/WorkflowBadge";
import {
  updateRequestWorkflowStatus,
  addRequestAdminNote,
  setRequestNextFollowUp,
} from "@/app/admin/offmarket/actions";
import { PdfExportButton } from "@/components/admin/PdfExportButton";
import { formatPrice, formatSurface } from "@/lib/format/numbers";
import { AidePage } from "@/components/admin/aide/AidePage";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { NomPropre, TexteEntier, TexteSaisi } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

export const dynamic = "force-dynamic";

type HistoryEntry = {
  at: string;
  from?: string;
  to?: string;
  reason?: string | null;
  note?: string;
};

type RequestFull = {
  id: string;
  created_at: string;
  property_id: string;
  prenom: string | null;
  nom: string | null;
  email: string | null;
  telephone: string | null;
  pays_recherche: string | null;
  ville_quartier: string | null;
  budget_max_eur: number | null;
  surface_souhaitee_m2: number | null;
  criteres_precis: string | null;
  status: string | null;
  notes_admin: string | null;
  nda_url: string | null;
  workflow_status?: string | null;
  admin_notes?: string | null;
  next_follow_up?: string | null;
  workflow_history?: HistoryEntry[] | null;
  properties_offmarket?: {
    id: string;
    reference: string;
    title: string | null;
    city_label: string | null;
  } | null;
};

const FULL_SELECT =
  "id,created_at,property_id,prenom,nom,email,telephone,pays_recherche,ville_quartier,budget_max_eur,surface_souhaitee_m2,criteres_precis,status,notes_admin,nda_url,workflow_status,admin_notes,next_follow_up,workflow_history,properties_offmarket(id,reference,title,city_label)";
const FALLBACK_SELECT =
  "id,created_at,property_id,prenom,nom,email,telephone,pays_recherche,ville_quartier,budget_max_eur,surface_souhaitee_m2,criteres_precis,status,notes_admin,nda_url,properties_offmarket(id,reference,title,city_label)";

export default async function AdminOffmarketRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user } = await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_offmarket" });
  const supabase = supabaseService();

  let migrationApplied = true;

  const tryFull = await supabase
    .from("offmarket_requests")
    .select(FULL_SELECT)
    .eq("id", id)
    .maybeSingle();

  let lu: { data: unknown; error: { code?: string } | null } = tryFull;
  // Lecture reduite seulement si les colonnes de suivi manquent (IA48).
  if (sqlAbsent(tryFull.error)) {
    migrationApplied = false;
    lu = await supabase
      .from("offmarket_requests")
      .select(FALLBACK_SELECT)
      .eq("id", id)
      .maybeSingle();
  }
  if (lu.error && lu.error.code !== "22P02") {
    console.error("[admin/offmarket] demande illisible", safeError(lu.error));
    return (
      <>
        <AidePage route="/admin/offmarket/requests/[id]" />
        <LectureImpossible parent="/admin/offmarket/requests" erreur={lu.error} />
      </>
    );
  }
  if (!lu.data) notFound();
  const item = ouvrirFormulaire("offmarket_requests", lu.data as RequestFull);
  await logSensitive({ actor: user.email, action: "view", target: "offmarket_requests", id });

  const fullName =
    [item.prenom, item.nom].filter(Boolean).join(" ") || item.email || t("requests.anonymous");
  const empty = t("notProvided");
  const ws = (item.workflow_status as WorkflowStatus | null) ?? "new";
  const history: HistoryEntry[] = Array.isArray(item.workflow_history)
    ? item.workflow_history
    : [];
  const property = item.properties_offmarket;

  return (
    <>
    <AidePage route="/admin/offmarket/requests/[id]" />
    <div className="space-y-8">
      <Retour parent="/admin/offmarket/requests" />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            <TexteEntier texte={t("detail.eyebrow")} />
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
            {fullName}
          </h1>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
            {t("detail.receivedOn", { date: formatDateTime(item.created_at) })}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <PdfExportButton href={`/api/admin/exports/offmarket-requests/${item.id}`} />
          <StatutExplique statut={`suivi.${ws}`}><WorkflowBadge status={ws} size="md" /></StatutExplique>
        </div>
      </header>

      {!migrationApplied && (
        <AdminNotice kind="workflow_partial" />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          {property && (
            <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
                {t("detail.property")}
              </p>
              <p className="mt-2 text-sm font-medium text-[#1A1F2A]">
                {property.reference} · {property.title ?? t("untitled")}
              </p>
              {property.city_label && (
                <p className="text-xs text-[#3D4F63]/70">
                  <NomPropre texte={property.city_label} />
                </p>
              )}
              <Link
                href={`/admin/offmarket/${property.id}/requests`}
                className="mt-2 inline-block font-mono text-[10px] uppercase tracking-[0.2em] text-[#e0af6e] hover:underline"
              >
                {t("detail.allRequests")} →
              </Link>
            </div>
          )}

          <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
              {t("detail.applicant")}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Field label={t("detail.email")} value={item.email} empty={empty} />
              <Field label={t("detail.phone")} value={item.telephone} empty={empty} />
              <Field label={t("requestRow.country")} value={item.pays_recherche} empty={empty} />
              <Field label={t("requestRow.city")} value={item.ville_quartier} empty={empty} />
              <Field
                label={t("requestRow.budget")}
                empty={empty}
                value={
                  item.budget_max_eur
                    ? formatPrice(item.budget_max_eur, "fr")
                    : null
                }
              />
              <Field
                label={t("requestRow.surface")}
                empty={empty}
                value={
                  item.surface_souhaitee_m2
                    ? formatSurface(item.surface_souhaitee_m2, "fr")
                    : null
                }
              />
              <Field
                label={t("detail.dossierStatus")}
                empty={empty}
                value={
                  item.status
                    ? (REQUEST_STATUSES as readonly string[]).includes(item.status)
                      ? t(`requestStatus.${item.status}`)
                      : t("requestStatus.unknown")
                    : null
                }
              />
            </dl>
            {item.status ? <StatutExplique statut={`offmarket_dossier.${item.status}`} /> : null}
          </div>

          {item.criteres_precis && (
            <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
                {t("requestRow.criteria")}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#1A1F2A]">
                <TexteSaisi texte={item.criteres_precis} />
              </p>
            </div>
          )}

          {item.notes_admin && (
            <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
                {t("detail.dossierNotes")}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#1A1F2A]">
                <TexteSaisi texte={item.notes_admin} />
              </p>
            </div>
          )}

          {item.admin_notes && (
            <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
                <TexteEntier texte={t("detail.lastNote")} />
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#1A1F2A]">
                <TexteSaisi texte={item.admin_notes} />
              </p>
            </div>
          )}

          {item.nda_url && (
            <div className="rounded-xl border border-[#3D4F63]/15 bg-white p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
                {t("detail.nda")}
              </p>
              <a
                href={item.nda_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block font-mono text-sm text-[#e0af6e] hover:underline"
              >
                {t("detail.openNda")}
              </a>
            </div>
          )}
        </div>

        <aside className="space-y-5">
          <WorkflowSelect
            leadId={item.id}
            initialStatus={ws}
            action={updateRequestWorkflowStatus}
          />
          <AdminNotes
            leadId={item.id}
            history={history}
            initialFollowUp={item.next_follow_up ?? null}
            addNoteAction={addRequestAdminNote}
            setFollowUpAction={setRequestNextFollowUp}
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
