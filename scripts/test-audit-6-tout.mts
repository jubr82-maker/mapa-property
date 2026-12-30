// Audit du 28 decembre 2026, lot 6 (D6, H14) : test-tout ne lance plus en
// silence un script reserve a Julien, dit ce qu'il saute, exige un nombre
// minimal et refuse un test qui ouvre un fichier de cles. test-tout lui-meme
// n'est pas lance : seules ses fonctions de choix le sont.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-tout.mts
import { strict as assert } from "node:assert";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// L'ancien fichier lancait tout des l'import : on lit d'abord le texte.
const source = readFileSync(join(import.meta.dirname, "test-tout.mjs"), "utf8");
if (!/export function choisir\(/.test(source)) {
  console.log("FAIL test-tout ne peut pas etre controle sans tout lancer (D6)\n\n0 reussis, 1 echoues");
  process.exit(1);
}
const t = await import("./test-tout.mjs");
let reussis = 0;
let echecs = 0;
const test = (nom: string, fn: () => void) => {
  try {
    fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const tests: string[] = t.trouverTests();

test("D6 : les cinq scripts reserves a Julien ne sont jamais choisis, chacun avec sa raison affichee", () => {
  const attendus = ["scripts/security/test-security.ts", "scripts/test-fuites.mjs", "scripts/test-etape1-documents.mts", "scripts/securite/test-attaque-exterieure.mjs", "scripts/seo/test-rendu-build.mjs"];
  assert.deepEqual(Object.keys(t.RESERVES).sort(), attendus.sort());
  const { lances, sautes } = t.choisir(tests);
  // Ces deux-la n'ouvrent plus aucun fichier de cles (audit, lot 9) : ils sont lances.
  for (const f of ["scripts/seo/test-host-redirect.mts", "scripts/seo/test-legacy.mts"]) {
    assert.ok(lances.includes(f), f);
    assert.equal(t.ouvreLesCles(f), null, f);
  }
  assert.deepEqual(lances.filter((f: string) => attendus.includes(f)), []);
  assert.deepEqual(sautes.map((s: { fichier: string }) => s.fichier).sort(), attendus);
  assert.ok(sautes.every((s: { raison: string }) => s.raison.length > 10));
  assert.deepEqual(t.choisir(tests, "test-fuites").lances, [], "meme demande par son nom");
  assert.match(source, /SAUTE, reserve a Julien/);
});
test("D6 : aucun test choisi n'ouvre un fichier de cles, ni par un import", () => {
  assert.deepEqual(t.choisir(tests).erreurs, []);
  assert.ok(!t.trouverTests().includes("scripts/test-tout.mjs"));
  // Exceptions verifiees : la lecture des cles est dans main(), jamais a l'import.
  for (const f of t.CLES_DANS_MAIN as string[]) {
    const src = readFileSync(join(import.meta.dirname, "..", f), "utf8");
    assert.match(src, /process\.argv\[1\]/, f);
    assert.ok(!/^import [^\n]*dotenv/m.test(src), f);
    const i = src.search(/import\(\s*["']dotenv/);
    assert.ok(i > src.indexOf("async function main("), f);
  }
});
test("D6 : un test qui ouvre les cles, directement ou par un import, arrete tout", () => {
  const dir = mkdtempSync(join(tmpdir(), "mapa-tout-"));
  try {
    mkdirSync(join(dir, "scripts"));
    mkdirSync(join(dir, "lib"));
    const nom = [".env", "local"].join(".");
    writeFileSync(join(dir, "scripts/test-a.mts"), `const x = ${"readFile" + "Sync"}("${nom}", "utf8");`);
    writeFileSync(join(dir, "scripts/test-b.mts"), 'import { y } from "../lib/y";');
    writeFileSync(join(dir, "lib/y.ts"), `import { config } from "${"dot" + "env"}";\nexport const y = config();`);
    writeFileSync(join(dir, "scripts/test-c.mts"), `// ne lit pas ${nom}\nconst propre = 1;`);
    // Le test qui charge un faux fichier : seul son appel exact est permis, un autre appel est refuse.
    const [exempte, permis] = Object.entries(t.FAUX_FICHIER as Record<string, string>)[0];
    const charge = "loadEnv" + "Config";
    writeFileSync(join(dir, exempte), `${permis}{});`);
    assert.equal(t.ouvreLesCles(exempte, dir), null);
    writeFileSync(join(dir, exempte), `${permis}{});\nnextEnv.${charge}(process.cwd());`);
    assert.equal(t.ouvreLesCles(exempte, dir), exempte);
    rmSync(join(dir, exempte));
    // Le test qui cite le nom du fichier dans un texte a retirer : une vraie lecture reste refusee.
    assert.deepEqual(Object.keys(t.FAUX_FICHIER), [exempte, "scripts/test-regle-admin.mts"]);
    const [cite, citation] = Object.entries(t.FAUX_FICHIER as Record<string, string>)[1];
    const lire = "readFile" + "Sync";
    writeFileSync(join(dir, cite), `const src = ${lire}(join(root, f), "utf8")${citation};`);
    assert.equal(t.ouvreLesCles(cite, dir), null);
    writeFileSync(join(dir, cite), `const src = ${lire}(join(root, f), "utf8")${citation};\nconst x = ${lire}("${nom}");`);
    assert.equal(t.ouvreLesCles(cite, dir), cite);
    rmSync(join(dir, cite));
    const r = t.choisir(t.trouverTests(dir), "test-", { racine: dir, minimum: 1 });
    const cles = r.erreurs.filter((e: string) => /ouvre un fichier de cles/.test(e));
    assert.equal(cles.length, 2, r.erreurs.join(" | "));
    assert.ok(cles.some((e: string) => e.includes("test-a.mts")) && cles.some((e: string) => e.includes("test-b.mts") && e.includes("lib/y.ts")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("H14 : trop peu de tests trouves, un mot inconnu ou un script reserve deplace font echouer", () => {
  const n = t.choisir(tests).lances.length;
  assert.ok(n >= t.MINIMUM && t.MINIMUM >= n * 0.75, `${n} tests, minimum ${t.MINIMUM}`);
  assert.match(t.choisir(tests.slice(0, 40)).erreurs.join(), /attendus au moins/);
  assert.match(t.choisir(tests, "mot-qui-n-existe-pas").erreurs.join(), /aucun test/);
  assert.match(t.choisir(tests.filter((f) => f !== "scripts/test-fuites.mjs")).erreurs.join(), /introuvable/);
});
test("lots : chaque test est lance une fois et une seule ; un lot mal ecrit est refuse", () => {
  const { lances } = t.choisir(tests) as { lances: string[] };
  assert.deepEqual([1, 2, 3, 4].flatMap((i) => t.lotDe(lances, `${i}/4`) as string[]).sort(), [...lances].sort());
  for (const faux of ["", "0/4", "5/4", "1", "a/b", "1/0"]) assert.equal(t.lotDe(lances, faux), null, faux);
});
test("un controle long(test-audit-4-estimation, 3 a 4 minutes) a au moins 10 minutes, et un arret est dit", () => {
  assert.ok(t.DELAI_MS >= 600_000, String(t.DELAI_MS));
  assert.match(source, /timeout: DELAI_MS/);
  assert.match(source, /ETIMEDOUT/);
  for (const f of ["scripts/test-audit-4-estimation.mts", "scripts/test-audit-3-plafonds.mts"]) assert.ok(tests.includes(f), f);
});
test("H14 : la phrase de fin ne dit plus « tous » quand des controles n'ont pas ete lances", () => {
  assert.equal(t.resume(170, 0, [1, 2]), "170 test(s) reussi(s) ; 2 NON lance(s), reserve(s) a Julien");
  assert.equal(t.resume(170, 3, []), "3 fichier(s) de test en echec sur 170");
  assert.ok(!/Tous les tests sont reussis/.test(source));
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
