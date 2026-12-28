// Motif clair d'un echec d'ecriture en base dans l'admin (oct. 2026).
// Module pur : traduit l'erreur renvoyee par Supabase (PostgREST ou
// Postgres) en cle de message du namespace next-intl "admin_notices"
// (db_*) et en valeur a inserer (colonne, detail). Jamais de message
// generique : a defaut de cas connu, le code et le texte de la base sont
// montres, sans la valeur saisie (D15).

/** Erreur renvoyee par Supabase (PostgREST ou Postgres). */
export type DbError = { code?: string | null; message?: string | null; details?: string | null };

/**
 * Message de la base sans la valeur saisie (audit du 28 dec. 2026, D15) : ce
 * qui suit « : », « = » ou une parenthese, et toute adresse, est retire. Le
 * type attendu, le nom de la regle et celui des colonnes restent.
 */
function sansValeur(message: string | null | undefined): string {
  return (message ?? "")
    .replace(/:\s*["'«(][\s\S]*$/, "")
    .replace(/\([\s\S]*\)/g, "")
    .replace(/=\s*\S[\s\S]*$/, "")
    .replace(/[^\s"'«»,;]*@[^\s"'«»,;]*/g, "")
    .replace(/\+?\d[\d\s./-]{6,}\d/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

export function dbErrorReason(e: DbError): { key: string; value: string } {
  const code = e.code ?? "";
  const msg = `${e.message ?? ""} ${e.details ?? ""}`;
  const col = msg.match(/'([a-z_0-9]+)' column|column "([a-z_0-9]+)"|column ([a-z_0-9]+)/i);
  const column = col ? (col[1] ?? col[2] ?? col[3] ?? "") : "";
  if (code === "PGRST204" || /could not find the .* column|column .* does not exist/i.test(msg)) return { key: "db_unknown_column", value: column };
  if (code === "42501" || /row-level security|permission denied/i.test(msg)) return { key: "db_forbidden", value: "" };
  if (code === "23502") return { key: "db_missing_value", value: column };
  if (code === "23505") return { key: "db_duplicate", value: (e.details ?? "").match(/^Key \(([\w\s,]+)\)=/)?.[1] ?? "" };
  if (code === "22P02" || code === "22007" || code === "22008" || code === "22003") return { key: "db_invalid_value", value: sansValeur(e.message) };
  if (code === "23514") return { key: "db_check", value: sansValeur(e.message) };
  if (code === "PGRST116") return { key: "db_not_found", value: "" };
  return { key: "db_other", value: [code, sansValeur(e.message)].filter(Boolean).join(" : ") || "?" };
}
