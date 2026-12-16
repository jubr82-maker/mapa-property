// Estimateur recale sur les donnees officielles (decembre 2026).
// Cas fictifs uniquement, aucun reseau, aucune base.
// Lancement : node --import tsx scripts/test-estimateur-2026-12.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = (nom: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const E = await import("../lib/estimation/engine");
const O = await import("../lib/data/observatoire-appartements");
const Z = await import("../lib/estimation/land-zones");
const P = await import("../lib/estimation/parking-coeff");
const { resolveLuxembourgLocation, findOfficialCommune, normalizeCommune } = await import("../lib/estimation/coverage");
const { VDL_QUARTIERS_PRICES } = await import("../lib/data/luxembourg-prices");

type Inp = import("../lib/estimation/engine").EstimationInputs;
type Res = import("../lib/estimation/engine").EstimationResult;
const run = (i: Partial<Inp>): Res => E.estimate({ country: "LU", type: "appartement", commune: "Strassen", surfaceLiving: 80, state: "good", ...i } as Inp) as Res;
const det = (r: Res) => r.internal_output.methods.observatoire.details as Record<string, any>;
const proche = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---------------------------------------------------------------------------
// Phase 1 : prix des appartements
// ---------------------------------------------------------------------------
// Correspondance explicite des noms Observatoire vers les noms officiels
// (NOMS_OFFICIELS_OBSERVATOIRE, 16 dec. 2026) : aucune commune non reconnue.
test("Phase 1 : les 100 communes du JSON sont toutes reconnues par le registre officiel", () => {
  assert.equal(O.OBSERVATOIRE_APPARTEMENTS.length, 100);
  const non: string[] = [];
  for (const c of O.OBSERVATOIRE_APPARTEMENTS) {
    const nom = O.nomOfficiel(c.commune);
    const r = resolveLuxembourgLocation(nom, nom);
    const officiel = findOfficialCommune(nom);
    const ok = r.status === "exact" && normalizeCommune(r.place.commune) === normalizeCommune(nom);
    if (!ok || !officiel) non.push(`${c.commune} (${nom})`);
    // La recherche par nom officiel retrouve la ligne de l'Observatoire.
    assert.equal(O.prixAppartementsCommune(nom)?.commune, c.commune, nom);
  }
  console.log(`  non reconnues : ${non.join(", ") || "aucune"}`);
  assert.deepEqual(non, []);
  assert.equal(O.nomOfficiel("Redange"), "Redange/Attert");
  assert.equal(O.nomOfficiel("Luxembourg-Ville"), "Luxembourg");
});

test("Phase 1 : recherche normalisee, valeurs null gardees", () => {
  assert.equal(O.normaliserCommune("Erpeldange-sur-Sûre"), "erpeldange sur sure");
  assert.equal(O.prixAppartementsCommune("ESCH SUR ALZETTE")?.existant_m2, 6427);
  assert.equal(O.prixAppartementsCommune("Strassen")?.vefa_m2, null);
  assert.equal(O.prixAppartementsCommune("Commune Inventee"), null);
  const cap = O.prixAppartementsCapitale()!;
  assert.equal(cap.existant_m2, 10269);
  assert.equal(cap.existant_ventes, 613);
  assert.equal(O.MOYENNE_NATIONALE_EXISTANT_M2, 7712);
  assert.equal(O.MOYENNE_NATIONALE_VEFA_M2, 9839);
});

test("Phase 1 : priorite notarie (au moins 10 ventes), puis annonce -7 %, puis aucune valeur", () => {
  const a = E.apartmentStartPrice("Strassen", undefined, false)!;
  assert.equal(a.pricePerM2, 9983);
  assert.equal(a.source, "notarial_existant");
  assert.equal(a.confidence, "HIGH");
  assert.equal(a.reference.ventes, 58);
  assert.equal(a.reference.periode, "2025-07-01/2026-06-30");
  // Commune a moins de 10 ventes : prix d'annonce decote.
  const lignes = O.OBSERVATOIRE_APPARTEMENTS.filter((c) => c.existant_m2 === null);
  let annonce = 0;
  for (const c of lignes) {
    const s = E.apartmentStartPrice(c.commune, undefined, false);
    if (s) {
      assert.equal(s.source, "announced_discounted");
      assert.equal(s.confidence, "MEDIUM");
      annonce++;
    }
  }
  assert.ok(annonce > 0, "au moins une commune sur prix d'annonce");
  // Aucune donnee : resultat a 0 (la route renvoie NO_MARKET_DATA).
  const r = run({ commune: "Commune Inventee" });
  assert.equal(r.client_output.price_mid, 0);
});

test("Phase 1 : Luxembourg-Ville = 10 269 EUR/m2 x indice de quartier (moyenne ponderee des annonces)", () => {
  let s = 0;
  let n = 0;
  for (const q of VDL_QUARTIERS_PRICES) if (q.announced_appart_avg_m2 && q.announced_appart_count) { s += q.announced_appart_avg_m2 * q.announced_appart_count; n += q.announced_appart_count; }
  assert.ok(proche(E.VDL_WEIGHTED_ANNOUNCED_M2, s / n));
  const belair = VDL_QUARTIERS_PRICES.find((q) => q.quartier === "Belair")!;
  assert.ok(proche(E.vdlQuartierIndex("Belair"), belair.announced_appart_avg_m2! / (s / n)));
  assert.equal(E.vdlQuartierIndex("Quartier Invente"), 1);
  assert.equal(E.vdlQuartierIndex(undefined), 1);
  const st = E.apartmentStartPrice("Luxembourg", "Belair", false)!;
  assert.ok(proche(st.pricePerM2, 10269 * E.vdlQuartierIndex("Belair")));
  assert.equal(st.reference.ventes, 613);
  const d = det(run({ commune: "Luxembourg", quartier: "Belair" }));
  assert.ok(d.quartier_index > 1);
  assert.equal(d.source_reference.commune, "Luxembourg-Ville");
});

// ---------------------------------------------------------------------------
// Phase 2 : effet de la surface
// ---------------------------------------------------------------------------
test("Phase 2 : coefficients de classe calcules depuis les prix (valeurs du prompt a 0,0001 pres)", () => {
  // Valeurs du prompt (4 decimales). 6 861 / 7 712 = 0,88965 : le prompt
  // ecrit 0,8896 (tronque), le calcul arrondi donne 0,8897 ; ecart < 0,0001.
  const prompt = { existant: [1.2234, 1.0513, 0.9769, 0.9311, 0.8896, 0.8352], vefa: [1.1762, 1.0532, 0.9396, 0.9298, 0.9024, 0.8195] };
  for (const seg of ["existant", "vefa"] as const) {
    E.surfaceClassCoefs(seg).forEach((x, i) => assert.ok(Math.abs(x.coef - prompt[seg][i]) < 0.0001, `${seg} ${x.point} : ${x.coef}`));
  }
  assert.deepEqual(E.surfaceClassCoefs("existant").map((x) => x.point), [40, 60, 80, 100, 120, 140]);
});

test("Phase 2 : interpolation lineaire, palier sous 40 et au-dela de 140", () => {
  const c = E.surfaceClassCoefs("existant");
  assert.equal(E.surfaceClassCoef(25, "existant"), c[0].coef);
  assert.equal(E.surfaceClassCoef(200, "existant"), c[5].coef);
  assert.ok(proche(E.surfaceClassCoef(50, "existant"), (c[0].coef + c[1].coef) / 2));
});

test("Phase 2 : la valeur totale (surface x coefficient) augmente strictement de 20 a 300 m2, existant et VEFA", () => {
  for (const seg of ["existant", "vefa"] as const) {
    let prev = -Infinity;
    for (let s = 20; s <= 300; s += 0.5) {
      const v = s * E.surfaceClassCoef(s, seg);
      assert.ok(v > prev, `${seg} ${s} m2`);
      prev = v;
    }
    // Et le prix complet du moteur (sans annexes) dans une commune fictive type.
    let prevMid = -Infinity;
    for (let s = 20; s <= 300; s += 1) {
      const mid = run({ commune: "Esch-sur-Alzette", surfaceLiving: s, vefa: seg === "vefa" }).client_output.price_mid;
      assert.ok(mid > prevMid, `moteur ${seg} ${s} m2`);
      prevMid = mid;
    }
  }
});

test("Phase 2 : plus de degressivite ni de studio automatique (studio 1,00)", () => {
  const src = lire("lib/estimation/engine.ts");
  assert.ok(!/surfaceDegressiveCoef/.test(src));
  assert.equal(E.ATYPICAL_COEF_C7.studio, 1.0);
  assert.equal(det(run({ surfaceLiving: 30 })).coef_atypique, 1.0);
});

// ---------------------------------------------------------------------------
// Phase 3 : VEFA
// ---------------------------------------------------------------------------
test("Phase 3 : VEFA = prix VEFA de la commune, sinon existant x 9 839 / 7 712 ; etat et energie a 1,00", () => {
  const esch = E.apartmentStartPrice("Esch-sur-Alzette", undefined, true)!;
  assert.equal(esch.pricePerM2, 8678);
  assert.equal(esch.source, "notarial_vefa");
  const strassen = E.apartmentStartPrice("Strassen", undefined, true)!;
  assert.ok(proche(strassen.pricePerM2, 9983 * 9839 / 7712));
  assert.equal(strassen.source, "notarial_existant_ratio_vefa");
  const cap = E.apartmentStartPrice("Luxembourg", "Belair", true)!;
  assert.ok(proche(cap.pricePerM2, 12162 * E.vdlQuartierIndex("Belair")));
  const d = det(run({ commune: "Esch-sur-Alzette", vefa: true, state: "to_renovate", energy: "G" }));
  assert.equal(d.coef_etat, 1);
  assert.equal(d.coef_cpe, 1);
  assert.equal(d.segment, "vefa");
  assert.ok(!/1\.03/.test(String(d.coef_vefa ?? "")));
  // Hors VEFA, « new » garde 1,08.
  assert.equal(det(run({ state: "new" })).coef_etat, 1.08);
});

// ---------------------------------------------------------------------------
// Phase 4 : balcons, loggias, terrasses
// ---------------------------------------------------------------------------
test("Phase 4 : 0,4 jusqu'a 20 m2, 0,3 au-dela, des le premier m2, jamais dans la surface habitable", () => {
  assert.equal(E.weightedOutdoorSqm(1), 0.4);
  assert.equal(E.weightedOutdoorSqm(20), 8);
  assert.ok(proche(E.weightedOutdoorSqm(25), 9.5));
  const sans = run({ surfaceLiving: 80 });
  const avec = run({ surfaceLiving: 80, balconyArea: 25, terraceArea: 10 });
  const d = det(avec);
  assert.equal(d.surface, 80);
  // prix_m2_retenu est arrondi a l'euro : ecart possible de 13,5 x 0,5 EUR.
  const m2 = det(sans).prix_m2_retenu;
  assert.ok(Math.abs(avec.client_output.price_mid - sans.client_output.price_mid - (9.5 + 4) * m2) < 8);
  assert.ok(d.annexes_detail.balcon > 0);
});

// ---------------------------------------------------------------------------
// Phase 5 : classes energetiques
// ---------------------------------------------------------------------------
test("Phase 5 : A++ lue comme A+, formulaire A+ a I", () => {
  assert.equal(run({ energy: "A++" }).client_output.price_mid, run({ energy: "A+" }).client_output.price_mid);
  const f = lire("components/forms/EstimateForm.tsx");
  assert.match(f, /const ENERGIES = \["A\+", "A", "B", "C", "D", "E", "F", "G", "H", "I"\] as const;/);
  const src = lire("lib/estimation/engine.ts");
  assert.match(src, /E: 0\.93,\n  F: 0\.87,\n  G: 0\.8,/);
});

// ---------------------------------------------------------------------------
// Phase 6 : parkings
// ---------------------------------------------------------------------------
test("Phase 6 : parkings d'appartement par strate (table des maisons), 5 places au plus", () => {
  const belair = det(run({ commune: "Luxembourg", quartier: "Belair", parkingIndoor: 1, parkingOutdoor: 1 }));
  assert.equal(belair.annexes_detail.parking, P.parkingBonusFor("Luxembourg", "Belair").interior + P.parkingBonusFor("Luxembourg", "Belair").exterior);
  assert.equal(P.getParkingStratum("Luxembourg", "Belair"), "prime");
  const dix = det(run({ commune: "Esch-sur-Alzette", parkingIndoor: 10 }));
  assert.equal(dix.annexes_detail.parking, 5 * P.parkingBonusFor("Esch-sur-Alzette").interior);
  assert.ok(!/35_000|12_000/.test(lire("lib/estimation/engine.ts").split("export function annexesDetail")[1].split("export function bonusAnnexes")[0]));
});

// ---------------------------------------------------------------------------
// Phase 7 et 8 : terrains
// ---------------------------------------------------------------------------
test("Phase 7 : prix des 6 zones (Rapport n°26) et libelles", () => {
  assert.deepEqual(Object.values(Z.LAND_PRICE_PER_ARE), [259159, 139652, 105987, 97231, 67219, 45981]);
  assert.deepEqual(Object.values(Z.LAND_PRICE_PER_SQM), [2592, 1397, 1060, 972, 672, 460]);
  assert.equal(Z.LAND_ZONE_LABEL[5], "Centre-nord");
  assert.equal(Z.LAND_ZONE_LABEL[6], "Nord");
  // 16 dec. 2026 : ancien attendu « aucune commune en zone 5 » remplace.
  // Zone 5 = Centre-nord : Bissen, Colmar-Berg, Schieren (rattachement
  // geographique, non verifie sur la carte officielle).
  const zone5 = Object.entries(Z.COMMUNE_TO_LAND_ZONE).filter(([, z]) => z === 5).map(([c]) => c).sort();
  assert.deepEqual(zone5, ["bissen", "colmar-berg", "schieren"]);
  assert.equal(Z.getLandZone("Dudelange"), 3);
  assert.equal(Z.getLandZone("Esch-sur-Alzette"), 4);
  assert.equal(Z.getLandZone("Differdange"), 4);
});

test("Phase 7 : ecarts des centres de developpement (Tableau 4)", () => {
  const attendu: [string, number][] = [["Esch-sur-Alzette", 1.29], ["Ettelbruck", 1.38], ["Erpeldange-sur-Sûre", 1.38], ["Diekirch", 1.38], ["Mersch", 1.21], ["Remich", 1.2], ["Junglinster", 1.18], ["Mondorf-les-Bains", 1.16], ["Echternach", 1.15], ["Dudelange", 1.12], ["Wiltz", 1.11], ["Clervaux", 1.09], ["Strassen", 1]];
  for (const [c, f] of attendu) assert.ok(proche(Z.developmentCentreFactor(c), f), c);
});

test("Phase 8 : terrain = surface x prix de zone x centre, fourchette 15 %, au-dela de 2 000 m2 rien", () => {
  const t = Z.estimateLandPlot("Dudelange", undefined, 500);
  assert.equal(t.kind, "estimate");
  if (t.kind !== "estimate") return;
  assert.equal(t.mid, Math.round(500 * 1060 * 1.12));
  assert.equal(t.low, Math.round(t.mid * 0.85));
  assert.equal(t.high, Math.round(t.mid * 1.15));
  assert.deepEqual(Z.estimateLandPlot("Strassen", undefined, 2001), { kind: "manual", reason: "surface_over_max" });
  assert.equal(Z.estimateLandPlot("Strassen", undefined, 2000).kind, "estimate");
});

test("Phase 8 : route : terrain et immeuble hors ancien moteur, MANUAL_ESTIMATE en 422, demande enregistree", () => {
  const r = lire("app/api/estimate/route.ts");
  const bloc = r.slice(r.indexOf('if (body.type === "terrain" || body.type === "immeuble")'), r.indexOf("// Tente le moteur EVS pour LU"));
  assert.match(bloc, /error: "MANUAL_ESTIMATE" \}, \{ status: 422 \}/);
  assert.match(bloc, /persistEstimationRequest/);
  assert.match(bloc, /sendEstimationEmails/);
  assert.match(bloc, /return NextResponse\.json\(\{\n      result: landResult/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).estimate_form;
    for (const k of ["manual_title", "manual_body", "manual_cta"]) assert.ok(m[k], `${l} ${k}`);
    assert.ok(!/@|\+352|cliquez|click|klicken/i.test(m.manual_body + m.manual_cta), l);
  }
  assert.equal(JSON.parse(lire("messages/fr.json")).estimate_form.manual_body, "Pour ce type de bien, une estimation fiable demande une visite. Nous vous proposons un avis de valeur personnalisé.");
  assert.equal(JSON.parse(lire("messages/fr.json")).estimate_form.c7_balcony_area, "Balcon ou loggia");
  assert.equal(JSON.parse(lire("messages/en.json")).estimate_form.c7_balcony_area, "Balcony or loggia");
  assert.equal(JSON.parse(lire("messages/de.json")).estimate_form.c7_balcony_area, "Balkon oder Loggia");
});

// ---------------------------------------------------------------------------
// Phase 9 : fiabilite
// ---------------------------------------------------------------------------
test("Borne : prix au m2 borne par la fourchette de la commune, avant annexes, trace", () => {
  // Belair 45 m2 : depart 10 269 x 1,3530, puis courbe de surface > 14 126.
  const r = run({ commune: "Luxembourg", quartier: "Belair", surfaceLiving: 45, energy: "C", floorType: "middle" });
  const d = det(r);
  assert.deepEqual(d.fourchette_commune, [6991, 14126]);
  assert.equal(d.borne_appliquee, true);
  assert.ok(d.prix_m2_avant_borne > 14126);
  assert.equal(d.prix_m2_retenu, 14126);
  // VEFA : fourchette VEFA de la capitale.
  const v = det(run({ commune: "Luxembourg", quartier: "Belair", surfaceLiving: 45, energy: "C", floorType: "middle", vefa: true }));
  assert.deepEqual(v.fourchette_commune, [8932, 15957]);
  assert.ok(v.prix_m2_retenu <= 15957);
  // Dans la fourchette : pas de borne.
  const s2 = det(run({ commune: "Steinfort", surfaceLiving: 83, energy: "G", floorType: "middle" }));
  assert.deepEqual(s2.fourchette_commune, [4076, 9755]);
  assert.equal(s2.borne_appliquee, false);
  assert.equal(s2.prix_m2_avant_borne, s2.prix_m2_retenu);
  // VEFA deduite du prix existant, fourchette VEFA non publiee : pas de borne.
  const sv = det(run({ commune: "Steinfort", surfaceLiving: 40, energy: "C", floorType: "middle", vefa: true }));
  assert.equal(sv.base_source, "notarial_existant_ratio_vefa");
  assert.equal(sv.fourchette_commune, null);
  assert.equal(sv.borne_appliquee, false);
  // Plancher : bas de la fourchette.
  for (const l of O.OBSERVATOIRE_APPARTEMENTS) {
    if (!l.existant_fourchette || !l.existant_m2 || l.existant_ventes < O.VENTES_MINIMUM) continue;
    const nom = O.nomOfficiel(l.commune);
    if (nom === "Luxembourg") continue;
    const d3 = det(run({ commune: nom, surfaceLiving: 140, state: "to_renovate", energy: "I", floorType: "ground" }));
    assert.ok(d3.prix_m2_retenu >= l.existant_fourchette[0] - 0.5 && d3.prix_m2_retenu <= l.existant_fourchette[1] + 0.5, nom);
  }
  // Annexes ajoutees apres la borne.
  const a = run({ commune: "Luxembourg", quartier: "Belair", surfaceLiving: 45, energy: "C", floorType: "middle", parkingIndoor: 1 });
  assert.equal(a.internal_output.methods.observatoire.price, Math.round(45 * 14126 + det(a).annexes));
});

test("Maisons : terrain au prix de zone sans prime de centre ; terrain a batir avec", () => {
  const m = E.estimate({ country: "LU", type: "maison", commune: "Mersch", surfaceLiving: 160, surfaceLand: 600, state: "good", energy: "C", yearBuilt: 1995 } as Inp) as Res;
  const dm = det(m);
  assert.equal(dm.land_value, Math.round(Z.calcLandValue(600, Z.getLandZone("Mersch"))));
  assert.equal(dm.land_centre_factor, undefined);
  const t = Z.estimateLandPlot("Mersch", undefined, 500);
  assert.ok(t.kind === "estimate" && proche(t.centreFactor, 1.21));
});

test("Phase 9 : HIGH 7,5 %, MEDIUM 10 %, LOW 12,5 %", () => {
  const h = run({ commune: "Strassen" }).client_output;
  assert.equal(h.confidence, "HIGH");
  assert.equal(h.price_low, Math.round(h.price_mid * 0.925));
  assert.equal(h.price_high, Math.round(h.price_mid * 1.075));
  const annonce = O.OBSERVATOIRE_APPARTEMENTS.find((c) => c.existant_m2 === null && E.apartmentStartPrice(c.commune, undefined, false));
  const m = run({ commune: annonce!.commune }).client_output;
  assert.equal(m.confidence, "MEDIUM");
  assert.equal(m.price_low, Math.round(m.price_mid * 0.9));
  const maison = E.estimate({ country: "LU", type: "maison", commune: "Strassen", surfaceLiving: 160, surfaceLand: 600, state: "good" }) as Res;
  assert.equal(maison.client_output.confidence, "MEDIUM");
  assert.equal(E.CONFIDENCE_SPREAD.LOW, 0.125);
  // Le nombre de ventes reste interne : la route ne renvoie que la fiabilite.
  const route = lire("app/api/estimate/route.ts");
  const debut = route.indexOf("return NextResponse.json({\n        result,");
  const reponse = route.slice(debut, route.indexOf("});", debut));
  assert.ok(debut > 0 && !/source_reference|\.details|quartier_index|base_per_m2/.test(reponse));
});

// ---------------------------------------------------------------------------
// Moteur pur
// ---------------------------------------------------------------------------
test("Moteur pur : aucune lecture de fichier, de base ou de reseau", () => {
  for (const f of ["lib/estimation/engine.ts", "lib/data/observatoire-appartements.ts", "lib/estimation/land-zones.ts", "lib/estimation/parking-coeff.ts"]) {
    const s = lire(f);
    assert.ok(!/from "node:|from "fs"|readFileSync|fetch\(|supabase|process\.env/.test(s), f);
  }
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
