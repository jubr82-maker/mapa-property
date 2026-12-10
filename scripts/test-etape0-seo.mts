// Etape 0, phase 8 (dec. 2026) : SEO et GEO. Sans reseau.
// Lancement : node --import tsx scripts/test-etape0-seo.mts
// Mesure complete des titres : TSX_TSCONFIG_PATH=scripts/seo/stubs/tsconfig.measure.json node --import tsx scripts/seo/measure-meta.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const msg = (l: string) => JSON.parse(read(`messages/${l}.json`));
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
const { personJulien, blogPosting, JULIEN_PERSON_ID, isJulienAuthor } = await import("../lib/seo");

await test("une seule canonique : metadonnees toujours dans <head> (pas de flux dans <body>)", () => {
  assert.ok(/htmlLimitedBots: \/\.\*\//.test(read("next.config.ts")));
  const b = read("app/[locale]/biens/page.tsx");
  assert.equal((b.match(/alternates:/g) ?? []).length, 2, "une canonique par cas (transaction seule, ou liste)");
});
await test("Qui sommes-nous : H1 « Notre agence immobiliere au Luxembourg » (FR, EN, DE)", () => {
  const h = ["fr", "en", "de"].map((l) => `${msg(l).about_page.h1_agency_line1} ${msg(l).about_page.h1_agency_line2}`);
  assert.deepEqual(h, ["Notre agence immobilière au Luxembourg", "Our real estate agency in Luxembourg", "Unsere Immobilienagentur in Luxemburg"]);
  assert.ok(/<h1 className="mt-4 t-h1">\s*<span className="block">\{t\("h1_agency_line1"\)\}/.test(read("app/[locale]/qui-sommes-nous/page.tsx")));
});
await test("agence et Luxembourg-Ville : au moins 800 mots par langue, premiere phrase qui-quoi-ou, sans tiret", () => {
  for (const l of ["fr", "en", "de"]) {
    for (const page of ["agency", "city_luxembourg_ville"]) {
      const sections = msg(l).seo_long[page] as { h2: string; p: string[] }[];
      const text = sections.flatMap((s) => [s.h2, ...s.p]).join(" ");
      assert.ok(text.split(/\s+/).length >= 800, `${l} ${page}`);
      const first = sections[0].p[0].split(/(?<=\.)\s/)[0];
      assert.ok(/MAPA Property/.test(first) && /Luxemb(o?u)rg/.test(first), `${l} ${page} : ${first}`);
      assert.ok(!/[–—]/.test(text) && !/\.com\b/.test(text));
    }
  }
  assert.ok(read("app/[locale]/agence-immobiliere-luxembourg/page.tsx").includes('<LongContent locale={locale} page="agency" />'));
  assert.ok(read("app/[locale]/villes/[ville]/page.tsx").includes('city.slug === "luxembourg-ville" ? <LongContent'));
  assert.ok(read("docs/textes-a-valider-etape0.md").includes("Sources"));
});
await test("page auteur : une adresse par langue, Person reliee a l'agence, LinkedIn et Instagram", () => {
  const p = personJulien("en");
  assert.equal(p.url, `${p.url.split("/en/")[0]}/en/auteur/julien-brebion`);
  assert.ok(String((p.worksFor as { "@id": string })["@id"]).endsWith("#organization"));
  assert.deepEqual(p.sameAs, ["https://www.linkedin.com/in/julien-brebion-re", "https://www.instagram.com/julien_brebion"]);
  for (const l of ["fr", "en", "de"]) assert.ok(/avril[ \u00a0]2018|April[ \u00a0]2018/.test(msg(l).author_page.p2), l);
  assert.ok(read("lib/sitemaps.ts").includes('"/auteur/julien-brebion"'));
  const ld = blogPosting({ title: "t", description: "d", url: "https://mapaproperty.lu/fr/blog/x", author: "Julien Brebion" });
  assert.equal((ld.author as { "@id": string })["@id"], JULIEN_PERSON_ID);
  assert.ok(isJulienAuthor("Julien") && !isJulienAuthor("Autre Auteur"));
});
await test("le blog et les pages cles pointent vers la page auteur", () => {
  for (const f of ["app/[locale]/blog/page.tsx", "app/[locale]/agence-immobiliere-luxembourg/page.tsx", "app/[locale]/qui-sommes-nous/page.tsx"]) assert.ok(read(f).includes('href="/auteur/julien-brebion"'), f);
  assert.ok(read("app/[locale]/blog/[slug]/page.tsx").includes("authorHref={isJulienAuthor(post.author)"));
});
await test("titres corriges (30 a 60 caracteres)", () => {
  const de = msg("de"), en = msg("en"), fr = msg("fr");
  for (const t of [fr.property_list.meta_title, de.faq.meta_title, en.mandate_simple.meta_title, de.mandate_exclusif.meta_title]) assert.ok(t.length + ", MAPA Property".length <= 60 && t.length + 16 >= 30, t);
  for (const t of [en.seo_pages.legal_notice.title, de.seo_pages.searches.title, en.seo_pages.yield.title]) assert.ok(t.length >= 30 && t.length <= 60, t);
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
