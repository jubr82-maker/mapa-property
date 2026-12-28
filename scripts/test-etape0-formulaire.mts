// Etape 0, phase 7 (dec. 2026) : tri du formulaire d'annonce (decisions de
// Julien). Sans reseau.
// Lancement : node --import tsx scripts/test-etape0-formulaire.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let pass = 0;
let fail = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const { mainSurfaceFieldOf, mainSurfaceValue } = await import("../lib/listing/main-surface");
const { generateListing } = await import("../lib/listing/generate");
const { emptyListingData } = await import("../lib/listing/listing-data");
const form = read("components/admin/PropertyEditForm.tsx");
const editor = read("components/admin/ListingModelEditor.tsx");
const fr = JSON.parse(read("messages/fr.json"));

await test("six parties dans l'ordre (etape 1C : statut, bandeau et etiquette en 2), options avancees repliees, un seul bouton Enregistrer", () => {
  const order = ["part_essential", "part_status", "part_figures", "part_texts", "part_media", "part_advanced"].map((k) => form.indexOf(`t("${k}")`));
  assert.ok(order.every((i) => i > 0) && order.every((i, k) => k === 0 || i > order[k - 1]), String(order));
  assert.ok(/<details data-admin-section data-advanced className/.test(form) && !/<details open data-admin-section data-advanced/.test(form));
  assert.equal((form.match(/type="submit"/g) ?? []).length, 1);
});
await test("accroche retiree du formulaire (valeurs gardees en base)", () => {
  assert.ok(!/t\("f_short_fr"\)|value=\{form\.short_description_fr\}/.test(form));
  assert.ok(/short_description_fr: form\.short_description_fr/.test(form), "valeur existante renvoyee telle quelle");
});
await test("un seul champ « Charges locatives »", () => {
  assert.equal(fr.admin_listing.f_charges_single, "Charges locatives (€ par mois)");
  assert.ok(!/numFact\("rent_charges"/.test(editor) && !/numFact\("monthly_charges"/.test(editor));
});
await test("statut Brouillon ou Publie ; ancien Vendu = Publie avec bandeau Vendu ; Retire = Brouillon", async () => {
  assert.ok(/const STATUS_OPTIONS = \["draft", "published"\] as const;/.test(form));
  assert.ok(/const PROPERTY_STATUSES = \["draft", "published"\] as const;/.test(read("app/admin/properties/actions.ts")));
  const { toFormState } = await import("../components/admin/property-form-state");
  const init = { property_type: "appartement", status: "sold", status_banner: null, has_laundry: false, has_dressing: false, has_pool: false, price_on_demand: false, surface: 80, living_surface: null } as never;
  const s = toFormState(init);
  assert.equal(s.status, "published");
  assert.equal(s.status_banner, "sold");
  assert.equal(toFormState({ ...(init as object), status: "withdrawn" } as never).status, "draft");
  assert.equal(s.living_surface, "80", "surface de reference reprise dans la surface habitable");
});
await test("classe d'isolation affichee sur la fiche ; GES retire du formulaire", () => {
  const page = read("app/[locale]/biens/[slug]/page.tsx");
  assert.ok(page.includes('{ label: t("insulation"), value: property.thermal ?? "" }'));
  for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(read(`messages/${l}.json`)).property.insulation);
  assert.ok(!/value=\{form\.ges\}/.test(form) && /field="thermal"/.test(form));
});
await test("etiquette « Exclusivite » retiree de la liste", () => {
  const opts = form.slice(form.indexOf("const BADGE_OPTIONS"), form.indexOf("] as const;", form.indexOf("const BADGE_OPTIONS")));
  assert.ok(!opts.includes("Exclusivit"));
});
await test("une seule surface principale par type (habitable, utile, terrain)", () => {
  assert.equal(mainSurfaceFieldOf("appartement"), "living_surface");
  assert.equal(mainSurfaceFieldOf("villa"), "living_surface");
  assert.equal(mainSurfaceFieldOf("bureau"), "usable_surface");
  assert.equal(mainSurfaceFieldOf("local-commercial"), "usable_surface");
  assert.equal(mainSurfaceFieldOf("terrain"), "land_surface");
  assert.equal(mainSurfaceValue({ property_type: "bureau", usable_surface: 210, surface: 300 }), 210);
  assert.equal(mainSurfaceValue({ property_type: "appartement", living_surface: null, surface: 95 }), 95);
  assert.ok(!/value=\{form\.surface\}/.test(form) && !/value=\{form\.kitchen_surface\}/.test(form) && !/value=\{form\.area_total\}/.test(form));
});
await test("stationnement : un seul bloc (interieurs, exterieurs, total), garage fusionne", () => {
  assert.ok(/data-parking-block/.test(editor) && !/numFact\("garage_spaces"/.test(editor));
  // L'annonce est vraiment ecrite : l'ancien nombre de garages compte comme
  // emplacements interieurs, une seule fois, et le nouveau champ l'emporte.
  const colonnes = { property_type: "maison-individuelle", transaction: "sale", mandate_type: null, city: "Testville", year_built: null, surface: null, living_surface: 150, usable_surface: null, land_surface: null, terrace_surface: null, balcony_surface: null, garden_surface: null, bedrooms: 3, parking: null, has_pool: false, floor: null, price: 1, price_on_demand: false, current_use: null };
  const annonce = (facts: Record<string, number>) => {
    const data = emptyListingData();
    Object.assign(data.facts, facts);
    return generateListing(colonnes, data, "fr", fr.listing_model as never, fr.listing_model.vocab).text.replace(/[\u00a0\u202f]/g, " ");
  };
  const places = (texte: string) => texte.split("\n").filter((l) => /garage|emplacement|stationnement/i.test(l));
  assert.deepEqual(places(annonce({})), []);
  const ancien = places(annonce({ garage_spaces: 2 }));
  assert.equal(ancien.length, 1, ancien.join(" | "));
  assert.match(ancien[0], /double emplacement int[ée]rieur/i);
  assert.deepEqual(places(annonce({ parking_indoor: 2 })), ancien, "ancien garage = emplacements interieurs");
  assert.deepEqual(places(annonce({ parking_indoor: 2, garage_spaces: 5 })), ancien, "jamais compte deux fois");
  assert.ok(/parkingTotal = listing\.available && \(indoor != null \|\| outdoor != null\)/.test(form));
});
await test("listes fermees : type groupe par famille, etage, statut", () => {
  // Dec. 2026 : la liste groupee vient de la source unique des types
  // (PropertyTypeOptions, une optgroup par groupe d'affichage), et non plus
  // d'une boucle sur les familles de champs recopiee dans le formulaire.
  assert.ok(/data-type-select[\s\S]{0,300}<PropertyTypeOptions \/>/.test(form));
  assert.ok(/<optgroup key=\{g\.key\} label=\{t\(`group\.\$\{g\.key\}`\)\}>/.test(read("components/admin/PropertyTypeOptions.tsx")));
  assert.ok(/data-floor-select/.test(form) && /const FLOOR_OPTIONS/.test(form));
  assert.ok(!/t\("f_family"\)/.test(form), "Famille fusionnee dans Type");
});
await test("champs retires (lus nulle part) absents du formulaire", () => {
  for (const f of ["douches", "wc", "bureaux", "locaux_stockage", "has_laundry", "has_dressing", "price_min", "price_max", "potential_use", "kitchen_surface", "area_total", "ges"]) {
    assert.ok(!new RegExp(`(value|checked)=\\{form\\.${f}\\}`).test(form), f);
  }
});
await test("creation : reference interne, etat du bien, titres EN et DE et statut grise retires", () => {
  const c = read("components/admin/PropertyCreateForm.tsx");
  assert.ok(!/name="internal_ref"|name="property_state"|name="title_en"|name="title_de"|status_draft_short/.test(c));
});
await test("textes sans tiret long ni moyen", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`));
    assert.ok(!/[–—]/.test(JSON.stringify([m.admin_properties, m.admin_listing, m.property])), l);
  }
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
