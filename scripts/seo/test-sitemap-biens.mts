// Adresses des biens dans le sitemap (13 dec. 2026, rapport Google : « Page
// avec redirection » et « autre page canonique »). Sans reseau ni base
// reelle : biens inventes dans la fausse base en memoire.
//  - le cache ne garde que les lignes brutes ; l'adresse est calculee apres ;
//  - adresse du sitemap = canonical de la fiche, en fr, en et de ;
//  - aucune adresse du sitemap n'est une ancienne adresse redirigee.
// Lancement : node --import tsx scripts/seo/test-sitemap-biens.mts
import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "../test-helpers/fake-next";
import { installFakeSupabase } from "../test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..", "..");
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

// Cache persistant simule : comme le vrai, il garde le resultat serialise
// (JSON) par cle et le ressert tel quel, meme apres une « mise en ligne ».
const STORE = new Map<string, string>();
const require = createRequire(import.meta.url);
const nextCache = require(join(root, "scripts/test-helpers/stubs/next-cache.cjs")) as Record<string, unknown>;
nextCache.unstable_cache = (fn: () => Promise<unknown>, keys: string[]) => async () => {
  const k = keys.join("|");
  if (!STORE.has(k)) STORE.set(k, JSON.stringify(await fn()));
  return JSON.parse(STORE.get(k) as string);
};

const bien = (o: { id: string } & Record<string, unknown>) => ({
  is_published: true, transaction: "sale", country: "LU", title_fr: "Bien exemple", title_en: null, title_de: null,
  price: 500000, surface: 120, living_surface: 120, bathrooms: 1, energy: null, badge: null, badge_size: null,
  badge_position: null, updated_at: "2026-12-01T10:00:00Z", property_images: [], city_page: null, city_commune: null, ...o,
});
// Anciennes adresses : celles qu'un cache ecrit avant fa17ee0 garderait.
const BIENS = [
  bien({ id: "b1", slug: "maison-exemple-1a2b3c4d", property_type: "maison-jumelee", bedrooms: 3, city: "Steinfort" }),
  bien({ id: "b2", slug: "90000001", property_type: "terrain", bedrooms: null, city: "Hagen" }),
  bien({ id: "b3", slug: "appartement-exemple-5e6f7a8b", property_type: "appartement", bedrooms: 2, city: "Mamer", transaction: "rent" }),
  bien({ id: "b4", slug: "90000002", property_type: "maison-individuelle", bedrooms: 4, city: "Grass" }),
];
const ANCIENNES = {
  b1: "/biens/maison-3-chambres-steinfort-1a2b3c4d",
  b2: "/biens/terrain-constructible-hagen-90000001",
};

installFakeSupabase({ properties: BIENS.map((b) => ({ ...b })) });
const { canonicalPropertyPaths } = await import("../../lib/listing/property-paths-core");
const { propertySitemapEntries } = await import("../../lib/sitemaps");
const { resolveLegacyPath } = await import("../../lib/legacy-redirects");
const data = await import("../../lib/data");
const LOCALES = ["fr", "en", "de"] as const;

await test("cache d'avant la mise en ligne (ancienne cle, anciennes adresses) : jamais relu", async () => {
  STORE.set("properties-with-cover-v3", JSON.stringify(BIENS.map((b) => ({ ...b, paths: { fr: ANCIENNES.b1, en: ANCIENNES.b1, de: ANCIENNES.b1 } }))));
  const list = await data.fetchAllPropertiesWithCover();
  assert.equal(list.length, BIENS.length);
  for (const p of list) assert.ok(!Object.values(p.paths ?? {}).includes(ANCIENNES.b1), p.id);
  assert.ok(STORE.has("properties-with-cover-v4"), "nouvelle cle v4");
});
await test("le cache ne garde que des lignes brutes (aucune adresse, aucun texte calcule)", async () => {
  for (const [k, v] of STORE) {
    if (k === "properties-with-cover-v3") continue;
    for (const row of JSON.parse(v) as Record<string, unknown>[]) {
      assert.ok(!("paths" in row), `${k} garde une adresse`);
      assert.ok(!("alts" in row) && !("cover_url" in row), `${k} garde un champ calcule`);
    }
  }
});
await test("ligne en cache contenant une ancienne adresse : recalculee a chaque appel", async () => {
  const k = "properties-with-cover-v4";
  const rows = JSON.parse(STORE.get(k) as string) as Record<string, unknown>[];
  STORE.set(k, JSON.stringify(rows.map((r) => (r.id === "b1" ? { ...r, paths: { fr: ANCIENNES.b1, en: ANCIENNES.b1, de: ANCIENNES.b1 } } : r))));
  const b1 = (await data.fetchAllPropertiesWithCover()).find((p) => p.id === "b1");
  assert.deepEqual(b1?.paths, canonicalPropertyPaths(BIENS[0] as never));
  STORE.set(k, JSON.stringify(rows));
});
await test("adresse du sitemap = canonical de la fiche, en fr, en et de", async () => {
  const entries = propertySitemapEntries(await data.fetchAllPropertiesWithCover());
  assert.equal(entries.length, BIENS.length * 3);
  for (const b of BIENS) {
    const canon = canonicalPropertyPaths(b as never) as Record<(typeof LOCALES)[number], string>;
    for (const l of LOCALES) {
      const e = entries.find((x) => x.url.endsWith(`/${l}${canon[l]}`));
      assert.ok(e, `${b.id} ${l} absent`);
      assert.equal(e.languages?.fr, `https://mapaproperty.lu/fr${canon.fr}`);
      assert.equal(e.languages?.en, `https://mapaproperty.lu/en${canon.en}`);
      assert.equal(e.languages?.de, `https://mapaproperty.lu/de${canon.de}`);
    }
  }
});
await test("aucune adresse du sitemap n'est redirigee (anciennes adresses, lib/legacy-redirects.ts)", async () => {
  const entries = propertySitemapEntries(await data.fetchAllPropertiesWithCover());
  const anciennes = new Set(Object.values(ANCIENNES));
  for (const e of entries) {
    const path = new URL(e.url).pathname;
    assert.equal(resolveLegacyPath(path), null, path);
    assert.ok(!anciennes.has(path.replace(/^\/(fr|en|de)/, "")), path);
  }
  // Exemples du rapport : maison devenu maison-jumelee, terrain-constructible devenu terrain.
  const fr = new Set(entries.map((e) => new URL(e.url).pathname));
  assert.ok(fr.has("/fr/biens/maison-jumelee-3-chambres-steinfort-1a2b3c4d"), [...fr].join(" "));
  assert.ok(fr.has("/fr/biens/terrain-hagen-90000001"), [...fr].join(" "));
});
await test("biens similaires : adresse calculee hors cache, identique a la canonical", async () => {
  const list = await data.fetchSimilarFor({ ...BIENS[0], id: "cible", property_type: null } as never);
  assert.ok(list.length > 0);
  for (const p of list) {
    const src = BIENS.find((b) => b.id === p.id);
    assert.deepEqual(p.paths, canonicalPropertyPaths(src as never), p.id);
  }
  for (const [k, v] of STORE) if (k.startsWith("similar-of-v3")) for (const row of JSON.parse(v)) assert.ok(!("paths" in row));
});
await test("une seule fonction : fiche (canonical, hreflang, pages generees), sitemap, cartes", () => {
  const page = read("app/[locale]/biens/[slug]/page.tsx");
  assert.ok(/canonicalPropertyPaths\(p as Property & PathSource\)/.test(page), "propertyAlternates");
  assert.ok(/const canonicalPath = \(canonicalPropertyPaths\(property/.test(page), "canonicalPath");
  assert.ok(!/propertyPathFor\(|propertyPaths\(/.test(page), "autre calcul dans la fiche");
  const sm = read("lib/sitemaps.ts");
  assert.ok(/canonicalPropertyPaths\(p\)/.test(sm) && !/p\.paths/.test(sm), "sitemap");
  const d = read("lib/data.ts");
  assert.ok(/properties-with-cover-v4/.test(d) && /properties-similar-v3/.test(d), "cles montees");
  assert.ok(!/properties-with-cover-v3|properties-similar-v2"/.test(d), "anciennes cles");
  for (const m of d.matchAll(/unstable_cache\(([\s\S]*?)\n\s*\[?"/g)) assert.ok(!/pathsOf|canonicalPropertyPaths/.test(m[1]), "adresse calculee dans un cache");
});

console.log(`\n${pass} PASS, ${fail} FAIL`);
if (fail) process.exit(1);
