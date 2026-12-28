// Audit du 28 dec. 2026, lot 7 : fiches de biens, plan du site et textes en
// francais sur les pages anglaises et allemandes (I4 a I7, I46, I48 a I50,
// I113, F42, F45, J31 a J33, J39, J73, J84, I43).
// Fausse base en memoire, aucun reseau, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-fiches.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Textes = { [cle: string]: string | Textes };
const msgs = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<(typeof LANGUES)[number], Record<string, Textes>>;
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
const traduit = (espace: string, cle: string) => {
  const v = LANGUES.map((l) => cle.split(".").reduce<unknown>((o, k) => (o as Textes | undefined)?.[k], msgs[l][espace]));
  assert.ok(v.every((x) => typeof x === "string" && x.length > 1), `${espace}.${cle} absent`);
  assert.equal(new Set(v).size, 3, `${espace}.${cle} : meme texte dans deux langues`);
};

const BIEN = "11111111-1111-4111-8111-111111111111";
const CONFIDENTIEL = "22222222-2222-4222-8222-222222222222";
installFakeSupabase({
  properties: [{ id: BIEN, slug: "maison-essai-12345678", is_published: true, transaction: "sale", property_type: "maison", city: "Mamer", country: "LU", title_fr: "Maison essai" }],
  properties_offmarket_public: [{ id: CONFIDENTIEL, title: "Bien essai" }],
  blog_posts: [{ id: "a", slug: "essai", is_published: true, published_at: "2026-01-01" }],
  property_searches: [{ id: "s", reference: "R-2026-900", status: "published", communes: ["Mamer"], published_at: "2026-01-01" }],
});
const panne = installerPanneLecture();
const data = (await import("../lib/data")) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
const { sitemapEntries } = await import("../lib/sitemaps");
const muet = async <T,>(fn: () => Promise<T>) => {
  const avant = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = avant;
  }
};

await test("I46 : bien trouve, bien absent (introuvable), base en panne (erreur, jamais introuvable)", async () => {
  assert.ok(data.fetchPropertyByIdOrSlugStrict && data.fetchOffmarketByIdStrict, "lectures strictes absentes");
  assert.equal(((await data.fetchPropertyByIdOrSlugStrict("maison-essai-12345678")) as { id: string }).id, BIEN);
  assert.equal(await data.fetchPropertyByIdOrSlugStrict("inconnu"), null);
  assert.equal(((await data.fetchOffmarketByIdStrict(CONFIDENTIEL, "fr")) as { id: string }).id, CONFIDENTIEL);
  assert.equal(await data.fetchOffmarketByIdStrict("33333333-3333-4333-8333-333333333333", "fr"), null);
  panne.tables = new Set(["properties", "properties_offmarket_public"]);
  await muet(async () => {
    await assert.rejects(data.fetchPropertyByIdOrSlugStrict("maison-essai-12345678"));
    await assert.rejects(data.fetchOffmarketByIdStrict(CONFIDENTIEL, "fr"));
    assert.equal(await data.fetchPropertyByIdOrSlug("maison-essai-12345678"), null, "les autres appelants ne changent pas");
  });
  panne.tables = new Set();
});
await test("I46 : les deux pages de fiche utilisent la lecture stricte", () => {
  const b = lire("app/[locale]/biens/[slug]/page.tsx");
  assert.ok(!/fetchPropertyByIdOrSlug\(|fetchOffmarketById\(/.test(b));
  assert.ok(!/fetchOffmarketById\(/.test(lire("app/[locale]/off-market/[id]/page.tsx")));
});
await test("I113 : base en panne, aucun fichier du plan du site n'est remplace par un fichier vide", async () => {
  for (const t of ["biens", "off-market", "journal", "recherches"] as const) assert.ok((await sitemapEntries(t)).length >= 3, t);
  panne.tables = new Set(["properties", "properties_offmarket_public", "blog_posts", "property_searches"]);
  for (const t of ["biens", "off-market", "journal", "recherches"] as const) await muet(() => assert.rejects(sitemapEntries(t), () => true, t));
  panne.tables = new Set();
});
await test("I4, F45, J31 : le loyer « / mois » est traduit", () => {
  const s = lire("app/[locale]/biens/[slug]/page.tsx");
  assert.ok(!/\/ mois/.test(s));
  assert.match(s, /card_per_month/);
});
await test("I5 : message rempli d'avance dans la langue de la page", () => {
  assert.ok(!/defaultMessage=\{`Bonjour/.test(lire("app/[locale]/biens/[slug]/page.tsx")));
  traduit("property", "form_default_message");
  for (const l of LANGUES) assert.match(String(msgs[l].property.form_default_message), /\{title\}/, l);
});
await test("I6 : les huit types de transaction ont un nom dans chaque langue", async () => {
  const { TRANSACTION_TYPES } = await import("../lib/taxonomy/property-types");
  for (const t of TRANSACTION_TYPES) {
    traduit("property", `tx_detail.${t.slug}`);
    assert.equal(((msgs.fr.property.tx_detail as Textes)[t.slug]), t.label);
  }
  assert.match(lire("app/[locale]/biens/[slug]/page.tsx"), /tx_detail\./);
});
await test("I7 : carrousel de l'accueil, points et chambres traduits", () => {
  const s = lire("components/home/FeaturedCarousel.tsx");
  assert.ok(!/`Bien \$|\\u00a0ch`|\u00a0ch`/.test(s));
  traduit("featured", "go_to");
});
await test("I48, F42 : ARCOVA, lien de retour traduit", () => {
  assert.ok(!/Retour à Off-Market/.test(lire("app/[locale]/off-market/arcova/page.tsx")));
  traduit("arcova", "back");
});
await test("I49, J73 : pays et villes de l'etranger dans la langue de la page", async () => {
  const m = (await import("../lib/markets")) as unknown as { regionsInternationales?: (l: string) => { region: string; cities: string[] }[]; internationalRegions: readonly { region: string; cities: readonly string[] }[] };
  assert.ok(m.regionsInternationales, "regionsInternationales absent");
  const texte = (l: string) => JSON.stringify(m.regionsInternationales!(l));
  assert.deepEqual(m.regionsInternationales("fr"), m.internationalRegions.map((r) => ({ region: r.region, cities: [...r.cities] })));
  for (const x of ["Belgium", "Geneva", "Lisbon", "Dubai", "Mauritius", "Majorca"]) assert.ok(texte("en").includes(x), x);
  for (const x of ["Belgien", "Genf", "Lissabon", "Mailand", "Mauritius", "Mallorca"]) assert.ok(texte("de").includes(x), x);
  for (const l of ["en", "de"]) assert.ok(!/Belgique|Suisse|Allemagne|Italie\b|Espagne|Émirats|Amériques|Océan|Bruxelles|Genève|Barcelone|Majorque|Lisbonne|Dubaï|Île/.test(texte(l)), l);
  assert.match(lire("app/[locale]/services/marches-actifs/page.tsx"), /regionsInternationales\(locale\)/);
});
await test("I50, J32, J84 : favoris, langue et liste vide, aucun texte ecrit en dur", () => {
  assert.ok(!/"(Retirer des|Ajouter aux) favoris"/.test(lire("components/property/FavoriteHeart.tsx")));
  assert.ok(!/aria-label="Language"/.test(lire("components/layout/LanguageSwitcher.tsx")));
  assert.ok(!/Aucun bien ne correspond/.test(lire("components/property/PropertyGrid.tsx")));
  for (const c of ["favorite_add", "favorite_remove", "change_language"]) traduit("nav", c);
  traduit("property_list", "grid_empty");
});
await test("J39 : changer de langue garde la recherche, le menu ferme n'est pas atteignable au clavier", () => {
  const s = lire("components/layout/LanguageSwitcher.tsx");
  assert.match(s, /window\.location\.search/);
  assert.match(s, /inert=\{!open\}/);
});
await test("I43, J33 : RCS, TVA et AE seulement dans les mentions legales", () => {
  const NUMEROS = /B\s?241\s?974|31\s?988\s?923|10108681/;
  assert.match(lire("lib/legal/mentions.ts"), NUMEROS);
  assert.ok(!NUMEROS.test(lire("app/[locale]/mentions-acquisition/page.tsx")), "page mentions-acquisition");
  for (const l of LANGUES) assert.ok(!NUMEROS.test(lire(`messages/${l}.json`)), `messages ${l}`);
  assert.match(lire("app/[locale]/mentions-acquisition/page.tsx"), /href="\/legal\/mentions-legales"/);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
