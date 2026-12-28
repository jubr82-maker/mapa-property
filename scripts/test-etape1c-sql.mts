// Etape 1C (dec. 2026) : fichier SQL 47 (jamais execute par Claude), accord
// avec le code du site. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1c-sql.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const sql = read("supabase/sql/47_etape1c.sql");
const code = sql.replace(/^\s*--.*$/gm, "");
/** Code sans les textes entre apostrophes (noms de droits, libelles du tableau). */
const bare = code.replace(/'[^']*'/g, "''");
let ok = 0;
let ko = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

test("rejouable : table creee si absente, chaque regle retiree avant d'etre recreee, tout ou rien", () => {
  assert.doesNotMatch(code, /CREATE TABLE(?! IF NOT EXISTS)|CREATE (UNIQUE )?INDEX(?! IF NOT EXISTS)|ADD COLUMN(?! IF NOT EXISTS)/);
  for (const m of code.matchAll(/CREATE POLICY (\w+) ON ([\w.]+)/g)) {
    const drop = code.indexOf(`DROP POLICY IF EXISTS ${m[1]} ON ${m[2]};`);
    assert.ok(drop > 0 && drop < m.index!, m[1]);
  }
  assert.match(code, /^\s*BEGIN;[\s\S]*\nCOMMIT;/);
});
test("aucune donnee ni colonne supprimee ou renommee, aucune ecriture de donnees", () => {
  assert.doesNotMatch(sql, /DROP (TABLE|COLUMN)|RENAME/i, "meme en commentaire");
  assert.doesNotMatch(bare, /TRUNCATE|DELETE FROM|\bUPDATE public\.|INSERT INTO/i);
  assert.doesNotMatch(code, /ALTER TABLE public\.(?!admin_nav_prefs)/, "seule la nouvelle table est modifiee");
});
test("admin_nav_prefs : e-mail, ordre en JSON, date de mise a jour ; RLS ; is_mapa_admin ET sa propre ligne ; rien pour le public", () => {
  const table = code.slice(code.indexOf("CREATE TABLE IF NOT EXISTS public.admin_nav_prefs ("), code.indexOf("\n);", code.indexOf("public.admin_nav_prefs (")));
  assert.match(table, /admin_email TEXT PRIMARY KEY/);
  assert.match(table, /nav_order\s+JSONB/);
  assert.match(table, /updated_at\s+TIMESTAMPTZ NOT NULL DEFAULT now\(\)/);
  assert.ok(code.includes("ALTER TABLE public.admin_nav_prefs ENABLE ROW LEVEL SECURITY;"));
  assert.ok(code.includes("REVOKE ALL ON public.admin_nav_prefs FROM PUBLIC, anon, authenticated, service_role;"));
  assert.ok(code.includes("GRANT SELECT, INSERT, UPDATE ON public.admin_nav_prefs TO authenticated;"));
  assert.doesNotMatch(code, /GRANT[^;]*TO anon|GRANT[^;]*DELETE/);
  const pols = [...code.matchAll(/CREATE POLICY (admin_nav_prefs_\w+) ON public\.admin_nav_prefs FOR (\w+) TO (\w+)([\s\S]*?);/g)];
  assert.deepEqual(pols.map((p) => [p[2], p[3]]), [["SELECT", "authenticated"], ["INSERT", "authenticated"], ["UPDATE", "authenticated"]]);
  for (const p of pols) {
    assert.match(p[4], /\(SELECT public\.is_mapa_admin\(\)\) AND admin_email = lower\(\(SELECT auth\.jwt\(\) ->> 'email'\)\)/, p[1]);
  }
  assert.match(pols[2][4], /USING[\s\S]*WITH CHECK/, "mise a jour : avant et apres, sa propre ligne");
});
test("tableau de controle final, lecture seule : existe, RLS active, regles, OK ou A VERIFIER pour chaque objet", () => {
  const tail = code.slice(code.indexOf("COMMIT;"));
  assert.match(tail, /WITH elements\(ordre, objet, existe, rls_active, regles, conforme\)/);
  assert.match(tail, /AS existe/);
  assert.match(tail, /AS rls_active/);
  assert.match(tail, /\bregles,/);
  assert.match(tail, /'OK' ELSE 'A VERIFIER'/);
  assert.ok(tail.includes("'table admin_nav_prefs (ordre du menu)'") && tail.includes("admin_alerts (pause du Controle Google"));
  const bareTail = bare.slice(bare.indexOf("COMMIT;")).replace(/NOTIFY pgrst, '';/, "");
  assert.doesNotMatch(bareTail, /\b(CREATE|ALTER|GRANT|REVOKE|INSERT|UPDATE|DELETE|DROP)\b/);
});
test("accord avec le code : colonnes et cle de pause utilisees par le site", () => {
  const prefs = read("lib/admin/nav-prefs.ts");
  assert.match(prefs, /NAV_PREFS_TABLE = "admin_nav_prefs"/);
  // 27 dec. 2026 : l'ordre de l'ancien menu (nav_order) n'est plus lu ni
  // ecrit ; la table sert encore au theme de couleurs (colonne fond).
  // Commentaires retires : le mot peut y etre explique, jamais dans le code.
  const prefsCode = prefs.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.match(prefsCode, /export async function saveFond\(/, "le code est bien garde");
  assert.doesNotMatch(prefsCode, /nav_order/);
  assert.doesNotMatch(prefsCode, /select\("\*"\)|select\(\)/, "aucune lecture de toutes les colonnes");
  assert.match(prefs, /select\("fond"\)\.eq\("admin_email", key\)/);
  assert.match(prefs, /upsert\(\{ admin_email: key, fond, updated_at: now\.toISOString\(\) \}, \{ onConflict: "admin_email" \}\)/);
  assert.match(prefs, /trim\(\)\.toLowerCase\(\)/, "adresse en minuscules, comme la regle");
  const store = read("lib/pilotage/index-requests-store.ts");
  assert.match(store, /INDEX_PAUSE_KEY = "controle_index_pause"/);
  assert.ok(sql.includes("'controle_index_pause'"));
  const sql44 = read("supabase/sql/44_etape0.sql");
  assert.match(sql44, /CREATE TABLE IF NOT EXISTS public\.admin_alerts \(\s*key\s+TEXT PRIMARY KEY[\s\S]*detail\s+JSONB/);
  assert.match(sql44, /admin_alerts_admin_insert ON public\.admin_alerts FOR INSERT TO authenticated WITH CHECK \(public\.is_mapa_admin\(\)\)/);
  assert.match(sql44, /admin_alerts_admin_update ON public\.admin_alerts FOR UPDATE TO authenticated/);
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
