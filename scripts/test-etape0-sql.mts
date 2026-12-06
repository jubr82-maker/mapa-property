// Etape 0, phase 10 (dec. 2026) : controle statique du fichier SQL 44
// (jamais execute par Claude). Lancement : node --import tsx scripts/test-etape0-sql.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sql = readFileSync(join(import.meta.dirname, "..", "supabase/sql/44_etape0.sql"), "utf8");
const code = sql.replace(/--.*$/gm, "");
let pass = 0;
let fail = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

test("un seul fichier : tout ce dont les phases ont besoin", () => {
  for (const t of ["admin_alerts", "elena_unanswered", "email_preferences", "claude_usage", "cron_runs"]) assert.ok(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${t} \\(`).test(code), t);
  assert.ok(/FUNCTION public\.email_preferences_get\(p_token TEXT\)/.test(code) && /FUNCTION public\.email_preferences_set\(p_token TEXT, p_topics TEXT\[\], p_unsubscribe_all BOOLEAN\)/.test(code));
  assert.ok(/status = 'sold'/.test(code) && /status_banner = CASE WHEN transaction = 'rent' THEN 'rented' ELSE 'sold' END/.test(code), "Vendu -> Publie avec bandeau");
  assert.ok(/'\{facts,parking_indoor\}'/.test(code) && /'\{facts,monthly_charges\}'/.test(code) && /'\{written,fr,highlights\}'/.test(code) && /'\{written,fr,affectation\}'/.test(code) && /living_surface = surface/.test(code), "reprise des champs fusionnes");
});
test("rejouable sans erreur : IF NOT EXISTS, DROP POLICY IF EXISTS, OR REPLACE, copie unique", () => {
  for (const m of code.matchAll(/CREATE (TABLE|INDEX)(?! IF NOT EXISTS)(?! public\.properties_sauvegarde)/g)) assert.fail(`sans IF NOT EXISTS : ${m[0]}`);
  for (const m of code.matchAll(/CREATE POLICY (\w+) ON (public\.\w+)/g)) assert.ok(code.includes(`DROP POLICY IF EXISTS ${m[1]} ON ${m[2]}`) || /IF NOT EXISTS \(SELECT 1 FROM pg_policies/.test(code), m[1]);
  assert.ok(/CREATE OR REPLACE FUNCTION public\.email_preferences_get/.test(code) && /CREATE OR REPLACE FUNCTION public\.email_preferences_set/.test(code));
  assert.ok(/to_regclass\('public\.properties_sauvegarde_etape0_20261206'\) IS NULL/.test(code));
});
test("RLS admin (is_mapa_admin) sur chaque nouvelle table ; public : fonctions par jeton seulement", () => {
  for (const t of ["admin_alerts", "elena_unanswered", "email_preferences"]) {
    assert.ok(code.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`), t);
    assert.ok(code.includes(`REVOKE ALL ON public.${t} FROM anon, authenticated`), t);
    assert.ok(new RegExp(`CREATE POLICY ${t}_admin_read ON public\\.${t} FOR SELECT TO authenticated USING \\(public\\.is_mapa_admin\\(\\)\\)`).test(code), t);
  }
  assert.ok(/SECURITY DEFINER\s+SET search_path = public/.test(code));
  assert.ok(/GRANT EXECUTE ON FUNCTION public\.email_preferences_get\(TEXT\) TO anon/.test(code));
  assert.ok(!/GRANT [A-Z, ]+ ON public\.\w+ TO anon/.test(code), "aucun droit direct pour anon");
});
test("rien n'est supprime : aucune colonne ni donnee effacee", () => {
  assert.ok(!/\bDROP (TABLE|COLUMN)\b|\bDELETE FROM\b|\bTRUNCATE\b/i.test(code));
  assert.ok(/CREATE TABLE public\.properties_sauvegarde_etape0_20261206 AS TABLE public\.properties/.test(code));
});
test("tableau de controle final : chaque element, OK ou MANQUANT", () => {
  const last = code.slice(code.lastIndexOf("COMMIT;"));
  assert.ok(/CASE WHEN present THEN 'OK' ELSE 'MANQUANT' END AS resultat/.test(last));
  assert.ok((last.match(/^\s*\(\d+, '/gm) ?? []).length >= 15);
});
test("sans tiret long ni moyen", () => assert.ok(!/[–—]/.test(sql)));
console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
