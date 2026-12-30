// Nombre de liens internes recus par chaque page indexable (etape 1B, phase
// 3), calcule a partir du code et des listes de pages, sans serveur ni reseau.
//
// Principe (meme regle que le controle du site, lib/pilotage/controle-site.ts :
// une page compte pour un lien, meme si elle en contient plusieurs) :
//   - menu et pied de page : liens lus dans les composants, sur toutes les pages ;
//   - pages fixes : liens ecrits dans la page et dans les composants qu'elle
//     affiche (imports suivis) ;
//   - blocs calcules (biens similaires, voisines, recherches, articles lies...) :
//     les memes fonctions que le site, sur un jeu de donnees de demonstration,
//     car la base n'est pas lisible ici. Un bloc n'est compte que si la page
//     importe bien le composant ou la fonction qui l'affiche.
//
// Jeu de demonstration (adresses publiques inventees, aucun client) : le cas
// signale le 07/12/2026 (deux recherches ouvertes, dont une dans une commune
// sans page), des biens repartis sur plusieurs communes et 8 articles.
//
// Lancement : node --import tsx scripts/seo/compte-liens-internes.mts
// Le vrai compte, page par page et en ligne, reste celui de l'admin (Controle
// Google, controle du site) ou de scripts/seo/crawl-maillage.mjs.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = join(import.meta.dirname, "..", "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");

const { LOCALIZED_PATHS, STATIC_PATHS } = await import("../../lib/sitemaps");
const { cheminMarche } = await import("../../lib/offmarket/marche");
const { LISTING_TRANSACTION_PATHS } = await import("../../lib/search/url");
const { ALL_MANDATE_SLUGS } = await import("../../lib/mandates");
const { INTENT_PAGES } = await import("../../lib/intent-pages");
const { pickSimilar } = await import("../../lib/similar-properties");
const { pickOtherProperties } = await import("../../lib/other-properties");
const { SIMULATOR_LINKS, cityForPlace, cityForProperty, featuredCities } = await import("../../lib/internal-links");
const { citiesWithProperties, indexableCities, isCityIndexable } = await import("../../lib/city-indexing");
const { getNearbyCities } = await import("../../lib/cities");
const { communeCityOf, isQuartierCity, quartierCities } = await import("../../lib/city-links");
const { luxembourgCommunes } = await import("../../lib/markets");
const { otherOffmarket } = await import("../../lib/offmarket-links");
const { otherSearches } = await import("../../lib/searches/related");
const related = await import("../../lib/blog/related");
const { JULIEN_AUTHOR_PATH } = await import("../../lib/seo");

export const LOCALES = ["fr", "en", "de"] as const;

type P = { id: string; slug: string; transaction: string; country: string; city: string; property_type: string; badge: null; price: number };
const prop = (id: string, city: string, type: string, price: number, country = "LU", transaction = "sale"): P => ({ id, slug: `demo-${id}`, transaction, country, city, property_type: type, badge: null, price });
export const DEMO = {
  properties: [
    prop("01", "Hesperange", "appartement", 640000),
    prop("02", "Bettembourg", "local-commercial", 4500, "LU", "rent"),
    prop("03", "Fentange", "fonds-de-commerce", 180000),
    prop("04", "Lagos", "villa", 1900000, "PT"),
    prop("05", "Metz", "maison", 420000, "FR"),
    prop("06", "Strassen", "maison", 1250000),
    prop("07", "Luxembourg", "appartement", 890000),
    prop("08", "Luxembourg", "appartement", 910000),
    prop("09", "Dudelange", "maison", 780000),
    prop("10", "Luxembourg", "bureau", 3500, "LU", "rent"),
    prop("11", "Steinfort", "appartement", 655000),
    prop("12", "Steinfort", "terrain", 480000),
  ],
  offmarket: [{ id: "demo-om-1" }, { id: "demo-om-2" }, { id: "demo-om-3" }],
  searches: [
    { id: "s1", reference: "R-2026-001", status: "published", communes: ["Strassen", "Bertrange"] },
    { id: "s2", reference: "R-2026-002", status: "published", communes: ["Hesperange"] },
  ],
  posts: Array.from({ length: 8 }, (_, i) => ({
    slug: `demo-article-${i + 1}`,
    commune: i === 5 ? "Steinfort" : null,
    published_at: `2026-0${i + 1}-01`,
    is_published: true,
    title_fr: `A${i + 1}`,
    title_en: `A${i + 1}`,
    title_de: `A${i + 1}`,
  })),
};

// --- Lecture des liens ecrits dans le code ---------------------------------
/** Blocs dont les liens dependent de donnees : comptes plus bas, pas lus ici. */
const COMPUTED = ["components/layout/", "components/seo/ExploreLinks", "components/seo/IntentSections", "components/property/PropertyCard", "components/admin/"];

function resolve(spec: string): string | null {
  if (!spec.startsWith("@/components/")) return null;
  const base = spec.slice(2);
  for (const f of [`${base}.tsx`, `${base}/index.tsx`, `${base}.ts`, `${base}/index.ts`]) if (existsSync(join(root, f))) return f;
  return null;
}
/** La page et tous les composants qu'elle affiche (imports suivis). */
export function closure(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const m of read(file).matchAll(/(?:from\s+|import\()\s*"(@\/components\/[^"]+)"/g)) {
    const f = resolve(m[1]);
    if (f) closure(f, seen);
  }
  return seen;
}
export function hrefsIn(src: string, locale = "fr"): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/\bhref(?:=\{?|:\s*)["`](\/[^"`]*)["`]/g)) {
    const h = m[1].replace(/#.*$/, "");
    if (h === "/mandats/${slug}" || h === "/mandats/${s}" || h.startsWith("/mandats/${")) out.push(...ALL_MANDATE_SLUGS.map((s) => `/mandats/${s}`));
    else if (!h.includes("${")) out.push(h);
  }
  if (/href=\{JULIEN_AUTHOR_PATH\}/.test(src)) out.push(JULIEN_AUTHOR_PATH);
  if (/href=\{cheminMarche\(locale\)\}/.test(src)) out.push(cheminMarche(locale));
  // Une adresse avec parametre compte pour elle-meme seulement si c'est une
  // page a part entiere (biens a vendre, a louer).
  return out.map((h) => (h.includes("?") && !(LISTING_TRANSACTION_PATHS as readonly string[]).includes(h) ? h.split("?")[0] : h)).map((h) => (h === "/" ? "" : h.replace(/\/$/, "")));
}

const pageFile = (path: string) => (path.startsWith("/mandats/") ? "app/[locale]/mandats/[type]/page.tsx" : `app/[locale]${path.split("?")[0]}/page.tsx`);

/** Pages sources et leurs liens, dans une langue (le site est le meme dans les trois). */
export function buildGraph(locale: string, data = DEMO): { pages: string[]; links: Map<string, Set<string>> } {
  const links = new Map<string, Set<string>>();
  const pages: string[] = [];
  const explore = [...featuredCities().map((c) => `/villes/${c.slug}`), "/services/marches-actifs", ...SIMULATOR_LINKS.map((s) => s.href as string)];
  const layout = [...["lib/navigation.ts", "components/layout/Header.tsx", "components/layout/Footer.tsx"].flatMap((f) => hrefsIn(read(f))), ...explore];
  const add = (from: string, tos: Iterable<string>) => {
    if (!links.has(from)) {
      links.set(from, new Set());
      pages.push(from);
      for (const to of layout) if (to !== from) links.get(from)!.add(to);
    }
    for (const to of tos) if (to !== from) links.get(from)!.add(to);
  };
  const fiche = (p: { slug: string }) => `/biens/${p.slug}`;
  const ville = (s: string) => `/villes/${s}`;
  const recherche = (s: { reference: string }) => `/recherches/${s.reference}`;
  const article = (p: { slug: string }) => `/blog/${p.slug}`;
  const open = data.searches.filter((s) => s.status === "published");

  // Pages fixes, mandats, pages vente et location.
  for (const path of [...STATIC_PATHS, ...LOCALIZED_PATHS.map((c) => c[locale as (typeof LOCALES)[number]]), ...ALL_MANDATE_SLUGS.map((s) => `/mandats/${s}`), ...LISTING_TRANSACTION_PATHS]) {
    const files = [...closure(pageFile(path))];
    // Le lien vers le marche off-market n'est affiche que sur le mandat de recherche, pas sur les mandats de vente.
    const lus = files.filter((f) => !COMPUTED.some((c) => f.startsWith(c)) && !(f.endsWith("/LienMarcheOffmarket.tsx") && path.startsWith("/mandats/") && path !== "/mandats/recherche"));
    add(path, lus.flatMap((f) => hrefsIn(read(f), locale)));
    const intent = Object.values(INTENT_PAGES).find((i) => i.path === path);
    if (intent) add(path, intent.links.map((l) => (l.href.includes("?") && !(LISTING_TRANSACTION_PATHS as readonly string[]).includes(l.href) ? l.href.split("?")[0] : l.href)));
    // Bloc des recherches en cours (mandats : seulement le mandat de recherche).
    if (files.includes("components/searches/OpenSearches.tsx") && (!path.startsWith("/mandats/") || path === "/mandats/recherche")) add(path, open.map(recherche));
  }

  // Liste des biens, marches, off-market, recherches, journal.
  for (const [path, list] of [["/biens", data.properties], ["/biens?transaction=sale", data.properties.filter((p) => p.transaction === "sale")], ["/biens?transaction=rent", data.properties.filter((p) => p.transaction === "rent")]] as const) {
    add(path, [...list.map(fiche), ...citiesWithProperties(list).map((c) => ville(c.slug))]);
  }
  add("/services/marches-actifs", [...indexableCities(data.properties).map((c) => ville(c.slug)), ...luxembourgCommunes.map((c) => cityForPlace(c)?.slug).filter(Boolean).map((s) => ville(s!))]);
  add("/off-market", data.offmarket.map((o) => `/off-market/${o.id}`));
  add("/off-market/arcova", otherOffmarket(data.offmarket, null).map((o) => `/off-market/${o.id}`));
  for (const o of data.offmarket) add(`/off-market/${o.id}`, ["/off-market", "/off-market/arcova", cheminMarche(locale), ...otherOffmarket(data.offmarket, o.id).map((x) => `/off-market/${x.id}`)]);
  add("/recherches", data.searches.map(recherche));
  for (const s of open) add(recherche(s), ["/recherches", ...otherSearches(data.searches, s.reference).map(recherche), ...s.communes.map((c) => cityForPlace(c)?.slug).filter(Boolean).map((x) => ville(x!))]);

  // Villes indexables.
  const indexable = indexableCities(data.properties);
  const slugs = new Set(indexable.map((c) => c.slug));
  for (const c of indexable) {
    const inCity = open.filter((s) => s.communes.some((x) => cityForPlace(x)?.slug === c.slug));
    const commune = communeCityOf(c);
    add(ville(c.slug), [
      "/services/marches-actifs",
      "/mandats/recherche",
      "/services/estimer",
      ...data.properties.filter((p) => cityForProperty(p)?.slug === c.slug).slice(0, 6).map(fiche),
      ...inCity.map(recherche),
      ...data.posts.filter((p) => cityForPlace(p.commune)?.slug === c.slug).map(article),
      ...getNearbyCities(c.slug, 4, (x) => slugs.has(x.slug)).map((x) => ville(x.slug)),
      ...(c.slug === "luxembourg-ville" ? quartierCities().map((q) => ville(q.slug)) : []),
      ...(isQuartierCity(c) ? [ville("luxembourg-ville")] : []),
      ...(commune ? [ville(commune.slug)] : []),
    ]);
  }

  // Fiches de biens.
  const placeSearches = read("app/[locale]/biens/[slug]/page.tsx").includes("fetchSearchesForPlace(");
  for (const p of data.properties) {
    const similar = pickSimilar(p, data.properties);
    const city = cityForProperty(p);
    const near = open.filter((s) => s.communes.some((x) => (city ? cityForPlace(x)?.slug === city.slug : placeSearches && x === p.city)));
    add(fiche(p), [
      ...similar.map(fiche),
      ...pickOtherProperties(p, data.properties, { exclude: similar.map((x) => x.id) }).map(fiche),
      ...(city && isCityIndexable(city, 1) ? [ville(city.slug)] : []),
      ...near.slice(0, 2).map(recherche),
    ]);
  }

  // Journal.
  add("/blog", [...data.posts.map(article), JULIEN_AUTHOR_PATH]);
  const latest = [...data.posts].sort((a, b) => (a.published_at < b.published_at ? 1 : -1));
  add("", latest.slice(0, 3).map(article));
  const following = (related as { followingPosts?: (c: unknown, all: unknown[], exclude: string[]) => { slug: string }[] }).followingPosts;
  for (const p of data.posts) {
    const rel = related.relatedPosts(p, latest, locale);
    const c = cityForPlace(p.commune);
    add(article(p), [...rel.map(article), ...(following ? following(p, latest, rel.map((x) => x.slug)).map(article) : []), ...(c ? [ville(c.slug)] : []), JULIEN_AUTHOR_PATH]);
  }
  return { pages, links };
}

/** Liens recus par chaque page indexable (pages sources distinctes). */
export function inboundCounts(locale: string, data = DEMO): Map<string, number> {
  const { pages, links } = buildGraph(locale, data);
  const n = new Map(pages.map((p) => [p, 0]));
  for (const tos of links.values()) for (const to of tos) if (n.has(to)) n.set(to, n.get(to)! + 1);
  return n;
}

export function groupOf(path: string): string {
  if (path.startsWith("/recherches/")) return "Recherches";
  if (path.startsWith("/biens/")) return "Biens";
  if (path.startsWith("/villes/")) return "Villes et quartiers";
  if (path.startsWith("/blog/")) return "Articles";
  if (path.startsWith("/off-market/") && path !== "/off-market/arcova" && !LOCALIZED_PATHS.some((c) => Object.values(c).includes(path))) return "Off-market";
  if (path.startsWith("/services") || path.startsWith("/mandats/")) return "Services et mandats";
  return "Autres pages fixes";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const l of LOCALES) {
    const counts = inboundCounts(l);
    const groups = new Map<string, [string, number][]>();
    for (const e of counts) groups.set(groupOf(e[0]), [...(groups.get(groupOf(e[0])) ?? []), e]);
    console.log(`\n${l} : ${counts.size} pages indexables`);
    for (const [g, list] of groups) {
      list.sort((a, b) => a[1] - b[1]);
      const weak = list.filter(([, n]) => n < 3);
      console.log(`  ${g.padEnd(22)} ${String(list.length).padStart(3)} pages | minimum ${String(list[0][1]).padStart(3)} | sous 3 liens : ${weak.length}`);
      for (const [p, n] of l === "fr" ? list.slice(0, 5) : weak) console.log(`      ${String(n).padStart(3)}  ${p || "/"}`);
    }
  }
}
