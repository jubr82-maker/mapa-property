// Questionnaire d'estimation, une question par ecran (17 dec. 2026 ; reecrit
// le 27 dec. 2026 : cinq types de biens, aucune fourchette affichee, langue de
// la reponse, accords separes, champ piege).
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
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 1200) : e}`);
  }
};

const Q = await import("../lib/estimation/estimate-questionnaire-logic");
type S = import("../lib/estimation/estimate-questionnaire-logic").QState;
const ANNEE = 2026;
const comp = lire("components/forms/EstimateQuestionnaire.tsx");
const LANGUES = ["fr", "en", "de"] as const;
const msgs = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))]));

const CONTACT: Partial<S> = { firstName: "Client", lastName: "Exemple", email: "exemple1@domaine-test.lu", phone: "+352 000 000 001", phoneCountry: "LU", rgpdConsent: true, adresse: "1 rue de l'Exemple", delaiVente: "valeur_seule" };
const CTX = { attribution: null, sessionId: "00000000-0000-4000-8000-000000000001", locale: "fr", captchaToken: "jeton-fictif" };
const etat = (p: Partial<S>): S => ({ ...Q.INITIAL_STATE, locality: "Strassen", commune: "Strassen", ...CONTACT, ...p });

test("parcours selon le type : cinq types, chacun avec ses questions", () => {
  assert.deepEqual([...Q.PROPERTY_TYPES], ["appartement", "maison", "terrain", "immeuble", "commerce"]);
  const fin = ["achat", "vente", "visite", "coordonnees", "resultat"];
  const logement = ["pieces", "annee", "etat", "travaux", "aprevoir", "energie", "exterieurs", "parkings", ...fin];
  assert.deepEqual(Q.stepsFor("appartement"), ["type", "lieu", "surface", "etage", "logement", ...logement]);
  assert.deepEqual(Q.stepsFor("maison"), ["type", "lieu", "surface", "maison", "terrain", "soussol", ...logement]);
  assert.deepEqual(Q.stepsFor("terrain"), ["type", "lieu", "terrain", "parcelle", ...fin]);
  assert.deepEqual(Q.stepsFor("immeuble"), ["type", "lieu", "immeuble", "loyers", "annee", ...fin]);
  assert.deepEqual(Q.stepsFor("commerce"), ["type", "lieu", "surface", "annee", "etat", "energie", ...fin]);
});

test("appartement : corps complet, energie absente si inconnue, garage compte a part et comme place interieure", () => {
  const s = etat({ type: "appartement", livingSurface: "85", floorType: "middle", totalFloors: "4", lift: true, vefa: false, atypicalType: "standard", year: "1995", condition: "fair", worksDone: "oui", works: { cuisine: { year: "2021", amount: "15000" }, sanitaires: { year: "2023", amount: "" } }, worksFuture: "oui", futureCats: ["toiture"], futureAmount: "20000", energy: "unknown", outdoorPick: "balcon", balcony: "8", garden: "50", parkingPick: "interieur,garage", parkingIn: "1", garages: "2", cave: "6" });
  const b = Q.buildPayload(s, CTX);
  assert.equal(b.state, "to_renovate");
  assert.equal("energy" in b, false);
  assert.equal(Q.buildPayload({ ...s, energy: "B" }, CTX).energy, "B");
  assert.equal(b.worksLevel, "moyens");
  assert.deepEqual(b.works, [{ category: "sanitaires", year: 2023, amount: 0 }, { category: "cuisine", year: 2021, amount: 15000 }]);
  assert.deepEqual(b.futureWorks, { categories: ["toiture"], amount: 20000 });
  assert.deepEqual([b.balconyArea, b.terraceArea, b.gardenArea], [8, 0, 0], "un exterieur non coche vaut 0");
  assert.deepEqual([b.parkingIndoor, b.parkingOutdoor, b.closedGarages, b.totalFloors], [3, 0, 2, 4]);
  for (const k of ["landSurface", "houseKind", "unitsCount", "constructible"]) assert.equal(k in b, false, k);
});

test("maison : ares convertis en m2, type de maison, niveaux, sous-sol, piscine", () => {
  const b = Q.buildPayload(etat({ type: "maison", livingSurface: "160", landAres: "5,5", houseKind: "jumelee", levels: "3", basementKind: "amenage", basement: "40", condition: "excellent", worksDone: "oui", works: { piscine: { year: "2019", amount: "" }, toiture: { year: "2015", amount: "30000" } }, energy: "C", parkingPick: "exterieur", parkingOut: "2" }), CTX);
  assert.equal(b.landSurface, 550);
  assert.deepEqual([b.houseKind, b.levels, b.basementKind, b.basementFinishedSqm], ["jumelee", 3, "amenage", 40]);
  assert.deepEqual([b.state, b.worksLevel, b.poolYear, b.parkingExterior], ["renovated", "gros", 2019, 2]);
  assert.equal(Q.buildPayload(etat({ type: "maison", basementKind: "aucun", basement: "40" }), CTX).basementFinishedSqm, 0);
  for (const k of ["gardenArea", "floorType", "atypicalType", "parkingIndoor"]) assert.equal(k in b, false, k);
});

test("terrain, immeuble, commerce : leurs champs seulement", () => {
  const t = Q.buildPayload(etat({ type: "terrain", landAres: "8", constructible: "oui", viabilise: "nsp", pap: "non", livingSurface: "90", energy: "A" }), CTX);
  assert.deepEqual([t.landSurface, t.constructible, t.viabilise, t.papApprouve], [800, "oui", "nsp", "non"]);
  for (const k of ["livingSurface", "energy", "bedrooms", "year"]) assert.equal(k in t, false, k);
  const i = Q.buildPayload(etat({ type: "immeuble", surfaceTotal: "600", units: "6", shops: "1", rents: "96000", occupancy: "95" }), CTX);
  assert.deepEqual([i.livingSurface, i.unitsCount, i.shopsCount, i.annualRent, i.occupancyPct], [600, 6, 1, 96000, 95]);
  const c = Q.buildPayload(etat({ type: "commerce", livingSurface: "120", condition: "good", energy: "D" }), CTX);
  assert.deepEqual([c.livingSurface, c.condition, c.energy], [120, "good", "D"]);
  assert.equal("bedrooms" in c, false);
});

test("langue de la reponse, accords separes jamais coches d'avance, champ piege", () => {
  const b = Q.buildPayload(etat({ type: "appartement" }), CTX);
  assert.equal(b.replyLang, "fr", "par defaut : la langue de la page");
  assert.equal(Q.buildPayload(etat({ type: "appartement", replyLang: "lb" }), CTX).replyLang, "lb");
  assert.deepEqual([Q.INITIAL_STATE.rgpdConsent, Q.INITIAL_STATE.optSixMois, Q.INITIAL_STATE.optBarometre, Q.INITIAL_STATE.relanceAccord], [false, false, false, false]);
  assert.equal(Q.buildPayload(etat({ type: "appartement", relanceAccord: true }), CTX).relanceAccord, true);
  for (const k of ["optSixMois", "optBarometre", "relanceAccord", Q.HONEYPOT]) assert.equal(k in b, false, k);
  const un = Q.buildPayload(etat({ type: "appartement", optSixMois: true }), CTX);
  assert.equal(un.optSixMois, true);
  assert.equal("optBarometre" in un, false, "un accord n'entraine jamais l'autre");
  // Accord RGPD, trois accords facultatifs, et l'acceptation du tarif de la visite payante.
  assert.equal((comp.match(/<CheckLine /g) ?? []).length, 5);
  assert.match(comp, /aria-hidden="true"[^>]*>\s*<input type="text" name=\{HONEYPOT\} tabIndex=\{-1\} autoComplete="off"/);
});

test("etat, ampleur des travaux, choix multiples avec « aucun »", () => {
  const attendu = { new: "new", excellent: "renovated", good: "good", fair: "to_renovate", to_renovate: "to_renovate", major_works: "to_renovate" } as const;
  for (const [c, st] of Object.entries(attendu)) assert.equal(Q.legacyStateOf(c as S["condition"]), st, c);
  const w = (works: S["works"]) => Q.worksLevelOf({ ...Q.INITIAL_STATE, worksDone: "oui", works });
  assert.equal(w({ photovoltaique: { year: "2020", amount: "" } }), "gros");
  assert.equal(w({ sols_revetements: { year: "2020", amount: "" } }), "petits");
  assert.equal(Q.worksLevelOf({ ...Q.INITIAL_STATE, worksDone: "non" }), "aucun");
  assert.equal(Q.togglePick("balcon,jardin", "aucun"), "aucun");
  assert.equal(Q.togglePick("aucun", "balcon"), "balcon");
  assert.equal(Q.togglePick("balcon,jardin", "balcon"), "jardin");
});

test("Continuer inactif tant que la reponse manque", () => {
  const s = Q.INITIAL_STATE;
  for (const id of ["type", "lieu", "surface", "maison", "terrain", "soussol", "parcelle", "immeuble", "loyers", "etage", "logement", "annee", "etat", "travaux", "aprevoir", "energie", "exterieurs", "parkings", "vente", "visite"] as const) assert.equal(Q.stepReady(id, s, ANNEE), false, id);
  const pret = (id: Parameters<typeof Q.stepReady>[0], p: Partial<S>) => Q.stepReady(id, { ...s, ...p }, ANNEE);
  assert.ok(pret("surface", { livingSurface: "85" }) && pret("annee", { yearUnknown: true }) && !pret("annee", { year: "1700" }));
  assert.ok(pret("terrain", { landAres: "4,5" }) && !pret("terrain", { landAres: "0" }) && !pret("terrain", { landAres: "abc" }));
  assert.ok(!pret("travaux", { worksDone: "oui" }) && !pret("travaux", { worksDone: "oui", works: { cuisine: { year: "", amount: "" } } }), "annee obligatoire par poste");
  assert.ok(pret("travaux", { worksDone: "oui", works: { cuisine: { year: "2020", amount: "" } } }));
  assert.ok(pret("exterieurs", { outdoorPick: "aucun" }) && !pret("exterieurs", { outdoorPick: "balcon" }) && pret("exterieurs", { outdoorPick: "balcon", balcony: "8" }));
  assert.ok(pret("loyers", { occupancy: "100" }) && !pret("loyers", { occupancy: "120" }), "loyers facultatifs, occupation demandee");
  assert.ok(pret("achat", {}), "achat facultatif");
});

test("etat garde : valeurs inconnues refusees, anciennes valeurs converties", () => {
  const r = Q.restoreState({ type: "chateau", livingSurface: "85", inconnu: "x", works: { cuisine: { year: "2020", amount: "1" }, faux: { year: "1" } }, futureCats: ["toiture", "faux"], lift: true, houseKind: "chateau", outdoorPick: "balcon,faux" });
  assert.deepEqual([r.type, r.livingSurface, r.houseKind, r.outdoorPick, r.lift], ["", "85", "", "balcon", true]);
  assert.equal("inconnu" in r, false);
  assert.deepEqual(r.works, { cuisine: { year: "2020", amount: "1" } });
  assert.deepEqual(r.futureCats, ["toiture"]);
  assert.deepEqual(Q.restoreState(null), Q.INITIAL_STATE);
  assert.deepEqual(["penthouse", "duplex", "villa"].map((type) => Q.restoreState({ type }).type), ["appartement", "appartement", "maison"]);
});

test("composant : adresse par ecran, stockage sans donnee personnelle, captcha, validations", () => {
  assert.match(comp, /url\.searchParams\.set\("etape", id\)/);
  assert.match(comp, /window\.addEventListener\("popstate", onPop\)/);
  const exclus = /const NOT_STORED: \(keyof QState\)\[\] = \[([^\]]+)\]/.exec(comp)![1];
  for (const k of ["firstName", "lastName", "email", "phone", "message", "rgpdConsent", "adresse", "optSixMois", "optBarometre", "prixAchat", "anneeAchat", "rents"]) assert.ok(exclus.includes(`"${k}"`), k);
  for (const m of comp.matchAll(/sessionStorage\.(?:get|set)Item/g)) {
    const avant = comp.slice(0, m.index);
    assert.ok(avant.lastIndexOf("try {") > avant.lastIndexOf("} catch"), "stockage hors try");
  }
  assert.match(comp, /const captchaReady = !turnstileEnabled \|\| Boolean\(captchaToken\) \|\| captchaFailed;/);
  assert.match(comp, /turnstileRef\.current\?\.reset\(\);\n\s*setCaptchaToken\(null\);/);
  assert.match(comp, /<Link href="\/legal\/rgpd" target="_blank"/);
  for (const v of ["validateFirstName", "validateLastName", "validateEmail", "validatePhone"]) assert.ok(comp.includes(`${v}(`), v);
  assert.match(comp, /attribution: getAttribution\(\)/);
  assert.match(comp, /<DisclaimerLegal/);
  assert.equal((comp.match(/trackLead\(/g) ?? []).length, 1);
  assert.equal(Q.stepForRefusal("commune"), "lieu");
  assert.equal(Q.stepForRefusal("error"), "coordonnees");
});

test("aucun prix du bien affiche ; dernier ecran : confirmation avec le delai", () => {
  assert.ok(!/ResultBlock|displayPrices|price_per_sqm|online_estimate_notice|pricePerSqm/.test(comp));
  assert.match(comp, /<Confirmation delai=\{sent\.delaiHeures\}/);
  assert.equal(Q.delaiReponseHeures(new Date("2027-01-09T12:00:00Z")), 48);
  assert.equal(Q.delaiReponseHeures(new Date("2027-01-06T12:00:00Z")), 24);
  for (const l of LANGUES) for (const k of ["done_1", "done_2", ...["free", "paid", "quote"].flatMap((x) => [`done_${x}_yes`, `done_${x}_no`])]) assert.ok(!/€|\{(?:low|high|price)\}/.test(msgs[l].estimate_questionnaire[k]), `${l} ${k}`);
});

test("transparence apres le choix du bien : les quatre points, textes courts demandes le 27 dec. 2026, etape 4 du 30 dec. 2026", () => {
  const p = lire("app/[locale]/services/estimer/page.tsx");
  // Aucun texte d'etapes avant les cartes : la page ne les affiche plus, le questionnaire les place apres « Continuer ».
  assert.ok(!p.includes("data-estimation-transparence"));
  assert.ok(comp.indexOf("TYPES_QUESTIONNAIRE.map") > 0 && comp.indexOf("TYPES_QUESTIONNAIRE.map") < comp.indexOf("<CommentCaSePasse e="));
  assert.match(p, /<EstimateQuestionnaire places=\{getLuxembourgPlaces\(\)\} tarifs=\{tarifs\} mention=\{textesEstimation\([^)]*\)\.formulaire\.mention\} explications=\{explications\} \/>/);
  assert.match(p, /\["step_1", "step_2", "step_3", "step_4"\]/);
  const plat = (x: string) => x.replace(/\s+/g, " ").replace(/’/g, "'");
  const e = Object.values(msgs.fr.estimate_page as Record<string, unknown>).filter((v): v is string => typeof v === "string").map(plat).join(" | ");
  for (const x of ["Choisissez votre bien : environ 3 minutes, une question à la fois.", "Les prix officiels de votre commune par e-mail (source : Observatoire de l'Habitat). Ce sont des repères, pas encore la valeur de votre bien.", "L'avis de valeur indicatif personnalisé de Julien Brebion, directeur immobilier chez MAPA Property.", "Une visite d'estimation gratuite et sans engagement.", "Évaluation à un motif précis", "Succession, séparation, dossier bancaire, sans projet de vente : une mission spécifique avec un rapport écrit détaillé, à partir de {tarif}, entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property.","sont gratuits pour tous."]) assert.ok(e.includes(x), x);
});

test("textes : memes cles en fr, en, de ; chaque cle utilisee existe", () => {
  const fr = msgs.fr.estimate_questionnaire;
  for (const l of ["en", "de"]) assert.deepEqual(Object.keys(msgs[l].estimate_questionnaire).sort(), Object.keys(fr).sort(), l);
  for (const [fn, ns] of [["t", "estimate_questionnaire"], ["tf", "estimate_form"]] as const) {
    for (const m of comp.matchAll(new RegExp(`\\b${fn}\\("([\\w.]+)"`, "g"))) for (const l of LANGUES) {
      assert.equal(typeof m[1].split(".").reduce((o: Record<string, unknown> | undefined, k) => o?.[k] as Record<string, unknown> | undefined, msgs[l][ns]), "string", `${l} ${ns}.${m[1]}`);
    }
  }
  const construites = [
    ...Q.PROPERTY_TYPES.map((p) => `type_${p}`), ...Q.FLOORS.map((f) => `floor_${f}`), ...Q.ATYPICALS.flatMap((a) => [`kind_${a}`, `kind_${a}_sub`]),
    ...Q.CONDITIONS_PROPOSEES.flatMap((c) => [`condition_${c}`, `condition_${c}_sub`]), ...Q.WORK_CATEGORIES.map((c) => `work_${c}`), ...Q.WORK_GROUPS.flatMap((g) => [`group_${g.key}`, `level_${g.level}`]),
    ...Q.HOUSE_KINDS.map((k) => `house_${k}`), ...Q.BASEMENTS.map((k) => `basement_${k}`), ...Q.OUI_NON_NSP.map((k) => `ynn_${k}`), ...["aucun", ...Q.OUTDOORS].map((k) => `outdoor_${k}`),
    ...["aucun", ...Q.PARKINGS].map((k) => `parking_${k}`), ...Q.REPLY_LANGS.map((k) => `reply_${k}`), ...Q.DELAIS_PROPOSES.map((k) => `sale_${k}`),
  ];
  for (const k of construites) for (const l of LANGUES) assert.equal(typeof msgs[l].estimate_questionnaire[k], "string", `${l} ${k}`);
});

test("textes : jamais « cliquez », ni tiret long, ni emoji ; espaces insecables en francais", () => {
  for (const l of LANGUES) {
    const textes = Object.values(msgs[l].estimate_questionnaire).join("\n");
    assert.ok(!/cliqu|\bclic\b|click|klick/i.test(textes), `${l} : clic`);
    assert.ok(!/[—–]/.test(textes), `${l} : tiret long`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(textes), `${l} : emoji`);
  }
  for (const [k, v] of Object.entries(msgs.fr.estimate_questionnaire as Record<string, string>)) assert.doesNotMatch(v, / [:;?!]/, k);
});

test("aucun texte coupe, zones de toucher de 44 px, une colonne", () => {
  // overflow-hidden : seulement le champ piege, invisible.
  assert.ok(!/truncate|text-ellipsis|line-clamp|whitespace-nowrap/.test(comp), "texte coupe");
  assert.equal((comp.match(/overflow-hidden/g) ?? []).length, 1);
  assert.match(comp, /max-w-\[760px\]/);
  assert.ok(!/min-h-(?:8|9|10)\b|h-(?:8|9|10) min-w/.test(comp), "bouton de moins de 44 px");
});

test("page : ancien formulaire retire, une adresse par langue", () => {
  const p = lire("app/[locale]/services/estimer/page.tsx");
  assert.match(p, /seoPageMetadata\(locale, "estimate", "\/services\/estimer"\)/);
  assert.equal(existsSync(join(root, "components/forms/EstimateForm.tsx")), false);
});

test("adresse exacte : une rue et un numero ; terrain : une rue suffit", () => {
  for (const a of ["1 rue de l'Exemple", "12, Op der Heed", "Luxemburger Strasse 4"]) assert.equal(Q.adresseValide(a), true, a);
  for (const a of ["Centre", "Belair 2", "L-1234 Centre", "rue de l'Exemple"]) assert.equal(Q.adresseValide(a), false, a);
  assert.equal(Q.adresseValide("rue des Champs", true), true);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
if (ko) process.exit(1);
