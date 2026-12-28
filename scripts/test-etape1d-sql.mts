// Etape 1D (dec. 2026) : fichiers SQL 48 et 48b (jamais executes par Claude),
// accord avec le code du site. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1d-sql.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const sql = read("supabase/sql/48_etape1d.sql");
const code = sql.replace(/^\s*--.*$/gm, "");
const bare = code.replace(/'[^']*'/g, "''");
const sqlB = read("supabase/sql/48b_suppression_copies_anciennes.sql");
const codeB = sqlB.replace(/^\s*--.*$/gm, "");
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

const COPIES = [
  "chatbot_logs_sauvegarde_20261005",
  "property_views_sauvegarde_20261005",
  "tracking_events_sauvegarde_20261005",
  "tmp_property_images_import_sauvegarde_20261005",
  "leads_backup_20261002",
  "estimation_requests_backup_20261002",
  "mandats_backup_20261002",
  "offmarket_requests_backup_20261002",
  // Audit du 28 dec. 2026 (A11) : les deux copies oubliees.
  "leads_notifications_backup_20261002",
  "mapa_historical_sales_sauvegarde_agent_20261006",
];

// ------------------------------------------------------------------ 48
test("48 : rejouable (colonnes si absentes, garde retiree avant d'etre recreee, fonctions remplacees), tout ou rien", () => {
  assert.doesNotMatch(code, /CREATE TABLE|CREATE (UNIQUE )?INDEX(?! IF NOT EXISTS)|ADD COLUMN(?! IF NOT EXISTS)|CREATE FUNCTION/);
  for (const m of code.matchAll(/CREATE TRIGGER (\w+)\s+BEFORE [^;]*? ON ([\w.]+)/g)) {
    const drop = code.indexOf(`DROP TRIGGER IF EXISTS ${m[1]} ON ${m[2]};`);
    assert.ok(drop > 0 && drop < m.index!, `${m[1]} ${m[2]}`);
  }
  assert.match(code, /^\s*BEGIN;[\s\S]*\nCOMMIT;/);
});
test("48 : trois colonnes date, vides par defaut, sur les tables reellement lues par le site", () => {
  for (const [t, c] of [["reviews", "reviewed_at"], ["leads", "seen_at"], ["arcova_waitlist", "seen_at"]]) {
    assert.ok(code.includes(`ALTER TABLE public.${t} ADD COLUMN IF NOT EXISTS ${c} TIMESTAMPTZ;`), `${t}.${c}`);
    assert.ok(code.includes(`table_name = '${t}' AND column_name = '${c}'`), `${t}.${c} : verifiee avant`);
  }
  assert.doesNotMatch(code, /ADD COLUMN[^;]*DEFAULT/i, "vide par defaut");
  assert.ok(read("app/admin/liste-attente/page.tsx").includes('.from("leads")'));
  assert.ok(read("app/admin/arcova/page.tsx").includes('.from("arcova_waitlist")'));
});
test("48 : existant marque relu ou vu une seule fois, a la creation de la colonne (rejouer ne vide pas les pastilles)", () => {
  const blocks = [...code.matchAll(/IF to_regclass\('public\.(\w+)'\) IS NOT NULL\s+AND NOT EXISTS \(SELECT 1 FROM information_schema\.columns[\s\S]*?END IF;/g)];
  assert.equal(blocks.length, 3);
  const want: Record<string, string> = {
    reviews: "UPDATE public.reviews SET reviewed_at = now() WHERE reviewed_at IS NULL;",
    leads: "UPDATE public.leads SET seen_at = now() WHERE seen_at IS NULL AND type = 'waitlist';",
    arcova_waitlist: "UPDATE public.arcova_waitlist SET seen_at = now() WHERE seen_at IS NULL;",
  };
  for (const b of blocks) {
    assert.ok(b[0].includes(want[b[1]]), b[1]);
    assert.ok(b[0].indexOf("ADD COLUMN") < b[0].indexOf("UPDATE"), b[1]);
  }
  assert.equal((bare.match(/\bUPDATE public\./g) ?? []).length, 3, "aucune autre ecriture de donnees");
});
test("48 : aucune donnee ni colonne supprimee ou renommee ; regles d'acces existantes intactes", () => {
  assert.doesNotMatch(sql, /DROP (TABLE|COLUMN)|RENAME/i, "meme en commentaire");
  assert.doesNotMatch(bare, /TRUNCATE|DELETE FROM|INSERT INTO/i);
  assert.doesNotMatch(code, /POLICY|GRANT |ROW LEVEL SECURITY|ALTER TABLE public\.\w+ (?!ADD COLUMN IF NOT EXISTS)/, "aucune regle d'acces touchee");
  assert.equal((code.match(/REVOKE /g) ?? []).length, 2, "seulement les deux fonctions de garde fermees");
  assert.ok(code.includes("REVOKE ALL ON FUNCTION public.mapa_guard_reviewed_at() FROM PUBLIC, anon, authenticated;"));
  assert.ok(code.includes("REVOKE ALL ON FUNCTION public.mapa_guard_seen_at() FROM PUBLIC, anon, authenticated;"));
});
test("48 : seul un administrateur (ou le serveur du site) ecrit ces colonnes ; sinon vide a l'ajout, inchangee ensuite", () => {
  for (const [fn, col] of [["mapa_guard_reviewed_at", "reviewed_at"], ["mapa_guard_seen_at", "seen_at"]]) {
    const i = code.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}()`);
    const body = code.slice(i, code.indexOf("END $$;", i));
    assert.match(body, /SET search_path = pg_catalog, public, pg_temp/);
    assert.doesNotMatch(body, /SECURITY DEFINER/);
    assert.match(body, /current_user IN \('postgres', 'service_role', 'supabase_admin'\)/);
    assert.match(body, /COALESCE\(public\.is_mapa_admin\(\), false\)/);
    assert.match(body, new RegExp(`IF TG_OP = 'INSERT' THEN\\s+NEW\\.${col} := NULL;\\s+ELSE\\s+NEW\\.${col} := OLD\\.${col};`));
  }
  assert.match(code, /CREATE TRIGGER mapa_guard_reviewed_at\s+BEFORE INSERT OR UPDATE OF reviewed_at ON public\.reviews\s+FOR EACH ROW EXECUTE FUNCTION public\.mapa_guard_reviewed_at\(\);/);
  for (const t of ["leads", "arcova_waitlist"]) {
    assert.match(code, new RegExp(`CREATE TRIGGER mapa_guard_seen_at\\s+BEFORE INSERT OR UPDATE OF seen_at ON public\\.${t}\\s+FOR EACH ROW EXECUTE FUNCTION public\\.mapa_guard_seen_at\\(\\);`), t);
  }
  // Le site ecrit avec la cle de service (liste d'attente, ARCOVA) ou la session admin (avis).
  assert.ok(read("app/admin/liste-attente/page.tsx").includes("const supabase = supabaseService();"));
  assert.ok(read("app/admin/arcova/page.tsx").includes("const supabase = supabaseService();"));
  assert.ok(read("app/admin/reviews/actions.ts").includes("markReviewsReviewed(admin.supabase, id)"));
});
test("48 : tableau de controle final, lecture seule, OK ou A VERIFIER pour chaque element", () => {
  const tail = code.slice(code.indexOf("COMMIT;"));
  assert.match(tail, /'OK' ELSE 'A VERIFIER'/);
  for (const k of ["'colonne '", "'garde '", "fonction is_mapa_admin", "fonctions de garde fermees au public"]) assert.ok(tail.includes(k), k);
  const bareTail = bare.slice(bare.indexOf("COMMIT;")).replace(/NOTIFY pgrst, '';/, "");
  assert.doesNotMatch(bareTail, /\b(CREATE|ALTER|GRANT|REVOKE|INSERT|UPDATE|DELETE|DROP)\b/);
  assert.match(tail, /ORDER BY COALESCE\(conforme, false\), ordre;/, "lignes A VERIFIER en haut");
});
test("48 : accord avec le code (memes colonnes et valeurs)", () => {
  const m = read("lib/admin/seen-marks.ts");
  const p = read("lib/admin/pending-counts.ts");
  assert.ok(m.includes("update({ seen_at: now.toISOString() }") && m.includes('q = q.eq("type", "waitlist")'));
  assert.ok(m.includes("update({ reviewed_at: now.toISOString() })"));
  assert.ok(p.includes('head("leads").eq("type", "waitlist").is("seen_at", null)'));
  assert.ok(p.includes('head("arcova_waitlist").is("seen_at", null)'));
  assert.ok(p.includes('head("reviews").is("reviewed_at", null)'));
});

// ----------------------------------------------------------------- 48b
test("48b : fichier separe, avertissement en clair en tete, les dix copies et elles seules", () => {
  assert.equal(sqlB.split("\n")[1], "-- Suppression définitive. Une copie chiffrée existe dans les sauvegardes de nuit tant qu'elles sont conservées.");
  assert.doesNotMatch(sql, /_sauvegarde_20261005|_backup_20261002/, "rien dans le 48");
  const listed = [...codeB.matchAll(/\(\d+, '(\w+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(listed, COPIES);
  assert.ok(sqlB.includes("CONFIRMATION EXPLICITE"));
});
test("48b : nombre de lignes et dependances (vues, fonctions, regles) releves AVANT toute suppression", () => {
  const inv = codeB.indexOf("CREATE TEMP TABLE copies_48b AS");
  const del = codeB.indexOf("DROP TABLE public.%I");
  assert.ok(inv > 0 && del > inv);
  const invBlock = codeB.slice(inv, codeB.indexOf("BEGIN;"));
  assert.match(invBlock, /query_to_xml\(format\('SELECT count\(\*\) AS n FROM public\.%I', t\.nom\)/);
  assert.match(invBlock, /AS lignes/);
  assert.match(invBlock, /pg_rewrite[\s\S]*AS vues/);
  assert.match(invBlock, /pg_proc[\s\S]*AS fonctions/);
  assert.match(invBlock, /pg_policies[\s\S]*pg_constraint[\s\S]*pg_rules[\s\S]*AS regles/);
  assert.match(invBlock, /SET action = 'NON SUPPRIMEE : dependance trouvee'\s+WHERE existe AND \(vues <> '' OR fonctions <> '' OR regles <> ''\)/);
  assert.match(invBlock, /SELECT nom AS copie, existe, lignes, vues, fonctions, regles, action\s+FROM copies_48b/, "inventaire affiche");
});
test("48b : une seule dependance = rien n'est supprime, et c'est signale ; sinon suppression sans CASCADE", () => {
  const doBlock = codeB.slice(codeB.indexOf("DO $$"), codeB.indexOf("END $$;"));
  const stop = doBlock.indexOf("IF bloquees > 0 THEN");
  const loop = doBlock.indexOf("FOR r IN");
  assert.ok(stop > 0 && loop > stop && doBlock.slice(stop, loop).includes("RETURN;"));
  assert.ok(doBlock.slice(stop, loop).includes("RAISE WARNING"));
  assert.ok(doBlock.includes("RAISE NOTICE 'Suppression de public.% (% lignes)', r.nom, r.lignes;"));
  assert.ok(doBlock.includes("EXECUTE format('DROP TABLE public.%I RESTRICT', r.nom);"));
  assert.doesNotMatch(codeB, /CASCADE/i);
  assert.equal((codeB.match(/DROP TABLE/g) ?? []).length, 2, "la table temporaire et la suppression dans la boucle");
  assert.match(codeB, /DROP TABLE IF EXISTS pg_temp\.copies_48b;/);
  assert.doesNotMatch(codeB.replace(/'[^']*'/g, "''"), /\b(DELETE FROM|TRUNCATE|INSERT INTO|ALTER TABLE|GRANT|REVOKE|POLICY)\b/i);
  assert.match(codeB, /^BEGIN;[\s\S]*^COMMIT;/m);
});
test("48b : tableau final, une ligne par copie, lignes avant suppression et action", () => {
  const tail = codeB.slice(codeB.lastIndexOf("COMMIT;"));
  assert.match(tail, /lignes AS lignes_avant_suppression/);
  assert.match(tail, /\baction,/);
  assert.match(tail, /'OK' ELSE 'A VERIFIER'/);
});
test("48b : le code du site ne lit ni n'ecrit aucune de ces copies", () => {
  const files = ["lib/data.ts", "lib/admin/pending-counts.ts", "scripts/backup-supabase-to-r2.mjs"];
  for (const f of files) for (const t of COPIES) assert.ok(!read(f).includes(t), `${f} ${t}`);
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
