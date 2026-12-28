// Audit du 28 dec. 2026, lot 7 : champ telephone, indicatif tape a la main
// (demande du lot 4), et longueur de la recherche libre. Numeros inventes.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-telephone.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lireSaisie } from "../lib/format/telephone-saisi";

let ok = 0;
let ko = 0;
const test = (nom: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

test("un numero complet tape avec « + » ou « 00 » donne son vrai pays", () => {
  assert.equal(lireSaisie("LU", "+33 6 00 00 00 00").code, "FR");
  assert.equal(lireSaisie("LU", "0033 6 00 00 00 00").code, "FR");
  assert.equal(lireSaisie("FR", "+352 621 000 000").code, "LU");
});
test("l'indicatif tape ne compte pas dans la longueur du numero", () => {
  assert.equal(lireSaisie("LU", "+33 6 00").tropCourt, true);
  assert.equal(lireSaisie("LU", "+33 6 00 00 00 00").tropCourt, false);
});
test("un indicatif a moitie tape ou un numero national garde le pays du menu", () => {
  assert.equal(lireSaisie("LU", "+3").code, "LU");
  assert.deepEqual(lireSaisie("LU", "621 000 000"), { code: "LU", national: "621 000 000", tropCourt: false });
  assert.equal(lireSaisie("LU", "62").tropCourt, true);
  assert.equal(lireSaisie("LU", "").tropCourt, false);
});
test("la recherche libre ne depasse pas la longueur que la route accepte", () => {
  const s = readFileSync(join(import.meta.dirname, "..", "components/home/SearchBar.tsx"), "utf8");
  assert.match(s, /RECHERCHE_MAX = 500;/);
  assert.match(s, /maxLength=\{RECHERCHE_MAX\}/);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
