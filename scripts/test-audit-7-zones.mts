// Audit du 28 dec. 2026, lot 7 : zones des terrains (I80).
// Aucun reseau, aucune base, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-zones.mts
import { strict as assert } from "node:assert";
import { OFFICIAL_COMMUNES } from "../lib/geo/luxembourg-localities-official";
import { estimateLandPlot, getLandZone } from "../lib/estimation/land-zones";
import { reperePrix } from "../lib/estimation/prix-reference";
import { preparerAvis, REGLAGES_VIDES } from "../lib/estimation/avis";
import { estimate, isManualEstimate, type EstimationResult } from "../lib/estimation/engine";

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
const sans = OFFICIAL_COMMUNES.filter((c) => !getLandZone(c));
const maison = (commune: string) => estimate({ country: "LU", type: "maison", commune, surfaceLiving: 160, surfaceLand: 900, state: "good", asOfYear: 2026 }) as EstimationResult;

test("une commune sans zone ecrite n'est jamais comptee « 3e couronne »", () => {
  for (const c of ["Troisvierges", "Wincrange", "Parc Hosingen", "Rambrouch", "Boulaide", "Winseler"]) assert.equal(getLandZone(c), null, c);
  assert.equal(getLandZone("Commune Inventee"), null);
  assert.equal(getLandZone(""), null);
});

test("sans zone : ni prix de terrain, ni ligne de terrain au repere, ni avis calcule", () => {
  for (const c of sans) {
    assert.deepEqual(estimateLandPlot(c, undefined, 600), { kind: "manual", reason: "no_zone" }, c);
    for (const t of ["terrain", "maison", "appartement"] as const) assert.ok(!reperePrix(t, c).lignes.some((l) => l.genre === "terrain"), `${c} ${t}`);
    assert.equal(preparerAvis({ type: "terrain", commune: c, landSurface: 600 }, REGLAGES_VIDES, { annee: 2026 }), null, c);
    assert.ok(isManualEstimate(maison(c)), `${c} : maison chiffree avec un terrain sans prix`);
  }
});

test("un prix de terrain importe dans l'admin sert meme sans zone", () => {
  const imports = [{ commune: "Troisvierges", genre: "terrain" as const, prix: 40_000, periode: "essai", source: "Fichier fictif" }];
  assert.equal(reperePrix("terrain", "Troisvierges", undefined, { imports }).principal.prix, 40_000);
  assert.equal(preparerAvis({ type: "terrain", commune: "Troisvierges", landSurface: 600 }, REGLAGES_VIDES, { annee: 2026, imports })?.prix, 400);
});

test("les communes dont la zone est ecrite gardent leur prix", () => {
  assert.ok(OFFICIAL_COMMUNES.length - sans.length >= 55, `${OFFICIAL_COMMUNES.length - sans.length} communes avec zone`);
  assert.equal(getLandZone("Käerjeng"), 4);
  assert.equal(getLandZone("Erpeldange-sur-Sûre"), 6);
  assert.equal(estimateLandPlot("Strassen", undefined, 500).kind, "estimate");
  assert.ok(maison("Strassen").client_output.price_mid > 0);
});

console.log(`\nCommunes officielles sans zone (${sans.length}) : ${sans.join(", ")}`);
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
