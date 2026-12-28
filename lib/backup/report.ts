// Compte rendu quotidien de la sauvegarde (oct. 2026). Module pur : date,
// reussite ou echec, taille, lignes par table, evolution depuis la veille,
// nombre de sauvegardes conservees. Jamais de contenu de table, de nom,
// d'adresse ni de piece jointe : seulement des noms de tables et des nombres.
import { formatDecimal, formatNumber } from "@/lib/format/numbers";

type T = (key: string, values?: Record<string, string | number>) => string;

export type BackupReportInput = {
  date: string;
  ok: boolean;
  cause?: string | null;
  sizeBytes?: number | null;
  counts?: Record<string, number> | null;
  previousCounts?: Record<string, number> | null;
  kept?: number | null;
  /** Derniere copie des fichiers (tache backup_fichiers) ; absente : pas encore lancee. */
  files?: { ok: boolean; complete: boolean; count: number } | null;
};

// Module commun (dec. 2026) : milliers separes par une espace insecable.
const mb = (n: number) => formatDecimal(n / 1048576, "fr", { maxDecimals: 2 });
const int = (n: number) => formatNumber(n, "fr");

/** Tables qui ont perdu plus de la moitie de leurs lignes depuis la veille, ou qui ont disparu (au moins 10 lignes la veille). */
export function tablesEnBaisse(counts: Record<string, number>, prev: Record<string, number> | null): string[] {
  return Object.entries(prev ?? {}).filter(([t, n]) => n >= 10 && (counts[t] ?? 0) < n / 2).map(([t]) => t).sort();
}

export function buildBackupReport(input: BackupReportInput, t: T): { subject: string; text: string } {
  const f = input.files;
  const files = t(!f ? "files_none" : !f.ok ? "files_failed" : f.complete ? "files_ok" : "files_progress", { count: int(f?.count ?? 0) });
  if (!input.ok) {
    return {
      subject: t("subject_failure", { date: input.date }),
      text: [t("failure_intro", { date: input.date }), t("failure_cause", { cause: input.cause || t("cause_unknown") }), "", t("failure_action"), t("kept", { count: input.kept ?? 0 }), files].join("\n"),
    };
  }
  const counts = input.counts ?? {};
  const prev = input.previousCounts ?? null;
  const lines = Object.keys(counts)
    .sort()
    .map((table) => {
      const n = counts[table];
      if (!prev || prev[table] === undefined) return t("row_line_new", { table, count: int(n) });
      const d = n - prev[table];
      return t(d === 0 ? "row_line_same" : "row_line_delta", { table, count: int(n), delta: d > 0 ? `+${int(d)}` : `-${int(-d)}` });
    });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const baisses = tablesEnBaisse(counts, prev);
  return {
    subject: t(baisses.length ? "subject_drop" : "subject_success", { date: input.date }),
    text: [
      ...(baisses.length ? [t("drop_intro"), ...baisses.map((table) => t("drop_line", { table, before: int(prev![table]), count: int(counts[table] ?? 0) })), ""] : []),
      t("success_intro", { date: input.date }),
      t("size", { size: mb(input.sizeBytes ?? 0) }),
      t("total_rows", { count: int(total), tables: Object.keys(counts).length }),
      t("kept", { count: input.kept ?? 0 }),
      files,
      "",
      prev ? t("rows_title") : t("rows_title_first"),
      ...lines,
      "",
      t("not_included"),
    ].join("\n"),
  };
}
