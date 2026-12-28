// Audit du 28 dec. 2026, lot 7 : zones des terrains (I80).
// Regle de Julien : aucun prix, coefficient ni refus d'estimation ne change sans
// son accord. Ce controle verifie donc que les prix sont ceux d'AVANT l'audit
// (commune sans zone ecrite : « 3e couronne », 972 EUR/m2) et affiche la liste
// des communes concernees, pour sa decision.
// Aucun reseau, aucune base, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-zones.mts
import { strict as assert } from "node:assert";
import { OFFICIAL_COMMUNES } from "../lib/geo/luxembourg-localities-official";
import { calcLandValue, COMMUNE_TO_LAND_ZONE, developmentCentreFactor, estimateLandPlot, getLandZone, LAND_PRICE_PER_SQM } from "../lib/estimation/land-zones";
import { reperePrix } from "../lib/estimation/prix-reference";
import { preparerAvis, REGLAGES_VIDES } from "../lib/estimation/avis";
import { estimate, type EstimationResult } from "../lib/estimation/engine";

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
const cle = (s: string) => s.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const sans = OFFICIAL_COMMUNES.filter((c) => COMMUNE_TO_LAND_ZONE[cle(c)] === undefined);
const maison = (commune: string) => estimate({ country: "LU", type: "maison", commune, surfaceLiving: 160, surfaceLand: 600, state: "good", asOfYear: 2026 }) as EstimationResult;

test("43 communes officielles n'ont pas de zone ecrite", () => {
  assert.equal(sans.length, 43);
  for (const c of ["Troisvierges", "Wincrange", "Parc Hosingen", "Rambrouch", "Boulaide", "Winseler"]) assert.ok(sans.includes(c), c);
});

test("prix d'avant : sans zone ecrite, zone 4 et 972 EUR/m2", () => {
  assert.equal(LAND_PRICE_PER_SQM[4], 972);
  assert.equal(LAND_PRICE_PER_SQM[6], 460);
  assert.equal(getLandZone(""), 4);
  assert.equal(getLandZone("Commune Inventee"), 4);
  for (const c of sans) {
    assert.equal(getLandZone(c), 4, c);
    assert.equal(developmentCentreFactor(c), 1, c);
    const t = estimateLandPlot(c, undefined, 600);
    assert.ok(t.kind === "estimate", c);
    assert.deepEqual([t.low, t.mid, t.high, t.pricePerSqm], [495_720, 583_200, 670_680, 972], c);
  }
});

test("prix d'avant : repere et avis de terrain calcules, 972,31 EUR/m2", () => {
  for (const c of sans) {
    const p = reperePrix("terrain", c).principal;
    assert.deepEqual([p.genre, p.nature, p.prix], ["terrain", "zone", 97_231], c);
    assert.equal(preparerAvis({ type: "terrain", commune: c, landSurface: 600 }, REGLAGES_VIDES, { annee: 2026 })?.prix, 972.31, c);
  }
});

test("prix d'avant : aucune maison refusee pour une zone de terrain absente", () => {
  assert.equal(Math.round(calcLandValue(600, 4)), 498_636);
  let chiffrees = 0;
  for (const c of sans) {
    const r = maison(c);
    const texte = JSON.stringify(r);
    if (r.client_output.price_mid > 0) {
      chiffrees++;
      assert.ok(texte.includes("498636"), `${c} : terrain de la maison`);
    } else assert.ok(texte.includes("no_house_price_data"), `${c} : refus pour une autre raison que le prix des maisons`);
  }
  assert.ok(chiffrees > 0);
  console.log(`  ${chiffrees} maisons chiffrees sur ${sans.length}`);
});

test("un prix de terrain importe dans l'admin passe avant la zone", () => {
  const imports = [{ commune: "Troisvierges", genre: "terrain" as const, prix: 40_000, periode: "essai", source: "Fichier fictif" }];
  assert.equal(reperePrix("terrain", "Troisvierges", undefined, { imports }).principal.prix, 40_000);
  assert.equal(preparerAvis({ type: "terrain", commune: "Troisvierges", landSurface: 600 }, REGLAGES_VIDES, { annee: 2026, imports })?.prix, 400);
});

test("les communes dont la zone est ecrite gardent leur prix", () => {
  for (const c of OFFICIAL_COMMUNES) if (!sans.includes(c)) assert.equal(getLandZone(c), COMMUNE_TO_LAND_ZONE[cle(c)], c);
  assert.equal(getLandZone("Käerjeng"), 4);
  assert.equal(getLandZone("Erpeldange-sur-Sûre"), 6);
  assert.equal(getLandZone("Strassen"), 2);
  assert.ok(maison("Strassen").client_output.price_mid > 0);
});

console.log(`\nCommunes officielles sans zone, a decider par Julien (${sans.length}) : ${sans.join(", ")}`);
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
