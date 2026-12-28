// Etape 1B, phase 4 : unicite des pages villes, prix de l'Observatoire,
// « Notre expérience ici ». Sans reseau.
// Lancement : node --import tsx scripts/test-etape1b-villes.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { cities, getCityBySlug } from "../lib/cities";
import { cityExperienceIn, CITY_ALT_MAX, CITY_TEXT_MAX } from "../lib/city-experience";
import { cityPageText } from "../lib/city-page-text";
import { leastUniqueFirst, measureUniqueness, neutralWords } from "../lib/city-uniqueness";
import { LUXEMBOURG_COMMUNES_PRICES } from "../lib/data/luxembourg-prices";
import { observatoirePrices } from "../lib/observatoire-city";

const read = (f: string) => readFileSync(join(import.meta.dirname, "..", f), "utf8");
let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const page = (slug: string, name: string, ...lines: string[]) => ({ slug, names: [name], lines });

test("deux pages qui ne different que par le nom et un prix : aucune unicite", () => {
  const u = measureUniqueness([
    page("a", "Strassen", "Strassen est une commune calme où les prix vont de 7 500 à 12 500 euros"),
    page("b", "Esch-sur-Alzette", "Esch-sur-Alzette est une commune calme où les prix vont de 9.000 à 11.000 euros"),
  ]);
  assert.deepEqual(u.map((x) => [x.score, x.resemblance, x.closest]), [[0, 100, "b"], [0, 100, "a"]]);
});
test("deux pages sans phrase commune : unicite de 100", () => {
  const u = measureUniqueness([page("a", "A1", "une vallée verte au bord de la rivière"), page("b", "B1", "quartier des affaires autour de la grande place")]);
  assert.deepEqual(u.map((x) => [x.score, x.resemblance, x.closest]), [[100, 0, null], [100, 0, null]]);
});
test("ajouter un texte propre fait monter le score, jamais celui d'une autre page ne baisse", () => {
  const base = [page("a", "A", "une commune calme proche de la capitale"), page("b", "B", "une commune calme proche de la capitale")];
  const before = measureUniqueness(base);
  const after = measureUniqueness([{ ...base[0], lines: [...base[0].lines, "ici les acheteurs demandent souvent un jardin exposé au sud"] }, base[1]]);
  assert.ok(after[0].score > before[0].score);
  assert.equal(after[1].score, before[1].score);
});
test("le nom n'est remplace que s'il est entier", () => {
  assert.deepEqual(neutralWords("Esch-sur-Alzette et Eschette", ["Esch-sur-Alzette"]), ["#ville", "et", "eschette"]);
});
test("tri : les moins uniques d'abord, puis les plus courtes", () => {
  assert.deepEqual(leastUniqueFirst([{ slug: "c", score: 90, words: 10 }, { slug: "b", score: 60, words: 200 }, { slug: "a", score: 60, words: 100 }]).map((x) => x.slug), ["a", "b", "c"]);
});
test("le texte mesure contient le texte, les points cles et les lignes ajoutees", () => {
  const c = getCityBySlug("cents")!;
  const t = cityPageText(c, "fr", ["Une phrase de Julien. Une autre."]);
  assert.ok(t.lines.includes("Une phrase de Julien.") && t.lines.includes("Une autre.") && t.lines.includes(c.highlights[0]));
});

test("prix : valeurs officielles seulement, jamais une valeur estimee", () => {
  const dud = LUXEMBOURG_COMMUNES_PRICES.find((c) => c.commune === "Dudelange")!;
  const got = observatoirePrices(getCityBySlug("dudelange")!);
  const official = [dud.real_existing_avg_m2, dud.real_vefa_avg_m2, dud.announced_appart_avg_m2, dud.announced_maison_avg_m2].filter((n): n is number => typeof n === "number").map(Math.round);
  assert.deepEqual(got.map((p) => p.avg), official);
  assert.ok(!read("lib/observatoire-city.ts").includes("estimated_"));
});
test("prix : Luxembourg-Ville lit la commune, un quartier lit son quartier, aucun prix sans donnee", () => {
  assert.ok(observatoirePrices(getCityBySlug("luxembourg-ville")!).some((p) => p.kind === "existing"));
  assert.deepEqual(observatoirePrices(getCityBySlug("cents")!).map((p) => [p.kind, p.avg]), [["asking_flat", 8892], ["asking_house", 8182]]);
  assert.deepEqual(observatoirePrices(getCityBySlug("grund")!), []);
  for (const c of cities.filter((x) => x.country !== "LU")) assert.deepEqual(observatoirePrices(c), [], c.slug);
});

const photo = { id: "1", url: "https://example.org/a.webp", width: 10, height: 5, alt_fr: "La place", alt_en: null, alt_de: null };
test("experience : affichee dans sa langue seulement, jamais de repli", () => {
  const stored = { text: { text_fr: "Premier.\n\nDeuxième.", text_en: "  ", text_de: null }, photos: [photo] };
  assert.deepEqual(cityExperienceIn(stored, "fr").paragraphs, ["Premier.", "Deuxième."]);
  assert.deepEqual(cityExperienceIn(stored, "en").paragraphs, []);
  assert.deepEqual(cityExperienceIn(stored, "de").paragraphs, []);
  assert.equal(cityExperienceIn(stored, "fr").photos[0].alt, "La place");
  assert.equal(cityExperienceIn(stored, "en").photos[0].alt, null);
});
test("experience : rien en base, rien affiche ; adresse de photo non https refusee", () => {
  assert.deepEqual(cityExperienceIn({ text: null, photos: [{ ...photo, url: "javascript:alert(1)" }] }, "fr"), { paragraphs: [], photos: [] });
});

const pageSrc = read("app/[locale]/villes/[ville]/page.tsx");
test("page ville : biens disponibles et biens vendus separes, ventes confidentielles jamais lues", () => {
  assert.ok(pageSrc.includes("openProperties = cityProperties.filter((p) => !isClosed(p))"));
  for (const f of ["app/[locale]/villes/[ville]/page.tsx", "components/city/CityOwnSections.tsx", "lib/city-experience.ts"]) assert.ok(!read(f).includes("mapa_historical_sales"), f);
});
test("enregistrement : seules les pages de la commune sont rafraichies", () => {
  const a = read("app/admin/pages-villes/actions.ts");
  assert.ok(a.includes("revalidateTag(cityExperienceTag(slug)") && a.includes("revalidatePath(`/${l}/villes/${slug}`)"));
  assert.ok(!a.includes("[ville]") && !a.includes('"layout"'));
});
await test("aucune photo effacee : seulement retiree du site ; seul le fichier d'un envoi non enregistre est retire", async () => {
  const a = read("app/admin/pages-villes/actions.ts");
  assert.ok(!a.includes(".delete(") && (a.match(/\.remove\(/g) ?? []).length === 1);
  const ID = "11111111-1111-4111-8111-111111111111";
  const ancienne = "property-images/villes/cents/ancienne.webp";
  const db = installFakeSupabase({ city_photos: [{ id: ID, city_slug: "cents", path: "villes/cents/ancienne.webp", url: "https://example.org/a.webp", width: 10, height: 5, position: 1, hidden: false }], bo_audit_log: [] });
  db.storage[ancienne] = Buffer.from("ancienne");
  as("admin");
  const { setCityPhotoHidden, uploadCityPhoto } = await import("../app/admin/pages-villes/actions");
  const image = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#808080" } }).jpeg().toBuffer();
  const envoyer = () => {
    const f = new FormData();
    f.set("file", new File([new Uint8Array(image)], "a.jpg", { type: "image/jpeg" }));
    return uploadCityPhoto("cents", f);
  };
  // Enregistrement refuse par la base : le fichier envoye repart, l'ancienne photo reste.
  db.unique.city_photos = "city_slug";
  assert.equal((await envoyer()).ok, false);
  assert.ok(db.calls.includes("storage:POST") && db.calls.includes("storage:DELETE"), "envoye puis retire");
  assert.deepEqual([Object.keys(db.storage), db.tables.city_photos.length], [[ancienne], 1]);
  // Enregistrement reussi : rien n'est retire.
  delete db.unique.city_photos;
  db.calls.length = 0;
  assert.deepEqual(await envoyer(), { ok: true });
  assert.deepEqual([Object.keys(db.storage).length, db.tables.city_photos.length], [2, 2]);
  // Photo retiree du site : ligne et fichier restent.
  assert.deepEqual(await setCityPhotoHidden(ID, true), { ok: true });
  assert.deepEqual([db.tables.city_photos[0].hidden, Object.keys(db.storage).length, db.tables.city_photos.length], [true, 2, 2]);
  assert.ok(!db.calls.some((c) => c.endsWith(":DELETE")));
});
await test("limites de saisie identiques a l'ecran et au serveur", () => {
  assert.ok(read("components/admin/cities/CityExperienceForm.tsx").includes(`const MAX = ${CITY_TEXT_MAX};`));
  assert.ok(read("components/admin/cities/CityPhotos.tsx").includes(`maxLength={${CITY_ALT_MAX}}`));
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
