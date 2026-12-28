import { ouvrirFormulaires } from "@/lib/security/formulaires-crypto";
import Link from "next/link";
import { supabaseService } from "@/lib/supabase-service";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import {
  WorkflowBadge,
  WORKFLOW_STATUSES,
  type WorkflowStatus,
} from "@/components/admin/WorkflowBadge";
import { AdminNotice } from "@/components/admin/AdminNotice";
import { AdminDateCell } from "@/components/admin/AdminDateCell";
import { getTranslations } from "next-intl/server";
import { LIGNES_AFFICHEES, ListeCoupee } from "@/components/admin/ListeCoupee";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { toutesPages } from "@/lib/crm/pages";
import { ADMIN_LOCALE, formatDateOnly, luxembourgIsoDate } from "@/lib/datetime";
import { markArcovaSeen } from "@/lib/admin/seen-marks";
import { PendingCountsRefresh } from "@/components/admin/PendingCountsRefresh";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

type SearchParams = {
  tab?: string;
  q?: string;
  role?: string;
};

type ArcovaRow = {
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

function isPast(dateStr: string | null | undefined): boolean {
  // Jour de Luxembourg, pas celui du serveur (IA62) : jamais « en retard » le jour meme.
  return Boolean(dateStr) && dateStr!.slice(0, 10) < luxembourgIsoDate();
}

export default async function AdminArcovaPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const tab = sp.tab && TABS.some((t) => t.key === sp.tab) ? sp.tab : "all";
  const { user } = await requireAdminPage();
  const supabase = supabaseService();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_arcova" });
  const tw = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_workflow" });

  let migrationApplied = true;
  // Aucune lecture n'a abouti : la liste vide n'est pas une vraie liste vide.
  let illisible = false;
  let items: ArcovaRow[] = [];

  // Toutes les pages (IA14) : les totaux et la recherche portent sur tout.
  const lire = (colonnes: string) =>
    toutesPages((de, a) =>
      supabase
        .from("arcova_waitlist")
        .select(colonnes)
        .order("created_at", { ascending: false })
        .order("id")
        .range(de, a),
    );
  const base = "id,email,first_name,last_name,phone,company,role,message,status,created_at,notes";
  let lecture = await lire(`${base},workflow_status,next_follow_up`);
  if (sqlAbsent(lecture.error)) {
    // Colonnes de suivi absentes : repli. Une panne n'est pas un SQL manquant.
    migrationApplied = false;
    lecture = await lire(base);
  }
  illisible = Boolean(lecture.error);
  items = ouvrirFormulaires("arcova_waitlist", lecture.data as ArcovaRow[]);

  // Compteurs
  const counts: Record<string, number> = { all: items.length };
  for (const s of WORKFLOW_STATUSES) counts[s] = 0;
  for (const it of items) {
    const ws = (it.workflow_status as WorkflowStatus | null) ?? "new";
    if (counts[ws] !== undefined) counts[ws]++;
  }

  let filtered = items;
  if (migrationApplied && tab !== "all") {
    filtered = filtered.filter((i) => (i.workflow_status ?? "new") === tab);
  }
  if (sp.role) {
    const needle = sp.role.toLowerCase();
    filtered = filtered.filter((i) =>
      (i.role ?? "").toLowerCase().includes(needle),
    );
  }
  if (sp.q) {
    const needle = sp.q.toLowerCase();
    filtered = filtered.filter((i) => {
      const hay = `${i.email} ${i.first_name ?? ""} ${i.last_name ?? ""} ${i.company ?? ""}`.toLowerCase();
      return hay.includes(needle);
    });
  }
  await logSensitive({ actor: user.email, action: "list", target: "arcova_waitlist", count: filtered.length });
  // Etape 1D : inscriptions affichees ici (et seulement elles) marquees vues,
  // comme un message lu. Avant le SQL 48 : rien, aucun message.
  const shown = filtered.slice(0, LIGNES_AFFICHEES);
  const markedSeen = await markArcovaSeen(supabase, shown.map((i) => i.id));

  // Statuts presents dans la liste affichee : chacun est explique une fois.
  const suivis = WORKFLOW_STATUSES.filter((s) => shown.some((i) => (i.workflow_status ?? "new") === s));

  const buildTabHref = (key: string) => {
    const params = new URLSearchParams();
    params.set("tab", key);
    if (sp.q) params.set("q", sp.q);
    if (sp.role) params.set("role", sp.role);
    return `/admin/arcova?${params.toString()}`;
  };

  return (
    <>
    <AidePage route="/admin/arcova" />
    <div className="space-y-8">
      {markedSeen > 0 && <PendingCountsRefresh />}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#e0af6e]">
            <TexteEntier texte={tw("console_eyebrow")} />
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold text-[#3D4F63]">
            <TexteEntier texte={t("title")} />
          </h1>
          <p className="mt-1 text-sm text-[#3D4F63]/70">
            <TexteEntier texte={t("count", { shown: filtered.length, total: items.length })} />
          </p>
        </div>
      </header>

      {!migrationApplied && (
        <AdminNotice kind="workflow_list" />
      )}

      <nav className="flex flex-wrap items-center gap-2" data-admin-chips>
        {TABS.map((t) => {
          const active = tab === t.key;
          const count = counts[t.key] ?? 0;
          const disabled = !migrationApplied && t.key !== "all";
          return (
            <Link
              key={t.key}
              href={disabled ? "#" : buildTabHref(t.key)}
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

      <ListeCoupee total={filtered.length} />
      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white">
        <header className="border-b border-[#3D4F63]/10 px-4 py-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
            {t("list_title", { count: filtered.length })}
          </p>
          {suivis.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm" data-legende-statuts>
              {suivis.map((s) => <StatutExplique key={s} statut={`suivi.${s}`} compact><WorkflowBadge status={s} /></StatutExplique>)}
            </div>
          ) : null}
        </header>
        <ul className="divide-y divide-[#3D4F63]/10">
          {filtered.length === 0 && (
            <li className="px-4 py-6">
              {illisible ? <ErreurExpliquee cle="commun.lecture" /> : <ListeVide cle={tab !== "all" || sp.q || sp.role ? "arcova.filtre" : "arcova.liste"} />}
            </li>
          )}
          {shown.map((i) => {
            const fullName = [i.first_name, i.last_name]
              .filter(Boolean)
              .join(" ");
            const ws = (i.workflow_status as WorkflowStatus | null) ?? "new";
            const followUpPast = isPast(i.next_follow_up);
            return (
              <li
                key={`arcova-${i.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <WorkflowBadge status={ws} />
                  <div>
                    <p className="text-sm font-medium text-[#1A1F2A]">
                      {fullName || i.email}
                    </p>
                    <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#3D4F63]/60">
                      {i.email}
                      {i.company && ` · ${i.company}`}
                      {i.role && ` · ${i.role}`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
                    <AdminDateCell createdAt={i.created_at} />
                  </span>
                  {i.next_follow_up && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.15em] ${
                        followUpPast
                          ? "bg-red-100 text-red-700 ring-1 ring-inset ring-red-300"
                          : "bg-[#e0af6e]/15 text-[#e0af6e]"
                      }`}
                    >
                      <TexteEntier texte={tw("followup_badge", { date: formatDateOnly(i.next_follow_up) })} />
                    </span>
                  )}
                  <Link
                    href={`/admin/arcova/${i.id}`}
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
    </>
  );
}
