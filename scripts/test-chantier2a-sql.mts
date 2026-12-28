// Chantier 2A (dec. 2026) : fichier SQL 49 (jamais execute par Claude),
// accord avec le code (listes fermees, champs chiffres). Sans reseau.
// Lancement : node --import tsx scripts/test-chantier2a-sql.mts
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LISTES_SQL, LISTES_TABLEAUX_SQL } from "../lib/conformite/listes";
import { CHAMPS_CHIFFRES } from "../lib/conformite/chiffrement";

const sql = readFileSync(join(import.meta.dirname, "..", "supabase/sql/49_crm_conformite.sql"), "utf8");
const code = sql.replace(/^\s*--.*$/gm, "");
// Chantier 2B : le SQL 50 complete certaines listes et ajoute des champs chiffres.
const code50 = readFileSync(join(import.meta.dirname, "..", "supabase/sql/50_chantier2b.sql"), "utf8").replace(/^\s*--.*$/gm, "");
// Avant la mise en ligne : le SQL 51 ajoute « creme » au domaine admin_fond_ecran (onglet « Mes couleurs »).
const code51 = readFileSync(join(import.meta.dirname, "..", "supabase/sql/51_avant_mise_en_ligne.sql"), "utf8").replace(/^\s*--.*$/gm, "");
// Contact complet (dec. 2026) : SQL 53 (adresse en 4 champs) et 54 (fiche complete, note de presse).
// SQL 55 (Documents exacts) : lu s'il existe (colonnes chiffrees ajoutees).
// Import Apimo (SQL 57) et fiche KYC en 4 etapes (SQL 58) : lus s'ils existent (listes completees, champs chiffres).
const code5354 = ["53_fiche_contact.sql", "54_contact_complet.sql", "55_documents_exacts.sql", "57_import_apimo.sql", "58_fiche_kyc_4_etapes.sql", "59_import_apimo_complet.sql", "60_emails_crm.sql"]
  .filter((f) => existsSync(join(import.meta.dirname, "..", "supabase/sql", f)))
  .map((f) => readFileSync(join(import.meta.dirname, "..", "supabase/sql", f), "utf8").replace(/^\s*--.*$/gm, ""))
  .join("\n");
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

const TABLES = [
  "crm_contacts", "crm_affaires", "crm_parties", "kyc_dossiers", "kyc_beneficiaires", "kyc_pieces", "kyc_filtrages",
  "sanctions_listes", "sanctions_entrees", "kyc_alertes", "conformite_reglages", "registre_formations",
  "registre_controles_internes", "registre_demandes_autorites", "registre_incidents_donnees", "registre_veille",
  "registre_reprise_dossiers", "journal_acces_conformite", "envois_documents_client", "conformite_compteurs",
];

test("listes fermees : chaque domaine SQL a exactement les valeurs de lib/conformite/listes.ts", () => {
  const found = new Map<string, string[]>();
  // SQL 49, 50 puis 51 : la derniere definition d'un domaine l'emporte (comme en base).
  const code57 = existsSync(join(import.meta.dirname, "..", "supabase/sql/57_import_apimo.sql"))
    ? readFileSync(join(import.meta.dirname, "..", "supabase/sql/57_import_apimo.sql"), "utf8").replace(/^\s*--.*$/gm, "")
    : "";
  // E-mails clients (SQL 60) : langue « lb », actions et objet du journal.
  const code60 = existsSync(join(import.meta.dirname, "..", "supabase/sql/60_emails_crm.sql"))
    ? readFileSync(join(import.meta.dirname, "..", "supabase/sql/60_emails_crm.sql"), "utf8").replace(/^\s*--.*$/gm, "")
    : "";
  for (const c of [code, code50, code51, code57, code60]) {
    for (const m of c.matchAll(/\('(\w+)', ARRAY\[([^\]]*)\]\)/g)) {
      found.set(m[1], [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]));
    }
  }
  for (const [nom, vals] of Object.entries(LISTES_SQL)) {
    assert.deepEqual(found.get(nom), [...vals], `domaine ${nom}`);
  }
  assert.equal(found.size, Object.keys(LISTES_SQL).length, "domaine SQL en trop");
  assert.match(code, /= 32,/, "le controle du SQL 49 compte ses 32 domaines");
  assert.equal(Object.keys(LISTES_SQL).length, 38, "32 domaines du SQL 49 et 6 nouveaux du SQL 50");
  // Colonnes tableau du SQL 50 : meme liste que le code, dans le meme ordre.
  for (const [contrainte, vals] of Object.entries(LISTES_TABLEAUX_SQL)) {
    const m = code50.match(new RegExp(`${contrainte}\\s+CHECK \\(\\w+ <@ ARRAY\\[([^\\]]*)\\]`));
    assert.ok(m, contrainte);
    assert.deepEqual([...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]), [...vals], contrainte);
  }
});

test("toutes les tables : creation rejouable, RLS activee, retirees au public", () => {
  for (const t of TABLES) {
    assert.match(code, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${t} \\(`), t);
    assert.ok(code.includes(`'${t}'`), `${t} dans la boucle RLS ou le controle`);
  }
  assert.match(code, /ENABLE ROW LEVEL SECURITY', t\)/);
  assert.match(code, /REVOKE ALL ON public\.%I FROM PUBLIC, anon', t\)/);
  assert.ok(!/CREATE TABLE public\./.test(code), "CREATE TABLE sans IF NOT EXISTS");
});

test("regles d'acces : seulement is_mapa_admin(), alertes seulement responsables", () => {
  const policies = [...code.matchAll(/CREATE POLICY (\w+) ON ([\w.%]+)[^;]*;/g)].map((m) => m[0]);
  assert.ok(policies.length >= 8);
  for (const p of policies) assert.match(p, /is_mapa_admin\(\)|is_conformite_responsable\(\)/, p.slice(0, 80));
  const alertes = policies.filter((p) => p.includes("public.kyc_alertes"));
  assert.equal(alertes.length, 1);
  assert.match(alertes[0], /is_conformite_responsable/);
  assert.ok(!/kyc_alertes[^;]*is_mapa_admin\(\)\)\) WITH/.test(code));
  // La liste « tout pour l'administrateur » n'inclut ni les alertes ni le journal.
  const adminTout = code.match(/Tables de travail[\s\S]*?LOOP/)?.[0] ?? "";
  assert.ok(!adminTout.includes("'kyc_alertes'") && !adminTout.includes("'journal_acces_conformite'"));
  assert.match(code, /lower\(auth\.email\(\)\) IN \(lower\(COALESCE\(r\.responsable_email/);
});

test("le dossier client ne pointe jamais vers une alerte", () => {
  const dossiers = code.match(/CREATE TABLE IF NOT EXISTS public\.kyc_dossiers \([\s\S]*?\n\);/)?.[0] ?? "";
  assert.ok(dossiers.length > 100);
  assert.ok(!/alerte/i.test(dossiers), "kyc_dossiers mentionne une alerte");
});

test("champs personnels : chaque champ chiffre du code refuse le clair en base", () => {
  // Audit A16, SQL 82 : liste (table, champs) protegee par une contrainte construite en boucle.
  const code82 = readFileSync(join(import.meta.dirname, "..", "supabase/manual/82_chiffrement_textes_kyc.sql"), "utf8").replace(/^\s*--.*$/gm, "");
  assert.match(code82, /ADD CONSTRAINT %I CHECK \(%s\) NOT VALID/);
  assert.ok(code82.includes("%I IS NULL OR %I LIKE ''f1:%%''"));
  const par82 = new Set([...code82.matchAll(/\('(\w+)', ARRAY\[([^\]]*)\]\)/g)].flatMap((m) => [...m[2].matchAll(/'(\w+)'/g)].map((x) => `${m[1]}.${x[1]}`)));
  for (const [table, champs] of Object.entries(CHAMPS_CHIFFRES)) {
    const bloc49 = code.match(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table} \\([\\s\\S]*?\\n\\);`))?.[0] ?? "";
    const bloc50 = code50.match(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table} \\([\\s\\S]*?\\n\\);`))?.[0] ?? "";
    for (const c of champs) {
      // Nom entre guillemets accepte (mot reserve, ex. "analyse").
      const q = `"?${c}"?`;
      const enColonne = new RegExp(`(?:\\b|")${c}"? TEXT CHECK \\(${q} IS NULL OR ${q} LIKE 'f1:%'\\)`);
      // SQL 50 : colonne ajoutee a une table existante, contrainte a part.
      const enContrainte = new RegExp(`ALTER TABLE public\\.${table} ADD CONSTRAINT \\w+\\s+CHECK \\(${c} IS NULL OR ${c} LIKE 'f1:%'\\)`);
      const en5354 = new RegExp(`\\b${c} IS NULL OR ${c} LIKE 'f1:%'`);
      assert.ok(enColonne.test(bloc49) || enColonne.test(bloc50) || enContrainte.test(code50) || en5354.test(code5354) || par82.has(`${table}.${c}`), `${table}.${c}`);
    }
  }
});

test("references : formats C, B, A, KYC (4 chiffres), AL (3 chiffres), compteur sous verrou", () => {
  for (const re of ["'^C-[0-9]{4}-[0-9]{4,}$'", "'^A-[0-9]{4}-[0-9]{4,}$'", "'^KYC-[0-9]{4}-[0-9]{4,}$'", "'^AL-[0-9]{4}-[0-9]{3,}$'", "'^B-[0-9]{4}-[0-9]{4,}$'"]) {
    assert.ok(code.includes(re), re);
  }
  assert.match(code, /ON CONFLICT \(prefixe, annee\) DO UPDATE SET dernier = c\.dernier \+ 1/);
  assert.match(code, /\('crm_contacts', 'C', 4\)[\s\S]*\('kyc_alertes', 'AL', 3\)/);
  assert.match(code, /length\(n::text\) >= p_chiffres/, "pas de troncature par lpad");
  assert.match(code, /AT TIME ZONE 'Europe\/Luxembourg'/);
});

test("references : garde d'immuabilite sur les 5 tables, attribution par la base seulement", () => {
  assert.match(code, /OLD\.reference IS NOT NULL AND NEW\.reference IS DISTINCT FROM OLD\.reference/);
  assert.match(code, /CREATE TRIGGER mapa_garde_reference BEFORE UPDATE OF reference ON public\.properties/);
  assert.match(code, /CREATE TRIGGER mapa_garde_reference BEFORE UPDATE OF reference ON public\.%I/);
  assert.match(code, /CREATE TRIGGER mapa_bien_reference_apres_ajout AFTER INSERT ON public\.properties/);
});

test("biens : colonne ajoutee si absente, existant numerote, compteur recale, rien supprime", () => {
  assert.match(code, /ALTER TABLE public\.properties ADD COLUMN IF NOT EXISTS reference TEXT;/);
  assert.match(code, /row_number\(\) OVER \(PARTITION BY x\.annee ORDER BY x\.cree, x\.id\)/);
  assert.match(code, /GREATEST\(c\.dernier, EXCLUDED\.dernier\)/);
  assert.ok(!/\bDROP (TABLE|COLUMN)\b/i.test(code), "aucune suppression hors commentaires");
  assert.ok(!/\bDELETE FROM\b/i.test(code));
  assert.ok(!/\bTRUNCATE public\./i.test(code));
});

test("fonctions : fin de conservation +5 ans, revue 2 ans / 1 an / 6 mois", () => {
  assert.match(code, /\(p_fin_relation \+ INTERVAL '5 years'\)::date/);
  assert.match(code, /WHEN 'faible' THEN \(p_depuis \+ INTERVAL '2 years'\)/);
  assert.match(code, /WHEN 'moyen' THEN \(p_depuis \+ INTERVAL '1 year'\)/);
  assert.match(code, /WHEN 'eleve' THEN \(p_depuis \+ INTERVAL '6 months'\)/);
  assert.match(code, /NEW\.fin_conservation := public\.mapa_fin_conservation\(NEW\.fin_relation\)/);
});

test("dossier : justification obligatoire, un signal oui impose le risque eleve, decision validee", () => {
  assert.match(code, /kyc_dossiers_justification CHECK \(niveau_risque IS NULL OR length/);
  assert.match(code, /kyc_dossiers_signal_eleve CHECK/);
  assert.match(code, /kyc_dossiers_decision_validee CHECK/);
  for (const s of ["signal_ppe", "signal_pays_haut_risque", "signal_information_defavorable", "signal_montage_complexe", "signal_jamais_rencontre", "signal_paiement_tiers", "signal_prix_anormal", "signal_financement_incoherent"]) {
    assert.match(code, new RegExp(`${s} BOOLEAN,`), s);
  }
});

test("journal non modifiable, envois limites a l'adresse de Julien", () => {
  assert.match(code, /BEFORE UPDATE OR DELETE ON public\.journal_acces_conformite/);
  assert.match(code, /BEFORE TRUNCATE ON public\.journal_acces_conformite/);
  assert.match(code, /CHECK \(lower\(destinataire\) = 'j\.brebion@mapagroup\.org'\)/);
});

test("rejouable : fonctions remplacees, declencheurs et regles supprimes avant creation", () => {
  const fns = [...code.matchAll(/CREATE (OR REPLACE )?FUNCTION/g)];
  assert.ok(fns.every((m) => m[1]), "CREATE FUNCTION sans OR REPLACE");
  const trig = [...code.matchAll(/CREATE TRIGGER (\w+)/g)].map((m) => m[1]);
  for (const t of trig) assert.ok(code.includes(`DROP TRIGGER IF EXISTS ${t}`), t);
  assert.ok(!/CREATE INDEX (?!IF NOT EXISTS)/.test(code.replace(/CREATE UNIQUE INDEX IF NOT EXISTS/g, "")));
  assert.match(code, /policyname LIKE 'mapa49_%'/);
  assert.equal((code.match(/^BEGIN;$/gm) ?? []).length, 1);
  assert.equal((code.match(/^COMMIT;$/gm) ?? []).length, 1);
});

test("controle final : une ligne OK ou ERREUR par point", () => {
  assert.match(code, /CASE WHEN COALESCE\(ok, false\) THEN 'OK' ELSE 'ERREUR' END AS resultat/);
  const points = (code.match(/^\s*SELECT \d+, '/gm) ?? []).length;
  assert.ok(points >= 14, `${points} points`);
});

test("stockage : espace conformite prive, jamais l'espace documents", () => {
  assert.match(code, /VALUES \('conformite', 'conformite', false\)/);
  assert.match(code, /ON CONFLICT \(id\) DO UPDATE SET public = false/);
  assert.ok(!/bucket_id = 'documents'/.test(code));
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
