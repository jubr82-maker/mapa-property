// Export complet du schema public (oct. 2026), par la cle de service :
// structure (fonction public.mapa_backup_catalog, SQL 22) et toutes les
// lignes de chaque table, lues par pages de 1 000 dans l'ordre de toute la cle
// primaire, puis comparees au nombre compte par la base. Respecte un budget de temps : au-dela, l'export s'arrete avec
// une cause explicite plutot que d'etre coupe par l'hebergeur.
import type { SupabaseClient } from "@supabase/supabase-js";

export type CatalogTable = {
  name: string;
  rls: boolean;
  /** Presents a partir du SQL 80b (catalogue version 2). */
  force_rls?: boolean;
  columns: { name: string; type: string; not_null: boolean; default: string | null; identity: string | null; generated?: boolean }[];
  primary_key: string[] | null;
  constraints: { name: string; type: string; def: string }[];
  indexes: string[];
  policies: { name: string; permissive: string; cmd: string; roles: string[]; using: string | null; check: string | null }[];
};
export type Catalog = {
  tables: CatalogTable[];
  sequences: { name: string; last_value: number | null }[];
  generated_at: string;
  /** 2 : fonctions, vues, declencheurs, droits, types et stockage inclus (SQL 80b). Lus par scripts/restore-backup.mjs. */
  version?: number;
  /** Elements de la base que la sauvegarde ne sait pas recreer. */
  not_covered?: string[];
};

/** "complete" : la sauvegarde suffit pour recreer la structure ; "partielle" : SQL 80b pas lance, ou un element non pris. */
export function structureDe(c: Catalog): "complete" | "partielle" {
  return c.version === 2 && !c.not_covered?.length ? "complete" : "partielle";
}

export type BackupPayload = {
  format: "mapa-backup-v1";
  created_at: string;
  catalog: Catalog;
  data: Record<string, Record<string, unknown>[]>;
};

const PAGE = 1000;

export async function exportDatabase(sb: SupabaseClient, opts: { deadlineMs: number; now?: () => number }): Promise<BackupPayload> {
  const now = opts.now ?? Date.now;
  const { data: catalog, error } = await sb.rpc("mapa_backup_catalog");
  if (error || !catalog) throw new Error(`catalog_unavailable${error?.code ? `_${error.code}` : ""}`);
  const cat = catalog as Catalog;
  const out: BackupPayload = { format: "mapa-backup-v1", created_at: new Date(now()).toISOString(), catalog: cat, data: {} };
  for (const table of cat.tables) {
    // Deux essais : une ligne ajoutee ou effacee pendant la lecture peut
    // decaler les pages. Au-dela, la sauvegarde echoue et le dit.
    const lignes = (await lireTable(sb, table, opts.deadlineMs, now)) ?? (await lireTable(sb, table, opts.deadlineMs, now));
    if (!lignes) throw new Error(`count_mismatch_${table.name}`);
    out.data[table.name] = lignes;
  }
  return out;
}

/** Types qui n'ont pas d'ordre dans Postgres. */
const SANS_ORDRE = /^(json|xml|point|line|lseg|box|path|polygon|circle)\b/i;

/**
 * Colonnes de tri (audit du 28 dec. 2026, E16) : toute la cle primaire, ou
 * toutes les colonnes qui se trient. Trier sur une partie de la cle laissait
 * la base libre de l'ordre entre deux pages : des lignes oubliees, d'autres
 * prises deux fois.
 */
export function colonnesDeTri(t: CatalogTable): string[] {
  return t.primary_key?.length ? t.primary_key : t.columns.filter((c) => !SANS_ORDRE.test(c.type)).map((c) => c.name);
}

/**
 * Toutes les lignes d'une table, ou null si leur nombre n'est pas celui que la
 * base compte (I84). Si des lignes ont ete ajoutees ou effacees pendant la
 * lecture, le nombre doit rester entre les deux comptes.
 */
async function lireTable(sb: SupabaseClient, table: CatalogTable, deadlineMs: number, now: () => number): Promise<Record<string, unknown>[] | null> {
  const tri = colonnesDeTri(table);
  const rows: Record<string, unknown>[] = [];
  let avant = 0;
  for (let page = 0; ; page++) {
    if (now() > deadlineMs) throw new Error(`time_budget_exceeded_at_${table.name}`);
    let q = sb.from(table.name).select("*", page === 0 ? { count: "exact" } : undefined).range(rows.length, rows.length + PAGE - 1);
    for (const c of tri) q = q.order(c, { ascending: true });
    const { data, count, error: e } = await q;
    if (e) throw new Error(`read_failed_${table.name}${e.code ? `_${e.code}` : ""}`);
    if (page === 0) {
      if (typeof count !== "number") throw new Error(`count_missing_${table.name}`);
      avant = count;
    }
    const recues = (data as Record<string, unknown>[] | null) ?? [];
    rows.push(...recues);
    // La base peut rendre moins de lignes par page que demande : on continue
    // jusqu'au nombre annonce, ou jusqu'a une page vide.
    if (!recues.length || (recues.length < PAGE && rows.length >= avant)) break;
  }
  if (table.primary_key?.length && new Set(rows.map((l) => JSON.stringify(table.primary_key!.map((k) => l[k])))).size !== rows.length) return null;
  if (rows.length === avant) return rows;
  const { count: apres, error } = await sb.from(table.name).select("*", { count: "exact", head: true });
  if (error || typeof apres !== "number") throw new Error(`count_missing_${table.name}`);
  return rows.length >= Math.min(avant, apres) && rows.length <= Math.max(avant, apres) ? rows : null;
}

export function rowCounts(p: BackupPayload): Record<string, number> {
  return Object.fromEntries(Object.entries(p.data).map(([k, v]) => [k, v.length]));
}
