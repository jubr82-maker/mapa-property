// Etape 1, phase 10 (dec. 2026) : controle du fichier SQL 45, jamais execute
// par Claude. Lecture du texte, accord avec le code du site, et regles de
// masquage rejouees en JavaScript pour les comparer a lib/security/mask-pii.ts.
// Lancement : node --import tsx scripts/test-etape1-sql.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { maskPii } from "../lib/security/mask-pii";
import { PURGE_FUNCTIONS } from "../lib/pilotage/config";
import { JOURNAL_ACTIONS } from "../lib/security/journal";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const sql = read("supabase/sql/45_securite.sql");
const code = sql.replace(/^\s*--.*$/gm, "");
const body = code.slice(0, code.indexOf("COMMIT;"));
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

const TABLES = ["rate_limits", "admin_connections", "security_journal", "csp_reports"];
const SERVER = ["rate_limit_hit", "rate_limits_purge", "admin_connections_purge", "security_journal_add", "csp_report_add", "elena_purge_logs"];
const OWNER = ["security_journal_lock", "security_journal_purge", "pii_mask", "elena_mask_logs", "views_rehash"];
/** Texte d'une fonction, de CREATE a la fin de son corps. */
const fnText = (name: string) => {
  const from = code.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  assert.ok(from > 0, name);
  return code.slice(from, code.indexOf("CREATE ", from + 10));
};

test("tout ce que les phases demandent est la, rejouable", () => {
  for (const t of TABLES) assert.ok(code.includes(`CREATE TABLE IF NOT EXISTS public.${t} (`), t);
  for (const f of [...SERVER, ...OWNER]) assert.ok(code.includes(`CREATE OR REPLACE FUNCTION public.${f}(`), f);
  assert.equal((code.match(/CREATE (TABLE|INDEX)(?! IF NOT EXISTS)/g) ?? []).length, 0);
  assert.equal((code.match(/CREATE FUNCTION/g) ?? []).length, 0);
  for (const m of code.matchAll(/CREATE POLICY (\w+) ON (public\.\w+)/g)) assert.ok(code.includes(`DROP POLICY IF EXISTS ${m[1]} ON ${m[2]};`), m[1]);
  for (const m of code.matchAll(/CREATE TRIGGER (\w+)/g)) assert.ok(code.includes(`DROP TRIGGER IF EXISTS ${m[1]} ON`), m[1]);
  assert.ok(/BEGIN;[\s\S]*COMMIT;/.test(code));
});
test("RLS sur chaque table, lecture is_mapa_admin, aucun droit pour le public", () => {
  for (const t of TABLES) {
    assert.ok(code.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`), t);
    assert.ok(code.includes(`REVOKE ALL ON public.${t} FROM PUBLIC, anon, authenticated, service_role;`), t);
    assert.ok(code.includes(`CREATE POLICY ${t}_admin_read ON public.${t} FOR SELECT TO authenticated USING ((SELECT public.is_mapa_admin()));`), t);
  }
  assert.ok(!/GRANT[^;]*\bTO\b[^;]*\b(anon|PUBLIC)\b/.test(code));
  assert.equal((code.match(/CREATE POLICY/g) ?? []).length, TABLES.length, "aucune regle d'ecriture");
  // Seul droit d'ecriture directe : l'ajout d'une connexion par le serveur.
  const writes = [...code.matchAll(/GRANT ([A-Z, ]+) ON public\.(\w+) TO ([\w, ]+);/g)].filter((m) => m[1] !== "SELECT").map((m) => m.slice(1, 4).join("|"));
  assert.deepEqual(writes, ["INSERT|admin_connections|service_role"]);
});
test("fonctions : fermees a tous, rouvertes au serveur pour les six qu'il appelle, search_path fixe", () => {
  for (const f of [...SERVER, ...OWNER]) {
    assert.ok(new RegExp(`REVOKE ALL ON FUNCTION public\\.${f}\\([A-Z, ]*\\) FROM PUBLIC, anon, authenticated, service_role;`).test(code), f);
    assert.ok(fnText(f).includes("SET search_path = pg_catalog, public, pg_temp"), f);
  }
  const granted = [...code.matchAll(/GRANT EXECUTE ON FUNCTION public\.(\w+)\([A-Z, ]*\) TO ([\w, ]+);/g)];
  assert.deepEqual(granted.map((m) => m[1]).sort(), [...SERVER].sort());
  assert.ok(granted.every((m) => m[2] === "service_role"));
  for (const f of OWNER) assert.ok(!fnText(f).includes("SECURITY DEFINER"), f);
});
test("journal : ajout seulement, verrou sur modification, suppression et vidage", () => {
  const lock = fnText("security_journal_lock");
  assert.match(lock, /IF TG_OP = 'DELETE' THEN\s+IF OLD\.created_at < now\(\) - INTERVAL '3 years' THEN\s+RETURN OLD;/);
  assert.match(lock, /RAISE EXCEPTION/);
  assert.match(code, /BEFORE UPDATE OR DELETE ON public\.security_journal\s+FOR EACH ROW/);
  assert.match(code, /BEFORE TRUNCATE ON public\.security_journal\s+FOR EACH STATEMENT/);
  assert.equal((code.match(/INSERT INTO public\.security_journal/g) ?? []).length, 1);
});
test("executer le fichier ne modifie aucune donnee : effacements et mises a jour seulement dans les fonctions", () => {
  const outside = body.replace(/AS \$(mask)?\$[\s\S]*?\$(mask)?\$;/g, "");
  assert.ok(!/\b(DELETE FROM|UPDATE public|INSERT INTO|TRUNCATE public|DROP (TABLE|COLUMN)|ALTER COLUMN)\b/.test(outside), outside.match(/\b(DELETE FROM|UPDATE public|INSERT INTO|DROP TABLE).*/)?.[0]);
  assert.ok(!/SELECT public\.(elena_mask_logs|views_rehash)\(\)/.test(code), "lancees a part, apres la mise en ligne");
  assert.match(sql, /SELECT public\.elena_mask_logs\(\) AS questions_masquees, public\.views_rehash\(\) AS vues_mises_a_jour;/);
  assert.ok(!/DROP (TABLE|COLUMN)/.test(sql), "aucune suppression, meme en commentaire");
});
test("accord avec le code du site : fonctions, parametres, colonnes, valeurs", () => {
  for (const f of PURGE_FUNCTIONS.filter((x) => x !== "controle_results_purge")) assert.ok(SERVER.includes(f) && /RETURNS INTEGER/.test(fnText(f)), f);
  const params = (file: string, fn: string) => [...(read(file).match(new RegExp(`rpc\\("${fn}", \\{([\\s\\S]*?)\\}\\)`))?.[1] ?? "").matchAll(/(p_\w+):/g)].map((m) => m[1]);
  for (const [file, fn] of [["lib/rate-limit.ts", "rate_limit_hit"], ["lib/security/journal.ts", "security_journal_add"], ["lib/security/csp-reports.ts", "csp_report_add"]]) {
    const inSql = [...(fnText(fn).match(/\(([^)]*)\)/)?.[1] ?? "").matchAll(/(p_\w+) /g)].map((m) => m[1]);
    assert.ok(inSql.length >= 2, fn);
    assert.deepEqual(params(file, fn).sort(), inSql.sort(), fn);
  }
  assert.match(fnText("rate_limit_hit"), /RETURNS TABLE \(allowed BOOLEAN, remaining INTEGER, reset_in_ms BIGINT\)/);
  const table = (t: string) => code.slice(code.indexOf(`public.${t} (`), code.indexOf(");", code.indexOf(`public.${t} (`)));
  for (const c of "id,created_at,step,result,account,reason,browser,system,country,new_device,device_hash,network_hash".split(",")) assert.match(table("admin_connections"), new RegExp(`\\n\\s+${c} `), c);
  for (const c of "id,created_at,actor,action,detail,target_type,target_id,item_count".split(",")) assert.match(table("security_journal"), new RegExp(`\\n\\s+${c} `), c);
  for (const c of "directive,source,hits,first_seen,last_seen".split(",")) assert.match(table("csp_reports"), new RegExp(`\\n\\s+${c} `), c);
  assert.ok(table("security_journal").includes(`action IN (${JOURNAL_ACTIONS.map((a) => `'${a}'`).join(", ")})`));
  for (const v of ["'password', 'code', 'passkey', 'direct'", "'ok', 'partial', 'refused', 'blocked'"]) assert.ok(table("admin_connections").includes(v));
  // Restauration d'une sauvegarde : les numeros d'origine doivent etre acceptes.
  assert.ok(!/GENERATED ALWAYS/.test(code));
});
test("Elena : purge a 90 jours ; vues : sel au hasard, lignes v1 et v2 laissees", () => {
  assert.match(fnText("elena_purge_logs"), /DELETE FROM public\.chatbot_logs WHERE created_at < now\(\) - INTERVAL '90 days'/);
  assert.match(fnText("elena_mask_logs"), /SET question = public\.pii_mask\(question\)\s+WHERE question IS DISTINCT FROM public\.pii_mask\(question\)/);
  const v = fnText("views_rehash");
  assert.match(v, /gen_random_uuid\(\)/);
  assert.match(v, /WHERE visitor_hash !~ '\^v\[12\]'/);
  assert.match(read("lib/security/fingerprint.ts"), /`v2\$\{/);
});
test("masquage SQL : meme resultat que le site sur des exemples inventes, dans les trois langues", () => {
  const rules = [...fnText("pii_mask").matchAll(/regexp_replace\(s, '((?:[^']|'')*)', '((?:[^']|'')*)', '(g|gi)'\)/g)].map((m) => ({
    // Ecriture Postgres vers JavaScript : \y = limite de mot, [:alpha:] = lettre.
    re: new RegExp(m[1].replace(/''/g, "'").replace(/\\y/g, "\\b").replace(/\[:alpha:\]/g, "\\p{L}"), m[3] + (/\[:alpha:\]/.test(m[1]) ? "u" : "")),
    to: m[2].replace(/\\1/g, "$1"),
  }));
  assert.equal(rules.length, 12);
  const mask = (s: string) => rules.reduce((x, r) => x.replace(r.re, r.to), s);
  const samples = [
    "Bonjour, je m'appelle Jeanne Fictive, mail jeanne.fictive@test.invalid, tel +352 621 000 000, j'habite 12 rue des Exemples, L-1234 Luxembourg, IBAN LU28 0019 4006 4475 0000",
    "Mon nom est Testeur", "Numéro de compte 1234-5678-9012",
    "Hi, my name is John Placeholder, call me on 0044 20 0000 0000, I live at 221B Example Street", "I'm called Testy",
    "Guten Tag, ich heiße Anna Beispiel, ich wohne in der Musterstraße 12, 3450 Dudelange. Kontonummer 1234567890123", "Mein Name ist Fiktiv", "ich heisse Muster",
    "Je cherche un appartement à 750 000 € de 120 m2", "budget 1 250 000 euros", "Quels sont vos honoraires ?", "Haus in Esch für 900.000 €", "3 bedrooms under 2 500 EUR",
    "appelez le 51 23 45", "I'm Anna Fictive", "ich bin Peter Muster", "Je suis Marie Inventee",
    "I'm interested in a flat", "je suis intéressé", "Ich bin Käufer", "budget 12 500", "L-3450 Dudelange", "Je m’appelle Zoé et je cherche une maison",
  ];
  for (const s of samples) {
    assert.equal(mask(s), maskPii(s), s);
    assert.equal(mask(mask(s)), mask(s), `relancer ne change rien : ${s}`);
  }
});
test("controle final : OK ou MANQUANT, toutes les tables, RLS absente en premier avec À CORRIGER", () => {
  const last = code.slice(code.indexOf("COMMIT;"));
  assert.equal((last.match(/^\s*\(\d+, '/gm) ?? []).length, 22);
  assert.match(last, /CASE WHEN e\.present THEN 'OK' ELSE 'MANQUANT' END AS resultat/);
  assert.match(last, /WHERE c\.relnamespace = 'public'::regnamespace AND c\.relkind IN \('r', 'p'\)/);
  assert.match(last, /CASE WHEN NOT t\.rls THEN 'À CORRIGER'/);
  assert.match(last, /ORDER BY CASE resultat WHEN 'À CORRIGER' THEN 0 WHEN 'MANQUANT' THEN 1/);
  assert.match(last, /SELECT rubrique, element, resultat, rls_active, nombre_de_regles, acces_du_public/);
  assert.equal((last.match(/;/g) ?? []).length, 3, "COMMIT, NOTIFY, puis un seul tableau");
});
test("parentheses et guillemets equilibres, sans tiret long ni moyen", () => {
  assert.ok(!/[–—]/.test(sql));
  // Hors commentaires et textes entre apostrophes.
  const bare = code.replace(/'(?:[^']|'')*'/g, "''");
  assert.ok(!/'(?!')/.test(bare.replace(/''/g, "")), "apostrophe ouverte");
  let depth = 0;
  for (const ch of bare) {
    if (ch === "(") depth++;
    if (ch === ")") assert.ok(--depth >= 0);
  }
  assert.equal(depth, 0);
  assert.equal((bare.match(/\$\$/g) ?? []).length % 2, 0);
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
