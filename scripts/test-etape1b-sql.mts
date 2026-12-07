// Etape 1B, phases 7 et 8 : fichier SQL 46 (jamais execute par Claude), accord
// avec le code du site, et purge du controle lancee par la tache de nuit.
// Lancement : node --import tsx scripts/test-etape1b-sql.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { CITY_ALT_MAX, CITY_TEXT_MAX } from "../lib/city-experience";
import { PURGE_FUNCTIONS, RETENTION_RULES } from "../lib/pilotage/config";

const read = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const sql = read("supabase/sql/46_etape1b.sql");
const code = sql.replace(/^\s*--.*$/gm, "");
let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const tableText = (t: string) => code.slice(code.indexOf(`public.${t} (`), code.indexOf("\n);", code.indexOf(`public.${t} (`)));
const cols = (s: string) => s.split(",").map((c) => c.trim());

await test("rejouable : tout est cree si absent, chaque regle est retiree avant d'etre recreee", () => {
  assert.doesNotMatch(code, /CREATE TABLE(?! IF NOT EXISTS)|CREATE (UNIQUE )?INDEX(?! IF NOT EXISTS)|CREATE FUNCTION|ADD COLUMN(?! IF NOT EXISTS)/);
  for (const m of code.matchAll(/CREATE POLICY (\w+) ON ([\w.]+)/g)) {
    const drop = code.indexOf(`DROP POLICY IF EXISTS ${m[1]} ON ${m[2]};`);
    assert.ok(drop > 0 && drop < m.index, m[1]);
  }
  assert.match(code, /^\s*BEGIN;[\s\S]*\nCOMMIT;/);
});
await test("aucune suppression hors de la fonction, meme en commentaire aucune table ni colonne", () => {
  assert.doesNotMatch(code.replace(/AS \$\$[\s\S]*?\$\$;/g, ""), /\b(DELETE FROM|TRUNCATE public|DROP (TABLE|COLUMN))\b/);
  assert.doesNotMatch(sql, /DROP (TABLE|COLUMN)/);
});
await test("nouvelles tables : RLS, droits repris a tous, admin par is_mapa_admin, jamais de suppression", () => {
  for (const t of ["city_experiences", "city_photos"]) {
    assert.ok(code.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`));
    assert.ok(code.includes(`REVOKE ALL ON public.${t} FROM PUBLIC, anon, authenticated, service_role;`));
    for (const c of ["read", "insert", "update"]) assert.match(code, new RegExp(`CREATE POLICY ${t}_admin_${c} ON public\\.${t} FOR \\w+ TO authenticated [^;]*is_mapa_admin`));
  }
  assert.doesNotMatch(code, /GRANT[^;]*DELETE/);
});
await test("public : lecture seule, colonnes affichees seulement, photos masquees exclues", () => {
  const anon = [...code.matchAll(/GRANT ([^;]*?) ON public\.(\w+) TO anon;/g)];
  assert.deepEqual(anon.map((m) => m[2]), ["city_experiences", "city_photos"]);
  assert.ok(anon.every((m) => /^SELECT \(/.test(m[1])));
  assert.match(code, /city_photos_public_read ON public\.city_photos FOR SELECT TO anon USING \(NOT hidden\)/);
  // Ce que la page publique demande est bien autorise (colonnes, filtres, tri).
  const granted = anon.map((m) => cols(m[1].replace(/^SELECT \(|\)$/g, "")));
  const page = read("lib/city-experience.ts");
  ["city_experiences", "city_photos"].forEach((t, i) => {
    const q = page.match(new RegExp(`from\\("${t}"\\)(.*)`))![1];
    const used = [...cols(q.match(/select\("([^"]+)"/)![1]), ...[...q.matchAll(/(?:eq|order)\("(\w+)"/g)].map((m) => m[1])];
    for (const c of used) assert.ok(granted[i].includes(c), `${t}.${c}`);
  });
});
await test("accord avec le code : colonnes ecrites et lues, longueurs maximales", () => {
  for (const c of cols(read("lib/pilotage/index-requests-store.ts").match(/FULL_COLUMNS = "([^"]+)"/)![1]).slice(2)) assert.match(code, new RegExp(`index_requests ADD COLUMN IF NOT EXISTS ${c} `), c);
  for (const c of ["id", "city_slug", "path", "url", "width", "height", "position", "hidden", "alt_fr", "alt_en", "alt_de"]) assert.match(tableText("city_photos"), new RegExp(`\\n  ${c} `), c);
  assert.equal(tableText("city_experiences").split(`<= ${CITY_TEXT_MAX})`).length, 4);
  assert.equal(tableText("city_photos").split(`<= ${CITY_ALT_MAX})`).length, 4);
  assert.match(code, /admin_connections ADD COLUMN IF NOT EXISTS session_hash /);
  assert.match(code, /CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_connections_session ON public\.admin_connections \(session_hash\)/);
  assert.match(code, /email_log ADD COLUMN IF NOT EXISTS source /);
  assert.match(code, /bucket_id = 'property-images' AND name LIKE 'villes\/%' AND \(SELECT public\.is_mapa_admin\(\)\)/);
});
await test("purge : 90 jours, dernier controle complet de chaque sorte toujours garde, serveur seulement", () => {
  const fn = code.slice(code.indexOf("FUNCTION public.controle_results_purge()"), code.indexOf("COMMIT;"));
  assert.match(fn, /SELECT DISTINCT ON \(kind\) id FROM public\.controle_runs WHERE state = 'done' ORDER BY kind, id DESC/);
  assert.match(fn, /DELETE FROM public\.controle_results\s+WHERE created_at < now\(\) - INTERVAL '90 days' AND run_id <> ALL \(v_keep\)/);
  assert.match(fn, /DELETE FROM public\.controle_runs\s+WHERE started_at < now\(\) - INTERVAL '12 months' AND id <> ALL \(v_keep\)/);
  assert.match(fn, /COALESCE\(array_agg\(k\.id\), '\{\}'\)/, "aucun controle complet : la purge fonctionne quand meme");
  assert.match(fn, /SECURITY DEFINER\s+SET search_path = pg_catalog, public, pg_temp/);
  assert.match(fn, /REVOKE ALL ON FUNCTION public\.controle_results_purge\(\) FROM PUBLIC, anon, authenticated, service_role;\s+GRANT EXECUTE ON FUNCTION public\.controle_results_purge\(\) TO service_role;/);
});
await test("tache de nuit : la purge passe par la fonction, plus aucune regle directe sur le controle", async () => {
  assert.ok((PURGE_FUNCTIONS as readonly string[]).includes("controle_results_purge"));
  assert.ok(!RETENTION_RULES.some((r) => ["controle_results", "controle_runs"].includes(r.table)));
  const old = "2025-01-01T00:00:00.000Z";
  const db = installFakeSupabase({ controle_runs: [{ id: 1, kind: "site", state: "done", started_at: old }], controle_results: [{ id: 1, run_id: 1, created_at: old }] });
  const called: string[] = [];
  for (const f of PURGE_FUNCTIONS) db.rpc[f] = () => (called.push(f), 4);
  const { purgeExpiredRows } = await import("../lib/pilotage/retention");
  const r = await purgeExpiredRows();
  assert.ok(called.includes("controle_results_purge"));
  assert.match(r.detail, /controle_results_purge:4/);
  assert.deepEqual([db.tables.controle_runs.length, db.tables.controle_results.length], [1, 1], "le site n'efface rien lui-meme");
});
await test("controle final : un seul tableau, OK ou MANQUANT, manquants en haut", () => {
  const last = code.slice(code.indexOf("COMMIT;"));
  assert.equal((last.match(/^\s*\(\d+, '/gm) ?? []).length, 13);
  assert.match(last, /CASE WHEN present THEN 'OK' ELSE 'MANQUANT' END AS resultat/);
  assert.match(last, /ORDER BY COALESCE\(present, false\), ordre;/);
  assert.equal((last.match(/;/g) ?? []).length, 3, "COMMIT, NOTIFY, un tableau");
});
await test("parentheses et apostrophes equilibrees, sans tiret long ni moyen", () => {
  assert.doesNotMatch(sql, /[–—]/);
  const bare = code.replace(/'(?:[^']|'')*'/g, "");
  assert.ok(!bare.includes("'"));
  let depth = 0;
  for (const ch of bare) {
    if (ch === "(") depth++;
    if (ch === ")") assert.ok(--depth >= 0);
  }
  assert.equal(depth, 0);
  assert.equal((bare.match(/\$\$/g) ?? []).length % 2, 0);
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
