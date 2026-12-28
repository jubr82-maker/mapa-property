import Link from "next/link";
import { DateSortToggle, parseDateSort } from "@/components/admin/DateSortToggle";
import { AdminMobileFilterPanel } from "@/components/admin/AdminFilterPanel";
import { LIGNES_AFFICHEES, ListeCoupee } from "@/components/admin/ListeCoupee";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { toutesPages } from "@/lib/crm/pages";
import { supabaseService } from "@/lib/supabase-service";
import { openLeads } from "@/lib/security/lead-crypto";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import {
  WORKFLOW_STATUSES,
  WorkflowBadge,
  type WorkflowStatus,
} from "@/components/admin/WorkflowBadge";
import { ExcelExportButton } from "@/components/admin/ExcelExportButton";
import { WaitlistTable } from "@/components/admin/WaitlistTable";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { markWaitlistSeen } from "@/lib/admin/seen-marks";
import { PendingCountsRefresh } from "@/components/admin/PendingCountsRefresh";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

type SearchParams = { tab?: string; q?: string };

type WaitlistRow = {
  id: string;
  created_at: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  message: string | null;
  source: string | null;
  status: string | null;
  workflow_status?: string | null;
  next_follow_up?: string | null;
};

// Onglets de suivi ; libelles : cles "tab_*" du namespace "admin_workflow".
const TABS: { key: string }[] = [
  { key: "new" },
  { key: "in_progress" },
  { key: "on_hold" },
  { key: "validated" },
  { key: "rejected" },
  { key: "completed" },
  { key: "all" },
];

export default async function AdminWaitlistPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const sort = parseDateSort((sp as { sort?: string }).sort);
  const tab = sp.tab && TABS.some((t) => t.key === sp.tab) ? sp.tab : "all";
  const { user } = await requireAdminPage();
  // Lecture leads via service_role : cf. app/admin/leads/page.tsx.
  const supabase = supabaseService();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_waitlist" });
  const tw = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_workflow" });

  let migrationApplied = true;
  // Aucune lecture n'a abouti : la liste vide n'est pas une vraie liste vide.
  let illisible = false;
  let rows: WaitlistRow[] = [];

  // Toutes les pages (IA47) : les totaux et la recherche portent sur tout.
  const lire = (colonnes: string) =>
    toutesPages((de, a) =>
      supabase
        .from("leads")
        .select(colonnes)
        .eq("type", "waitlist")
        .order("created_at", { ascending: sort === "asc" })
        .order("id")
        .range(de, a),
    );
  const base = "id,created_at,first_name,last_name,email,message,source,status";
  let lecture = await lire(`${base},workflow_status,next_follow_up`);
  if (sqlAbsent(lecture.error)) {
    // Colonnes de suivi absentes : repli. Une panne n'est pas un SQL manquant.
    migrationApplied = false;
    lecture = await lire(base);
  }
  illisible = Boolean(lecture.error);
  rows = openLeads(lecture.data as WaitlistRow[]);

  const counts: Record<string, number> = { all: rows.length };
  for (const s of WORKFLOW_STATUSES) counts[s] = 0;
  for (const r of rows) {
    const ws = (r.workflow_status as WorkflowStatus | null) ?? "new";
    if (counts[ws] !== undefined) counts[ws]++;
  }

  let filtered = rows;
  if (migrationApplied && tab !== "all") {
    filtered = filtered.filter((r) => (r.workflow_status ?? "new") === tab);
  }
  if (sp.q) {
    const needle = sp.q.toLowerCase();
    filtered = filtered.filter((r) => {
      const hay =
        `${r.email} ${r.first_name ?? ""} ${r.last_name ?? ""}`.toLowerCase();
      return hay.includes(needle);
    });
  }
  await logSensitive({ actor: user.email, action: "list", target: "waitlist", count: filtered.length });
  // Etape 1D : inscriptions affichees ici (et seulement elles) marquees vues,
  // comme un message lu. Avant le SQL 48 : rien, aucun message.
  const shown = filtered.slice(0, LIGNES_AFFICHEES);
  const markedSeen = await markWaitlistSeen(supabase, shown.map((r) => r.id));

  // Statuts presents dans la liste affichee : chacun est explique une fois.
  const suivis = WORKFLOW_STATUSES.filter((s) => filtered.some((r) => (r.workflow_status ?? "new") === s));

  const buildTabHref = (key: string) => {
    const params = new URLSearchParams();
    params.set("tab", key);
    if (sp.q) params.set("q", sp.q);
    return `/admin/liste-attente?${params.toString()}`;
  };

  return (
    <>
    <AidePage route="/admin/liste-attente" />
    <div className="space-y-8">
      {markedSeen > 0 && <PendingCountsRefresh />}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            <TexteEntier texte={tw("console_eyebrow")} />
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-[#3D4F63]/70">
            <TexteEntier texte={t("count", { shown: filtered.length, total: rows.length })} />
          </p>
        </div>
        <ExcelExportButton
          exportPath="/api/admin/exports/liste-attente"
          params={{ tab, q: sp.q }}
        />
      </header>

      {!migrationApplied && (
        <AdminNotice kind="workflow_list" />
      )}

      <nav className="flex flex-wrap items-center gap-2" data-admin-chips>
        {TABS.map((tt) => {
          const active = tab === tt.key;
          const count = counts[tt.key] ?? 0;
          const disabled = !migrationApplied && tt.key !== "all";
          return (
            <Link
              key={tt.key}
              href={disabled ? "#" : buildTabHref(tt.key)}
              aria-disabled={disabled}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.18em] transition-colors ${
                active
                  ? "bg-[#3D4F63] text-[#F5EFE1]"
                  : disabled
                    ? "cursor-not-allowed border border-[#3D4F63]/10 text-[#3D4F63]/40"
                    : "border border-[#3D4F63]/20 text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
              }`}
            >
              <span>{tw(`tab_${tt.key}`)}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] ${
                  active
                    ? "bg-[#F5EFE1]/20 text-[#F5EFE1]"
                    : "bg-[#3D4F63]/10 text-[#3D4F63]/70"
                }`}
              >
                {count}
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Telephone : tri dans le panneau "Filtres et tri". */}
      <AdminMobileFilterPanel>
        <DateSortToggle basePath="/admin/liste-attente" sort={sort} params={sp as Record<string, string | undefined>} />
      </AdminMobileFilterPanel>

      <ListeCoupee total={filtered.length} />
      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white">
        <header className="border-b border-[#3D4F63]/10 px-4 py-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
            <TexteEntier texte={t("list_title", { count: filtered.length })} />
          </p>
          {suivis.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm" data-legende-statuts>
              {suivis.map((s) => <StatutExplique key={s} statut={`suivi.${s}`} compact><WorkflowBadge status={s} /></StatutExplique>)}
            </div>
          ) : null}
        </header>
        <div className="hidden md:block">
          <DateSortToggle basePath="/admin/liste-attente" sort={sort} params={sp as Record<string, string | undefined>} />
        </div>
        {filtered.length === 0 ? (
          <div className="px-4 py-6">
            {illisible ? <ErreurExpliquee cle="commun.lecture" /> : <ListeVide cle={tab !== "all" || sp.q ? "liste_attente.filtre" : "liste_attente.liste"} />}
          </div>
        ) : (
          <WaitlistTable items={shown} />
        )}
      </section>
    </div>
    </>
  );
}
