// Sitemaps par type (nov. 2026, audit SEO, partie C3), sans serveur ni
// reseau. Pour chaque adresse calculable sans la base (pages fixes, pages
// "biens a vendre / a louer", mandats, villes du Luxembourg) :
//  - jamais bloquee par robots.txt (memes regles que lib/robots-rules.ts) ;
//  - page publique sans "noindex" ;
//  - canonical = elle-meme (la page declare exactement ce chemin) ;
// et pour les fichiers : index a /sitemap.xml, un fichier par type, aucune
// adresse avec parametre hors des 6 permises, liste d'attente absente.
// Les adresses lues en base (biens, articles, recherches, off-market) sont
// verifiees sur le serveur par tests/seo/redirects.spec.ts.
// Lancement : node --import tsx scripts/seo/test-sitemaps.mts
import "../test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { compteur } from "../test-helpers/compteur";
import { installFakeSupabase } from "../test-helpers/fake-supabase";
import { LOCALIZED_PATHS, SITE_URL, SITEMAP_TYPES, STATIC_PATHS, renderSitemapIndex, renderSitemapXml, sitemapEntries } from "../../lib/sitemaps";
import { PRIVATE_PATHS, QUERY_ALLOW, QUERY_DISALLOW } from "../../lib/robots-rules";
import { luxembourgCities } from "../../lib/cities";
import { isTestPagePath } from "../../lib/host-redirect";
// Aucun bien publie : une ville du Luxembourg reste indexable quand meme.
const base = installFakeSupabase({ properties: [] });

const root = join(import.meta.dirname, "..", "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");
const { test, fin } = compteur();

// Correspondance robots.txt (Google) : * = n'importe quoi, $ = fin ; la
// regle la plus longue l'emporte, Allow gagne a egalite.
const toRe = (rule: string) => new RegExp(`^${rule.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")}`);
function blocked(pathWithQuery: string): boolean {
  const dis = [...PRIVATE_PATHS, ...QUERY_DISALLOW].filter((r) => toRe(r).test(pathWithQuery)).sort((a, b) => b.length - a.length)[0];
  const allow = [...QUERY_ALLOW].filter((r) => toRe(r).test(pathWithQuery)).sort((a, b) => b.length - a.length)[0];
  if (!dis) return false;
  return !allow || allow.length < dis.length;
}

function pageFile(path: string): string {
  const clean = path.split("?")[0].replace(/^\/(fr|en|de)/, "");
  if (/^\/mandats\//.test(clean)) return "app/[locale]/mandats/[type]/page.tsx";
  if (/^\/villes\//.test(clean)) return "app/[locale]/villes/[ville]/page.tsx";
  return `app/[locale]${clean}/page.tsx`;
}

await test("index a /sitemap.xml, un fichier par type", () => {
  assert.ok(existsSync(join(root, "app/sitemap.xml/route.ts")) && existsSync(join(root, "app/sitemaps/[file]/route.ts")));
  assert.ok(!existsSync(join(root, "app/sitemap.ts")));
  assert.deepEqual([...SITEMAP_TYPES], ["pages", "biens", "villes", "journal", "recherches", "off-market", "mandats"]);
  const index = renderSitemapIndex();
  for (const t of SITEMAP_TYPES) assert.ok(index.includes(`/sitemaps/${t}.xml</loc>`), t);
  assert.ok(read("lib/robots-rules.ts").includes("sitemap: `${siteUrl}/sitemap.xml`"));
});

const pages = await sitemapEntries("pages");
const mandats = await sitemapEntries("mandats");

// Pages fixes attendues, ecrites ici en toutes lettres : une page retiree du
// sitemap par erreur se voit. Toute page ajoutee s'inscrit aussi ici.
const PAGES_FIXES = [
  "", "/biens", "/off-market", "/off-market/arcova", "/agence-immobiliere-luxembourg", "/services", "/services/acheter",
  "/services/broker-international", "/services/vendre", "/services/louer", "/services/estimer", "/services/estimer/immeuble-de-rapport",
  "/services/simulateurs", "/services/simulateurs/financement", "/services/capacite-emprunt", "/services/rendement-locatif",
  "/services/marches-actifs", "/qui-sommes-nous", "/auteur/julien-brebion", "/recherches", "/blog", "/faq", "/contact", "/mentions-acquisition",
  "/legal/mentions-legales", "/legal/cgu", "/legal/cgv", "/legal/rgpd", "/legal/honoraires", "/legal/intelligence-artificielle",
];
/** Pages dont l'adresse change selon la langue (30 dec. 2026). */
const PAGES_PAR_LANGUE = [{ fr: "/off-market/marche-off-market", en: "/off-market/off-market-property", de: "/off-market/off-market-immobilien" }];
await test(`pages : ${PAGES_FIXES.length} pages fixes x 3 langues + les pages a une adresse par langue + les 6 pages biens a vendre / a louer`, () => {
  assert.deepEqual([...STATIC_PATHS].sort(), [...PAGES_FIXES].sort());
  assert.deepEqual(LOCALIZED_PATHS, PAGES_PAR_LANGUE);
  const fixes = pages.map((e) => new URL(e.url)).filter((u) => !u.search).map((u) => u.pathname);
  assert.deepEqual(fixes.sort(), (["fr", "en", "de"] as const).flatMap((l) => [...PAGES_FIXES, ...PAGES_PAR_LANGUE.map((c) => c[l])].map((p) => `/${l}${p}`)).sort());
  assert.equal(pages.length, PAGES_FIXES.length * 3 + PAGES_PAR_LANGUE.length * 3 + 6);
  const withQuery = pages.filter((e) => e.url.includes("?")).map((e) => new URL(e.url).pathname + new URL(e.url).search);
  assert.deepEqual(withQuery.sort(), ["/de/biens?transaction=rent", "/de/biens?transaction=sale", "/en/biens?transaction=rent", "/en/biens?transaction=sale", "/fr/biens?transaction=rent", "/fr/biens?transaction=sale"]);
  assert.ok(!pages.some((e) => e.url.includes("/liste-attente")), "liste d'attente hors du sitemap");
});

await test("liste d'attente : noindex, follow ; ARCOVA indexable", () => {
  assert.ok(/robots: \{ index: false, follow: true \}/.test(read("app/[locale]/liste-attente/page.tsx")));
  assert.ok(!/index: false/.test(read("app/[locale]/off-market/arcova/page.tsx")));
  assert.ok(STATIC_PATHS.includes("/off-market/arcova"));
});

/** Balises OBTENUES : la vraie fonction de chaque page est executee (28 dec. 2026), son texte n'est plus seulement relu. */
type Balises = { alternates?: { canonical?: string | URL; languages?: Record<string, string> }; robots?: string | { index?: boolean } };
const absolue = (u?: string | URL) => (u === undefined ? undefined : new URL(u, SITE_URL).href.replace(/\/$/, ""));
async function balises(fichier: string, adresse: string): Promise<Balises> {
  const u = new URL(adresse, SITE_URL);
  const [locale, ...reste] = u.pathname.slice(1).split("/");
  if (!reste.length) {
    // Accueil : la page ne definit rien elle-meme, elle prend les balises du gabarit commun.
    assert.ok(!/generateMetadata|export const metadata/.test(read(fichier)), "accueil : balises du gabarit");
    const gabarit = read("app/[locale]/layout.tsx");
    const m = /canonical: `\/\$\{locale\}`,\s*languages: \{\s*fr: "\/fr",\s*en: "\/en",\s*de: "\/de",\s*"x-default": "\/fr",\s*\},/.exec(gabarit);
    const index = /robots: \{\s*index: (true|false),/.exec(gabarit)?.[1] === "true";
    return m ? { alternates: { canonical: `/${locale}`, languages: { fr: "/fr", en: "/en", de: "/de", "x-default": "/fr" } }, robots: { index } } : {};
  }
  const page = (await import(`../../${fichier.replace(/\.tsx$/, "")}`)) as { generateMetadata?: (a: unknown) => Promise<Balises> };
  assert.ok(page.generateMetadata, `${fichier} : aucune balise propre`);
  const dernier = reste.at(-1);
  return page.generateMetadata({ params: Promise.resolve({ locale, type: dernier, ville: dernier }), searchParams: Promise.resolve(Object.fromEntries(u.searchParams)) });
}

await test("chaque adresse : jamais bloquee, jamais noindex, canonical = elle-meme", async () => {
  const villes = ["fr", "en", "de"].flatMap((l) => luxembourgCities.map((c) => `/${l}/villes/${c.slug}`));
  const all = [...pages, ...mandats].map((e) => new URL(e.url).pathname + new URL(e.url).search).concat(villes);
  for (const p of all) {
    assert.ok(!blocked(p), `${p} bloquee par robots.txt`);
    const f = pageFile(p);
    assert.ok(existsSync(join(root, f)), `${p} : page absente (${f})`);
    const m = await balises(f, p);
    assert.equal(absolue(m.alternates?.canonical), `${SITE_URL}${p}`, `${p} : canonical`);
    assert.ok(typeof m.robots !== "string" && m.robots?.index !== false, `${p} : noindex`);
    // Chaque langue pointe vers la meme page, jamais vers une autre.
    const bare = p.slice(3);
    const c = PAGES_PAR_LANGUE.find((x) => Object.values(x).includes(bare)) ?? { fr: bare, en: bare, de: bare };
    const attendu = { fr: `${SITE_URL}/fr${c.fr}`, en: `${SITE_URL}/en${c.en}`, de: `${SITE_URL}/de${c.de}`, "x-default": `${SITE_URL}/fr${c.fr}` };
    assert.deepEqual(Object.fromEntries(Object.entries(m.alternates?.languages ?? {}).map(([l, u]) => [l, absolue(u)])), attendu, `${p} : hreflang`);
    const entree = pages.find((e) => e.url === `${SITE_URL}${p}`);
    if (entree) assert.deepEqual(entree.languages, attendu, `${p} : hreflang du plan du site`);
  }
});

await test("format : hreflang fr, en, de, x-default ; pas de date sur les pages fixes", () => {
  const xml = renderSitemapXml(pages);
  for (const h of ["fr", "en", "de", "x-default"]) assert.ok(xml.includes(`hreflang="${h}"`), h);
  assert.ok(!xml.includes("<lastmod>"));
  assert.ok(!/hreflang="[a-z]{2}-[A-Z]{2}"/.test(xml));
});

await test("pages de test (test-*) : hors des sitemaps, noindex, page introuvable en production", () => {
  const dossiers = readdirSync(join(root, "app/[locale]")).filter((d) => d.startsWith("test-"));
  assert.ok(dossiers.includes("test-bandeaux") && dossiers.includes("test-scroll"));
  const adresses = [...pages, ...mandats].map((e) => e.url).concat(STATIC_PATHS);
  assert.ok(!adresses.some((u) => /\/test-/.test(u)), "page de test dans un sitemap");
  for (const d of dossiers) {
    const src = read(`app/[locale]/${d}/page.tsx`);
    assert.ok(/robots: \{ index: false, follow: false \}/.test(src), `${d} : indexable`);
    // Premiere instruction de la page : rien n'est lu ni affiche avant.
    assert.ok(/async function \w+\([\s\S]*?\) \{\s*if \(process\.env\.NODE_ENV === "production"\) notFound\(\);/.test(src), `${d} : ouverte en production`);
    for (const l of ["fr", "en", "de"]) assert.ok(isTestPagePath(`/${l}/${d}`), `${l}/${d} : non bloquee par le proxy`);
  }
  assert.ok(/NODE_ENV === "production" && isTestPagePath\(pathname\)\) \{\s*return notFoundRewrite\(/.test(read("proxy.ts")));
});

await test("aucun appel exterieur pendant ces controles", () => assert.deepEqual(base.blocked, []));
await fin();
