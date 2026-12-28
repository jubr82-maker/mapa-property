// Journal de securite (etape 1, dec. 2026) : qui a consulte, exporte,
// supprime ou modifie quoi, et quand. Lecture seule : aucune action de cette
// page ne change ni n'efface une ligne, et la base l'interdit.
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_EMAILS } from "@/lib/admin/admin-emails";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { JOURNAL_ACTIONS, JOURNAL_EXPORT_MAX, JOURNAL_PERIODS, loadMassAccessAlerts, loadSecurityJournal, MASS_ACCESS_LIMIT, parseJournalFilters, type JournalAction } from "@/lib/security/journal";
import { JOURNAL_TARGETS, journalAction, journalTarget } from "@/lib/security/journal-labels";
import { MassAccessBanner } from "@/components/admin/security/MassAccessBanner";
import { ExcelExportButton } from "@/components/admin/ExcelExportButton";
import { Empty, PageHeader, Pill, Section, Table, Td, type Tone } from "@/components/admin/pilotage/ui";

import { Valeur } from "@/components/ui/Valeur";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
export const dynamic = "force-dynamic";

const PAGE_ROWS = 300;
const TONE: Record<JournalAction, Tone> = { view: "neutral", list: "neutral", export: "warning", delete: "critical", property: "neutral", settings: "warning", email: "neutral" };

export default async function JournalSecuritePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const filters = parseJournalFilters((n) => (typeof sp[n] === "string" ? (sp[n] as string) : null));
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_security_journal" });
  const [{ available, rows, truncated }, alerts] = await Promise.all([loadSecurityJournal(filters, PAGE_ROWS), loadMassAccessAlerts()]);
  const params = { action: filters.action, actor: filters.actor, target: filters.target, days: String(filters.days) };
  const field = "mt-1 block min-h-11 w-full rounded-md border border-ink/25 bg-bg px-3 text-sm text-ink";
  return (
    <>
    <AidePage route="/admin/journal-securite" />
    <div className="space-y-10">
      <MassAccessBanner alerts={alerts} />
      <PageHeader eyebrow={t("eyebrow")} title={t("title")} intro={t("intro", { limit: MASS_ACCESS_LIMIT })} />
      {!available ? (
        <Empty>{t("not_ready")}</Empty>
      ) : (
        <>
          <form method="get" className="grid grid-cols-1 gap-4 rounded-2xl border border-ink/15 bg-bg-soft p-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-sm text-ink">
              {t("filter_action")}
              <select name="action" defaultValue={filters.action ?? ""} className={field}>
                <option value="">{t("all")}</option>
                {JOURNAL_ACTIONS.map((a) => <option key={a} value={a}>{t(`action_${a}`)}</option>)}
              </select>
            </label>
            <label className="text-sm text-ink">
              {t("filter_target")}
              <select name="target" defaultValue={filters.target ?? ""} className={field}>
                <option value="">{t("all")}</option>
                {JOURNAL_TARGETS.map((x) => <option key={x} value={x}>{t(`target_${x}`)}</option>)}
              </select>
            </label>
            <label className="text-sm text-ink">
              {t("filter_actor")}
              <select name="actor" defaultValue={filters.actor ?? ""} className={field}>
                <option value="">{t("all")}</option>
                {[...ADMIN_EMAILS].map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </label>
            <label className="text-sm text-ink">
              {t("filter_days")}
              <select name="days" defaultValue={String(filters.days)} className={field}>
                {JOURNAL_PERIODS.map((d) => <option key={d} value={d}>{t("days", { count: d })}</option>)}
              </select>
            </label>
            <button type="submit" className="min-h-11 self-end rounded-md bg-ink px-4 py-2 text-sm font-semibold text-bg">{t("apply")}</button>
          </form>
          <Section title={t("list_title")} intro={truncated ? t("truncated", { shown: PAGE_ROWS, max: JOURNAL_EXPORT_MAX }) : t("count", { count: rows.length })}>
            <p className="flex flex-wrap gap-3">
              <ExcelExportButton exportPath="/api/admin/exports/journal-securite" params={{ ...params, format: "excel" }} />
              <ExcelExportButton exportPath="/api/admin/exports/journal-securite" params={{ ...params, format: "pdf" }} label={t("pdf_export")} />
            </p>
            {rows.length === 0 ? (
              <ListeVide cle="journal_securite.filtre" />
            ) : (
              <Table head={[t("col_date"), t("col_actor"), t("col_action"), t("col_target"), t("col_id"), t("col_count")]} nums={[5]}>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <Td mono><Valeur type="dateHeureCourte" valeur={r.created_at} /></Td>
                    <Td>{r.actor}</Td>
                    <Td><Pill tone={TONE[r.action] ?? "neutral"}>{journalAction(t, r)}</Pill></Td>
                    <Td>{journalTarget(t, r)}</Td>
                    <Td mono>{r.target_id ?? ""}</Td>
                    <Td mono num>{r.item_count}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Section>
        </>
      )}
    </div>
    </>
  );
}
