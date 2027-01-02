// Reprise du 28 dec. 2026 (controle neutre I1, N1) : une panne courte de la
// base ne laisse jamais une page vide en cache. Chaque page en cache leve une
// erreur (Next.js garde la version precedente, guide ISR « Handling uncaught
// exceptions ») ; une vraie liste vide, une table pas encore creee et un site
// construit sans cle de base s'affichent sans erreur.
// Vraies pages, fausse base en memoire, aucun reseau, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-reprise6-cache-panne.mts
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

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
const muet = async <T,>(fn: () => Promise<T>) => {
  const avant = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = avant;
  }
};

const BIEN = "11111111-1111-4111-8111-111111111111";
const CONFIDENTIEL = "22222222-2222-4222-8222-222222222222";
const db = installFakeSupabase({
  properties: [{ id: BIEN, slug: "12345678", is_published: true, is_featured: true, transaction: "sale", property_type: "maison", city: "Mamer", country: "LU", title_fr: "Maison essai", created_at: "2026-01-01T00:00:00Z", property_images: [] }],
  properties_offmarket_public: [{ id: CONFIDENTIEL, title: "Bien essai", is_coup_de_coeur: true, created_at: "2026-01-02T00:00:00Z" }],
  property_images: [],
  reviews: [],
  blog_posts: [{ id: "a", slug: "essai", is_published: true, published_at: "2026-01-01", commune: "Mamer", title_fr: "Article essai" }],
  property_searches: [{ id: "s", reference: "R-2026-900", status: "published", communes: ["Mamer"], transaction: "sale", property_type: "maison", published_at: "2026-01-01", title_fr: "Recherche essai" }],
  faqs: [{ id: "f", page_key: "faq-generale", published: true, question_fr: "Question ?", answer_fr: "Reponse.", position: 1 }],
  ordre_affichage: [],
});
const panne = installerPanneLecture();

type Page = (p: { params: Promise<Record<string, string>> }) => Promise<unknown>;
const page = async (chemin: string): Promise<Page> => (await import(chemin)).default as Page;
const { canonicalPropertyPaths } = await import("../lib/listing/property-paths");
const adresse = (canonicalPropertyPaths(db.tables.properties[0] as never) as Record<string, string>).fr.replace(/^\/biens\//, "");
const { FaqSection } = await import("../components/faq/FaqSection");
const { OpenSearches } = await import("../components/searches/OpenSearches");

/** Pages et blocs en cache, avec les tables dont chacun affiche le contenu. */
const PAGES: [string, () => Promise<unknown>, string[]][] = [
  ["accueil", async () => (await page("../app/[locale]/page"))({ params: Promise.resolve({ locale: "fr" }) }), ["properties", "properties_offmarket_public", "reviews", "blog_posts", "ordre_affichage"]],
  ["off-market", async () => (await page("../app/[locale]/off-market/page"))({ params: Promise.resolve({ locale: "fr" }) }), ["properties_offmarket_public", "ordre_affichage"]],
  ["ARCOVA", async () => (await page("../app/[locale]/off-market/arcova/page"))({ params: Promise.resolve({ locale: "fr" }) }), ["properties_offmarket_public"]],
  ["fiche off-market", async () => (await page("../app/[locale]/off-market/[id]/page"))({ params: Promise.resolve({ locale: "fr", id: CONFIDENTIEL }) }), ["properties_offmarket_public"]],
  ["fiche d'un bien", async () => (await page("../app/[locale]/biens/[slug]/page"))({ params: Promise.resolve({ locale: "fr", slug: adresse }) }), ["properties", "property_images", "property_searches", "interest_rates"]],
  ["Journal", async () => (await page("../app/[locale]/blog/page"))({ params: Promise.resolve({ locale: "fr" }) }), ["blog_posts"]],
  ["recherches", async () => (await page("../app/[locale]/recherches/page"))({ params: Promise.resolve({ locale: "fr" }) }), ["property_searches"]],
  ["fiche d'une recherche", async () => (await page("../app/[locale]/recherches/[reference]/page"))({ params: Promise.resolve({ locale: "fr", reference: "R-2026-900" }) }), ["property_searches"]],
  ["page de ville", async () => (await page("../app/[locale]/villes/[ville]/page"))({ params: Promise.resolve({ locale: "fr", ville: "mamer" }) }), ["properties", "blog_posts", "property_searches"]],
  ["bloc FAQ", async () => FaqSection({ pageKey: "faq-generale", locale: "fr" }), ["faqs"]],
  ["bloc des recherches ouvertes", async () => OpenSearches({ locale: "fr" }), ["property_searches"]],
];

for (const [nom, rendre, tables] of PAGES) {
  await test(`${nom} : base normale, la page se fait`, async () => assert.ok(await rendre()));
  for (const t of tables)
    await test(`${nom} : lecture de ${t} en panne, erreur et jamais une page vide`, async () => {
      panne.tables = new Set([t]);
      try {
        // Un « introuvable » serait garde en cache lui aussi : il ne compte pas comme une erreur.
        await muet(() => assert.rejects(rendre, (e) => !/NOT_FOUND|;404/i.test(`${(e as Error).message} ${(e as { digest?: string }).digest ?? ""}`), "page rendue sans son contenu"));
      } finally {
        panne.tables = new Set();
      }
    });
}

// Textes ecrits par Julien, affiches dans des pages gardees 30 jours : une panne
// ne les remplace jamais par du vide ou par le modele d'origine.
const { fetchStandardEnding } = await import("../lib/blog/standard-ending-data");
const { fetchCityExperience } = await import("../lib/city-experience");
const { publicListingTemplates } = await import("../lib/listing/public-templates");
const TEXTES: [string, string, () => Promise<unknown>][] = [
  ["fin des articles", "blog_standard_ending", () => fetchStandardEnding()],
  ["texte d'une ville", "city_experiences", () => fetchCityExperience("mamer", "fr")],
  ["photos d'une ville", "city_photos", () => fetchCityExperience("mamer", "fr")],
  ["fin des annonces", "listing_templates", () => publicListingTemplates("fr")],
];
for (const [nom, table, lire] of TEXTES)
  await test(`${nom} : panne, erreur ; table absente ou vide, la page se fait`, async () => {
    await lire();
    panne.tables = new Set([table]);
    try {
      await muet(() => assert.rejects(lire));
    } finally {
      panne.tables = new Set();
    }
    db.missing.add(table);
    try {
      await muet(lire);
    } finally {
      db.missing.clear();
    }
  });

await test("ces trois lectures ne servent qu'aux pages du site en cache", () => {
  const racine = join(import.meta.dirname, "..");
  const fichiers = execFileSync("git", ["ls-files", "-z", "app", "components", "lib"], { cwd: racine, encoding: "utf8" }).split("\0").filter((f) => /\.tsx?$/.test(f) && existsSync(join(racine, f)));
  assert.ok(fichiers.length > 500);
  const vus = fichiers.filter((f) => /\b(fetchStandardEnding|fetchCityExperience|publicListingTemplates)\(/.test(readFileSync(join(racine, f), "utf8"))).sort();
  assert.deepEqual(vus, ["app/[locale]/biens/[slug]/page.tsx", "app/[locale]/blog/[slug]/page.tsx", "app/[locale]/villes/[ville]/page.tsx", "lib/blog/standard-ending-data.ts", "lib/city-experience.ts", "lib/listing/public-templates.ts"]);
});

const data = await import("../lib/data");
await test("biens similaires et autres biens : panne, erreur", async () => {
  const cible = { id: BIEN, transaction: "sale", country: "LU", property_type: "maison", badge: null, price: 1, city: "Mamer" } as never;
  assert.deepEqual(await data.fetchSimilarFor(cible), []);
  panne.tables = new Set(["properties"]);
  try {
    await muet(async () => {
      await assert.rejects(data.fetchSimilarFor(cible));
      await assert.rejects(data.fetchOthersFor(cible));
    });
  } finally {
    panne.tables = new Set();
  }
});

await test("admin : l'enregistrement d'un bien et l'ecran des villes ne tombent pas quand la lecture publique echoue", async () => {
  const { revalidatePropertyChange } = await import("../lib/revalidate-property");
  const { loadCityPages } = await import("../lib/admin/city-pages");
  const { supabaseServer } = await import("../lib/supabase-server");
  const { session } = await import("./test-helpers/fake-next");
  const autre = { ...db.tables.properties[0], id: "33333333-3333-4333-8333-333333333333", slug: "87654321", price: 9_000_000 };
  db.tables.properties.push(autre);
  // Panne juste apres la lecture de la liste fraiche.
  panne.apresLecture = (t) => {
    if (t === "properties") panne.tables = new Set(["properties"]);
  };
  session.revalidated.length = 0;
  try {
    await muet(() => revalidatePropertyChange([{ ...db.tables.properties[0], city: "Lieu inconnu", country: "FR", transaction: "rent" } as never], { cards: true }));
    assert.ok(session.revalidated.includes(`tag:similar-of:${autre.id}`), "fiche voisine regeneree par prudence");
  } finally {
    panne.apresLecture = undefined;
    panne.tables = new Set();
    db.tables.properties.pop();
  }
  panne.tables = new Set(["property_searches"]);
  try {
    assert.equal((await muet(() => loadCityPages(supabaseServer() as never))).partial, true, "ecran incomplet annonce");
  } finally {
    panne.tables = new Set();
  }
});

await test("vraie liste vide : les pages se font, sans erreur", async () => {
  const avant = db.tables;
  db.tables = { properties: [], properties_offmarket_public: [], reviews: [], blog_posts: [], property_searches: [], faqs: [], ordre_affichage: [] };
  try {
    for (const nom of ["accueil", "off-market", "ARCOVA", "Journal", "recherches", "page de ville"]) assert.ok(await PAGES.find((p) => p[0] === nom)![1](), nom);
    assert.equal(await FaqSection({ pageKey: "faq-generale", locale: "fr" }), null);
  } finally {
    db.tables = avant;
  }
});

await test("table pas encore creee (SQL non lance) : liste vide, la page se fait", async () => {
  for (const t of ["faqs", "property_searches", "ordre_affichage"]) db.missing.add(t);
  try {
    await muet(async () => {
      for (const nom of ["accueil", "off-market", "recherches", "page de ville"]) assert.ok(await PAGES.find((p) => p[0] === nom)![1](), nom);
      assert.equal(await FaqSection({ pageKey: "faq-generale", locale: "fr" }), null);
    });
  } finally {
    db.missing.clear();
  }
});

await test("site construit sans cle de base : pages et plan du site se font, rien n'est lu", async () => {
  const { sitemapEntries, SITEMAP_TYPES } = await import("../lib/sitemaps");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  db.calls.length = 0;
  try {
    await muet(async () => {
      for (const nom of ["accueil", "off-market", "ARCOVA", "Journal", "recherches", "page de ville"]) assert.ok(await PAGES.find((p) => p[0] === nom)![1](), nom);
      assert.equal(await FaqSection({ pageKey: "faq-generale", locale: "fr" }), null);
      const { generateMetadata } = await import("../app/[locale]/villes/[ville]/page");
      await generateMetadata({ params: Promise.resolve({ locale: "fr", ville: "mamer" }) });
      for (const t of SITEMAP_TYPES) assert.ok(Array.isArray(await sitemapEntries(t)), t);
    });
    assert.deepEqual(db.calls, []);
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_URL = url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = cle;
  }
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
