// Etape 1D (dec. 2026) : trois champs de la fiche bien deplaces. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1d-fiche.mts
//
// Preuve « meme requete d'enregistrement qu'en etape1c-20261209 » : le code
// qui construit l'objet envoye (fonction save() du formulaire), l'etat du
// formulaire, le modele d'annonce et la liste des champs relies a l'etat sont compares, octet pour octet, a ceux de la branche
// etape1c-20261209 (lus dans git, en local). Les trois champs deplaces
// gardent exactement le meme code de saisie (meme cle ecrite, meme valeur).
// listing_data est envoye en entier, quel que soit l'endroit ou le champ est
// affiche : la requete est donc identique, champ pour champ.
import { as } from "./test-helpers/fake-next";
import { ANNONCE_VIDE, LIGNE, ouvrirFiche } from "./test-helpers/fiche-bien";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formulaireSansIA67, saveSansSerie4 } from "./test-helpers/serie4-save";

const root = join(import.meta.dirname, "..");
const BASE = "etape1c-20261209";
const read = (p: string) => readFileSync(join(root, p), "utf8");
const before = (p: string) => execFileSync("git", ["show", `${BASE}:${p}`], { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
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

const FORM = "components/admin/PropertyEditForm.tsx";
const EDITOR = "components/admin/ListingModelEditor.tsx";
const form = read(FORM);
const formBefore = before(FORM);
const editor = read(EDITOR);
const editorBefore = before(EDITOR);
const msgs = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(read(`messages/${l}.json`))]));

/** Fonction save() : construit l'objet envoye a updateProperty. */
const saveOf = (src: string) => {
  const a = src.indexOf("  function save(src: FormState, srcListing: ListingData) {");
  const b = src.indexOf("\n  return (\n", a);
  assert.ok(a > 0 && b > a, "save() introuvable");
  return src.slice(a, b);
};
/** Tout le code avant le rendu (etat, calculs, enregistrement). */
const logicOf = (src: string) => src.slice(0, src.indexOf("\n  return (\n", src.indexOf("  function save(src: FormState, srcListing: ListingData) {")));
const setters = (src: string) => [...new Set([...src.matchAll(/\bset\("([a-z_]+)"/g)].map((m) => m[1]))].sort().join(",");
/** Ecritures du modele d'annonce : setFact("x", ...), facts: { ...facts, x: ... }, written ... x: ... */
const listingWrites = (src: string) =>
  [...src.matchAll(/setFact\("([a-z_]+)"|facts: \{ \.\.\.(?:d|data)\.facts, ([a-z_]+): ([^}]*)\}|\[(?:lang|l)\]: \{ \.\.\.data\.written\[(?:lang|l)\], ([a-z_]+): /g)]
    .map((m) => m[1] ?? (m[2] ? `${m[2]}=${m[3].trim()}` : `written.${m[4]}`))
    .sort();

test("enregistrement : save() identique a etape1c-20261209, octet pour octet", () => {
  // Serie 4 (26/12) : test depasse par une decision de Julien (confirmation
  // du changement de type de mandat). Avant : saveOf(form) === saveOf(formBefore).
  // Maintenant : on retire EXACTEMENT le changement de la serie 4 (texte
  // fixe, present une seule fois, scripts/test-helpers/serie4-save.ts), et
  // le reste doit etre identique, octet pour octet.
  assert.equal(saveSansSerie4(saveOf(form)), saveOf(formBefore));
});
test("enregistrement : tout le code avant le rendu identique (etat, calculs, envoi)", () => {
  // Dec. 2026 : la liste des types vient de la source unique
  // (PropertyTypeOptions) ; seules ces lignes d'import ont change. Le reste,
  // imports compris, doit etre identique.
  // Lancement (10 dec. 2026) : import de TexteEntier ajoute (mots composes
  // entiers dans l'admin, scripts/test-confort-visuel.mts) ; seul le rendu
  // s'en sert.
  const TYPE_IMPORTS = /^ {2}LISTING_FAMILIES,\n {2}LISTING_TYPES,\n|^import \{ PropertyTypeOptions \} from "@\/components\/admin\/PropertyTypeOptions";\n|^import \{ TexteEntier \} from "@\/components\/ui\/NomPropre";\n/gm;
  // Serie 4 (26/12) : test depasse (meme raison que save() ci-dessus).
  // Avant : logicOf(form) comparee telle quelle. Maintenant : le changement
  // EXACT de la serie 4 est retire d'abord, le reste reste compare octet pour octet.
  // Audit IA67 (28 dec. 2026) : meme methode, texte exact de la fonction ajoutee.
  // Audit I17 (28 dec. 2026) : la liste NUMERIC_KEYS, qui ne servait que de type,
  // est devenue le type NumericKey. Remise sous son ancienne ecriture, les memes
  // champs dans le meme ordre : un champ ajoute ou retire se voit toujours.
  const TYPE = /\/\*\* Champs du formulaire saisis en texte et enregistres en nombre\. \*\/\ntype NumericKey = Extract<\n {2}keyof FormState,\n((?: {2}\| "[a-z_]+"\n)+)>;\n/;
  const LISTE = "key: (typeof NUMERIC_KEYS)[number])";
  assert.equal(form.split("key: NumericKey)").length, 2, "NumericKey sert une fois");
  const sansI17 = (src: string) =>
    src
      .replace(TYPE, (_, l: string) => `const NUMERIC_KEYS = [\n${l.replace(/ {2}\| ("[a-z_]+")\n/g, "  $1,\n")}] as const satisfies readonly (keyof FormState)[];\n`)
      .replace("key: NumericKey)", LISTE);
  // Audit I2 N2 (28 dec. 2026) : la limite META_MAX ajoutee a un import, pour
  // l'alerte affichee dans le rendu. Meme methode : texte exact, une seule fois.
  const IMPORT_SEO = "import { META_MAX, ownTextWords, propertyPath, seoMetaDescription, seoTitle, type ListingSeoVocab } from ";
  assert.equal(form.split(IMPORT_SEO).length, 2, "I2 N2 : import de META_MAX");
  const sansN2 = (src: string) => src.replace(IMPORT_SEO, IMPORT_SEO.replace("META_MAX, ", ""));
  // Biens 2027 (2 janv. 2027) : identifiant pose sur l'etiquette d'un champ,
  // pour y arriver depuis le suivi du bien. Affichage seul, texte exact, une fois.
  const ETIQUETTE = "<label id={mark || field ? `champ-${mark ?? field}` : undefined} className={`block scroll-mt-24 ${full";
  assert.equal(form.split(ETIQUETTE).length, 2, "biens 2027 : identifiant du champ");
  const sansAncre = (src: string) => src.replace(ETIQUETTE, "<label className={`block ${full");
  assert.equal(sansAncre(sansN2(sansI17(saveSansSerie4(logicOf(formulaireSansIA67(form)))))).replace(TYPE_IMPORTS, ""), logicOf(formBefore).replace(TYPE_IMPORTS, ""));
});
test("modele d'annonce et choix de la page de ville inchanges", () => {
  for (const p of ["lib/listing/listing-data.ts", "components/admin/CityPageSelect.tsx"]) assert.equal(read(p), before(p), p);
});
// 28 dec. 2026 : l'action serveur a ete corrigee depuis ; la comparer en
// entier echouait sans rien dire de ce qui est enregistre. Les trois champs
// deplaces sont remplis dans la vraie fiche d'une location, enregistres pour
// de vrai sur une fausse base, et relus dans la ligne du bien.
{
  let erreur: unknown = null;
  try {
    as("admin");
    const p = msgs.fr.admin_properties;
    const l = msgs.fr.admin_listing;
    const f = await ouvrirFiche({ transaction: "rent" });
    f.choisir(p.f_city_page, "none");
    f.choisir(l.f_location_formula, "custom");
    f.choisir(String(l.f_location_custom).replace("{lang}", "FR"), "au calme, pres du parc");
    f.choisir(l.f_available_from, "2027-03-01");
    await f.enregistrer();
    const attendu = structuredClone(ANNONCE_VIDE) as unknown as { facts: Record<string, unknown>; written: { fr: Record<string, unknown> } };
    Object.assign(attendu.facts, { city_page: "none", location_formula: "custom", available_from: "2027-03-01", available_now: false });
    attendu.written.fr = { ...attendu.written.fr, location_custom: "au calme, pres du parc" };
    const ligne = f.ligne();
    assert.deepEqual(ligne.listing_data, attendu);
    for (const k of Object.keys(LIGNE)) if (k !== "listing_data" && k !== "transaction") assert.deepEqual(ligne[k], LIGNE[k], `${k} change sans raison`);
  } catch (e) {
    erreur = e ?? new Error("erreur inconnue");
  }
  test("page de ville, formule de situation et date de disponibilite : enregistrees dans l'annonce, rien d'autre ne change", () => {
    if (erreur) throw erreur;
  });
}
test("memes champs relies a l'etat du formulaire", () => {
  assert.equal(setters(formulaireSansIA67(form)), setters(formBefore));
});
test("memes ecritures du modele d'annonce (cle et valeur), seulement deplacees", () => {
  // La date passe par DateField (13 dec. 2026), qui donne la valeur et non l'evenement :
  // seule cette ecriture change de texte. Sa valeur enregistree est verifiee plus haut.
  const DATE_AVANT = "available_from=e.target.value || null, available_now: false";
  const DATE = "available_from=v || null, available_now: false";
  assert.deepEqual([...listingWrites(form), ...listingWrites(editor)].sort(), [...listingWrites(formBefore), ...listingWrites(editorBefore)].map((k) => (k === DATE_AVANT ? DATE : k)).sort());
  for (const k of ["city_page=v || null", DATE, "location_formula", "written.location_custom"]) {
    assert.ok([...listingWrites(form), ...listingWrites(editor)].includes(k), k);
  }
});

const sec = (key: string, next: string) => form.slice(form.indexOf(`t("${key}")`), form.indexOf(`t("${next}")`));
test("partie 1 : ville, puis page de ville, puis formule de situation, puis prix", () => {
  const s = sec("part_essential", "part_status");
  const idx = ['t("field_city")', 't("f_city_page")', 'part="situation"', 't("field_price")'].map((k) => s.indexOf(k));
  assert.ok(idx.every((i) => i > 0) && idx.every((i, k) => k === 0 || i > idx[k - 1]), String(idx));
  // Rien entre la ville et la page de ville, ni entre la page de ville et la formule.
  // Seule ouverture entre la ville et la page de ville : le champ page de ville lui-meme.
  assert.equal((s.slice(idx[0], idx[1]).match(/<Field |<ListingModelEditor|<CheckboxField/g) ?? []).length, 1, "champ intercale avant la page de ville");
  // Seule ouverture entre la page de ville et la formule : la formule elle-meme.
  assert.equal((s.slice(idx[1], idx[2]).match(/<Field |<ListingModelEditor|<CheckboxField/g) ?? []).length, 1, "champ intercale avant la formule");
});
test("partie 2 : disponibilite juste sous le statut, avant le bandeau", () => {
  const s = sec("part_status", "part_figures");
  const idx = ['t("field_status")', 'part="availability"', "<BannerFields"].map((k) => s.indexOf(k));
  assert.ok(idx.every((i) => i > 0) && idx[0] < idx[1] && idx[1] < idx[2], String(idx));
  const between = s.slice(s.indexOf("</Field>", idx[0]), idx[1]);
  assert.ok(!/<Field |<BannerFields/.test(between), "rien entre le statut et la disponibilite");
});
test("les trois champs n'apparaissent qu'une fois, plus en partie 3 ni en partie 6", () => {
  assert.equal((form.match(/t\("f_city_page"\)/g) ?? []).length, 1);
  assert.equal((editor.match(/t\("f_location_formula"\)/g) ?? []).length, 1);
  assert.equal((editor.match(/t\("f_available_from"\)/g) ?? []).length, 1);
  const adv = form.slice(form.indexOf('t("part_advanced")'));
  assert.ok(!adv.includes("f_city_page") && !adv.includes('part="situation"') && !adv.includes('part="availability"'));
  const advEditor = editor.slice(editor.indexOf('data-listing-editor="advanced"'));
  assert.ok(!advEditor.includes("location_formula") && !advEditor.includes("available_from"));
  const figEditor = editor.slice(editor.indexOf('data-listing-editor="figures"'), editor.indexOf('if (part === "availability")'));
  assert.ok(!figEditor.includes("available_from"));
});
test("memes conditions d'affichage qu'avant : modele d'annonce present ; disponibilite pour une location seulement", () => {
  assert.match(form, /\{listing\.available \? \(\s*<Field label=\{t\("f_city_page"\)\} full>/);
  assert.match(form, /\{listing\.available && \(\s*<ListingModelEditor\s*part="situation"/);
  assert.match(form, /\{listing\.available && \(\s*<ListingModelEditor\s*part="availability"/);
  assert.match(editor, /if \(part === "availability"\) \{\s*if \(!rent\) return null;/);
  for (const p of ['part="situation"', 'part="availability"']) {
    const i = form.indexOf(p);
    assert.match(form.slice(i, i + 400), /rent=\{listing\.transaction === "rent"\}/, p);
  }
});
test("textes d'aide des parties 1, 2 et 6 mis a jour, trois langues, sans tiret long ni moyen", () => {
  const want: Record<string, [RegExp, RegExp, RegExp]> = {
    fr: [/page de ville, formule de situation/, /date de disponibilité d'une location/, /^(?!.*(page de ville|formule de situation)).*$/],
    en: [/city page, location wording/, /availability date of a rental/, /^(?!.*(city page|location wording)).*$/],
    de: [/Stadtseite, Lageformulierung/, /Verfügbarkeitsdatum einer Vermietung/, /^(?!.*(Stadtseite|Lageformulierung)).*$/],
  };
  for (const l of ["fr", "en", "de"]) {
    const m = msgs[l].admin_properties;
    assert.match(m.hint_part_essential, want[l][0], `${l} partie 1`);
    assert.match(m.hint_part_status, want[l][1], `${l} partie 2`);
    assert.match(m.hint_part_advanced, want[l][2], `${l} partie 6`);
    for (const k of ["hint_part_essential", "hint_part_status", "hint_part_advanced"]) assert.ok(!/[–—]/.test(m[k]), `${l} ${k}`);
  }
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
