// Etape 1 (dec. 2026) : documents de securite a jour avec le code. Chaque
// variable lue par le code et par les scripts est dans rotation-des-cles.md,
// aucun tiret long ni moyen, aucune cle. Sans reseau, et sans ouvrir de
// fichier de cles (audit du 28 dec. 2026, D29) : les cles sont cherchees par
// leurs motifs. Regles : scripts/securite/controle-documents.mjs, prouvees par
// scripts/test-audit-6-documents.mts.
// Lancement (par Julien) : node --import tsx scripts/test-etape1-documents.mts
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { clesDansDocument, tiretsLongs, variablesAbsentes } from "./securite/controle-documents.mjs";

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
const walk = (dir: string): string[] => readdirSync(dir).flatMap((e) => (statSync(`${dir}/${e}`).isDirectory() ? walk(`${dir}/${e}`) : [`${dir}/${e}`]));
const read = (f: string) => readFileSync(f, "utf8");

test("rotation-des-cles.md : chaque variable du code et des scripts y figure", () => {
  const code = [...["app", "components", "lib", "i18n"].flatMap(walk), "proxy.ts", "next.config.ts"].filter((x) => /\.(ts|tsx|mjs)$/.test(x));
  // Scripts d'essai et de capture : valeurs inventees, rien a changer en cas de vol.
  const scripts = walk("scripts").filter((x) => /\.(ts|mts|mjs)$/.test(x) && !/(^|\/)(test-|proof-|_)|test-helpers|\/stubs\/|captures|controle-visuel/.test(x));
  assert.ok(code.length > 500 && scripts.length > 20, "fichiers non trouves");
  const missing = variablesAbsentes(read("docs/securite/rotation-des-cles.md"), [...code, ...scripts].map(read));
  assert.ok(missing.length === 0, `absentes du document : ${missing.join(", ")}`);
});
const DOCS = [...walk("docs/securite"), "docs/textes-a-valider-etape1.md", "docs/bilan-etape1.md"].filter((f) => f.endsWith(".md") && existsSync(f));
test("documents de l'etape 1 : aucun tiret long ni moyen", () => {
  assert.deepEqual(DOCS.flatMap((f) => tiretsLongs(f, read(f))), []);
});
test("documents de l'etape 1 : aucune cle, aucun jeton, aucune longue suite au hasard", () => {
  assert.deepEqual(DOCS.flatMap((f) => clesDansDocument(read(f)).map((type) => `${f} : ${type}`)), []);
});

console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
