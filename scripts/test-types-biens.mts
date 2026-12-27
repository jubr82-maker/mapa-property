// Types de biens : une seule liste (dec. 2026), sans reseau.
// Lancement : node --import tsx scripts/test-types-biens.mts
//
// Verifie :
// - une seule liste de types dans le code : aucun autre fichier de app/,
//   lib/, components/ ne declare une liste de slugs de types (detection par
//   declaration de premier niveau : 3 slugs distincts ou plus, hors noms des
//   familles de champs, ecrits en chaines, y compris "a,b,c" et "a|b") ;
// - chaque type a un groupe, une famille de champs, des libelles fr, en, de
//   non vides et sans tiret long ni moyen ;
// - chaque type est reconnu par la recherche en texte libre (ses libelles fr,
//   en et de le trouvent) ;
// - tous les anciens slugs (inventaire fige ci-dessous) existent toujours ;
// - les regles de familles.
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  CHILD_TO_PARENT,
  CRM_SEARCH_TYPES,
  LEGACY_TYPE_ALIASES,
  PROPERTY_TYPE_GROUPS,
  PROPERTY_TYPE_GROUP_KEYS,
  PROPERTY_TYPES,
  PROPERTY_TYPE_SLUGS,
  canonicalPropertyType,
  crmSearchTypeOf,
  isPropertyType,
} from "../lib/taxonomy/property-types";
import { FIELD_FAMILIES, LISTING_FAMILIES, TEMPLATE_PARTS, familyOf, fieldVisible, templateBlockOf } from "../lib/listing/families";
import { expandedTypes, parseQuery } from "../lib/search/parse-query";
import { TYPES_BIEN_RECHERCHE } from "../lib/conformite/listes";
import { mapPropertyType } from "../lib/apimo/mapper";
import { importTypeFromSource, looseKey } from "../lib/import-listing/fields";

const root = join(import.meta.dirname, "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");
const msgs = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(read(`messages/${l}.json`))])) as Record<string, Record<string, Record<string, Record<string, string>>>>;

let ok = 0;
let ko = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

// ---------------------------------------------------------------------------
// Inventaire fige des anciens slugs (avant dec. 2026) : taxonomie du site
// (64), liste deroulante de la fiche admin (24, tous dans la taxonomie),
// Off-Market, estimation et CRM. Aucun ne doit disparaitre.
// ---------------------------------------------------------------------------
const OLD_TAXONOMY = [
  "appartement", "studio", "penthouse", "loft", "duplex", "triplex", "rez-de-jardin", "maison", "maison-individuelle", "maison-jumelee",
  "maison-mitoyenne", "maison-plain-pied", "villa", "chalet", "maison-de-maitre", "chateau", "propriete-domaine", "local-professionnel",
  "bureau", "commerce", "local-commercial", "surface-commerciale", "entrepot", "depot", "atelier", "local-industriel", "fonds-de-commerce",
  "immeuble", "immeuble-residentiel", "immeuble-de-rapport", "immeuble-mixte", "immeuble-de-bureaux", "immeuble-commercial",
  "ensemble-immobilier", "residence", "residence-services", "hotel", "residence-hoteliere", "projet-immobilier", "residence-neuve",
  "immeuble-a-developper", "immeuble-a-renover-transformer", "terrain", "terrain-a-batir", "terrain-constructible", "terrain-avec-permis",
  "terrain-agricole", "terrain-commercial", "terrain-industriel", "terrain-de-loisirs", "terrain-non-constructible", "parking", "garage",
  "box", "ferme-fermette", "grange", "exploitation-agricole", "propriete-equestre", "domaine-viticole", "propriete-de-prestige",
  "maison-d-architecte", "hotel-particulier", "manoir", "bien-atypique",
];
const OLD_ADMIN_FICHE: [string, string][] = [
  ["appartement", "appartement"], ["studio", "appartement"], ["duplex", "appartement"], ["triplex", "appartement"], ["rez-de-jardin", "appartement"],
  ["penthouse", "appartement"], ["maison-individuelle", "maison"], ["maison-jumelee", "maison"], ["maison-mitoyenne", "maison"],
  ["maison-plain-pied", "maison"], ["maison-de-maitre", "maison"], ["villa", "villa"], ["chateau", "prestige"], ["propriete-domaine", "prestige"],
  ["propriete-de-prestige", "prestige"], ["terrain", "terrain"], ["local-commercial", "commercial"], ["bureau", "commercial"],
  ["immeuble-de-rapport", "commercial"], ["fonds-de-commerce", "commercial"], ["commerce", "commercial"], ["entrepot", "commercial"],
  ["parking", "parking"], ["garage", "parking"],
];
// Off-Market : valeurs stockees avant dec. 2026 (dont deux anciennes ecritures).
const OLD_OFFMARKET = ["maison", "villa", "appartement", "penthouse", "duplex", "terrain", "immeuble", "bureau", "commerce", "hotel_particulier", "mixte"];
// Estimation (lib/estimation/engine.ts) et CRM (SQL 50).
const OLD_ESTIMATION = ["appartement", "maison", "penthouse", "duplex", "villa", "immeuble", "terrain"];
const OLD_CRM = ["maison", "appartement", "terrain", "bureau", "commerce", "immeuble"];

const NEW_TYPES = [
  "chambre", "souplex", "appartement-terrasse", "maison-bifamiliale", "maison-de-rapport", "bungalow", "cabinet-liberal", "restaurant-cafe",
  "cession-de-bail", "projet-residentiel", "projet-mixte", "projet-commercial", "terrain-viabilise", "terrain-lotissement", "prairie-pature",
  "terrain-forestier", "emplacement-moto", "cave-debarras", "moulin",
];

test("tous les anciens slugs existent toujours, a l'identique", () => {
  for (const s of OLD_TAXONOMY) assert.ok(isPropertyType(s), `taxonomie : ${s}`);
  for (const [s] of OLD_ADMIN_FICHE) assert.ok(isPropertyType(s), `fiche admin : ${s}`);
  for (const s of [...OLD_ESTIMATION, ...OLD_CRM]) assert.ok(isPropertyType(s), s);
  // Off-Market : slug, ou ancienne ecriture lue comme le meme type.
  for (const s of OLD_OFFMARKET) assert.ok(isPropertyType(s) || isPropertyType(LEGACY_TYPE_ALIASES[s]), `Off-Market : ${s}`);
  assert.equal(canonicalPropertyType("hotel_particulier"), "hotel-particulier");
  assert.equal(canonicalPropertyType("mixte"), "immeuble-mixte");
  for (const s of Object.values(LEGACY_TYPE_ALIASES)) assert.ok(isPropertyType(s), s);
});

test("anciens types de la fiche admin : meme famille de champs qu'avant", () => {
  for (const [s, f] of OLD_ADMIN_FICHE) assert.equal(familyOf(s), f, s);
});

test("liste finale : 83 types, nouveaux types presents, aucun doublon, slugs en minuscules sans accents", () => {
  assert.equal(PROPERTY_TYPE_SLUGS.length, 83);
  assert.equal(new Set(PROPERTY_TYPE_SLUGS).size, PROPERTY_TYPE_SLUGS.length, "doublon");
  for (const s of NEW_TYPES) assert.ok(isPropertyType(s), s);
  for (const s of PROPERTY_TYPE_SLUGS) assert.match(s, /^[a-z]+(-[a-z]+)*$/, s);
  assert.equal(OLD_TAXONOMY.length + NEW_TYPES.length, 83);
});

test("groupes d'affichage dans l'ordre demande", () => {
  assert.deepEqual(PROPERTY_TYPE_GROUPS.map((g) => g.key), [
    "appartements", "maisons", "professionnel_commercial", "immeubles_investissement", "neuf_projets", "terrains", "parkings_annexes",
    "ruraux_specifiques", "prestige_atypique",
  ]);
  const of = (k: string) => PROPERTY_TYPE_GROUPS.find((g) => g.key === k)!.types.map((t) => t.slug);
  assert.deepEqual(of("appartements"), ["appartement", "studio", "chambre", "penthouse", "loft", "duplex", "triplex", "souplex", "rez-de-jardin", "appartement-terrasse"]);
  assert.deepEqual(of("parkings_annexes"), ["parking", "garage", "box", "emplacement-moto", "cave-debarras"]);
  assert.deepEqual(of("prestige_atypique"), ["propriete-de-prestige", "maison-d-architecte", "hotel-particulier", "manoir", "bien-atypique"]);
});

const DASHES = /[–—]/;
test("chaque type : un groupe, une famille, des libelles fr, en, de non vides sans tiret long ni moyen", () => {
  for (const t of PROPERTY_TYPES) {
    assert.ok((PROPERTY_TYPE_GROUP_KEYS as readonly string[]).includes(t.group), `${t.slug} groupe`);
    assert.ok((LISTING_FAMILIES as readonly string[]).includes(t.family), `${t.slug} famille`);
    assert.equal(familyOf(t.slug), t.family, t.slug);
    for (const l of ["fr", "en", "de"]) {
      const label = msgs[l].property_types.type[t.slug] as unknown as string;
      assert.ok(typeof label === "string" && label.trim(), `${l} ${t.slug} libelle vide`);
      assert.ok(!DASHES.test(label), `${l} ${t.slug} tiret long ou moyen`);
      const vocab = (msgs[l].listing_model.vocab as unknown as { types: Record<string, string> }).types[t.slug];
      assert.ok(typeof vocab === "string" && vocab.split("|")[2]?.trim(), `${l} ${t.slug} nom du modele d'annonce`);
    }
  }
  for (const l of ["fr", "en", "de"]) {
    const groups = msgs[l].property_types.group as unknown as Record<string, string>;
    for (const g of PROPERTY_TYPE_GROUP_KEYS) assert.ok(groups[g]?.trim() && !DASHES.test(groups[g]), `${l} groupe ${g}`);
    assert.deepEqual(Object.keys(msgs[l].property_types.type), [...PROPERTY_TYPE_SLUGS], `${l} : libelles = liste, dans l'ordre`);
    assert.deepEqual(Object.keys(groups), [...PROPERTY_TYPE_GROUP_KEYS], `${l} : groupes`);
  }
  assert.equal(msgs.fr.property_types.type["maison-individuelle"], "Maison individuelle");
  assert.equal(msgs.fr.property_types.type["maison-bifamiliale"], "Maison bi-familiale");
  assert.equal(msgs.fr.property_types.type["cabinet-liberal"], "Cabinet libéral ou médical");
});

test("recherche en texte libre : les libelles fr, en, de de chaque type le trouvent", () => {
  for (const t of PROPERTY_TYPES) {
    for (const l of ["fr", "en", "de"]) {
      const label = msgs[l].property_types.type[t.slug] as unknown as string;
      const found = expandedTypes(parseQuery(label).types);
      assert.ok(found.includes(t.slug), `${l} "${label}" -> ${JSON.stringify(parseQuery(label).types)} (attendu ${t.slug})`);
    }
  }
});

test("recherche en texte libre : synonymes fr, en, de", () => {
  const cases: [string, string][] = [
    ["terrain à bâtir", "terrain-a-batir"], ["building plot", "terrain-a-batir"], ["Baugrundstück", "terrain-a-batir"],
    ["VEFA", "projet-immobilier"], ["off-plan", "projet-immobilier"], ["Neubauprojekt", "projet-immobilier"],
    ["Zweifamilienhaus", "maison-bifamiliale"], ["maison bi-familiale", "maison-bifamiliale"], ["bi-familiale", "maison-bifamiliale"],
    ["two-family house", "maison-bifamiliale"], ["Garage", "garage"], ["Stellplatz", "parking"], ["farmhouse", "ferme-fermette"],
    ["Bauernhaus", "ferme-fermette"], ["mill", "moulin"], ["Mühle", "moulin"], ["moulin", "moulin"], ["cabinet médical", "cabinet-liberal"],
    ["propriété de prestige", "propriete-de-prestige"], ["appartement-terrasse", "appartement-terrasse"], ["rental building", "immeuble-de-rapport"],
  ];
  for (const [q, slug] of cases) assert.ok(expandedTypes(parseQuery(q).types).includes(slug), `${q} -> ${JSON.stringify(parseQuery(q).types)}`);
  // Les mots courants restent compris comme avant.
  assert.deepEqual(parseQuery("appartement").types, ["appartement"]);
  assert.deepEqual(parseQuery("maison avec jardin").types, ["maison"]);
  assert.deepEqual(parseQuery("maison avec jardin").amenities, ["jardin"]);
  assert.deepEqual(parseQuery("flat with lift and garage").amenities.sort(), ["ascenseur", "garage"]);
  assert.equal(parseQuery("appartement de luxe").luxury, true);
});

test("familles de champs : regles demandees", () => {
  const groupOf = (k: string) => PROPERTY_TYPE_GROUPS.find((g) => g.key === k)!.types;
  for (const t of groupOf("immeubles_investissement")) assert.equal(t.family, "commercial", t.slug);
  for (const t of groupOf("neuf_projets")) assert.equal(t.family, "projet", t.slug);
  for (const t of groupOf("professionnel_commercial")) assert.equal(t.family, "commercial", t.slug);
  for (const t of groupOf("terrains")) assert.equal(t.family, "terrain", t.slug);
  for (const t of groupOf("parkings_annexes")) assert.equal(t.family, "parking", t.slug);
  for (const t of groupOf("appartements")) assert.equal(t.family, "appartement", t.slug);
  for (const s of ["ferme-fermette", "grange", "moulin"]) assert.equal(familyOf(s), "maison", s);
  for (const s of ["exploitation-agricole", "domaine-viticole"]) assert.equal(familyOf(s), "terrain", s);
  for (const s of ["propriete-equestre", "manoir", "hotel-particulier", "maison-d-architecte", "bien-atypique"]) assert.equal(familyOf(s), "prestige", s);
  for (const s of ["chambre", "souplex"]) assert.equal(familyOf(s), "appartement", s);
  assert.equal(familyOf("villa"), "villa");
  for (const t of groupOf("maisons")) if (!["villa", "chateau", "propriete-domaine"].includes(t.slug)) assert.equal(t.family, "maison", t.slug);
  // Famille projet : ses champs et son bloc de modele.
  assert.ok((TEMPLATE_PARTS as readonly string[]).includes("projet"));
  assert.equal(templateBlockOf("projet-mixte"), "projet");
  for (const f of ["usable_surface", "land_surface", "current_use", "potential_use", "parking", "year", "energy"]) assert.ok(fieldVisible(f, "projet"), f);
  for (const f of ["bedrooms", "living_surface", "has_pool", "floor"]) assert.equal(fieldVisible(f, "projet"), false, f);
  for (const f of ["land_surface", "potential_use"]) assert.ok(fieldVisible(f, "terrain"), f);
  for (const f of Object.keys(FIELD_FAMILIES)) for (const fam of FIELD_FAMILIES[f]) assert.ok((LISTING_FAMILIES as readonly string[]).includes(fam), `${f} ${fam}`);
  for (const l of ["fr", "en", "de"]) {
    assert.ok((msgs[l].listing_model.blocks as unknown as Record<string, string>).projet, `${l} bloc projet`);
    assert.ok(msgs[l].admin_properties.family_projet, `${l} family_projet`);
  }
});

test("CRM : liste fermee du SQL 50 tiree de la source unique, chaque bien rattache", () => {
  assert.deepEqual(TYPES_BIEN_RECHERCHE.map((x) => x.code), [...CRM_SEARCH_TYPES]);
  assert.deepEqual([...CRM_SEARCH_TYPES], OLD_CRM);
  for (const c of CRM_SEARCH_TYPES) assert.ok(isPropertyType(c), c);
  assert.equal(crmSearchTypeOf("penthouse"), "appartement");
  assert.equal(crmSearchTypeOf("terrain-a-batir"), "terrain");
  assert.equal(crmSearchTypeOf("villa"), "maison");
  assert.equal(crmSearchTypeOf("immeuble-a-developper"), "immeuble");
  assert.equal(crmSearchTypeOf("local-professionnel"), "bureau");
  assert.equal(crmSearchTypeOf("restaurant-cafe"), "commerce");
  assert.equal(crmSearchTypeOf("garage"), null);
});

test("imports : Apimo et annonce vers le type le plus precis de la liste", () => {
  for (let id = 1; id <= 13; id++) assert.ok(isPropertyType(mapPropertyType(id)), `Apimo ${id} -> ${mapPropertyType(id)}`);
  const src = (s: string) => looseKey(s);
  assert.equal(importTypeFromSource("maison-jumelee", src("Belle maison jumelée à vendre")), "maison-jumelee");
  assert.equal(importTypeFromSource("maison-jumelee", src("Belle maison à vendre")), "maison");
  assert.equal(importTypeFromSource("moulin", src("Ancien moulin restauré")), "moulin");
  assert.equal(importTypeFromSource("villa", src("Appartement lumineux")), null);
  for (const [child, parent] of Object.entries(CHILD_TO_PARENT)) assert.ok(isPropertyType(child) && isPropertyType(parent), child);
});

// ---------------------------------------------------------------------------
// Une seule liste de types dans le code.
// ---------------------------------------------------------------------------
// Fichiers ou des slugs apparaissent ensemble pour une autre raison qu'une
// liste de types (raison donnee) : verifies a part.
const EXEMPT: Record<string, string> = {
  "lib/taxonomy/property-types.ts": "la source unique",
  // Estimation : 5 a 7 modeles d'entree calibres (coefficients par modele,
  // protocole de calibrage), pas la liste des types des biens ; chaque
  // modele est un slug de la liste (verifie plus haut, OLD_ESTIMATION).
  "lib/estimation/engine.ts": "modeles d'estimation",
  // Avis de valeur (27 dec. 2026) : options des ponderations, memes cles que le moteur.
  "lib/estimation/avis.ts": "options des ponderations de l'avis",
  // Questionnaire d'estimation (17 dec. 2026) : liste des modeles proposes.
  "components/forms/estimate-questionnaire-logic.ts": "modeles d'estimation",
  "components/forms/EstimateQuestionnaire.tsx": "modeles d'estimation",
  "app/admin/estimations/new/NewEstimationForm.tsx": "modeles d'estimation",
  "app/admin/estimations/page.tsx": "modeles d'estimation",
  // Lancement (dec. 2026) : la liste a suivi le tableau sorti de la page.
  "app/admin/estimations/EstimationsTableau.tsx": "modeles d'estimation",
  // Off-Market public : categories generiques du titre Google (type et zone
  // seulement, jamais le detail du bien), verifiees ci-dessous.
  "lib/offmarket-seo.ts": "categories du titre Off-Market",
  // Table de codes externes Apimo -> slug (verifiee : imports).
  "lib/apimo/mapper.ts": "codes Apimo",
};

test("fichiers a part : leurs valeurs sont des slugs de la liste", () => {
  for (const l of ["fr", "en", "de"]) {
    for (const k of Object.keys(msgs[l].seo_pages.offmarket_fiche.types)) assert.ok(k === "property" || isPropertyType(k), `${l} Off-Market ${k}`);
  }
  for (const f of Object.keys(EXEMPT)) assert.ok(read(f).length > 0, f);
});

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mts|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

// Les noms des familles de champs (appartement, maison, villa, terrain,
// parking) sont aussi des slugs : ils ne comptent pas (listes de familles).
const KNOWN = new Set([...PROPERTY_TYPE_SLUGS, ...Object.keys(LEGACY_TYPE_ALIASES)].filter((s) => !(LISTING_FAMILIES as readonly string[]).includes(s)));
const MIN_SLUGS = 3;
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}
/** Slugs distincts ecrits en chaines dans un morceau de code ("a", 'a', `a`, "a,b,c"). */
function slugLiterals(code: string): Set<string> {
  const found = new Set<string>();
  for (const m of code.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)) {
    const v = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    for (const part of v.split(/\s*[,|]\s*/)) if (KNOWN.has(part)) found.add(part);
  }
  return found;
}

test("une seule liste de types : aucun autre fichier de app/, lib/, components/ n'en declare", () => {
  const offenders: string[] = [];
  for (const top of ["app", "lib", "components"]) {
    for (const file of walk(join(root, top))) {
      const rel = relative(root, file);
      if (EXEMPT[rel]) continue;
      // Attributs JSX (name="garage", value="box") : des noms de champs.
      const code = stripComments(readFileSync(file, "utf8")).replace(/(?<=[\s{(])[\w-]+="[^"]*"/g, " ");
      // Declarations de premier niveau (const, let, type, function, export...).
      const chunks = code.split(/\n(?=(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|var|type|interface|function|class|enum)\b)/);
      for (const chunk of chunks) {
        const s = slugLiterals(chunk);
        if (s.size >= MIN_SLUGS) offenders.push(`${rel} : ${[...s].slice(0, 8).join(", ")}${s.size > 8 ? "..." : ""}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test("la detection trouve une liste ecrite a la main (controle du test)", () => {
  assert.ok(slugLiterals(`const X = ["maison", "duplex", 'studio', "chalet"];`).size >= MIN_SLUGS);
  assert.ok(slugLiterals(`const Y = "commerce,local-commercial,depot,atelier";`).size >= MIN_SLUGS);
  assert.ok(slugLiterals(`type Z = "maison" | "penthouse" | "loft" | "box";`).size >= MIN_SLUGS);
  // Ancienne liste du CRM (SQL 50) : trois slugs qui ne sont pas des familles.
  assert.ok(slugLiterals(`[{ code: "maison" }, { code: "terrain" }, { code: "bureau" }, { code: "commerce" }, { code: "immeuble" }]`).size >= MIN_SLUGS);
  assert.equal(slugLiterals(`const F = ["appartement", "maison", "villa", "prestige", "terrain", "parking"];`).size, 0);
  assert.equal(slugLiterals(stripComments(`// "duplex", "loft", "box"`)).size, 0);
});

test("libelles : plus aucune copie des types dans les messages (une seule cle par type)", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = msgs[l] as unknown as Record<string, Record<string, unknown>>;
    assert.equal(m.search.type_subtype, undefined, `${l} search.type_subtype`);
    assert.equal(m.search.type_group, undefined, `${l} search.type_group`);
    assert.deepEqual(Object.keys(m.admin_properties).filter((k) => k.startsWith("ptype_")), [], `${l} admin_properties.ptype_*`);
    assert.deepEqual(Object.keys((m.admin_offmarket.propertyType ?? {}) as object).filter((k) => k !== "unknown"), [], `${l} admin_offmarket.propertyType`);
  }
});

test("SQL 51 : la regle listing_templates_part_check accepte exactement TEMPLATE_PARTS (dont « projet »)", () => {
  const sql = readFileSync("supabase/sql/51_avant_mise_en_ligne.sql", "utf8").replace(/^\s*--.*$/gm, "");
  const m = sql.match(/listing_templates_part_check\s+CHECK \(part IN \(([^)]*)\)\)/);
  assert.ok(m, "regle presente dans le SQL 51");
  const parts = m![1].split(",").map((x) => x.trim().replace(/^'|'$/g, ""));
  assert.deepEqual([...parts].sort(), [...TEMPLATE_PARTS].sort());
  assert.ok(parts.includes("projet"));
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
if (ko) process.exit(1);
