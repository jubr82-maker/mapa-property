// Donnees officielles du marche (30 dec. 2026) : lecture des fichiers poses a
// la main, calculs, SQL 86. CHIFFRES INVENTES, sans reseau ni base ; les
// fichiers d'essai sont ecrits dans un dossier temporaire du systeme.
// Lancement : pnpm test:marche
import { strict as assert } from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { communeOfficielle, donneesOfficiellesActives, elargirFourchette, indiceConfiance, JEUX, margeNegociation, rangTrimestre, tendance, trimestreDuRang, UNITES, type Jeu, type ValeurOfficielle } from "../lib/marche/officiel";
import { lireCsv, lireNombre, lireTableau, lireTrimestre, problemesManifeste, sqlImport, type EntreeManifeste } from "./opendata/lecture";
import { importer } from "./opendata/importer.mjs";

const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 900) : e}`);
  }
};

const v = (jeu: Jeu, trimestre: string, valeur: number, nb_ventes: number | null = 120, zone = "Dudelange"): ValeurOfficielle => ({
  jeu, zone, trimestre, valeur, nb_ventes, valeur_min: null, valeur_max: null, unite: "eur_m2", source: "Essai", publie_le: "2026-09-24",
});
const entree = (x: Partial<EntreeManifeste> = {}): EntreeManifeste => ({
  fichier: "essai.csv", jeu: "appartements_existants", unite: "eur_m2", source: "Essai, chiffres inventes", publie_le: "2026-09-24", trimestre: "2026T2",
  colonnes: { zone: "Commune", valeur: "Prix moyen", ventes: "Nombre de ventes" }, ...x,
});

await test("interrupteur : eteint par defaut, allume seulement par « 1 », et rien n'est branche", () => {
  delete process.env.DONNEES_OFFICIELLES_ESTIMATEUR;
  assert.equal(donneesOfficiellesActives(), false);
  process.env.DONNEES_OFFICIELLES_ESTIMATEUR = "true";
  assert.equal(donneesOfficiellesActives(), false);
  process.env.DONNEES_OFFICIELLES_ESTIMATEUR = "1";
  assert.equal(donneesOfficiellesActives(), true);
  delete process.env.DONNEES_OFFICIELLES_ESTIMATEUR;
  for (const f of ["lib/estimation/coverage.ts", "lib/data/observatoire-appartements.ts"]) assert.ok(!lire(f).includes("marche/officiel"), f);
});

await test("communes : noms officiels, capitale et alias reconnus, inconnu refuse", () => {
  assert.equal(communeOfficielle("Luxembourg-Ville"), "Luxembourg");
  assert.equal(communeOfficielle("Redange"), "Redange/Attert");
  assert.equal(communeOfficielle("ESCH-SUR-ALZETTE"), "Esch-sur-Alzette");
  assert.equal(communeOfficielle("Moyenne nationale"), null);
});

await test("trimestres : rang, passage d'annee, ecritures courantes", () => {
  assert.equal(trimestreDuRang(rangTrimestre("2026T4")! + 1), "2027T1");
  assert.equal(rangTrimestre("2026T5"), null);
  for (const s of ["2026T2", "T2 2026", "2026-Q2", "2e trimestre 2026", "2026 - T2"]) assert.equal(lireTrimestre(s), "2026T2", s);
  assert.equal(lireTrimestre("2026"), null);
});

await test("nombres : francais, anglais, cases masquees, texte illisible signale", () => {
  assert.equal(lireNombre("7 712,50"), 7712.5);
  assert.equal(lireNombre("7\u202f712 €"), 7712);
  assert.equal(lireNombre("7.712"), 7712);
  assert.equal(lireNombre("7,712.5", "."), 7712.5);
  for (const x of ["*", "-", "", "n.d.", null]) assert.equal(lireNombre(x), null);
  assert.equal(lireNombre("environ 7000"), "illisible");
});

await test("lecture CSV : guillemets, cases masquees comptees, total national ignore", () => {
  const csv = '\uFEFFCommune;Prix moyen;Nombre de ventes\r\n"Dudelange";8 000;120\r\nLuxembourg-Ville;"10 000,5";600\r\nWinseler;*;4\r\nMoyenne nationale;7 700;5000\r\n';
  const r = lireTableau(lireCsv(csv), entree());
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.valeurs.map((x) => [x.zone, x.valeur, x.nb_ventes]), [["Dudelange", 8000, 120], ["Luxembourg", 10000.5, 600]]);
  assert.equal(r.masquees, 1);
  assert.equal(r.ignorees.length, 1);
});

await test("lecture : colonne absente, doublon, nombre illisible ou hors fourchette arretent l'import", () => {
  const e = (csv: string, x?: Partial<EntreeManifeste>) => lireTableau(lireCsv(csv), entree(x)).erreurs.join(" | ");
  assert.match(e("Ville;Prix moyen;Nombre de ventes\nDudelange;1;1"), /« Commune » : absente/);
  assert.match(e("Commune;Prix moyen;Nombre de ventes\nDudelange;8000;12\nDudelange;8100;12"), /deja lu/);
  assert.match(e("Commune;Prix moyen;Nombre de ventes\nDudelange;huit mille;12"), /illisible/);
  assert.match(e("Commune;Prix moyen;Bas\nDudelange;8000;9000", { colonnes: { zone: "Commune", valeur: "Prix moyen", min: "Bas" } }), /hors de sa fourchette/);
});

await test("manifeste : chaque champ controle, aucun chemin hors du dossier", () => {
  assert.deepEqual(problemesManifeste(entree()), []);
  assert.ok(problemesManifeste(entree({ fichier: "../secret.csv" })).length);
  assert.ok(problemesManifeste(entree({ trimestre: "2e trim" })).length);
  assert.equal(problemesManifeste({}).length, 7);
});

await test("import complet : un CSV et un .xlsx, titres en ligne 3, publication la plus recente gardee", async () => {
  const d = mkdtempSync(join(tmpdir(), "marche-"));
  writeFileSync(join(d, "essai.csv"), "Commune;Prix moyen;Nombre de ventes\nDudelange;8000;120\n");
  writeFileSync(join(d, "essai2.csv"), "Commune;Prix moyen;Nombre de ventes\nDudelange;8050;121\n");
  const c = new ExcelJS.Workbook();
  const f = c.addWorksheet("Annonces");
  f.addRows([["Titre du fichier"], [], ["Commune", "Prix annonce", "Periode"], ["Dudelange", 8600, "T2 2026"]]);
  await c.xlsx.writeFile(join(d, "annonces.xlsx"));
  writeFileSync(join(d, "manifeste.json"), JSON.stringify({ fichiers: [
    entree(),
    entree({ fichier: "essai2.csv", publie_le: "2026-12-20" }),
    entree({ fichier: "annonces.xlsx", jeu: "appartements_annonces", feuille: "Annonces", ligne_titres: 3, trimestre: undefined, colonnes: { zone: "Commune", valeur: "Prix annonce", trimestre: "Periode" } }),
  ] }));
  const r = await importer(d);
  assert.deepEqual(r.erreurs, []);
  assert.deepEqual(r.valeurs.map((x) => [x.jeu, x.trimestre, x.valeur]), [["appartements_existants", "2026T2", 8050], ["appartements_annonces", "2026T2", 8600]]);
  writeFileSync(join(d, "manifeste.json"), JSON.stringify({ fichiers: [entree({ fichier: "ancien.xls" })] }));
  writeFileSync(join(d, "ancien.xls"), "x");
  assert.match((await importer(d)).erreurs.join(), /enregistrez-le en \.xlsx ou \.csv/);
});

await test("tendance : 4 et 8 trimestres, taux par an, aucun chiffre si un trimestre manque", () => {
  const serie = [v("appartements_existants", "2024T2", 8000, 90), v("appartements_existants", "2025T2", 8400, 20), v("appartements_existants", "2026T2", 8820)];
  const un = tendance(serie, "appartements_existants", "dudelange", 4)!;
  assert.deepEqual([un.de, un.a, Number(un.variation.toFixed(6))], ["2025T2", "2026T2", 0.05]);
  assert.equal(un.confiance.mention, "peu_de_ventes");
  const deux = tendance(serie, "appartements_existants", "Dudelange", 8)!;
  assert.equal(Number(deux.variation.toFixed(6)), 0.1025);
  assert.equal(Number(deux.parAn.toFixed(6)), 0.05);
  assert.equal(deux.confiance.niveau, "moyenne");
  assert.equal(tendance(serie.slice(1), "appartements_existants", "Dudelange", 8), null);
  assert.equal(tendance(serie, "terrains", "Dudelange", 4), null);
});

await test("marge de negociation : dernier trimestre commun, ecart negatif ou enorme signale", () => {
  const m = margeNegociation([v("appartements_annonces", "2026T2", 8500), v("appartements_annonces", "2026T3", 9000), v("appartements_existants", "2026T2", 7990, 15)], "Dudelange")!;
  assert.deepEqual([m.trimestre, Number(m.ecart.toFixed(3)), m.statut, m.confiance.niveau], ["2026T2", 0.06, "indicatif", "faible"]);
  assert.equal(margeNegociation([v("appartements_annonces", "2026T2", 8000), v("appartements_existants", "2026T2", 8400)], "Dudelange")!.statut, "a_verifier");
  assert.equal(margeNegociation([v("appartements_annonces", "2026T2", 9000), v("appartements_existants", "2026T2", 5000)], "Dudelange")!.statut, "a_verifier");
  assert.equal(margeNegociation([v("appartements_annonces", "2026T3", 9000), v("appartements_existants", "2026T2", 8000)], "Dudelange"), null);
});

await test("confiance : fourchette elargie et mention « peu de ventes » sous 30 ventes", () => {
  assert.deepEqual([500, 100, 99, 30, 29, 10, 9, 0].map((n) => indiceConfiance(n).niveau), ["elevee", "elevee", "moyenne", "moyenne", "faible", "faible", "insuffisante", "insuffisante"]);
  assert.equal(indiceConfiance(30).mention, null);
  assert.equal(indiceConfiance(29).mention, "peu_de_ventes");
  assert.deepEqual([indiceConfiance(null).niveau, indiceConfiance(null).mention], ["inconnue", null]);
  const large = elargirFourchette(7500, 8000, 8500, 12);
  assert.deepEqual([large.basse, large.haute], [7200, 8800]);
  assert.deepEqual([elargirFourchette(7500, 8000, 8500, 400).basse, elargirFourchette(7500, 8000, 8500, 400).haute], [7500, 8500]);
  assert.ok(elargirFourchette(100, 8000, 20000, 3).basse > 0);
  assert.throws(() => elargirFourchette(9000, 8000, 8500, 50));
  for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(lire(`messages/${l}.json`)).marche_officiel.peu_de_ventes, l);
});

await test("SQL produit : apostrophes doublees, rejouable, jamais une publication plus ancienne", () => {
  const sql = sqlImport([{ ...v("appartements_existants", "2026T2", 8000, null, "Vallée de l'Ernz"), source: "Observatoire de l'Habitat" }]);
  assert.ok(sql.includes("'Vallée de l''Ernz', '2026T2', 8000, NULL, NULL, NULL, 'eur_m2', 'Observatoire de l''Habitat', DATE '2026-09-24')"));
  assert.ok(sql.includes("publie_le <= EXCLUDED.publie_le") && !/DELETE|TRUNCATE|DROP/.test(sql));
});

await test("SQL 86 : memes listes que le code, lecture publique, ecriture admin, une transaction", () => {
  const brut = lire("supabase/manual/86_donnees_officielles_marche.sql");
  const sql = brut.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const liste = (nom: string) => [...new RegExp(`${nom} CHECK \\(\\w+ IN \\(([^)]*)\\)`).exec(sql)![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(liste("marche_officiel_jeu"), Object.keys(JEUX));
  assert.deepEqual(liste("marche_officiel_unite"), [...UNITES]);
  assert.equal((sql.match(/^BEGIN;$/gm) ?? []).length, 1);
  assert.equal((sql.match(/^COMMIT;$/gm) ?? []).length, 1);
  assert.ok(/ENABLE ROW LEVEL SECURITY/.test(sql) && /GRANT SELECT ON public\.marche_officiel_valeurs TO anon;/.test(sql) && !/GRANT [^;]*(?:INSERT|UPDATE|DELETE)[^;]*TO anon/.test(sql));
  assert.equal((sql.match(/CREATE POLICY[^;]*is_mapa_admin\(\)/g) ?? []).length, 3);
  assert.ok(!/DROP TABLE|TRUNCATE|DELETE FROM/.test(sql) && !/[\u2013\u2014]/.test(brut));
  assert.ok(lire(".gitignore").split("\n").includes("data/opendata/"));
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
