// Questionnaire d'estimation une question par ecran (17 dec. 2026).
// Sans navigateur, sans reseau, sans base ; exemples fictifs uniquement.
// Lancement : node --import tsx scripts/test-questionnaire-estimation.mts
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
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

const Q = await import("../components/forms/estimate-questionnaire-logic");
type S = import("../components/forms/estimate-questionnaire-logic").QState;
const ANNEE = 2026;
const COMP = "components/forms/EstimateQuestionnaire.tsx";
const comp = lire(COMP);
const msgs = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(lire(`messages/${l}.json`))]));

// Coordonnees visiblement fictives.
const CONTACT: Partial<S> = {
  firstName: "Client",
  lastName: "Exemple 1",
  email: "exemple1@domaine-test.lu",
  phone: "+352 000 000 001",
  phoneCountry: "LU",
  contactConsent: true,
  rgpdConsent: true,
};
const CTX = { attribution: null, sessionId: "00000000-0000-4000-8000-000000000001", locale: "fr", captchaToken: "jeton-fictif" };
const etat = (p: Partial<S>): S => ({ ...Q.INITIAL_STATE, locality: "Strassen", commune: "Strassen", ...CONTACT, ...p });
const cles = (o: Record<string, unknown>) => Object.keys(o).sort();
const CONTACT_KEYS = ["contactEmail", "contactFirstName", "contactLastName", "contactName", "contactPhone", "contactPhoneCountry", "rgpdConsent", "captchaToken", "sessionId", "locale"];
const BASE_KEYS = ["country", "type", "locality", "commune", "state"];

test("parcours selon le type", () => {
  const appart = ["type", "lieu", "surface", "etage", "logement", "pieces", "annee", "etat", "travaux", "aprevoir", "energie", "exterieurs", "parkings", "coordonnees", "resultat"];
  assert.deepEqual(Q.stepsFor("appartement"), appart);
  const maison = ["type", "lieu", "surface", "maison", "pieces", "annee", "etat", "travaux", "aprevoir", "energie", "exterieurs", "parkings", "coordonnees", "resultat"];
  assert.deepEqual(Q.stepsFor("maison"), maison);
  assert.deepEqual(Q.stepsFor("terrain"), ["type", "lieu", "terrain", "coordonnees", "resultat"]);
});

test("appartement : corps complet, state toujours present, energy absent si classe inconnue", () => {
  const s = etat({
    type: "appartement",
    livingSurface: "85",
    surfaceTotal: "95",
    floorType: "middle",
    lift: true,
    vefa: false,
    atypicalType: "standard",
    bedrooms: "2",
    bathrooms: "1",
    year: "1995",
    condition: "fair",
    worksDone: "oui",
    works: { cuisine: { year: "2021", amount: "15000" }, peinture: { year: "2023", amount: "" } },
    worksFuture: "oui",
    futureCats: ["toiture"],
    futureAmount: "20000",
    energy: "unknown",
    balcony: "8",
    terrace: "0",
    garden: "0",
    parkingIn: "1",
    parkingOut: "0",
    cave: "6",
  });
  const b = Q.buildPayload(s, CTX);
  assert.deepEqual(
    cles(b),
    [...BASE_KEYS, ...CONTACT_KEYS, "livingSurface", "surfaceTotal", "bedrooms", "bathrooms", "year", "condition", "worksLevel", "works", "worksDetails", "worksYear", "worksAmount", "futureWorks", "balconyArea", "terraceArea", "caveArea", "floorType", "lift", "vefa", "atypicalType", "gardenArea", "parkingIndoor", "parkingOutdoor"].sort(),
  );
  assert.equal(b.state, "to_renovate");
  assert.equal("energy" in b, false, "classe inconnue : aucun champ energy");
  assert.equal(b.worksLevel, "moyens");
  assert.deepEqual(b.works, [
    { category: "cuisine", year: 2021, amount: 15000 },
    { category: "peinture", year: 2023, amount: 0 },
  ]);
  assert.equal(b.worksYear, 2023);
  assert.equal(b.worksAmount, 15000);
  assert.deepEqual(b.futureWorks, { categories: ["toiture"], amount: 20000 });
  assert.equal(b.caveArea, 6);
  assert.equal(b.locale, "fr");
  assert.equal(b.sessionId, CTX.sessionId);
  // Classe connue : envoyee telle quelle, jamais "C" par defaut.
  assert.equal(Q.buildPayload({ ...s, energy: "B" }, CTX).energy, "B");
  assert.equal("energy" in Q.buildPayload({ ...s, energy: "" }, CTX), false);
});

test("maison : terrain, sous-sol amenage, parkings de la maison, piscine, pas de jardin ni etage", () => {
  const s = etat({
    type: "maison",
    livingSurface: "160",
    landSurface: "600",
    basement: "40",
    year: "1985",
    condition: "excellent",
    worksDone: "oui",
    works: { piscine: { year: "2019", amount: "" }, toiture: { year: "2015", amount: "30000" } },
    worksFuture: "non",
    energy: "C",
    balcony: "0",
    terrace: "25",
    garden: "300",
    parkingIn: "2",
    parkingOut: "1",
    cave: "20",
  });
  const b = Q.buildPayload(s, CTX);
  assert.deepEqual(
    cles(b),
    [...BASE_KEYS, ...CONTACT_KEYS, "livingSurface", "surfaceTotal", "bedrooms", "bathrooms", "year", "condition", "energy", "worksLevel", "works", "worksDetails", "worksYear", "worksAmount", "poolYear", "balconyArea", "terraceArea", "caveArea", "landSurface", "basementFinishedSqm", "parkingInterior", "parkingExterior"]
      .filter((k) => k !== "surfaceTotal")
      .sort(),
  );
  assert.equal(b.state, "renovated");
  assert.equal(b.worksLevel, "gros");
  assert.equal(b.poolYear, 2019);
  assert.equal(b.basementFinishedSqm, 40);
  assert.equal(b.parkingInterior, 2);
  assert.equal(b.parkingExterior, 1);
  for (const k of ["gardenArea", "floorType", "atypicalType", "parkingIndoor", "parkingOutdoor", "futureWorks"]) assert.equal(k in b, false, k);
});

test("terrain : surface du terrain, aucun champ de logement, state present", () => {
  const b = Q.buildPayload(etat({ type: "terrain", landSurface: "800", livingSurface: "90", energy: "A" }), CTX);
  assert.deepEqual(cles(b), [...BASE_KEYS, ...CONTACT_KEYS, "landSurface"].sort());
  assert.equal(b.state, "good");
  assert.equal(b.landSurface, 800);
});

test("state traduit depuis l'etat (6 niveaux)", () => {
  const attendu = { new: "new", excellent: "renovated", good: "good", fair: "to_renovate", to_renovate: "to_renovate", major_works: "to_renovate" } as const;
  for (const [c, st] of Object.entries(attendu)) assert.equal(Q.legacyStateOf(c as S["condition"]), st, c);
  assert.equal(Q.legacyStateOf(""), "good");
});

test("ampleur des travaux deduite des postes, Non = aucun", () => {
  const w = (works: S["works"]) => Q.worksLevelOf({ ...Q.INITIAL_STATE, worksDone: "oui", works });
  assert.equal(w({ photovoltaique: { year: "2020", amount: "" } }), "gros");
  assert.equal(w({ piscine: { year: "2020", amount: "" } }), "moyens");
  assert.equal(w({ sols_revetements: { year: "2020", amount: "" } }), "petits");
  assert.equal(Q.worksLevelOf({ ...Q.INITIAL_STATE, worksDone: "non" }), "aucun");
});

test("Continuer inactif tant que la reponse manque", () => {
  const s = Q.INITIAL_STATE;
  assert.equal(Q.stepReady("type", s, ANNEE), false);
  assert.equal(Q.stepReady("lieu", s, ANNEE), false);
  assert.equal(Q.stepReady("surface", s, ANNEE), false);
  assert.equal(Q.stepReady("surface", { ...s, livingSurface: "85" }, ANNEE), true);
  assert.equal(Q.stepReady("annee", s, ANNEE), false);
  assert.equal(Q.stepReady("annee", { ...s, yearUnknown: true }, ANNEE), true);
  assert.equal(Q.stepReady("annee", { ...s, year: "1700" }, ANNEE), false);
  // Travaux realises : annee obligatoire par poste, montant facultatif.
  const oui = { ...s, worksDone: "oui" as const };
  assert.equal(Q.stepReady("travaux", oui, ANNEE), false, "aucun poste");
  assert.equal(Q.stepReady("travaux", { ...oui, works: { cuisine: { year: "", amount: "5000" } } }, ANNEE), false, "annee manquante");
  assert.equal(Q.stepReady("travaux", { ...oui, works: { cuisine: { year: "2030", amount: "" } } }, ANNEE), false, "annee future");
  assert.equal(Q.stepReady("travaux", { ...oui, works: { cuisine: { year: "2020", amount: "" } } }, ANNEE), true);
  assert.equal(Q.stepReady("aprevoir", { ...s, worksFuture: "oui" }, ANNEE), false);
  assert.equal(Q.stepReady("aprevoir", { ...s, worksFuture: "oui", futureCats: ["toiture"] }, ANNEE), true);
  assert.equal(Q.stepReady("energie", s, ANNEE), false);
  assert.equal(Q.stepReady("energie", { ...s, energy: "unknown" }, ANNEE), true);
});

test("refus : retour a la question concernee", () => {
  assert.equal(Q.stepForRefusal("commune", "appartement"), "lieu");
  assert.equal(Q.stepForRefusal("country", "maison"), "lieu");
  assert.equal(Q.stepForRefusal("no_data", "appartement"), "lieu");
  assert.equal(Q.stepForRefusal("unrealistic", "maison"), "surface");
  assert.equal(Q.stepForRefusal("unrealistic", "terrain"), "terrain");
  assert.equal(Q.stepForRefusal("manual", "terrain"), "terrain");
  assert.equal(Q.stepForRefusal("manual", "maison"), "aprevoir");
  assert.equal(Q.stepForRefusal("error", "maison"), "coordonnees");
});

test("recalcul apres resultat : jeton neuf a chaque envoi, envoi automatique a l'arrivee seulement", () => {
  const sub = comp.slice(comp.indexOf("const submit = async"), comp.indexOf("const ready ="));
  assert.equal((sub.match(/turnstileRef\.current\?\.reset\(\);\n\s*setCaptchaToken\(null\);/g) ?? []).length, 2, "succes et echec");
  assert.match(comp, /if \(relaunch && next === "coordonnees"\) setAutoSend\(true\);/);
  assert.ok(!/stepId === "coordonnees" && contactReady && relaunch/.test(comp));
  // Coordonnees exclues de la comparaison : taper un message n'invalide pas le resultat.
  assert.match(comp, /function answersKey\(s: QState\): string \{\n\s*const kept[^\n]*\n\s*for \(const k of NOT_STORED\) delete kept\[k\];/);
  assert.match(comp, /if \(outcome && !relaunch\) \{\n\s*go\("resultat"\);/);
  assert.match(comp, /defaultValue=\{s\.phone \|\| null\}/);
});

test("etat garde : champs inconnus ignores, type invalide refuse", () => {
  const r = Q.restoreState({ type: "chateau", livingSurface: "85", inconnu: "x", works: { cuisine: { year: "2020", amount: "1" }, faux: { year: "1" } }, futureCats: ["toiture", "faux"], lift: true });
  assert.equal(r.type, "");
  assert.equal(r.livingSurface, "85");
  assert.equal("inconnu" in r, false);
  assert.deepEqual(r.works, { cuisine: { year: "2020", amount: "1" } });
  assert.deepEqual(r.futureCats, ["toiture"]);
  assert.equal(r.lift, true);
  assert.deepEqual(Q.restoreState(null), Q.INITIAL_STATE);
});

test("composant : etapes dans l'adresse, retour du navigateur, sessionStorage sans coordonnees", () => {
  assert.match(comp, /url\.searchParams\.set\("etape", id\)/);
  assert.match(comp, /window\.history\.pushState\(null, "", next\)/);
  assert.match(comp, /window\.addEventListener\("popstate", onPop\)/);
  assert.match(comp, /window\.sessionStorage\.setItem\(STORAGE_KEY/);
  assert.match(comp, /const NOT_STORED: \(keyof QState\)\[\] = \["firstName", "lastName", "email", "phone", "message", "contactConsent", "rgpdConsent"\];/);
  // Toute lecture ou ecriture du stockage est dans un try/catch.
  for (const m of comp.matchAll(/sessionStorage\.(?:get|set)Item/g)) {
    const avant = comp.slice(0, m.index);
    assert.ok(avant.lastIndexOf("try {") > avant.lastIndexOf("} catch"), "stockage hors try");
  }
});

test("composant : captcha, consentements, validations et refus conserves", () => {
  assert.match(comp, /<Turnstile ref=\{turnstileRef\} onToken=\{setCaptchaToken\} onUnavailable=\{\(\) => setCaptchaFailed\(true\)\} \/>/);
  assert.match(comp, /const captchaReady = !turnstileEnabled \|\| Boolean\(captchaToken\) \|\| captchaFailed;/);
  assert.match(comp, /if \(!res\.ok\) \{\n\s*\/\/ Jeton deja consomme[^\n]*\n\s*turnstileRef\.current\?\.reset\(\);\n\s*setCaptchaToken\(null\);/);
  assert.match(comp, /<Link href="\/legal\/rgpd" target="_blank"/);
  assert.match(comp, /tf\("contact_consent"\)/);
  for (const v of ["validateFirstName", "validateLastName", "validateEmail", "validatePhone"]) assert.ok(comp.includes(`${v}(`), v);
  assert.match(comp, /<PhoneInput/);
  for (const e of ["UNREALISTIC_ESTIMATE", "NO_MARKET_DATA", "MANUAL_ESTIMATE", "OUT_OF_COVERAGE", "COUNTRY_NOT_COVERED"]) assert.ok(comp.includes(`"${e}"`), e);
  assert.match(comp, /attribution: getAttribution\(\)/);
  assert.match(comp, /<DisclaimerLegal/);
  assert.match(comp, /track\("estimation_compute"/);
  assert.equal((comp.match(/trackLead\(/g) ?? []).length, 1);
});

test("mention obligatoire dans le resultat, 3 langues", () => {
  const vue = comp.slice(comp.indexOf("function ResultBlock("), comp.indexOf("function TypeIcon("));
  assert.match(vue, /<p className="[^"]*font-semibold[^"]*text-gold-text">\{tf\("online_estimate_notice"\)\}<\/p>/);
  const T: Record<string, string> = {
    fr: "Ce résultat est une estimation en ligne, donnée à titre indicatif. Pour une estimation professionnelle et précise, nous devons voir le bien et son environnement.",
    en: "This result is an online estimate, given for information only. For a professional and accurate valuation, we need to see the property and its surroundings.",
    de: "Dieses Ergebnis ist eine Online-Schätzung und dient nur zur Orientierung. Für eine professionelle und genaue Bewertung müssen wir die Immobilie und ihre Umgebung besichtigen.",
  };
  for (const l of ["fr", "en", "de"]) assert.equal(msgs[l].estimate_form.online_estimate_notice, T[l], l);
});

test("textes : aucune cle manquante en en et de, chaque cle utilisee existe", () => {
  const fr = msgs.fr.estimate_questionnaire;
  for (const l of ["en", "de"]) {
    const m = msgs[l].estimate_questionnaire;
    assert.deepEqual(Object.keys(m).sort(), Object.keys(fr).sort(), l);
    for (const [k, v] of Object.entries(m)) assert.ok(typeof v === "string" && v.trim(), `${l} ${k}`);
  }
  // Cles litterales du composant : t("x") dans estimate_questionnaire, tf("x") dans estimate_form.
  for (const [fn, ns] of [["t", "estimate_questionnaire"], ["tf", "estimate_form"]] as const) {
    for (const m of comp.matchAll(new RegExp(`\\b${fn}\\("([\\w.]+)"`, "g"))) {
      for (const l of ["fr", "en", "de"]) {
        const v = m[1].split(".").reduce((o: any, k) => o?.[k], msgs[l][ns]);
        assert.equal(typeof v, "string", `${l} ${ns}.${m[1]}`);
      }
    }
  }
  // Cles construites : types, etages, logements, etats, postes, familles, niveaux, fiabilite.
  const construites = [
    ...Q.PROPERTY_TYPES.map((p) => `type_${p}`),
    ...Q.FLOORS.map((f) => `floor_${f}`),
    ...Q.ATYPICALS.flatMap((a) => [`kind_${a}`, `kind_${a}_sub`]),
    ...Q.CONDITIONS.flatMap((c) => [`condition_${c}`, `condition_${c}_sub`]),
    ...Q.WORK_CATEGORIES.map((c) => `work_${c}`),
    ...Q.WORK_GROUPS.flatMap((g) => [`group_${g.key}`, `level_${g.level}`]),
    ...["HIGH", "MEDIUM", "LOW"].flatMap((c) => [`confidence_${c}`, `confidence_${c}_body`]),
  ];
  for (const k of construites) for (const l of ["fr", "en", "de"]) assert.equal(typeof msgs[l].estimate_questionnaire[k], "string", `${l} ${k}`);
  for (const k of ["coverage_title", "coverage_country", "coverage_commune", "coverage_cta", "unrealistic_title", "unrealistic_body", "unrealistic_cta", "no_data_title", "no_data_body", "no_data_cta", "manual_title", "manual_body", "manual_cta"]) {
    for (const l of ["fr", "en", "de"]) assert.equal(typeof msgs[l].estimate_form[k], "string", `${l} ${k}`);
  }
});

test("textes d'aide : jamais « cliquez », ni tiret long, ni emoji ; cave des maisons jamais « privative »", () => {
  for (const l of ["fr", "en", "de"]) {
    const textes = Object.values(msgs[l].estimate_questionnaire).join("\n");
    assert.ok(!/cliqu|\bclic\b|click|klick/i.test(textes), `${l} : clic`);
    assert.ok(!/[—–]/.test(textes), `${l} : tiret long`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(textes), `${l} : emoji`);
  }
  assert.ok(!/cliqu|\bclic\b|click|klick/i.test(comp.replace(/onClick/g, "")), "composant : clic");
  assert.ok(!/\p{Extended_Pictographic}/u.test(comp), "composant : emoji");
  assert.equal(msgs.fr.estimate_questionnaire.f_cave_house, "Cave ou sous-sol non aménagé");
  assert.ok(!/privati/i.test(msgs.fr.estimate_questionnaire.f_cave_house + msgs.fr.estimate_questionnaire.q_parking_sub_house));
  assert.ok(!/privat/i.test(msgs.de.estimate_questionnaire.f_cave_house + msgs.en.estimate_questionnaire.f_cave_house));
});

test("aucun texte coupe ni bloc cote a cote dans le composant", () => {
  assert.ok(!/truncate|text-ellipsis|line-clamp|whitespace-nowrap|overflow-hidden/.test(comp), "texte coupe");
  // Seule exception (17 dec. 2026) : les trois tuiles du type, sur une rangee
  // centree sur ordinateur, empilees et centrees sur mobile.
  const TYPE_ROW = '<div className="flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-center">';
  assert.equal(comp.split(TYPE_ROW).length, 2, "rangee des types");
  assert.ok(!/grid-cols-\d|sm:grid-cols|md:grid-cols|lg:grid-cols|md:flex-row|sm:flex-row|lg:flex-row/.test(comp.replace(TYPE_ROW, "")), "colonnes cote a cote");
  assert.match(comp, /min-h-\[112px\] w-full max-w-\[236px\] min-w-0 flex-col/);
  assert.match(comp, /sm:min-h-\[132px\] sm:flex-1/);
  assert.match(comp, /max-w-\[760px\]/);
});

test("route : basementFinishedSqm borne (0 a 1 000), transmis au moteur, garde dans inputs", () => {
  const r = lire("app/api/estimate/route.ts");
  assert.match(r, /const BASEMENT_FINISHED_MAX = 1000;/);
  assert.match(r, /n >= 0 && n <= BASEMENT_FINISHED_MAX \? n : undefined/);
  assert.match(r, /if \(basementFinished === undefined\) delete body\.basementFinishedSqm;\n\s*else body\.basementFinishedSqm = basementFinished;/);
  assert.match(r, /basementFinishedSqm: body\.basementFinishedSqm,\n\s*\};\n\}/);
});

test("page : meme adresse, questionnaire branche avec la liste des lieux, ancien formulaire retire", () => {
  assert.ok(existsSync(join(root, "app/[locale]/services/estimer/page.tsx")));
  const p = lire("app/[locale]/services/estimer/page.tsx");
  assert.match(p, /<EstimateQuestionnaire places=\{getLuxembourgPlaces\(\)\} \/>/);
  assert.match(p, /seoPageMetadata\(locale, "estimate", "\/services\/estimer"\)/);
  assert.match(p, /"estimate_questionnaire"/);
  assert.ok(!/EstimateForm/.test(p));
  assert.equal(existsSync(join(root, "components/forms/EstimateForm.tsx")), false);
});

test("immeuble propose nulle part dans le questionnaire", () => {
  // Decision du 17 dec. 2026 : estimation en ligne pour appartements, maisons et terrains seulement.
  assert.deepEqual([...Q.PROPERTY_TYPES], ["appartement", "maison", "terrain"]);
  // Ancien visiteur avec « immeuble » en sessionStorage : retour a l'ecran du type.
  const r = Q.restoreState({ type: "immeuble", livingSurface: "420" });
  assert.equal(r.type, "");
  assert.equal(Q.stepsFor(r.type)[0], "type");
  // Le refus MANUAL_ESTIMATE reste gere (terrain de plus de 2 000 m2).
  assert.equal(Q.stepForRefusal("manual", "terrain"), "terrain");
  for (const f of ["components/forms/estimate-questionnaire-logic.ts", "components/forms/EstimateQuestionnaire.tsx"]) {
    assert.doesNotMatch(lire(f), /immeuble/i, f);
  }
  for (const l of ["fr", "en", "de"]) {
    const q = JSON.parse(lire(`messages/${l}.json`)).estimate_questionnaire as Record<string, string>;
    for (const [k, v] of Object.entries(q)) {
      assert.doesNotMatch(k, /immeuble|building/i, `${l} ${k}`);
      assert.doesNotMatch(String(v), /immeuble|wohnhaus|geb\u00e4ude|building(?! plot)/i, `${l} ${k}`);
    }
  }
});

test("trois types seulement : appartement, maison, terrain", () => {
  assert.deepEqual([...Q.PROPERTY_TYPES], ["appartement", "maison", "terrain"]);
  for (const l of ["fr", "en", "de"]) {
    const q = JSON.parse(lire(`messages/${l}.json`)).estimate_questionnaire as Record<string, string>;
    assert.deepEqual(Object.keys(q).filter((k) => k.startsWith("type_")), ["type_appartement", "type_maison", "type_terrain"], l);
    // Penthouse et duplex restent des choix de l'etage et du type de logement.
    for (const k of ["floor_penthouse", "kind_duplex"]) assert.ok(q[k], `${l} ${k}`);
  }
  assert.equal(JSON.parse(lire("messages/fr.json")).estimate_questionnaire.type_terrain, "Terrain à bâtir");
  assert.doesNotMatch(comp, /\b(villa|penthouse|duplex): \(/, "icones de type supprimees");
  assert.ok((Q.FLOORS as readonly string[]).includes("penthouse"));
  assert.ok((Q.ATYPICALS as readonly string[]).includes("duplex"));
});

test("appartement en etage penthouse : floorType penthouse ; appartement duplex : atypicalType duplex", () => {
  const base = { type: "appartement" as const, livingSurface: "120", floorType: "penthouse" as const, atypicalType: "standard" as const };
  const p = Q.buildPayload(etat(base), CTX);
  assert.equal(p.type, "appartement");
  assert.equal(p.floorType, "penthouse");
  const d = Q.buildPayload(etat({ ...base, floorType: "middle", atypicalType: "duplex" }), CTX);
  assert.equal(d.type, "appartement");
  assert.equal(d.atypicalType, "duplex");
});

test("anciennes valeurs en sessionStorage converties", () => {
  assert.equal(Q.restoreState({ type: "penthouse" }).type, "appartement");
  assert.equal(Q.restoreState({ type: "duplex" }).type, "appartement");
  assert.equal(Q.restoreState({ type: "villa" }).type, "maison");
  for (const v of ["immeuble", "chateau", "constructor", "toString", 3]) {
    const r = Q.restoreState({ type: v, livingSurface: "85" });
    assert.equal(r.type, "", String(v));
    assert.equal(Q.stepsFor(r.type)[0], "type");
  }
});

test("refus estimation sur visite : nouvelle phrase dans les trois langues", () => {
  const m = (l: string) => JSON.parse(lire(`messages/${l}.json`)).estimate_form.manual_body;
  assert.equal(m("fr"), "Pour ce bien, une estimation fiable demande une visite. Nous vous proposons un avis de valeur personnalisé.");
  assert.equal(m("en"), "For this property, a reliable valuation requires a visit. We offer you a personalised valuation opinion.");
  assert.equal(m("de"), "Für eine verlässliche Bewertung dieser Immobilie ist eine Besichtigung nötig. Wir bieten Ihnen ein persönliches Wertgutachten an.");
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
if (ko) process.exit(1);
