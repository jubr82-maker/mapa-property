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
// Les essais sont ranges puis lances a la fin, un par un et attendus : un
// essai asynchrone qui echoue compte donc bien comme un echec.
const essais: [string, () => void | Promise<void>][] = [];
const test = (nom: string, fn: () => void | Promise<void>) => { essais.push([nom, fn]); };
const lancer = async () => {
  for (const [nom, fn] of essais) {
    try {
      await fn();
      ok++;
      console.log(`PASS ${nom}`);
    } catch (e) {
      ko++;
      console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
    }
  }
};

const E = await import("../lib/estimation/engine");
const O = await import("../lib/data/observatoire-appartements");
const A = await import("../lib/data/observatoire-appartements-affines");
const M = await import("../lib/email/estimation-emails");
const Z = await import("../lib/estimation/land-zones");
const { resolveLuxembourgLocation, findOfficialCommune, normalizeCommune } = await import("../lib/estimation/coverage");
const { VDL_QUARTIERS_PRICES } = await import("../lib/data/luxembourg-prices");

type Inp = import("../lib/estimation/engine").EstimationInputs;
type Res = import("../lib/estimation/engine").EstimationResult;
// 16 dec. 2026 : l'annee de calcul est une entree (fournie par la route) ;
// les cas de test la fixent a 2026.
const ANNEE = 2026;
const run = (i: Partial<Inp>): Res => E.estimate({ country: "LU", type: "appartement", commune: "Strassen", surfaceLiving: 80, state: "good", asOfYear: ANNEE, ...i } as Inp) as Res;
// Details lus par ces essais (le moteur les range sans type).
type Details = {
  reason: string;
  surface: number;
  segment: string;
  quartier_index: number;
  source_reference: { commune: string };
  coef_atypique: number;
  coef_etat: number;
  coef_cpe: number;
  coef_surface: number;
  coef_etage: number;
  prix_m2_retenu: number;
  annexes_detail: { balcon: number; parking: number; cave: number };
  fourchette_affinee: number[];
  fourchette_brute: number[];
  plafond1_m2: number;
  plafond2_total: number;
  plafond: number;
  land_value: number;
  land_centre_factor?: number;
  bati_value: number;
  vetuste: { poste: string; part: number; annee: number; valeur_restante: number }[];
  ajustement_vetuste_eur: number;
  terrasses_m2_ponderes: number;
  terrasses_value: number;
  piscine_taux: number;
  parking_ecart_norme: { euros: number; renseigne: boolean };
  calibrage: { annonce_maisons_source: string; annonce_maisons_m2: number };
};
const det = (r: Res) => r.internal_output.methods.observatoire.details as unknown as Details;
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

// 16 dec. 2026, attendus modifies : prix de depart = prix AFFINE hors annexes
// (Strassen 9 132 au lieu du prix brut 9 983 ; source « affine_existant » au
// lieu de « notarial_existant ») ; sans prix affine : annonce x 0,93 x
// 7 002 / 7 712 ; aucune donnee : aucun chiffre (MANUAL_ESTIMATE).
test("Phase 2.1 : prix affine (au moins 10 ventes), puis annonce x 0,93 x 7 002 / 7 712, puis aucun chiffre", () => {
  const a = E.apartmentStartPrice("Strassen", undefined, false)!;
  assert.equal(a.pricePerM2, 9132);
  assert.equal(a.source, "affine_existant");
  assert.equal(a.confidence, "HIGH");
  assert.equal(a.reference.ventes, 58);
  assert.equal(a.reference.periode, "2025-07-01/2026-06-30");
  assert.equal(a.reference.publie_le, "2026-10-02");
  assert.deepEqual(a.fourchette, [6728, 12198]);
  assert.deepEqual(a.fourchetteBrute, [6780, 13215]);
  // Commune sans prix affine : prix d'annonce decote, hors annexes.
  const lignes = A.OBSERVATOIRE_APPARTEMENTS_AFFINES.filter((c) => c.existant_m2 === null);
  let annonce = 0;
  for (const c of lignes) {
    const s = E.apartmentStartPrice(O.nomOfficiel(c.commune), undefined, false);
    if (s) {
      assert.equal(s.source, "announced_discounted");
      assert.equal(s.confidence, "MEDIUM");
      const brut = E.findCommune(O.nomOfficiel(c.commune))!.announced_appart_avg_m2!;
      assert.ok(proche(s.pricePerM2, brut * 0.93 * 7002 / 7712, 1e-6), c.commune);
      annonce++;
    }
  }
  assert.ok(annonce > 0, "au moins une commune sur prix d'annonce");
  // Aucune donnee : resultat a 0, reponse MANUAL_ESTIMATE.
  const r = run({ commune: "Commune Inventee" });
  assert.equal(r.client_output.price_mid, 0);
  assert.equal(E.isManualEstimate(r), true);
  assert.equal(det(r).reason, "no_apartment_price_data");
});

test("Phase 1 : prix affines, 100 communes reconnues, meme correspondance des noms", () => {
  assert.equal(A.OBSERVATOIRE_APPARTEMENTS_AFFINES.length, 100);
  const non: string[] = [];
  for (const c of A.OBSERVATOIRE_APPARTEMENTS_AFFINES) {
    const nom = O.nomOfficiel(c.commune);
    const r = resolveLuxembourgLocation(nom, nom);
    if (!(r.status === "exact" && normalizeCommune(r.place.commune) === normalizeCommune(nom)) || !findOfficialCommune(nom)) non.push(c.commune);
    assert.equal(A.prixAffinesCommune(nom)?.commune, c.commune, nom);
  }
  assert.deepEqual(non, []);
  assert.equal(A.prixAffinesCommune("Redange/Attert")?.commune, "Redange");
  assert.equal(A.prixAffinesCapitale()?.existant_m2, 8920);
  assert.equal(A.MOYENNE_NATIONALE_AFFINEE_EXISTANT_M2, 7002);
  assert.equal(A.MOYENNE_NATIONALE_AFFINEE_VEFA_M2, 8877);
  assert.equal(A.HAUT_FOURCHETTE_NATIONALE_AFFINEE_EXISTANT_M2, 10728);
  assert.equal(A.HAUT_FOURCHETTE_NATIONALE_BRUTE_EXISTANT_M2, 12033);
  assert.deepEqual([A.ANNEXE_PLACE_INTERIEURE_EUR, A.ANNEXE_PLACE_EXTERIEURE_EUR, A.ANNEXE_CAVE_EUR], [62000, 30000, 12000]);
});

// 16 dec. 2026, attendu modifie : prix affine de la capitale 8 920 (au lieu
// du prix brut 10 269), indice de quartier inchange.
test("Phase 2.1 : Luxembourg-Ville = prix affine 8 920 EUR/m2 x indice de quartier (moyenne ponderee des annonces)", () => {
  let s = 0;
  let n = 0;
  for (const q of VDL_QUARTIERS_PRICES) if (q.announced_appart_avg_m2 && q.announced_appart_count) { s += q.announced_appart_avg_m2 * q.announced_appart_count; n += q.announced_appart_count; }
  assert.ok(proche(E.VDL_WEIGHTED_ANNOUNCED_M2, s / n));
  const belair = VDL_QUARTIERS_PRICES.find((q) => q.quartier === "Belair")!;
  assert.ok(proche(E.vdlQuartierIndex("Belair"), belair.announced_appart_avg_m2! / (s / n)));
  assert.equal(E.vdlQuartierIndex("Quartier Invente"), 1);
  assert.equal(E.vdlQuartierIndex(undefined), 1);
  const st = E.apartmentStartPrice("Luxembourg", "Belair", false)!;
  assert.ok(proche(st.pricePerM2, 8920 * E.vdlQuartierIndex("Belair")));
  assert.equal(st.reference.ventes, 613);
  const d = det(run({ commune: "Luxembourg", quartier: "Belair" }));
  assert.ok(d.quartier_index > 1);
  assert.equal(d.source_reference.commune, "Luxembourg-Ville");
});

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
// 16 dec. 2026, attendus modifies : prix VEFA affine (Esch 7 877 au lieu de
// 8 678), sinon affine existant x 8 877 / 7 002 (au lieu de 9 839 / 7 712) ;
// « new » hors VEFA vaut 1,00 (au lieu de 1,08, l'age passe par la vetuste).
test("Phase 2.1 b : VEFA = prix affine VEFA de la commune, sinon affine existant x 8 877 / 7 002 ; etat et energie a 1,00", () => {
  const esch = E.apartmentStartPrice("Esch-sur-Alzette", undefined, true)!;
  assert.equal(esch.pricePerM2, 7877);
  assert.equal(esch.source, "affine_vefa");
  const strassen = E.apartmentStartPrice("Strassen", undefined, true)!;
  assert.ok(proche(strassen.pricePerM2, 9132 * 8877 / 7002));
  assert.equal(strassen.source, "affine_existant_ratio_vefa");
  const cap = E.apartmentStartPrice("Luxembourg", "Belair", true)!;
  assert.ok(proche(cap.pricePerM2, 10932 * E.vdlQuartierIndex("Belair")));
  const d = det(run({ commune: "Esch-sur-Alzette", vefa: true, state: "to_renovate", energy: "G" }));
  assert.equal(d.coef_etat, 1);
  assert.equal(d.coef_cpe, 1);
  assert.equal(d.segment, "vefa");
  // Plus de coefficient VEFA 1,03.
  assert.ok(!/1\.03\b/.test(JSON.stringify([d.coef_etat, d.coef_cpe, d.coef_surface, d.coef_etage])));
  for (const st of ["new", "excellent", "renovated", "good"] as const) assert.equal(det(run({ state: st })).coef_etat, 1.0, st);
});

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
  const f = lire("lib/estimation/estimate-questionnaire-logic.ts");
  assert.match(f, /const ENERGIES = \["A\+", "A", "B", "C", "D", "E", "F", "G", "H", "I"\] as const;/);
  const src = lire("lib/estimation/engine.ts");
  assert.match(src, /E: 0\.93,\n  F: 0\.87,\n  G: 0\.8,/);
});

// ---------------------------------------------------------------------------
// Phase 6 : parkings
// ---------------------------------------------------------------------------
// 16 dec. 2026, attendus modifies : parkings et cave aux valeurs implicites
// officielles 2025 de l'Observatoire (62 000 / 30 000 / 12 000) au lieu de la
// table par strate et du forfait cave de 3 000.
test("Phase 2.6 : annexes officielles 62 000 / 30 000 (5 places au plus de chaque), cave 12 000", () => {
  const belair = det(run({ commune: "Luxembourg", quartier: "Belair", parkingIndoor: 1, parkingOutdoor: 1 }));
  assert.equal(belair.annexes_detail.parking, 92000);
  const dix = det(run({ commune: "Esch-sur-Alzette", parkingIndoor: 10, parkingOutdoor: 9 }));
  assert.equal(dix.annexes_detail.parking, 5 * 62000 + 5 * 30000);
  assert.equal(det(run({ caveArea: 8 })).annexes_detail.cave, 12000);
  assert.equal(det(run({ cellar: true })).annexes_detail.cave, 12000);
  assert.equal(det(run({})).annexes_detail.cave, 0);
  const bloc = lire("lib/estimation/engine.ts").split("export function annexesDetail")[1].split("export function bonusAnnexes")[0];
  assert.ok(!/parkingBonusFor|CELLAR_VALUE|3_000/.test(bloc));
});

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

test("Phase 8 : route : terrain, immeuble et commerce hors moteur, demande toujours enregistree et envoyee", () => {
  const r = lire("app/api/estimate/route.ts");
  const bloc = r.slice(r.indexOf("async function calculInterne("), r.indexOf("const evsInputs = mapToEvsInputs(body);"));
  assert.match(bloc, /body\.type === "immeuble"\) return sansChiffre\("building_manual"\)/);
  assert.match(bloc, /body\.type === "commerce"\) return sansChiffre\("commerce_manual"\)/);
  assert.match(bloc, /estimateLandPlot\(/);
  const suite = r.slice(r.indexOf("const calcul = await calculInterne("));
  assert.match(suite, /await persistEstimationRequest\(/);
  assert.match(suite, /await sendEstimationEmails\(/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).estimate_form;
    for (const k of ["manual_title", "manual_body", "manual_cta"]) assert.ok(m[k], `${l} ${k}`);
    assert.ok(!/@|\+352|cliquez|click|klicken/i.test(m.manual_body + m.manual_cta), l);
  }
  assert.equal(JSON.parse(lire("messages/fr.json")).estimate_form.manual_body, "Pour ce bien, une estimation fiable demande une visite. Nous vous proposons un avis de valeur personnalisé.");
  assert.equal(JSON.parse(lire("messages/fr.json")).estimate_form.c7_balcony_area, "Balcon ou loggia");
  assert.equal(JSON.parse(lire("messages/en.json")).estimate_form.c7_balcony_area, "Balcony or loggia");
  assert.equal(JSON.parse(lire("messages/de.json")).estimate_form.c7_balcony_area, "Balkon oder Loggia");
});

// ---------------------------------------------------------------------------
// Phase 9 : fiabilite
// ---------------------------------------------------------------------------
// 16 dec. 2026, attendus modifies : l'ancienne borne (bas et haut de la
// fourchette brute, avant annexes) est remplacee par deux plafonds : plafond
// 1 sur le prix au m2 hors annexes (haut de la fourchette affinee), plafond
// 2 sur le total annexes comprises (surface x haut de la fourchette brute).
// Plus de plancher (bas de fourchette).
test("Phase 2.5 et 2.7 : plafonds 1 et 2 jamais depasses, traces", () => {
  const r = run({ commune: "Luxembourg", quartier: "Belair", surfaceLiving: 45, energy: "C", floorType: "middle" });
  const d = det(r);
  assert.deepEqual(d.fourchette_affinee, [6164, 13108]);
  assert.deepEqual(d.fourchette_brute, [6991, 14126]);
  assert.equal(d.plafond1_m2, 13108);
  assert.equal(d.plafond2_total, 45 * 14126);
  // Sans fourchette : ratios nationaux.
  const sv = E.apartmentStartPrice("Steinfort", undefined, true)!;
  assert.equal(sv.fourchette, null);
  const dsv = det(run({ commune: "Steinfort", surfaceLiving: 60, vefa: true }));
  assert.ok(proche(dsv.plafond1_m2, Math.round(sv.pricePerM2 * 10728 / 7002), 0.5));
  assert.ok(proche(dsv.plafond2_total, Math.round(60 * sv.pricePerM2 * (7712 / 7002) * (12033 / 7712)), 0.5));
  // Toutes les communes, toutes surfaces, existant et VEFA, avec annexes et
  // ventes comparables tres hautes : jamais au-dessus des plafonds.
  let cas = 0;
  for (const l of A.OBSERVATOIRE_APPARTEMENTS_AFFINES) {
    const nom = O.nomOfficiel(l.commune);
    for (const vefa of [false, true]) for (const s of [25, 45, 75, 110, 160]) {
      const x = run({ commune: nom, quartier: nom === "Luxembourg" ? "Belair" : undefined, surfaceLiving: s, vefa, state: "new", energy: "A+", floorType: "penthouse", atypicalType: "loft", yearBuilt: ANNEE, parkingIndoor: 5, parkingOutdoor: 5, cellar: true, terraceArea: 40, comparablesPpsqm: [40000, 41000, 42000] });
      if (E.isManualEstimate(x)) continue;
      const dx = det(x);
      assert.ok(dx.prix_m2_retenu <= dx.plafond1_m2 + 0.5, `${nom} ${s} plafond 1`);
      assert.ok(x.client_output.price_mid <= dx.plafond2_total + 0.5, `${nom} ${s} plafond 2`);
      cas++;
    }
  }
  assert.ok(cas > 400);
  // Ordre : melange avec les ventes MAPA avant les plafonds.
  const src = lire("lib/estimation/engine.ts");
  const obs = src.slice(src.indexOf("function estimateObservatoire"), src.indexOf("function estimateMain"));
  assert.ok(obs.indexOf("blendWithSales(") < obs.indexOf("Math.min(perM2Blended, plafond1)") && obs.indexOf("Math.min(perM2Blended, plafond1)") < obs.indexOf("plafond2Applique = total > plafond2"));
});

test("Maisons : terrain au prix de zone sans prime de centre ; terrain a batir avec", () => {
  const m = E.estimate({ country: "LU", type: "maison", commune: "Mersch", surfaceLiving: 160, surfaceLand: 600, state: "good", energy: "C", yearBuilt: 1995, asOfYear: ANNEE } as Inp) as Res;
  const dm = det(m);
  assert.equal(dm.land_value, Math.round(Z.calcLandValue(600, Z.getLandZone("Mersch"))));
  assert.equal(dm.land_centre_factor, undefined);
  const t = Z.estimateLandPlot("Mersch", undefined, 500);
  assert.ok(t.kind === "estimate" && proche(t.centreFactor, 1.21));
});

// 16 dec. 2026, attendu modifie : maison de Strassen LOW (au lieu de
// MEDIUM) : le coefficient de toutes les communes vient desormais du prix
// d'annonce des maisons (regle existante : LOW dans ce cas).
test("Fiabilite : HIGH 7,5 %, MEDIUM 10 %, LOW 12,5 %", () => {
  const h = run({ commune: "Strassen" }).client_output;
  assert.equal(h.confidence, "HIGH");
  assert.equal(h.price_low, Math.round(h.price_mid * 0.925));
  assert.equal(h.price_high, Math.round(h.price_mid * 1.075));
  const annonce = A.OBSERVATOIRE_APPARTEMENTS_AFFINES.find((c) => c.existant_m2 === null && E.apartmentStartPrice(O.nomOfficiel(c.commune), undefined, false));
  const m = run({ commune: O.nomOfficiel(annonce!.commune) }).client_output;
  assert.equal(m.confidence, "MEDIUM");
  assert.equal(m.price_low, Math.round(m.price_mid * 0.9));
  const maison = E.estimate({ country: "LU", type: "maison", commune: "Strassen", surfaceLiving: 160, surfaceLand: 600, state: "good", asOfYear: ANNEE }) as Res;
  assert.equal(maison.client_output.confidence, "LOW");
  assert.equal(maison.client_output.price_low, Math.round(maison.client_output.price_mid * 0.875));
  assert.equal(E.CONFIDENCE_SPREAD.LOW, 0.125);
  // 27 dec. 2026 : tout le calcul reste interne ; la route ne renvoie que le delai, et « tarif a confirmer » pour une visite payante.
  // La reponse au robot est marquee pour la mesure interne (F30), son contenu ne change pas.
  const route = lire("app/api/estimate/route.ts");
  const reussites = [...route.matchAll(/NextResponse\.json\((\{ ok: true.*?\})\)(?:, "robot"\))?;/g)].map((m) => m[1]);
  assert.equal([...route.matchAll(/\bok: true\b.*delaiHeures/g)].length, 2, "aucune autre reponse de reussite");
  assert.deepEqual(reussites, ["{ ok: true, delaiHeures }", "{ ok: true, delaiHeures, ...(lireVisite(inputs).aConfirmer ? { tarifAConfirmer: true } : {}) }"]);
});

// ---------------------------------------------------------------------------
// 16 dec. 2026 : vetuste par poste, maisons, travaux a prevoir, mention
// ---------------------------------------------------------------------------
const maison = (i: Partial<Inp> = {}): Res => E.estimate({ country: "LU", type: "maison", commune: "Steinfort", surfaceLiving: 160, surfaceLand: 600, state: "good", energy: "C", yearBuilt: 1985, parkingInterior: 2, asOfYear: ANNEE, ...i } as Inp) as Res;

test("Phase 4 : parts des postes (100 %, familles 55 / 35 / 10, privatifs 39 %)", () => {
  const p = E.PARTS_POSTES;
  assert.ok(proche(Object.values(p).reduce((a, b) => a + b, 0), 1));
  assert.ok(proche(p.structure + p.toiture + p.facade_isolation, 0.55));
  assert.ok(proche(p.fenetres_portes + p.chauffage + p.electricite + p.plomberie_sdb + p.cuisine, 0.35));
  assert.ok(proche(p.sols + p.peintures, 0.1));
  assert.ok(proche(E.POSTES_PRIVATIFS.reduce((a, k) => a + p[k], 0), 0.39));
  assert.equal(E.CATEGORIE_VERS_POSTE.pac, "chauffage");
  assert.equal(E.CATEGORIE_VERS_POSTE.photovoltaique, undefined);
  assert.equal(E.CATEGORIE_VERS_POSTE.amenagement_exterieur, undefined);
  assert.equal(E.CATEGORIE_VERS_POSTE.piscine, undefined);
});

test("Phase 4 : un poste refait repart a 100 % l'annee des travaux", () => {
  const d = E.detailVetuste(1975, [{ category: "toiture", year: ANNEE, amount: 0 }, { category: "menuiseries", year: 2022, amount: 50000 }], ANNEE);
  const t = d.find((x) => x.poste === "toiture")!;
  assert.equal(t.annee, ANNEE);
  assert.equal(t.valeur_restante, 1);
  const f = d.find((x) => x.poste === "fenetres_portes")!;
  assert.equal(f.annee, 2022);
  assert.ok(proche(f.valeur_restante, 1 - 0.01 * (ANNEE - 2022)));
  // La structure n'est jamais refaite.
  assert.equal(E.detailVetuste(1975, [{ category: "toiture", year: ANNEE, amount: 0 }], ANNEE).find((x) => x.poste === "structure")!.annee, 1975);
});

test("Phase 4 : plancher de 40 % par poste respecte", () => {
  assert.equal(E.valeurRestante(1900, ANNEE), 0.4);
  assert.equal(E.valeurRestante(ANNEE - 60, ANNEE), 0.4);
  assert.ok(proche(E.valeurRestante(ANNEE - 59, ANNEE), 0.41));
  for (const p of E.detailVetuste(1800, undefined, ANNEE)) assert.ok(p.valeur_restante >= 0.4, p.poste);
  assert.ok(proche(E.facteurVetusteMaison(1800, undefined, ANNEE), 0.4));
});

test("Phase 4 : facteur d'une maison neuve = 1 ; reference 1985 ; annee de calcul en entree", () => {
  assert.equal(E.facteurVetusteMaison(ANNEE, undefined, ANNEE), 1);
  assert.ok(proche(E.facteurVetusteMaison(1985, undefined, ANNEE), 1 - 0.01 * (ANNEE - 1985)));
  // Meme bien, annee de calcul plus tardive : plus de vetuste.
  assert.ok(E.facteurVetusteMaison(2000, undefined, 2030) < E.facteurVetusteMaison(2000, undefined, 2026));
  // Montant des travaux realises sans effet : seule l'annee compte.
  const a = maison({ works: [{ category: "cuisine", year: 2020, amount: 0 }] }).client_output.price_mid;
  const b = maison({ works: [{ category: "cuisine", year: 2020, amount: 90000 }] }).client_output.price_mid;
  assert.equal(a, b);
  const c = maison({ works: [{ category: "cuisine", year: 2024, amount: 0 }] }).client_output.price_mid;
  assert.ok(c > a);
  // Detail interne poste par poste.
  const v = det(maison()).vetuste;
  assert.equal(v.length, 10);
  assert.ok(v.every((x) => typeof x.part === "number" && typeof x.annee === "number" && typeof x.valeur_restante === "number"));
});

test("Phase 4 : appartements, parties privatives seules, reference 1985, sans annee : 0", () => {
  const ref = E.ajustementVetusteAppartement(80, 1985, undefined, ANNEE);
  assert.ok(proche(ref.euros, 0));
  assert.equal(E.ajustementVetusteAppartement(80, undefined, undefined, ANNEE).euros, 0);
  const r2000 = E.ajustementVetusteAppartement(80, 2000, undefined, ANNEE);
  assert.ok(proche(r2000.euros, 80 * 4250 * 0.39 * ((1 - 0.01 * (ANNEE - 2000)) - (1 - 0.01 * (ANNEE - 1985))), 1e-6));
  assert.deepEqual(r2000.detail.map((x) => x.poste), [...E.POSTES_PRIVATIFS]);
  // Toiture (partie commune) sans effet pour un appartement.
  const t = E.ajustementVetusteAppartement(80, 2000, [{ category: "toiture", year: ANNEE, amount: 0 }], ANNEE);
  assert.ok(proche(t.euros, r2000.euros));
  const d = det(run({ yearBuilt: 2000 }));
  assert.ok(proche(d.ajustement_vetuste_eur, Math.round(r2000.euros), 0.5));
});

test("Phase 2.3 et 3.4 : etats fair > to_renovate > major_works, strictement decroissants", () => {
  for (const f of [(st: string) => run({ condition: st as never }), (st: string) => maison({ state: st as never })]) {
    const [g, a, b, c] = ["good", "fair", "to_renovate", "major_works"].map((st) => f(st).client_output.price_mid);
    assert.ok(g > a && a > b && b > c, `${g} ${a} ${b} ${c}`);
  }
});

test("Phase 6 : travaux a prevoir deduits apres plafonds, etat a 1,00, garde-fou 30 %", () => {
  const sans = run({ condition: "to_renovate" });
  const ref = run({ condition: "good" });
  const avec = run({ condition: "to_renovate", futureWorks: { amount: 50000 } });
  assert.equal(det(avec).coef_etat, 1);
  assert.equal(avec.client_output.price_mid, ref.client_output.price_mid - 50000);
  assert.ok(sans.client_output.price_mid !== avec.client_output.price_mid);
  // Maison.
  const m0 = maison({ state: "major_works" });
  const m1 = maison({ state: "major_works", futureWorks: { categories: ["toiture"], amount: 120000 } });
  assert.equal(det(m1).coef_etat, 1);
  assert.equal(m1.client_output.price_mid, maison().client_output.price_mid - 120000);
  assert.ok(m0.client_output.price_mid > 0);
  // Au-dela de 70 % de la valeur : aucun chiffre.
  const trop = run({ futureWorks: { amount: 5_000_000 } });
  assert.equal(trop.client_output.price_mid, 0);
  assert.equal(E.isManualEstimate(trop), true);
  assert.equal(det(trop).reason, "future_works_over_limit");
  // Montant 0 : l'etat declare joue seul.
  assert.equal(run({ condition: "to_renovate", futureWorks: { amount: 0 } }).client_output.price_mid, sans.client_output.price_mid);
});

test("Phase 3 : maison de reference = 160 x annonce x 0,93 ; sans annonce maisons : aucun chiffre", () => {
  for (const c of ["Steinfort", "Strassen", "Wiltz", "Luxembourg"]) {
    const annonce = E.findCommune(c)!.announced_maison_avg_m2!;
    const r = maison({ commune: c });
    const d = det(r);
    const cible = 160 * annonce * 0.93;
    assert.ok(Math.abs(r.client_output.price_mid - Math.min(cible, d.plafond)) <= 1, `${c} ${r.client_output.price_mid} ${cible}`);
  }
  const sans = maison({ commune: "Commune Inventee" });
  assert.equal(E.isManualEstimate(sans), true);
  assert.equal(det(sans).reason, "no_house_price_data");
  // Plus de table de coefficients ni de 1,05 par defaut dans le calcul.
  const src = lire("lib/estimation/engine.ts");
  const calc = src.slice(src.indexOf("function houseBase"), src.indexOf("// Appartements (appartement, penthouse, duplex)"));
  assert.ok(!/COMMUNE_MARKET_COEF_HOUSE\[|1\.05|rangePosition|MARKET_2026_CORRECTION|yearCoef\(/.test(calc));
});

test("Phase 3 : parkings des maisons a la norme de 2 places, terrasses, piscine, plafond", () => {
  const base = maison().client_output.price_mid;
  assert.equal(maison({ parkingInterior: 3 }).client_output.price_mid, base + 62000);
  assert.equal(maison({ parkingInterior: 2, parkingExterior: 1 }).client_output.price_mid, base + 30000);
  assert.equal(maison({ parkingInterior: 1 }).client_output.price_mid, base - 30000);
  assert.equal(maison({ parkingInterior: 0, parkingExterior: 0 }).client_output.price_mid, base - 60000);
  assert.equal(maison({ parkingInterior: 1, parkingExterior: 1 }).client_output.price_mid, base);
  // Terrasse : 0,4 jusqu'a 20 m2 puis 0,3, x valeur du bati au m2 x coefficient de commune.
  const dt = det(maison({ terraceArea: 30 }));
  assert.equal(dt.terrasses_m2_ponderes, 11);
  assert.ok(Math.abs(dt.terrasses_value - 11 * dt.bati_value / 160) <= 1);
  // Piscine : + 12,5 % x (1 - 0,01 x age).
  const p0 = maison({ poolYear: ANNEE });
  assert.ok(Math.abs(p0.client_output.price_mid - Math.min(base * 1.125, det(p0).plafond)) <= 1);
  const p10 = det(maison({ poolYear: ANNEE - 10 }));
  assert.ok(proche(p10.piscine_taux, 0.1125, 1e-4));
  // Plafond : surface x haut de la fourchette brute des appartements.
  const grand = maison({ commune: "Wiltz", surfaceLiving: 120, surfaceLand: 2000, yearBuilt: ANNEE, energy: "A+", parkingInterior: 8, poolYear: ANNEE, terraceArea: 200 });
  assert.equal(det(grand).plafond, 120 * 8933);
  assert.ok(grand.client_output.price_mid <= 120 * 8933);
});

// Correctifs du 16 dec. 2026 (parkings non renseignes, quartiers de Luxembourg-Ville).
const sansParking = (i: Partial<Inp> = {}): Res => E.estimate({ country: "LU", type: "maison", commune: "Steinfort", surfaceLiving: 160, surfaceLand: 600, state: "good", energy: "C", yearBuilt: 1985, asOfYear: ANNEE, ...i } as Inp) as Res;

test("Correctif 1 : maison sans champ parking = maison avec 2 places interieures ; 0 place declaree = -60 000", () => {
  for (const type of ["maison", "villa"]) {
    const sans = sansParking({ type: type as Inp["type"] });
    const deux = sansParking({ type: type as Inp["type"], parkingInterior: 2 });
    const zero = sansParking({ type: type as Inp["type"], parkingInterior: 0 });
    assert.equal(sans.client_output.price_mid, deux.client_output.price_mid, `${type} sans champ`);
    assert.equal(det(sans).parking_ecart_norme.euros, 0);
    assert.equal(det(sans).parking_ecart_norme.renseigne, false);
    assert.equal(zero.client_output.price_mid, deux.client_output.price_mid - 60000, `${type} 0 place`);
    // Chacun des champs, fourni a 0, compte comme renseigne.
    for (const champ of ["parkingInterior", "parkingExterior", "parkingIndoor", "parkingOutdoor"]) {
      assert.equal(sansParking({ type: type as Inp["type"], [champ]: 0 }).client_output.price_mid, deux.client_output.price_mid - 60000, `${type} ${champ}=0`);
    }
    assert.equal(sansParking({ type: type as Inp["type"], parking: false }).client_output.price_mid, deux.client_output.price_mid - 60000, `${type} parking=false`);
  }
  // Appartement sans aucune place fournie : aucune annexe de parking ajoutee.
  const appart = run({ commune: "Steinfort" });
  assert.equal(det(appart).annexes_detail.parking, 0);
  assert.equal(appart.client_output.price_mid, run({ commune: "Steinfort", parkingIndoor: 0, parkingOutdoor: 0 }).client_output.price_mid);
});

test("Correctif 2 : maisons de Luxembourg-Ville calibrees sur l'annonce maisons du quartier, plafond de la commune", () => {
  const annonce = (q: string) => VDL_QUARTIERS_PRICES.find((r) => r.quartier === q)!.announced_maison_avg_m2!;
  const qs = ["Belair", "Gare", "Cents"];
  for (const q of qs) assert.ok(annonce(q) > 0, q);
  const val = (q?: string) => E.estimate({ country: "LU", type: "maison", commune: "Luxembourg", quartier: q, surfaceLiving: 160, surfaceLand: 600, state: "good", energy: "C", yearBuilt: 1985, parkingInterior: 2, asOfYear: ANNEE } as Inp) as Res;
  const v = Object.fromEntries(qs.map((q) => [q, val(q)]));
  // Trois valeurs differentes, dans l'ordre des prix d'annonce.
  assert.equal(new Set(qs.map((q) => v[q].client_output.price_mid)).size, 3);
  const parAnnonce = [...qs].sort((a, b) => annonce(a) - annonce(b));
  const parValeur = [...qs].sort((a, b) => v[a].client_output.price_mid - v[b].client_output.price_mid);
  assert.deepEqual(parValeur, parAnnonce);
  // Maison de reference du quartier = 160 x annonce du quartier x 0,93 (sauf plafond).
  const capitale = O.prixAppartementsCapitale()!.existant_fourchette![1];
  for (const q of qs) {
    const d = det(v[q]);
    assert.equal(d.calibrage.annonce_maisons_source, "quartier");
    assert.equal(d.calibrage.annonce_maisons_m2, annonce(q));
    assert.equal(d.plafond, 160 * capitale, `plafond commune ${q}`);
    assert.ok(Math.abs(v[q].client_output.price_mid - Math.min(160 * annonce(q) * 0.93, d.plafond)) <= 1, q);
  }
  // Quartier sans annonce maisons, inconnu ou absent : prix de la commune Luxembourg.
  const commune = E.findCommune("Luxembourg")!.announced_maison_avg_m2!;
  for (const q of ["Grund", "Quartier Invente", undefined]) {
    const d = det(val(q));
    assert.equal(d.calibrage.annonce_maisons_source, "commune", String(q));
    assert.equal(d.calibrage.annonce_maisons_m2, commune, String(q));
  }
  // "Luxembourg-Ville" ecrit comme commune : meme calibrage que "Luxembourg".
  assert.notEqual(E.houseCommuneCoef("Luxembourg-Ville", ANNEE, "Belair"), null);
  assert.equal(E.houseCommuneCoef("Luxembourg-Ville", ANNEE, "Belair")!.annonce_m2, annonce("Belair"));
  // Hors capitale, le quartier est sans effet sur le prix d'annonce retenu.
  assert.equal(E.houseCommuneCoef("Steinfort", ANNEE, "Belair")!.annonce_m2, E.findCommune("Steinfort")!.announced_maison_avg_m2);
});

test("Phase 5 : route : champs valides et bornes, annee de calcul fournie, MANUAL_ESTIMATE du moteur", () => {
  const r = lire("app/api/estimate/route.ts");
  assert.match(r, /const asOfYear = new Date\(\)\.getFullYear\(\);\n  body\.asOfYear = asOfYear;/);
  assert.match(r, /const CAVE_AREA_MAX = 500;/);
  assert.match(r, /const POOL_YEAR_MIN = 1950;/);
  assert.match(r, /const FUTURE_WORKS_AMOUNT_MAX = 2_000_000;/);
  assert.match(r, /if \(isManualEstimate\(evs\)\) \{/);
  assert.match(r, /asOfYear: body\.asOfYear,\n    caveArea: body\.caveArea,\n    poolYear: body\.poolYear,\n    futureWorks: body\.futureWorks,/);
  assert.match(r, /evs\.internal_output\.computed_at = new Date\(\)\.toISOString\(\);/);
});

test("Phase 7 : mention obligatoire dans le resultat et l'e-mail client, 3 langues", async () => {
  const T: Record<string, string> = {
    // Textes actuels du site. Cet essai n'etait pas attendu : son echec, du a
    // un changement de texte voulu, est passe inapercu jusqu'au 28 dec. 2026.
    fr: "Cet avis de valeur en ligne est donné à titre indicatif. Pour l'affiner, nous devons voir le bien et son environnement.",
    en: "This online valuation is given for information only. To refine it, we need to see the property and its surroundings.",
    de: "Diese Online-Werteinschätzung dient nur zur Orientierung. Um sie zu verfeinern, müssen wir die Immobilie und ihre Umgebung besichtigen.",
  };
  for (const l of ["fr", "en", "de"]) assert.equal(JSON.parse(lire(`messages/${l}.json`)).estimate_form.online_estimate_notice, T[l], l);
  // 27 dec. 2026 : plus aucun resultat en ligne ; l'e-mail client annonce des
  // reperes et ne porte aucun prix (adresse fictive, aucun envoi).
  const reperes = { fr: "Ce sont des repères", en: "These are benchmarks", lb: "Dat sinn Uhaltspunkten" } as const;
  for (const l of ["fr", "en", "de", "lb"] as const) {
    const e = M.mailClientEstimation({ contactEmail: "fictif@test.invalid", langue: l, repere: Buffer.from("%PDF fictif") });
    assert.ok(!/€|\d{3}[\s\u00a0\u202f.,]\d{3}\b/.test(e.corpsClient ?? ""), `prix ${l}`);
    if (l !== "de") assert.ok((e.corpsClient ?? "").includes(reperes[l]), `reperes ${l}`);
  }
});

test("Moteur : aucune annee fixe ni date systeme dans le calcul", () => {
  const src = lire("lib/estimation/engine.ts")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""');
  assert.ok(!/new Date|Date\.now|getFullYear/.test(src), "date systeme");
  assert.ok(!/\b20[2-3]\d\b/.test(src), "annee fixe");
  // Sans annee de calcul : aucun chiffre.
  const r = E.estimate({ country: "LU", type: "appartement", commune: "Strassen", surfaceLiving: 80, state: "good" } as Inp) as Res;
  assert.equal(E.isManualEstimate(r), true);
  assert.equal(det(r).reason, "as_of_year_missing");
});

test("Moteur pur : aucune lecture de fichier, de base ou de reseau", () => {
  for (const f of ["lib/estimation/engine.ts", "lib/data/observatoire-appartements.ts", "lib/data/observatoire-appartements-affines.ts", "lib/estimation/land-zones.ts", "lib/estimation/parking-coeff.ts"]) {
    const s = lire(f);
    assert.ok(!/from "node:|from "fs"|readFileSync|fetch\(|supabase|process\.env/.test(s), f);
  }
});

test("17 dec. 2026 : une villa est une maison (prime de type 1,0), rien d'autre ne change", () => {
  assert.equal(sansParking({ type: "villa" as Inp["type"] }).client_output.price_mid, sansParking({ type: "maison" }).client_output.price_mid);
  const eng = lire("lib/estimation/engine.ts");
  assert.match(eng, /villa: 1\.0, \/\/ une villa est une maison, decision de Julien du 17 dec\. 2026\n\};/);
  assert.match(eng, /villa: 1\.0, \/\/ une villa est une maison, decision de Julien du 17 dec\. 2026\n\s*maison: 1\.0,/);
  assert.ok(!/villa: 1\.(15|2)\b/.test(eng));
});

await lancer();
console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
