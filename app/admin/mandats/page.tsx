import Link from "next/link";
import { AdminMobileFilterPanel } from "@/components/admin/AdminFilterPanel";
import { AdminDateCell } from "@/components/admin/AdminDateCell";
import { ADMIN_LOCALE, lastModifiedAt } from "@/lib/datetime";
import { getTranslations } from "next-intl/server";
import { toutesPages } from "@/lib/crm/pages";
import { LIGNES_AFFICHEES, ListeCoupee } from "@/components/admin/ListeCoupee";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { ouvrirFormulaires } from "@/lib/security/formulaires-crypto";
import { idsParEmpreinte } from "@/lib/admin/recherche-empreinte";
import { WORKFLOW_STATUSES, type WorkflowStatus } from "@/components/admin/WorkflowBadge";
import { ExcelExportButton } from "@/components/admin/ExcelExportButton";
import { AidePage } from "@/components/admin/aide/AidePage";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { TexteEntier } from "@/components/ui/NomPropre";
import { MandatsListe, type MandatRow, type Section } from "./MandatsListe";

export const dynamic = "force-dynamic";

// Page admin /admin/mandats avec 3 sections type_transaction (vente,
// recherche, location) et onglets de suivi conserves par section. Tri par
// date croissant ou decroissant.

type SortDir = "asc" | "desc";

type SearchParams = {
  section?: string;
  tab?: string;
  q?: string;
  sort?: string;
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

  // Toute la table, page par page (IA47), filtrage section + workflow + q
  // cote JS : plus simple que 4 requetes (1 par section + counts).
  let migrationApplied = true;
  let illisible = false;
  let mandats: MandatRow[] = [];

  const fullSelect =
    "id,created_at,client_name,client_email,client_phone,client_country,client_city," +
    "property_type,type_transaction,type_mandat,bien_adresse,prix_mise_en_vente," +
    "budget_min,budget_max,zones,status,notes,workflow_status,next_follow_up,workflow_history";

  const fallbackSelect =
    "id,created_at,client_name,client_email,client_phone,client_country,client_city," +
    "property_type,type_transaction,type_mandat,bien_adresse,prix_mise_en_vente," +
    "budget_min,budget_max,zones,status,notes";

  const lire = (colonnes: string) =>
    toutesPages((de, a) =>
      supabase
        .from("mandats")
        .select(colonnes)
        .order("created_at", { ascending: sortDir === "asc" })
        .order("id")
        .range(de, a),
    );
  let lecture = await lire(fullSelect);
  if (lecture.error) {
    migrationApplied = false;
    lecture = await lire(fallbackSelect);
    illisible = Boolean(lecture.error);
  }
  mandats = lecture.data as unknown as MandatRow[];

  // Dechiffres avant la recherche (lignes encore en clair inchangees).
  mandats = ouvrirFormulaires("mandats", mandats);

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
    // E-mail ou telephone exact, quelle que soit l'ecriture : par l'empreinte (SQL 78).
    const exacts = await idsParEmpreinte(supabase, "mandats", sp.q);
    filtered = filtered.filter((m) => {
      const hay =
        `${m.client_email ?? ""} ${m.client_name ?? ""} ${m.client_phone ?? ""} ${m.client_city ?? ""} ${m.bien_adresse ?? ""}`.toLowerCase();
      return exacts.has(String(m.id)) || hay.includes(needle);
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
    <>
    <AidePage route="/admin/mandats" />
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

      <ListeCoupee total={filtered.length} />
      <MandatsListe
        rows={filtered.slice(0, LIGNES_AFFICHEES)}
        total={filtered.length}
        filtre={workflowTab !== "all" || Boolean(sp.q)}
        illisible={illisible}
        section={section}
        sectionLabel={sectionLabel(section)}
        t={t}
        tw={tw}
        dateCell={(m) => <AdminDateCell createdAt={m.created_at} updatedAt={lastModifiedAt(m as { workflow_history?: unknown })} />}
      />
    </div>
    </>
  );
}
