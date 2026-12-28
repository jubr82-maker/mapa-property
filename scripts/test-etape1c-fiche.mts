// Etape 1C (dec. 2026) : fiche bien rangee. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1c-fiche.mts
//
// Preuve « meme contenu envoye avant et apres » : la fonction save() du
// formulaire (qui construit l'objet envoye a updateProperty) est comparee a
// l'empreinte de sa version d'avant le chantier (branche etape1b-20261207,
// commit 2789184), octet pour octet. Puis la fiche est ouverte et enregistree
// pour de vrai sur une fausse base : ce qui est ecrit est compare, colonne
// par colonne, avec et sans modification, bandeau et etiquette compris.
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ANNONCE_VIDE, LIGNE, ouvrirFiche } from "./test-helpers/fiche-bien";
import { formulaireSansIA67, saveSansSerie4 } from "./test-helpers/serie4-save";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
let pass = 0;
let fail = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const testAsync = async (name: string, fn: () => Promise<void>) => {
  let erreur: unknown = null;
  try {
    await fn();
  } catch (e) {
    erreur = e ?? new Error("erreur inconnue");
  }
  test(name, () => {
    if (erreur) throw erreur;
  });
};
/** Colonnes ecrites a chaque enregistrement (statut, bandeau, type, mandat, classes, pays et ville : seulement s'ils changent). */
const COLONNES_ECRITES = ["amenities", "area_total", "badge", "badge_position", "badge_size", "balcony_surface", "bathrooms", "bedrooms", "bureaux", "current_use", "description_de", "description_en", "description_fr", "douches", "floor", "garden_surface", "ges", "has_dressing", "has_laundry", "has_pool", "kitchen_surface", "land_surface", "listing_data", "living_surface", "locaux_stockage", "parking", "potential_use", "price", "price_max", "price_min", "price_on_demand", "short_description_de", "short_description_en", "short_description_fr", "surface", "terrace_surface", "title_de", "title_en", "title_fr", "usable_surface", "wc", "year", "year_built"];
const BASE: Record<string, unknown> = Object.fromEntries(COLONNES_ECRITES.map((k) => [k, k === "listing_data" ? ANNONCE_VIDE : LIGNE[k]]));

const form = read("components/admin/PropertyEditForm.tsx");
const banner = read("components/admin/BannerFields.tsx");
const msgs = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(read(`messages/${l}.json`))]));

// Empreintes d'avant le chantier (etape1b-20261207, 2789184).
const SAVE_BEFORE = "a05a0b9f4d255b122b1edf71f07289f020843fae33af1189cb9a39fe4130d2be";
const SETTERS_BEFORE =
  "badge,badge_position,badge_size,bathrooms,bedrooms,description_de,description_en,description_fr,energy,floor,has_pool,mandate_type,parking,price,price_on_demand,property_type,status,thermal,title_de,title_en,title_fr,year";

test("enregistrement : construction de la requete identique (save() octet pour octet)", () => {
  const a = form.indexOf("  function save(src: FormState, srcListing: ListingData) {");
  const b = form.indexOf("\n  return (\n", a);
  assert.ok(a > 0 && b > a);
  // Serie 4 (26/12) : test depasse par une decision de Julien (confirmation
  // du changement de type de mandat). Avant : sha(save()) === SAVE_BEFORE.
  // Maintenant : on retire EXACTEMENT le changement de la serie 4 (texte
  // fixe, present une seule fois, scripts/test-helpers/serie4-save.ts), et
  // le reste doit toujours donner SAVE_BEFORE, octet pour octet.
  assert.equal(sha(saveSansSerie4(form.slice(a, b))), SAVE_BEFORE);
});
// 28 dec. 2026 : l'empreinte de deux fichiers entiers echouait a la moindre
// correction et ne disait rien de ce qui est enregistre. La fiche est ouverte
// et enregistree pour de vrai, puis chaque colonne ecrite est comparee.
as("admin");
await testAsync("fiche enregistree sans rien changer : chaque colonne garde sa valeur, rien d'autre n'est ecrit", async () => {
  const f = await ouvrirFiche();
  const e = await f.enregistrer();
  assert.deepEqual(e, BASE);
  assert.deepEqual(Object.keys(e).sort(), COLONNES_ECRITES, "colonnes ecrites");
  assert.equal(f.ligne().is_published, true, "toujours en ligne");
});
await testAsync("chaque champ modifie est ecrit dans sa colonne, et dans elle seule", async () => {
  const m = msgs.fr.admin_properties as Record<string, string>;
  const cas: [string, string, Record<string, unknown>][] = [
    [m.field_price, "990000", { price: 990000 }],
    [m.f_title_en, "Another house", { title_en: "Another house" }],
    [m.f_mandate, m.mandate_exclusive, { mandate_type: "exclusive" }],
    [m.f_banner, "sold", { status_banner: "sold", banner_position: "straight", banner_color: "sapin" }],
    [m.f_badge, "", { badge: null, badge_size: null, badge_position: null }],
    [m.field_status, m.status_draft, { status: "draft", is_published: false }],
  ];
  for (const [libelle, valeur, attendu] of cas) {
    const f = await ouvrirFiche();
    f.choisir(libelle, valeur);
    assert.deepEqual(await f.enregistrer(), { ...BASE, ...attendu }, libelle);
  }
});
test("memes champs relies a l'etat, bandeau compris", () => {
  // Audit IA67 (28 dec. 2026) : la fonction ajoutee, texte exact, est retiree d'abord.
  const setters = [...new Set([...formulaireSansIA67(form).matchAll(/\bset\("([a-z_]+)"/g)].map((m) => m[1]))].sort().join(",");
  assert.equal(setters, SETTERS_BEFORE);
  assert.equal((form.match(/onChange=\{\(k, v\) => set\(k, v\)\}/g) ?? []).length, 1, "bandeau, position et couleur : un seul composant");
  for (const k of ["status_banner", "banner_position", "banner_color"]) assert.ok(banner.includes(`onChange("${k}"`), k);
});

test("ordre des sections : 1 essentiel, 2 statut/bandeau/etiquette, 3 chiffres, 4 textes, 5 medias, 6 avance", () => {
  const order = ["part_essential", "part_status", "part_figures", "part_texts", "part_media", "part_advanced"].map((k) => form.indexOf(`t("${k}")`));
  assert.ok(order.every((i) => i > 0) && order.every((i, k) => k === 0 || i > order[k - 1]), String(order));
  assert.ok(!form.includes('t("part_highlight")'), "section Mise en avant fusionnee");
  for (const l of ["fr", "en", "de"]) {
    const m = msgs[l].admin_properties;
    ["part_essential", "part_status", "part_figures", "part_texts", "part_media", "part_advanced"].forEach((k, i) => assert.ok(m[k].startsWith(`${i + 1}. `), `${l} ${k}`));
    assert.equal(m.part_highlight, undefined);
  }
});

const sec = (key: string, next: string) => form.slice(form.indexOf(`t("${key}")`), form.indexOf(`t("${next}")`));
test("section 1 : type, mandat, pays, ville, prix, affichage ; sans statut ni bandeau", () => {
  const s = sec("part_essential", "part_status");
  const order = ['t("f_listing_type")', 't("f_mandate")', 't("field_country")', 't("field_city")', 't("field_price")', 't("field_display")'].map((k) => s.indexOf(k));
  assert.ok(order.every((i) => i > 0) && order.every((i, k) => k === 0 || i > order[k - 1]), String(order));
  assert.ok(!s.includes("field_status") && !s.includes("BannerFields") && !s.includes("f_badge"));
  for (const l of ["fr", "en", "de"]) assert.ok(!/statut|status|bandeau|banner/i.test(msgs[l].admin_properties.hint_part_essential), l);
});
test("section 2 : statut, bandeau, position, couleur, etiquette, taille, position, puis un seul apercu", () => {
  const s = sec("part_status", "part_figures");
  const idx = ['t("field_status")', "<BannerFields", 't("f_badge")', 't("f_badge_size")', 't("f_badge_position")', "<PropertyCardPreview"].map((k) => s.indexOf(k));
  assert.ok(idx.every((i) => i > 0) && idx.every((i, k) => k === 0 || i > idx[k - 1]), String(idx));
  assert.ok(s.includes('t("hint_status_two")'), "texte d'aide du statut garde");
  const bf = ['t("f_banner")', 't("f_banner_position")', 't("f_banner_color")'].map((k) => banner.indexOf(k));
  assert.ok(bf.every((i) => i > 0) && bf[0] < bf[1] && bf[1] < bf[2]);
  assert.equal((form.match(/<PropertyCardPreview/g) ?? []).length, 1, "un seul apercu");
  assert.equal((form.match(/<BannerFields/g) ?? []).length, 1);
  assert.equal((banner.match(/data-banner-preview/g) ?? []).length, 1);
});
test("regles gardees : champs grises, bandeau indisponible, mandat exclusif, pas d'etiquette avec un bandeau", () => {
  assert.ok(/disabled=\{!available \|\| none\}/.test(banner), "position et couleur grisees sans bandeau");
  assert.ok(banner.includes('t("banner_unavailable")'));
  assert.equal((form.match(/disabled=\{form\.badge\.length === 0\}/g) ?? []).length, 2, "taille et position grisees sans etiquette");
  assert.ok(/effectiveBadge\(/.test(banner) && /mandateType=\{mandateAvailable \? form\.mandate_type : ""\}/.test(form));
  assert.ok(/const badgeStyle = shown \? null :/.test(banner), "jamais d'etiquette avec un bandeau");
});
test("section 6 : plus aucun champ de bandeau ni d'etiquette", () => {
  const s = form.slice(form.indexOf('t("part_advanced")'));
  assert.ok(!/f_badge|BannerFields|banner_position|badge_size/.test(s));
  // Etape 1D : la page de ville est passee en partie 1 (decision de Julien).
  for (const k of ["data-seo-preview", 'part="advanced"', "regenerateAll"]) assert.ok(s.includes(k), k);
});
test("textes de la fiche : trois langues, sans tiret long ni moyen", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = msgs[l].admin_properties;
    for (const k of ["part_status", "hint_part_status", "hint_badge_exclusive", "hint_part_essential", "hint_part_advanced", "hint_mandate"]) {
      assert.ok(typeof m[k] === "string" && m[k].length > 0, `${l} ${k}`);
      assert.ok(!/[–—]/.test(m[k]), `${l} ${k}`);
    }
    assert.ok(!/Mise en avant|highlighting|Hervorhebung/.test(m.hint_mandate), `${l} hint_mandate cite encore l'ancienne section`);
  }
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
