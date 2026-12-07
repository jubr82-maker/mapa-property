// Export du journal de securite pour un controle (etape 1, dec. 2026) :
// Excel ou PDF, avec les memes filtres que la page. L'export s'ecrit
// lui-meme dans le journal.
import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { buildExcelWorkbook } from "@/lib/admin/exports/excel";
import { buildFichePdf } from "@/lib/admin/exports/pdf";
import { excelResponse, exportListFilename, pdfResponse } from "@/lib/admin/exports/http";
import { fmtDateTimeShort, toLuxembourgDateTimeCell } from "@/lib/admin/exports/format";
import { JOURNAL_EXPORT_MAX, loadSecurityJournal, logSensitive, parseJournalFilters, type JournalRow } from "@/lib/security/journal";
import { journalAction, journalTarget } from "@/lib/security/journal-labels";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const q = new URL(req.url).searchParams;
  const filters = parseJournalFilters((n) => q.get(n));
  const pdf = q.get("format") === "pdf";
  const { available, rows, truncated } = await loadSecurityJournal(filters, JOURNAL_EXPORT_MAX);
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_security_journal" });
  if (!available) return NextResponse.json({ error: t("not_ready") }, { status: 503 });
  // count 0 : des lignes de journal, pas des fiches de clients (alerte des 50).
  await logSensitive({ actor: admin.user.email, action: "export", detail: pdf ? "journal_pdf" : "journal_excel", target: "security_journal", count: 0 });
  const name = exportListFilename("journal-securite");
  if (!pdf) {
    const buffer = await buildExcelWorkbook<JournalRow>({
      sheetName: t("title"),
      columns: [
        { header: t("col_date"), key: "date", type: "datetime", value: (r) => toLuxembourgDateTimeCell(r.created_at) },
        { header: t("col_actor"), key: "compte", type: "text", width: 30, value: (r) => r.actor },
        { header: t("col_action"), key: "action", type: "text", width: 40, value: (r) => journalAction(t, r) },
        { header: t("col_target"), key: "element", type: "text", width: 28, value: (r) => journalTarget(t, r) },
        { header: t("col_id"), key: "reference", type: "text", width: 40, value: (r) => r.target_id ?? "" },
        { header: t("col_count"), key: "nombre", type: "number", value: (r) => r.item_count },
      ],
      rows,
    });
    return excelResponse(buffer, name);
  }
  const buffer = await buildFichePdf({
    documentTitle: t("title"),
    subtitle: t("days", { count: filters.days }),
    reference: t("pdf_reference"),
    kpis: [
      { label: t("kpi_rows"), value: String(rows.length) },
      { label: t("kpi_exports"), value: String(rows.filter((r) => r.action === "export").length) },
      { label: t("kpi_deletions"), value: String(rows.filter((r) => r.action === "delete").length) },
    ],
    sections: [
      { kind: "timeline", heading: t("list_title"), entries: rows.map((r) => ({ date: fmtDateTimeShort(r.created_at), text: [journalAction(t, r), journalTarget(t, r), r.target_id, r.item_count > 1 ? t("items", { count: r.item_count }) : null, r.actor].filter(Boolean).join(", ") })) },
      ...(truncated ? [{ kind: "freetext" as const, heading: t("kpi_rows"), text: t("truncated", { shown: JOURNAL_EXPORT_MAX, max: JOURNAL_EXPORT_MAX }) }] : []),
    ],
  });
  return pdfResponse(buffer, name.replace(/\.xlsx$/, ".pdf"));
}
