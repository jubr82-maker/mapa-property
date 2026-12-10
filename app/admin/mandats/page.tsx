import Link from "next/link";
import { AdminMobileFilterPanel } from "@/components/admin/AdminFilterPanel";
import { AdminDateCell } from "@/components/admin/AdminDateCell";
import { ADMIN_LOCALE, formatDateOnly, lastModifiedAt } from "@/lib/datetime";
import { getTranslations } from "next-intl/server";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import {
  WorkflowBadge,
  WORKFLOW_STATUSES,
  type AdminTranslator,
  type WorkflowStatus,
} from "@/components/admin/WorkflowBadge";
import { ExcelExportButton } from "@/components/admin/ExcelExportButton";
import { formatPrice as formatPriceShared } from "@/lib/format/numbers";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { formatPriceCompact } from "@/lib/format/numbers";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

// Page admin /admin/mandats avec 3 sections type_transaction (vente,
// recherche, location) et onglets de suivi conserves par section. Tri par
// date croissant ou decroissant.

type Section = "vente" | "recherche" | "location";
type SortDir = "asc" | "desc";

type SearchParams = {
  section?: string;
  tab?: string;
  q?: string;
  sort?: string;
};

type MandatRow = {
  id: string;
  created_at: string;
  client_name: string | null;
  client_email: string | null;
  client_phone: string | null;
  client_country: string | null;
  client_city: string | null;
  property_type: string | null;
  type_transaction: string;
  type_mandat: string | null;
  bien_adresse: string | null;
  prix_mise_en_vente: number | null;
  budget_min: number | null;
  budget_max: number | null;
  zones: string[] | null;
  status: string | null;
  notes: string | null;
  workflow_status?: string | null;
  next_follow_up?: string | null;
};

// Sections ; libelles : cles "section_*" du namespace "admin_mandats".
const SECTIONS: { key: Section }[] = [
  { key: "vente" },
  { key: "recherche" },
  { key: "location" },
];

// Onglets de suivi ; libelles : cles "tab_*" du namespace "admin_workflow".
const WORKFLOW_TABS: { key: string }[] = [
  { key: "new" },
  { key: "in_progress" },
  { key: "on_hold" },
  { key: "validated" },
  { key: "rejected" },
  { key: "completed" },
  { key: "all" },
];

type Translator = AdminTranslator;

/** Cle de traduction d'une valeur enregistree ("semi-exclusif" -> "semi_exclusif"). */
function labelOf(t: Translator, prefix: string, value: string): string {
  const key = `${prefix}${value.replace(/-/g, "_")}`;
  return t.has(key) ? t(key) : value;
}

function formatBudget(t: Translator, min: number | null, max: number | null): string {
  const fmt = (n: number) => formatPriceCompact(n, "fr");
  if (min != null && max != null) return t("budget_range", { min: fmt(min), max: fmt(max) });
  if (min != null) return t("budget_from", { min: fmt(min) });
  if (max != null) return t("budget_up_to", { max: fmt(max) });
  return "";
}

function formatPrice(value: number | null): string {
  if (value == null) return "";
  return formatPriceShared(value, "fr");
}

function formatZonesOrCity(
  zones: string[] | null,
  city: string | null,
): string {
  if (Array.isArray(zones) && zones.length > 0) return zones.join(", ");
  if (city) return city;
  return "";
}

function isPast(dateStr: string | null | undefined): boolean {
  if (!dateStr) return false;
  try {
    const d = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return d.getTime() < today.getTime();
  } catch {
    return false;
  }
}

export default async function AdminMandatsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const section: Section =
    sp.section === "recherche" || sp.section === "location"
      ? sp.section
      : "vente";
  const workflowTab =
    sp.tab && WORKFLOW_TABS.some((t) => t.key === sp.tab) ? sp.tab : "all";
  const sortDir: SortDir = sp.sort === "asc" ? "asc" : "desc";

  const { user } = await requireAdminPage();
  const supabase = supabaseService();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_mandats" });
  const tw = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_workflow" });
  const sectionLabel = (key: Section) => t(`section_${key}`);

  // 1 SELECT global (limit 500), filtrage section + workflow + q cote JS.
  // Pour 500 lignes max en admin (table peu volumineuse) c'est plus simple
  // que 4 requetes (1 par section + counts).
  let migrationApplied = true;
  let mandats: MandatRow[] = [];

  const fullSelect =
    "id,created_at,client_name,client_email,client_phone,client_country,client_city," +
    "property_type,type_transaction,type_mandat,bien_adresse,prix_mise_en_vente," +
    "budget_min,budget_max,zones,status,notes,workflow_status,next_follow_up,workflow_history";

  const fallbackSelect =
    "id,created_at,client_name,client_email,client_phone,client_country,client_city," +
    "property_type,type_transaction,type_mandat,bien_adresse,prix_mise_en_vente," +
    "budget_min,budget_max,zones,status,notes";

  const tryNew = await supabase
    .from("mandats")
    .select(fullSelect)
    .order("created_at", { ascending: sortDir === "asc" })
    .limit(500);

  if (tryNew.error) {
    migrationApplied = false;
    const fallback = await supabase
      .from("mandats")
      .select(fallbackSelect)
      .order("created_at", { ascending: sortDir === "asc" })
      .limit(500);
    mandats = (fallback.data ?? []) as unknown as MandatRow[];
  } else {
    mandats = (tryNew.data ?? []) as unknown as MandatRow[];
  }

  // Compteurs par section (sans filtre workflow).
  const sectionCounts: Record<Section, number> = {
    vente: 0,
    recherche: 0,
    location: 0,
  };
  for (const m of mandats) {
    const tt = m.type_transaction as Section;
    if (tt in sectionCounts) sectionCounts[tt]++;
  }

  // Filtre par section active.
  const inSection = mandats.filter((m) => m.type_transaction === section);
  await logSensitive({ actor: user.email, action: "list", target: "mandats", count: inSection.length });

  // Compteurs workflow DANS la section active.
  const workflowCounts: Record<string, number> = { all: inSection.length };
  for (const s of WORKFLOW_STATUSES) workflowCounts[s] = 0;
  for (const m of inSection) {
    const ws = (m.workflow_status as WorkflowStatus | null) ?? "new";
    if (workflowCounts[ws] !== undefined) workflowCounts[ws]++;
  }

  // Filtre workflow + recherche libre.
  let filtered = inSection;
  if (migrationApplied && workflowTab !== "all") {
    filtered = filtered.filter(
      (m) => (m.workflow_status ?? "new") === workflowTab,
    );
  }
  if (sp.q) {
    const needle = sp.q.toLowerCase();
    filtered = filtered.filter((m) => {
      const hay =
        `${m.client_email ?? ""} ${m.client_name ?? ""} ${m.client_phone ?? ""} ${m.client_city ?? ""} ${m.bien_adresse ?? ""}`.toLowerCase();
      return hay.includes(needle);
    });
  }

  // Helpers URL preservant les autres params.
  const buildHref = (overrides: Partial<SearchParams>) => {
    const params = new URLSearchParams();
    params.set("section", overrides.section ?? section);
    params.set("tab", overrides.tab ?? workflowTab);
    if (overrides.sort ?? sortDir) {
      params.set("sort", overrides.sort ?? sortDir);
    }
    if (sp.q) params.set("q", sp.q);
    return `/admin/mandats?${params.toString()}`;
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            <TexteEntier texte={tw("console_eyebrow")} />
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
            {t("title")}
          </h1>
          <p className="mt-1 text-sm text-[#3D4F63]/70">
            {t("count", {
              shown: filtered.length,
              section: sectionCounts[section],
              total: mandats.length,
            })}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <ExcelExportButton
            exportPath="/api/admin/exports/mandats"
            params={{ section, tab: workflowTab, q: sp.q }}
          />
          <Link
            href={buildHref({ sort: sortDir === "desc" ? "asc" : "desc" })}
            className="hidden items-center gap-2 rounded-full md:inline-flex border border-[#3D4F63]/20 px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
            aria-label={
              sortDir === "desc"
                ? t("sort_to_asc")
                : t("sort_to_desc")
            }
          >
            <span>{t("sort_label")}</span>
            <span aria-hidden>{sortDir === "desc" ? "↓" : "↑"}</span>
          </Link>
        </div>
      </header>

      {!migrationApplied && (
        <AdminNotice kind="workflow_partial" />
      )}

      {/* Onglets de section type_transaction (vente, recherche, location) */}
      <nav className="flex flex-wrap items-center gap-2 border-b border-[#3D4F63]/15 pb-3" data-admin-chips>
        {SECTIONS.map((s) => {
          const active = section === s.key;
          return (
            <Link
              key={s.key}
              href={buildHref({ section: s.key, tab: "all" })}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2 font-mono text-[11px] uppercase tracking-[0.2em] transition-colors ${
                active
                  ? "bg-[#3D4F63] text-[#F5EFE1]"
                  : "border border-[#3D4F63]/20 text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
              }`}
            >
              <span>{sectionLabel(s.key)}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] ${
                  active
                    ? "bg-[#F5EFE1]/20 text-[#F5EFE1]"
                    : "bg-[#3D4F63]/10 text-[#3D4F63]/70"
                }`}
              >
                {sectionCounts[s.key]}
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Sous-onglets de suivi */}
      <nav className="flex flex-wrap items-center gap-2" data-admin-chips>
        {WORKFLOW_TABS.map((t) => {
          const active = workflowTab === t.key;
          const count = workflowCounts[t.key] ?? 0;
          const disabled = !migrationApplied && t.key !== "all";
          return (
            <Link
              key={t.key}
              href={disabled ? "#" : buildHref({ tab: t.key })}
              aria-disabled={disabled}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.18em] transition-colors ${
                active
                  ? "bg-[#3D4F63] text-[#F5EFE1]"
                  : disabled
                    ? "cursor-not-allowed border border-[#3D4F63]/10 text-[#3D4F63]/40"
                    : "border border-[#3D4F63]/20 text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
              }`}
            >
              <span>{tw(`tab_${t.key}`)}</span>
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
            <Link
              href={buildHref({ sort: sortDir === "desc" ? "asc" : "desc" })}
              className="inline-flex items-center gap-2 rounded-full bg-white border border-[#3D4F63]/20 px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
              aria-label={
                sortDir === "desc"
                  ? t("sort_to_asc")
                  : t("sort_to_desc")
              }
            >
              <span>{t("sort_label")}</span>
              <span aria-hidden>{sortDir === "desc" ? "↓" : "↑"}</span>
            </Link>
      </AdminMobileFilterPanel>

      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white">
        <header className="border-b border-[#3D4F63]/10 px-4 py-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
            {t("list_title", { section: sectionLabel(section), count: filtered.length })}
          </p>
        </header>
        <ul className="divide-y divide-[#3D4F63]/10">
          {filtered.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-[#3D4F63]/60">
              {t("empty_selection")}
            </li>
          )}
          {filtered.slice(0, 100).map((m) => {
            const ws = (m.workflow_status as WorkflowStatus | null) ?? "new";
            const followUpPast = isPast(m.next_follow_up);
            const localite =
              section === "recherche"
                ? formatZonesOrCity(m.zones, m.client_city)
                : (m.bien_adresse ?? m.client_city ?? "");
            const prix =
              section === "recherche"
                ? formatBudget(t, m.budget_min, m.budget_max)
                : formatPrice(m.prix_mise_en_vente);
            const statusLabel = m.status ? labelOf(t, "status_", m.status) : "";
            // Elements secondaires renseignes uniquement, separes par " · ".
            const details = [
              section === "vente" && m.type_mandat
                ? labelOf(t, "type_mandat_", m.type_mandat)
                : "",
              localite,
              prix,
              statusLabel,
            ].filter(Boolean);
            return (
              <li
                key={`mandat-${m.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <WorkflowBadge status={ws} />
                  <div>
                    <p className="text-sm font-medium text-[#1A1F2A]">
                      {m.client_name?.trim() || m.client_email || tw("not_provided")}
                    </p>
                    <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#3D4F63]/60">
                      {details.join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
                    <AdminDateCell
                      createdAt={m.created_at}
                      updatedAt={lastModifiedAt(m as { workflow_history?: unknown })}
                    />
                  </span>
                  {m.next_follow_up && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.15em] ${
                        followUpPast
                          ? "bg-red-100 text-red-700 ring-1 ring-inset ring-red-300"
                          : "bg-[#e0af6e]/15 text-[#e0af6e]"
                      }`}
                    >
                      <TexteEntier texte={tw("followup_badge", { date: formatDateOnly(m.next_follow_up) })} />
                    </span>
                  )}
                  <Link
                    href={`/admin/mandats/${m.id}`}
                    className="rounded-full border border-[#3D4F63]/20 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
                  >
                    {tw("view")}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
