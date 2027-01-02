import { safeError } from "@/lib/security/safe-log";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { supabaseServer } from "./supabase-server";
import { getLocalizedField } from "./i18n-field";
import { publicCoverUrl, selectPublicImages } from "./property-images";
import { effectiveBadge } from "./listing/families";
import { refTokenFromParam } from "./listing/listing-seo";
import { cityForProperty } from "./internal-links";
import { pickSimilar, type SimilarCandidate } from "./similar-properties";
import { pickOtherProperties, type OtherCandidate } from "./other-properties";
import { coverAlts, canonicalPropertyPaths, type PathSource } from "./listing/property-paths";
import { blogSlugLower } from "./blog/slug";
import { baseAbsente, videOuPanne } from "./lecture-publique";
import { ECB_SOURCE, tauxComplets } from "./rates";
import { BANNER_COLUMNS, availableFirst, bannerOf, type PropertyBanner } from "./property-banner";
import { LIMITE_ACCUEIL, appliquerOrdre, tableOrdreAbsente, type LigneOrdre, type ListeOrdre } from "./ordre-affichage";
import type {
  BlogPost,
  InterestRates,
  Property,
  PropertyImage,
  PropertyOffmarket,
  Review,
} from "./types";

const safeArray = <T>(value: T[] | null | undefined): T[] => value ?? [];

/**
 * Positions choisies dans l'admin (Biens, Ordre d'affichage). Table absente :
 * null, chaque liste garde alors exactement son ordre d'avant (meme principe
 * que withMandateColumn). Panne : exception, la page en cache est gardee.
 */
async function lirePositionsStrict(liste: ListeOrdre): Promise<LigneOrdre[] | null> {
  const { data, error } = await supabaseServer().from("ordre_affichage").select("source,item_id,position").eq("liste", liste).order("position", { ascending: true });
  if (error) {
    if (!tableOrdreAbsente(error)) console.error("[data] ordre_affichage", safeError(error));
    return videOuPanne(error, null);
  }
  return safeArray(data as LigneOrdre[] | null);
}

/** Memes positions, sans exception : une panne donne null (deja journalisee). */
async function lirePositions(liste: ListeOrdre): Promise<LigneOrdre[] | null> {
  return lirePositionsStrict(liste).catch(() => null);
}

// paths : adresse lisible de la fiche par langue (lib/listing/property-paths.ts).
// alts : texte alternatif de la photo principale par langue (type et localite).
export type PropertyWithCover = Property & { cover_url: string | null; paths?: Record<string, string>; alts?: Record<string, string>; city_page?: string | null; city_commune?: string | null };

// Adresse canonique, toujours calculee hors des caches (dec. 2026).
function pathsOf(row: PathSource) {
  return canonicalPropertyPaths(row);
}

export async function fetchFeaturedPropertiesWithCover(
  limit = 6,
): Promise<PropertyWithCover[]> {
  const sb = supabaseServer();
  const { data, error } = await sb
    .from("properties")
    .select("*, property_images(url, sort)")
    .eq("is_published", true)
    .eq("is_featured", true)
    .order("featured_order", { ascending: true })
    .limit(limit);
  if (error) {
    console.error("[data] fetchFeaturedPropertiesWithCover", safeError(error));
    return [];
  }
  type Row = Property & { property_images: { url: string; sort: number | null }[] | null };
  return ((data as Row[] | null) ?? []).map((row) => ({
    ...row,
    cover_url: publicCoverUrl(row.property_images),
    paths: pathsOf(row),
    alts: coverAlts(row),
  }));
}

// Coups de cœur unifiés (CHANTIER 5 V3) : Apimo is_featured + Off-Market
// is_coup_de_coeur, limité à 6, classés par created_at DESC. Type pivot
// "HomeFeatured" pour permettre des liens distincts (/biens/[slug] vs
// /off-market/[id]).
export type HomeFeatured = {
  id: string;
  kind: "apimo" | "offmarket";
  slug: string | null;
  title: string | null;
  city: string | null;
  country: string | null;
  price: number | null;
  cover_url: string | null;
  surface: number | null;
  bedrooms: number | null;
  created_at: string | null;
  /** Adresse lisible par langue (biens Apimo), absente pour l'off-market. */
  paths?: Record<string, string>;
  /** Bandeau Sous compromis, Vendu, Loue (SQL 35), null sinon. */
  banner?: PropertyBanner | null;
  /** Texte alternatif de la photo par langue (biens Apimo). */
  alts?: Record<string, string>;
  // Sprint badges commerciaux : badge admin-driven sur biens apimo. Pour
  // offmarket : toujours null (offmarket conserve sa pilule cuivre dédiée
  // côté FeaturedCarousel, géré séparément).
  badge: string | null;
  badge_size: "S" | "M" | "L" | null;
  badge_position:
    | "top-left"
    | "top-right"
    | "bottom-left"
    | "bottom-right"
    | null;
};

/** Panne : exception, l'accueil en cache est garde (28 dec. 2026). */
export async function fetchHomeFeatured(
  limit = LIMITE_ACCUEIL,
  locale = "fr",
): Promise<HomeFeatured[]> {
  const sb = supabaseServer();

  // Sprint sécurisation off-market (étape 2) : lecture publique via la VIEW
  // redactée properties_offmarket_public (jamais la table brute côté anon).
  // La VIEW filtre déjà is_published + status='published', gate les médias
  // sur photos_locked et anonymise la ville. Colonnes renommées :
  // city_label->city_anonymized, surface_hab->surface_habitable,
  // bedrooms->chambres. Les title_en/_de existent toujours dans la VIEW.
  const offmarketColsView =
    "id,reference,title,title_en,title_de,city_anonymized,country,price_label,price_display,surface_habitable,chambres,cover_image_url,created_at,is_coup_de_coeur,status";

  // Tous les coups de coeur sont lus (la limite s'applique apres le tri) : un
  // bien ancien place en tete par l'admin doit pouvoir sortir en premier.
  const [positions, apimoRes, offmarketRes] = await Promise.all([
    lirePositionsStrict("accueil"),
    withMandateColumn((extra) =>
      sb
        .from("properties")
        .select(`id,slug,property_type,transaction,title_fr,title_en,title_de,city,country,price,surface,bedrooms,created_at,badge,badge_size,badge_position${extra},property_images(url,sort)`)
        .eq("is_published", true)
        .eq("is_featured", true)
        .order("created_at", { ascending: false }),
    ),
    sb
      .from("properties_offmarket_public")
      .select(offmarketColsView)
      .eq("is_coup_de_coeur", true)
      .order("created_at", { ascending: false }),
  ]);

  for (const [nom, erreur] of [["apimo", apimoRes.error], ["offmarket", offmarketRes.error]] as const) {
    if (!erreur) continue;
    console.error(`[data] fetchHomeFeatured ${nom}`, safeError(erreur));
    videOuPanne(erreur, null);
  }

  type ApimoRow = {
    id: string;
    slug: string | null;
    title_fr: string | null;
    title_en: string | null;
    title_de: string | null;
    city: string | null;
    country: string | null;
    price: number | null;
    surface: number | null;
    bedrooms: number | null;
    created_at: string | null;
    badge: string | null;
    badge_size: "S" | "M" | "L" | null;
    badge_position:
      | "top-left"
      | "top-right"
      | "bottom-left"
      | "bottom-right"
      | null;
    mandate_type?: string | null;
    status_banner?: string | null;
    banner_position?: string | null;
    banner_color?: string | null;
    property_type?: string | null;
    transaction?: string | null;
    property_images: { url: string; sort: number | null }[] | null;
  };
  type OffmarketRow = {
    id: string;
    reference: string | null;
    title: string | null;
    title_en?: string | null;
    title_de?: string | null;
    city_anonymized: string | null;
    country: string | null;
    price_label: string | null;
    price_display: string | null;
    surface_habitable: number | null;
    chambres: number | null;
    cover_image_url: string | null;
    created_at: string | null;
    is_coup_de_coeur: boolean | null;
    status: string | null;
  };

  const apimo: HomeFeatured[] = ((apimoRes.data as ApimoRow[] | null) ?? []).map((row) => {
    return {
      id: row.id,
      kind: "apimo",
      slug: row.slug,
      title: getLocalizedField(row, "title", locale) || row.title_fr,
      city: row.city,
      country: row.country,
      price: row.price,
      cover_url: publicCoverUrl(row.property_images),
      surface: row.surface,
      bedrooms: row.bedrooms,
      created_at: row.created_at,
      paths: pathsOf(row),
      alts: coverAlts(row),
      badge: effectiveBadge(row.badge, row.mandate_type),
      badge_size: row.badge_size,
      badge_position: row.badge_position,
      banner: bannerOf(row),
    };
  });

  const offmarket: HomeFeatured[] = ((offmarketRes.data as OffmarketRow[] | null) ?? [])
    // La VIEW garantit deja is_published + status='published' et filtre
    // is_coup_de_coeur (.eq ci-dessus) ; filtre JS defensif conserve.
    .filter((row) => row.is_coup_de_coeur === true)
    .map((row) => ({
      id: row.id,
      kind: "offmarket",
      slug: row.reference,
      title: getLocalizedField(row, "title", locale) || row.title,
      city: row.city_anonymized,
      country: row.country,
      price: null, // Off-market confidentiel : jamais le prix réel.
      cover_url: row.cover_image_url,
      surface: row.surface_habitable,
      bedrooms: row.chambres,
      created_at: row.created_at,
      // Offmarket : aucun badge commercial (signalétique Off-Market
      // cuivre top-right gérée séparément dans FeaturedCarousel).
      badge: null,
      badge_size: null,
      badge_position: null,
    }));

  // Ordre choisi dans l'admin (Vendu et Loue toujours a la fin).
  if (positions) {
    return appliquerOrdre(positions, [...apimo, ...offmarket].map((e) => ({ ...e, source: e.kind === "apimo" ? ("bien" as const) : e.kind })))
      .slice(0, limit)
      .map((e): HomeFeatured => { const carte: HomeFeatured & { source?: string } = { ...e }; delete carte.source; return carte; });
  }

  // Table des positions absente : ordre d'avant, inchange.
  const all = availableFirst(
    [...apimo, ...offmarket].sort((a, b) => {
      const ad = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bd = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bd - ad;
    }),
  ).slice(0, limit);

  return all;
}

// Tag de cache pour l'ensemble "liste + cartes" des biens publiés. Toute
// Server Action admin qui modifie un bien (properties/actions.ts,
// properties/[id]/photos/actions.ts) doit appeler
// revalidateTag(PROPERTIES_LIST_TAG, { expire: 0 }) après écriture, sinon
// le site public sert des données périmées jusqu'à un redéploiement.
export const PROPERTIES_LIST_TAG = "properties";

// Colonnes réellement consommées par PropertyCard (grille /biens, biens
// similaires sur la fiche) : identité + i18n titre + specs affichées +
// champs de filtrage (property_type, transaction, country, city, price,
// bedrooms, surface). PAS les descriptions FR/EN/DE (inutiles en liste,
// coûteuses en payload) ni les autres colonnes de `properties`. Si un
// composant listé ci-dessus a besoin d'un champ absent d'ici, l'ajouter
// explicitement — ne pas revenir à select("*").
// Nov. 2026 : + colonnes des equipements et de la surface habitable, lues
// par la recherche (lib/search/engine.ts : jardin, terrasse, garage,
// ascenseur, piscine en premier).
const PROPERTY_CARD_COLUMNS =
  "id, slug, transaction, property_type, country, city, title_fr, title_en, title_de, price, surface, living_surface, bedrooms, bathrooms, energy, badge, badge_size, badge_position, updated_at, has_pool, parking, terrace_surface, garden_surface, amenities";

// Type de mandat (SQL 16) : demande en plus des colonnes de la liste ; tant
// que la colonne manque (PGRST204 / 42703), nouvel essai sans elle plutot
// qu'une liste vide.
const MISSING_COLUMN_CODES = new Set(["PGRST204", "42703"]);
// Bandeaux (SQL 35, nov. 2026) : meme principe, essayes en premier ; sans
// ces colonnes, nouvel essai avec le seul type de mandat, puis sans rien.
export async function withMandateColumn<R extends { error: { code?: string } | null }>(run: (extra: string) => PromiseLike<R>): Promise<R> {
  let res = await run(`,mandate_type,${BANNER_COLUMNS}`);
  for (const extra of [",mandate_type", ""]) {
    if (!(res.error && MISSING_COLUMN_CODES.has(res.error.code ?? ""))) return res;
    res = await run(extra);
  }
  return res;
}

/**
 * Sprint OPTIM-BIENS-1 — mise en cache (tag-only invalidation, comme
 * lib/site-content.ts) : sans ça, chaque changement de filtre sur /biens
 * refaisait un aller-retour Supabase complet. `select` allégé aux seules
 * colonnes de PROPERTY_CARD_COLUMNS + url et ordre des photos (pas de
 * limite a 1 : la photo principale publique est la premiere photo de
 * l'admin, images Apimo ecartees, cf. lib/property-images.ts).
 */
export type RawPropertyRow = Pick<
    Property,
    | "id"
    | "slug"
    | "transaction"
    | "property_type"
    | "country"
    | "city"
    | "title_fr"
    | "title_en"
    | "title_de"
    | "price"
    | "surface"
    | "living_surface"
    | "bedrooms"
    | "bathrooms"
    | "energy"
    | "badge"
    | "badge_size"
    | "badge_position"
    | "mandate_type"
    | "status_banner"
    | "banner_position"
    | "banner_color"
  > & { has_pool?: boolean | null; parking?: number | null; terrace_surface?: number | null; garden_surface?: number | null; amenities?: string | null; city_page: string | null; city_commune: string | null; property_images: { url: string; sort: number | null }[] | null };

// Dec. 2026 : les caches ne gardent que ces lignes brutes. Badge, photo,
// adresse et texte alternatif sont calcules APRES le cache, a chaque appel
// (decorateProperties) : un cache qui survit a une mise en ligne ne sert
// plus d'anciennes adresses (redirigees) au sitemap ni aux cartes.
// Une erreur leve une exception DANS la fonction mise en cache : rien n'est
// garde, la lecture suivante reessaie (oct. 2026, meme cause que la FAQ :
// une liste vide mise en cache etait reutilisee par les builds suivants).
async function queryPropertiesRaw(): Promise<RawPropertyRow[]> {
    const sb = supabaseServer();
    const { data, error } = await withMandateColumn((extra) =>
      sb
        .from("properties")
        .select(`${PROPERTY_CARD_COLUMNS}${extra}, city_page:listing_data->facts->>city_page, city_commune:listing_data->facts->>city_commune, property_images(url, sort)`)
        .eq("is_published", true),
    );
    if (error) throw new Error(error.message);
    // Row = forme réelle du select allégé (pas Property complet — cf.
    // commentaire PROPERTY_CARD_COLUMNS). Cast final assumé : les
    // consommateurs de PropertyWithCover issus de cette fonction ne
    // doivent lire que les champs de PROPERTY_CARD_COLUMNS + cover_url.
    return (data as unknown as RawPropertyRow[] | null) ?? [];
}

/** Ligne brute + champs calcules hors cache (badge, photo, adresse, texte alternatif). */
export function decorateProperties(rows: RawPropertyRow[]): PropertyWithCover[] {
  return rows.map(
    (row) =>
      ({
        ...row,
        badge: effectiveBadge(row.badge, row.mandate_type),
        cover_url: publicCoverUrl(row.property_images),
        paths: pathsOf(row),
        alts: coverAlts(row),
      }) as unknown as PropertyWithCover,
  );
}

/** Lignes brutes des biens choisis, dans l'ordre du choix. */
function rawOf(raw: RawPropertyRow[], picked: { id: string }[]): RawPropertyRow[] {
  const byId = new Map(raw.map((r) => [r.id, r]));
  return picked.map((p) => byId.get(p.id)).filter((r): r is RawPropertyRow => Boolean(r));
}

async function queryPropertiesWithCover(): Promise<PropertyWithCover[]> {
  return decorateProperties(await queryPropertiesRaw());
}

// Trois caches de la meme liste (oct. 2026, quotas Vercel), pour que la
// modification d'un bien ne regenere que les pages qui l'affichent :
//   - liste complete (etiquette "properties") : liste /biens et sitemap ;
//   - biens similaires des fiches (etiquette "properties-similar") :
//     rafraichie seulement si un champ affiche sur les cartes change ;
//   - biens d'une page de ville (etiquette city-properties:<ville>) :
//     seulement la ville du bien, et l'ancienne si elle change.
const fetchPropertiesRawCached = unstable_cache(queryPropertiesRaw, ["properties-with-cover-v4"], {
  revalidate: false,
  tags: [PROPERTIES_LIST_TAG],
});

export const PROPERTIES_SIMILAR_TAG = "properties-similar";
const fetchSimilarPoolRawCached = unstable_cache(queryPropertiesRaw, ["properties-similar-v3"], {
  revalidate: false,
  tags: [PROPERTIES_SIMILAR_TAG],
});

/** Biens publies pour le bloc "biens similaires" d'une fiche ; erreur : liste vide. */
export async function fetchSimilarPool(): Promise<PropertyWithCover[]> {
  try {
    return decorateProperties(await fetchSimilarPoolRawCached());
  } catch (e) {
    console.error("[data] fetchSimilarPool", safeError(e));
    return [];
  }
}

/** Etiquette du bloc "biens similaires" d'une fiche. */
export function similarTag(propertyId: string): string {
  return `similar-of:${propertyId}`;
}

/**
 * Biens similaires d'une fiche, mis en cache PAR FICHE (oct. 2026, quotas
 * Vercel) : modifier un bien ne regenere que les fiches dont le bloc le
 * contient (avant ou apres), plus jamais toutes les fiches. Panne :
 * exception, la fiche en cache est gardee.
 */
export async function fetchSimilarFor(target: SimilarCandidate): Promise<PropertyWithCover[]> {
  try {
    const raw = await unstable_cache(
      async () => {
        const rows = await queryPropertiesRaw();
        return rawOf(rows, pickSimilar(target, decorateProperties(rows)));
      },
      ["similar-of-v3", target.id, String(target.price ?? ""), target.transaction ?? "", target.country ?? "", target.property_type ?? target.badge ?? "", target.city ?? ""],
      { revalidate: false, tags: [PROPERTIES_SIMILAR_TAG, similarTag(target.id)] },
    )();
    return decorateProperties(raw);
  } catch (e) {
    console.error("[data] fetchSimilarFor", safeError(e));
    return videOuPanne(e, []);
  }
}

/**
 * Bloc « Autres biens » d'une fiche (nov. 2026, lib/other-properties.ts) :
 * quatre biens publies hors biens similaires, meme cache et memes
 * etiquettes que le bloc des biens similaires (regeneration limitee aux
 * fiches qui montrent le bien modifie). Panne : exception, idem.
 */
export async function fetchOthersFor(target: SimilarCandidate & OtherCandidate): Promise<PropertyWithCover[]> {
  try {
    const raw = await unstable_cache(
      async () => {
        const rows = await queryPropertiesRaw();
        const all = decorateProperties(rows);
        return rawOf(rows, pickOtherProperties(target, all, { exclude: pickSimilar(target, all).map((p) => p.id) }));
      },
      // Cle : page de ville resolue (et non les champs bruts), identique
      // que la fiche passe les faits nettoyes ou la revalidation les champs
      // lus en base.
      ["others-of-v3", target.id, String(target.price ?? ""), target.transaction ?? "", target.country ?? "", target.property_type ?? target.badge ?? "", target.city ?? "", cityForProperty(target)?.slug ?? "", target.city_commune ?? ""],
      { revalidate: false, tags: [PROPERTIES_SIMILAR_TAG, similarTag(target.id)] },
    )();
    return decorateProperties(raw);
  } catch (e) {
    console.error("[data] fetchOthersFor", safeError(e));
    return videOuPanne(e, []);
  }
}

/** Biens publies sans cache (admin : calcul des fiches a regenerer). */
export function fetchPublishedPropertiesFresh(): Promise<PropertyWithCover[]> {
  return queryPropertiesWithCover();
}

/** Etiquette des biens d'une page de ville. */
export function cityPropertiesTag(citySlug: string): string {
  return `city-properties:${citySlug}`;
}

/**
 * Biens publies rattaches a une page de ville (cityForProperty), sans
 * repli : une erreur de lecture leve une exception, la page garde alors son
 * etat precedent (jamais de noindex faute de biens lus). Site construit sans
 * cle de base : liste vide, decidee ici, hors du cache.
 */
export async function fetchCityPropertiesStrict(citySlug: string): Promise<PropertyWithCover[]> {
  if (baseAbsente()) return [];
  const raw = await unstable_cache(
    async () => {
      const rows = await queryPropertiesRaw();
      return rawOf(rows, decorateProperties(rows).filter((p) => cityForProperty(p)?.slug === citySlug));
    },
    ["city-properties-v3", citySlug],
    { revalidate: false, tags: [cityPropertiesTag(citySlug)] },
  )();
  return decorateProperties(raw);
}

/**
 * Biens publies, sans repli : une erreur de lecture leve une exception.
 * Pour l'indexation des pages de villes (oct. 2026) : en cas d'erreur, la
 * page et le sitemap gardent leur etat precedent (regeneration abandonnee)
 * au lieu de passer une ville en noindex faute de biens lus.
 */
export async function fetchAllPropertiesWithCoverStrict(): Promise<PropertyWithCover[]> {
  if (baseAbsente()) return [];
  return decorateProperties(await fetchPropertiesRawCached());
}

export async function fetchAllPropertiesWithCover(): Promise<PropertyWithCover[]> {
  try {
    return decorateProperties(await fetchPropertiesRawCached());
  } catch (e) {
    console.error("[data] fetchAllPropertiesWithCover", safeError(e));
    return [];
  }
}

/** Etiquette de l'ordre choisi pour la page « Nos biens ». */
export const ORDRE_BIENS_TAG = "ordre-affichage:biens";

// Positions et dates de mise en ligne, gardees tant que ni l'ordre ni un bien
// ne changent. Une erreur (table absente comprise) leve une exception : rien
// n'est garde, le tri s'active des que le SQL est execute.
const fetchOrdreBiensCached = unstable_cache(
  async () => {
    const [positions, dates] = await Promise.all([
      lirePositions("biens"),
      supabaseServer().from("properties").select("id,created_at").eq("is_published", true),
    ]);
    if (!positions || dates.error) throw new Error("ordre_indisponible");
    return { positions, dates: safeArray(dates.data as { id: string; created_at: string | null }[] | null) };
  },
  ["ordre-biens-v1"],
  { revalidate: false, tags: [PROPERTIES_LIST_TAG, ORDRE_BIENS_TAG] },
);

/**
 * Biens de la page « Nos biens », dans l'ordre choisi dans l'admin. `manuel` :
 * au moins un bien est place, la page garde alors cet ordre tel quel au lieu
 * de remettre le Luxembourg et les ventes en premier (lib/search/engine.ts).
 */
export async function fetchPropertiesForListing(): Promise<{ properties: PropertyWithCover[]; manuel: boolean }> {
  const [properties, ordre] = await Promise.all([fetchAllPropertiesWithCover(), fetchOrdreBiensCached().catch(() => null)]);
  if (!ordre) return { properties, manuel: false };
  const dates = new Map(ordre.dates.map((d) => [d.id, d.created_at]));
  const byId = new Map(properties.map((p) => [p.id, p]));
  // Le tri lit le bandeau (Vendu, Loue) sur la ligne du bien.
  const tries = appliquerOrdre(ordre.positions, properties.map((p) => ({ ...p, source: "bien" as const, created_at: dates.get(p.id) ?? null })));
  return {
    properties: tries.map((p) => byId.get(p.id)).filter((p): p is PropertyWithCover => Boolean(p)),
    manuel: ordre.positions.some((p) => byId.has(p.item_id)),
  };
}

export async function fetchPublishedProperties(): Promise<Property[]> {
  const sb = supabaseServer();
  const [positions, { data, error }] = await Promise.all([
    lirePositions("biens"),
    sb
      .from("properties")
      .select("*")
      .eq("is_published", true)
      .order("created_at", { ascending: false }),
  ]);
  if (error) {
    console.error("[data] fetchPublishedProperties", safeError(error));
    return [];
  }
  const rows = safeArray<Property>(data as Property[] | null);
  if (!positions) return rows;
  return appliquerOrdre(positions, rows.map((row) => ({ id: row.id, source: "bien" as const, created_at: (row as { created_at?: string | null }).created_at, row, banner: bannerOf(row) }))).map((e) => e.row);
}

// Resolver générique pour la route /biens/[slug]. Accepte slug textuel,
// UUID Supabase (id) ou identifiant numérique Apimo (apimo_ref). Si rien
// ne matche dans `properties`, tente un fallback off-market par id ou
// reference, et renvoie une struct Property minimale shape-compatible.
const NUMERIC_RE = /^[0-9]+$/;

// Codes d'erreur Postgres/PostgREST « bénins » = la ligne n'existe
// simplement pas / requête inapplicable (PAS une panne) : on les traite
// comme « introuvable », jamais comme erreur transitoire.
//   PGRST116 = 0 ligne (maybeSingle)   22P02 = uuid/text invalide
//   PGRST204 / 42703 = colonne absente
const BENIGN_PG_CODES = new Set(["PGRST116", "22P02", "PGRST204", "42703"]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Un passage de résolution. `transient` = au moins une requête a échoué
// pour une raison NON bénigne (timeout 57014, réseau, 5xx, RLS, …) ->
// l'appelant doit retenter avant de conclure à un 404 (BUG T1 : la
// fiche s'ouvrait au reload car le 1er SSR tombait sur un échec
// transitoire silencieusement transformé en notFound()).
async function resolvePropertyOnce(
  identifier: string,
): Promise<{ data: Property | null; transient: boolean }> {
  const sb = supabaseServer();
  const isNumeric = NUMERIC_RE.test(identifier);
  let transient = false;

  const note = (where: string, error: { code?: string; message: string }) => {
    if (error.code && BENIGN_PG_CODES.has(error.code)) return;
    transient = true;
    console.error(`[data] fetchPropertyByIdOrSlug ${where}`, safeError(error));
  };

  // 1) Match strict slug (cas majoritaire)
  {
    const { data, error } = await sb
      .from("properties")
      .select("*")
      .eq("slug", identifier)
      .eq("is_published", true)
      .maybeSingle();
    if (!error && data) return { data: data as Property, transient: false };
    if (error) note("slug", error);
  }

  // 2) Match direct sur `id` (UUID Supabase ou identifiant Apimo numérique)
  {
    const { data, error } = await sb
      .from("properties")
      .select("*")
      .eq("id", identifier)
      .eq("is_published", true)
      .maybeSingle();
    if (!error && data) return { data: data as Property, transient: false };
    if (error) note("id", error);
  }

  // 3) Numérique → potentiel apimo_ref / apimo_id
  if (isNumeric) {
    for (const col of ["apimo_ref", "apimo_id"] as const) {
      const { data, error } = await sb
        .from("properties")
        .select("*")
        .eq(col, identifier)
        .eq("is_published", true)
        .maybeSingle();
      if (!error && data) return { data: data as Property, transient: false };
      if (error) note(col, error);
    }
  }

  // 4) Adresse lisible (oct. 2026) : "appartement-duplex-2-chambres-
  //    steinfort-86388715". La reference est le dernier segment : slug
  //    numerique Apimo, ou suffixe de 8 caracteres du slug cree dans l'admin.
  const token = refTokenFromParam(identifier);
  if (token !== identifier.toLowerCase()) {
    const q = sb.from("properties").select("*").eq("is_published", true);
    const { data, error } = await (/^\d+$/.test(token) ? q.eq("slug", token) : q.like("slug", `%-${token}`)).limit(2);
    if (!error && data && data.length === 1) return { data: data[0] as Property, transient: false };
    if (error) note("token", error);
  }

  return { data: null, transient };
}

// Sprint OPTIM-SEO-1 : cache() React — biens/[slug]/page.tsx appelle cette
// fonction à la fois depuis generateMetadata() et depuis le composant de
// page (pour la même requête). Sans ce cache request-scope, chaque visite
// de fiche bien déclencherait 2 aller-retours Supabase identiques.
//
// Audit I46 (dec. 2026) : la fiche est en cache 30 jours. Une panne de la
// base leve donc une exception (comme fetchBlogPostBySlug) : Next.js garde la
// version precedente au lieu de garder un « introuvable ». null = le bien
// n'existe pas ou n'est pas publie, et rien d'autre.
export const fetchPropertyByIdOrSlugStrict = cache(
  async (identifier: string): Promise<Property | null> => {
    let res = await resolvePropertyOnce(identifier);
    if (res.data) return res.data;

    // BUG T1 : on ne renvoie `null` (→ notFound) QUE si la résolution est
    // « propre et vide ». En cas d'échec transitoire, un seul retry après
    // un court délai (cold start Supabase / pic réseau) avant d'abandonner.
    if (res.transient) {
      await sleep(300);
      res = await resolvePropertyOnce(identifier);
      if (res.data) return res.data;
      if (res.transient) {
        console.error(
          `[data] fetchPropertyByIdOrSlug "${identifier}" — échec transitoire après retry`,
        );
        throw new Error("property_unavailable");
      }
    }
    return null;
  },
);

/** Meme lecture, sans exception : une panne donne null (deja journalisee). */
export async function fetchPropertyByIdOrSlug(identifier: string): Promise<Property | null> {
  return fetchPropertyByIdOrSlugStrict(identifier).catch(() => null);
}

// Idem : cache() request-scope, même raison que fetchPropertyByIdOrSlug
// (generateMetadata a besoin de l'image de cover pour openGraph).
// Panne : exception, sinon la fiche resterait 30 jours sans photos.
export const fetchPropertyImages = cache(
  async (propertyId: string): Promise<PropertyImage[]> => {
    const sb = supabaseServer();
    const { data, error } = await sb
      .from("property_images")
      .select("*")
      .eq("property_id", propertyId)
      .order("sort", { ascending: true });
    if (error) {
      console.error("[data] fetchPropertyImages", safeError(error));
      return videOuPanne(error, []);
    }
    return selectPublicImages(safeArray<PropertyImage>(data as PropertyImage[] | null));
  },
);

export async function fetchOffmarketList(
  locale = "fr",
): Promise<PropertyOffmarket[]> {
  return fetchOffmarketListStrict(locale).catch(() => []);
}

/** Meme liste, mais une panne leve une exception (pages en cache et plan du site, audit I113). */
export async function fetchOffmarketListStrict(
  locale = "fr",
): Promise<PropertyOffmarket[]> {
  const sb = supabaseServer();
  // Lecture publique EXCLUSIVEMENT via la VIEW redactée (jamais la table
  // brute côté anon). Sprint sécurisation off-market étape 2.
  const { data, error } = await sb
    .from("properties_offmarket_public")
    .select("*")
    .order("display_order", { ascending: true });
  if (error) {
    console.error("[data] fetchOffmarketList", safeError(error));
    if (baseAbsente()) return [];
    throw new Error("offmarket_list_unavailable");
  }
  return mapPublicRows(data, locale);
}

/**
 * Liste de la page off-market : ordre choisi dans l'admin, puis champ
 * « ordre » des fiches, puis date. Seule cette
 * page l'utilise : les titres numerotes des fiches, ARCOVA et le sitemap
 * gardent la liste sans ordre choisi (aucune page de plus a regenerer).
 * Panne : exception, la page en cache est gardee.
 */
export async function fetchOffmarketListOrdonnee(locale = "fr"): Promise<PropertyOffmarket[]> {
  const positions = await lirePositionsStrict("offmarket");
  if (!positions) return fetchOffmarketListStrict(locale);
  const { data, error } = await supabaseServer().from("properties_offmarket_public").select("*").order("display_order", { ascending: true });
  if (error) {
    console.error("[data] fetchOffmarketListOrdonnee", safeError(error));
    return videOuPanne(error, []);
  }
  const rows = safeArray(data as { id: string; created_at: string | null; display_order: number | null }[] | null);
  return mapPublicRows(appliquerOrdre(positions, rows.map((r) => ({ ...r, source: "offmarket" as const })), "offmarket"), locale);
}

export async function fetchOffmarketById(
  id: string,
  locale = "fr",
): Promise<PropertyOffmarket | null> {
  return fetchOffmarketByIdStrict(id, locale).catch(() => null);
}

/** Meme lecture, mais une panne leve une exception : la fiche est en cache 30 jours (audit I46). */
export async function fetchOffmarketByIdStrict(
  id: string,
  locale = "fr",
): Promise<PropertyOffmarket | null> {
  const sb = supabaseServer();
  // Lecture publique EXCLUSIVEMENT via la VIEW redactée (jamais la table
  // brute). La VIEW filtre deja is_published + status='published' : un id
  // non publié ou inexistant -> maybeSingle renvoie null -> on renvoie null
  // proprement (pas d'erreur). Sprint sécurisation off-market étape 2.
  const { data, error } = await sb
    .from("properties_offmarket_public")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    // Identifiant mal forme : introuvable, ce n'est pas une panne.
    if (error.code && BENIGN_PG_CODES.has(error.code)) return null;
    console.error("[data] fetchOffmarketById", safeError(error));
    throw new Error("offmarket_unavailable");
  }
  if (!data) return null;
  return mapPublicRows([data], locale)[0] ?? null;
}

/**
 * Sprint UI-I18N : helper local pour servir highlights_en/_de selon la
 * locale. Fallback cascade :
 *   highlights_<locale> non-vide -> highlights (base FR) -> null.
 * Note : "fr" lit `highlights` directement (la base est en FR, pas de
 * colonne highlights_fr).
 */
function getLocalizedHighlights(
  r: Record<string, unknown>,
  locale: string,
): string[] | null {
  const loc = ["en", "de"].includes(locale) ? locale : null;
  if (loc) {
    const candidate = r[`highlights_${loc}`];
    if (Array.isArray(candidate) && candidate.length > 0) {
      return candidate as string[];
    }
  }
  return (r.highlights as string[] | null) ?? null;
}

function mapPublicRows(
  rows: unknown[] | null,
  locale = "fr",
): PropertyOffmarket[] {
  if (!rows) return [];
  return rows.map((raw) => {
    const r = raw as Record<string, unknown>;
    return {
      id: String(r.id ?? ""),
      // BUG T5 : titre localisé si title_en/title_de présents (migration
      // 20260518_offmarket_i18n_titles), sinon fallback FR.
      title:
        getLocalizedField(r, "title", locale) ||
        (r.title as string | null) ||
        null,
      internal_ref: (r.reference as string | null) ?? (r.internal_ref as string | null) ?? null,
      country: (r.country as string | null) ?? null,
      city_label:
        (r.city_anonymized as string | null) ??
        (r.city_label as string | null) ??
        null,
      surface_hab:
        (r.surface_habitable as number | null) ??
        (r.surface_hab as number | null) ??
        null,
      surface_terrain: (r.surface_terrain as number | null) ?? null,
      bedrooms:
        (r.chambres as number | null) ?? (r.bedrooms as number | null) ?? null,
      bathrooms:
        (r.salles_de_bain as number | null) ??
        (r.bathrooms as number | null) ??
        null,
      energy_class:
        (r.classe_energetique as string | null) ??
        (r.energy_class as string | null) ??
        null,
      // POL3-5 : NE lit JAMAIS price_label (legacy "Prix sur demande" en
      // dur) ni price_custom_text. Le composant PropertyPrice calcule le
      // libellé à partir des champs bruts (price_on_demand/mode/min/max/
      // estimate). price_display n'est conservé que s'il est numérique ;
      // une chaîne non numérique legacy est ignorée.
      price_display:
        r.price_display == null
          ? null
          : typeof r.price_display === "number"
            ? String(r.price_display)
            : (r.price_display as string),
      // Sprint HTML-RENDERING C4 : utiliser getLocalizedField pour
      // selectionner la variante locale (short_pitch_en/_de,
      // description_en/_de — colonnes ajoutees migration
      // 20260526_offmarket_i18n_full). Fallback cascade : <field>_<locale>
      // -> <field>_fr -> <field>. Permet a la page detail de servir
      // EN/DE sur /en /de au lieu du FR systematique.
      // Les colonnes legacy short_description / full_description (FR
      // uniquement) restent une derniere ligne de defense.
      short_pitch:
        getLocalizedField(r, "short_pitch", locale) ||
        (r.short_description as string | null) ||
        (r.short_pitch as string | null) ||
        null,
      description:
        getLocalizedField(r, "description", locale) ||
        (r.full_description as string | null) ||
        (r.description as string | null) ||
        null,
      // Sprint UI-I18N : highlights traduits via colonnes highlights_en/_de
      // (migration UI-I18N + backfill Mistral). Fallback cascade :
      //   highlights_<locale> non-vide -> base highlights (FR) -> null.
      highlights: getLocalizedHighlights(r, locale),
      cover_image_url: (r.cover_image_url as string | null) ?? null,
      gallery_urls: (r.gallery_urls as string[] | null) ?? null,
      // POL2-10 : tolérant — colonne absente (migration non appliquée)
      // ⇒ undefined ⇒ null ⇒ le composant PropertyVideo ne rend rien.
      video_url: (r.video_url as string | null) ?? null,
      is_published: true,
      display_order: (r.display_order as number | null) ?? null,
      price_mode: (r.price_mode as string | null) ?? null,
      price_estimate: (r.price_estimate as number | null) ?? null,
      price_min: (r.price_min as number | null) ?? null,
      price_max: (r.price_max as number | null) ?? null,
      price_custom_text: (r.price_custom_text as string | null) ?? null,
      // POL2-9 : tolérant — colonne absente (migration non appliquée) ⇒
      // undefined ⇒ null ⇒ traité comme false (prix réel affiché).
      price_on_demand:
        typeof r.price_on_demand === "boolean"
          ? (r.price_on_demand as boolean)
          : null,
      // AJOUT 2026-09-08 : tolérant — colonne absente (migration non
      // appliquée) ⇒ undefined ⇒ null ⇒ la fiche retombe sur "Off-Market"
      // via le fallback côté page.
      transaction:
        r.transaction === "sale" || r.transaction === "rent"
          ? (r.transaction as "sale" | "rent")
          : null,
    };
  });
}

/** Panne : exception, l'accueil en cache est garde. */
export async function fetchPublishedReviews(limit = 12): Promise<Review[]> {
  const sb = supabaseServer();
  const { data, error } = await sb
    .from("reviews")
    .select("id,name,rating,comment,comment_en,comment_de,source_lang,review_date,is_published")
    .eq("is_published", true)
    .order("review_date", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[data] fetchPublishedReviews", safeError(error));
    return videOuPanne(error, []);
  }
  return safeArray<Review>(data as Review[] | null);
}

/** Panne : exception, l'accueil en cache est garde. */
export async function fetchLatestBlogPosts(limit = 3): Promise<BlogPost[]> {
  const sb = supabaseServer();
  const { data, error } = await sb
    .from("blog_posts")
    .select("*")
    .eq("is_published", true)
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[data] fetchLatestBlogPosts", safeError(error));
    return videOuPanne(error, []);
  }
  return safeArray<BlogPost>(data as BlogPost[] | null).map(withLowerSlug);
}

/** Etiquette du bloc "articles lies" (titre, adresse, commune, date de chaque article). */
export const BLOG_RELATED_TAG = "blog-related";
export const BLOG_RELATED_COLUMNS = "slug, commune, published_at, is_published, title_fr, title_en, title_de";

const fetchRelatedPoolCached = unstable_cache(
  async (): Promise<BlogPost[]> => {
    const { data, error } = await supabaseServer().from("blog_posts").select(BLOG_RELATED_COLUMNS).eq("is_published", true).order("published_at", { ascending: false });
    if (error) throw new Error(error.message);
    return safeArray<BlogPost>(data as unknown as BlogPost[] | null);
  },
  ["blog-related-v1"],
  { revalidate: 2592000, tags: [BLOG_RELATED_TAG] },
);

/** Articles publies pour le bloc "articles lies". Leve l'erreur : un bloc vide resterait 30 jours dans la page en cache. */
export async function fetchRelatedPool(): Promise<BlogPost[]> {
  return (await fetchRelatedPoolCached()).map(withLowerSlug);
}

export async function fetchAllBlogPosts(): Promise<BlogPost[]> {
  return fetchAllBlogPostsStrict().catch(() => []);
}

/** Memes articles, mais une panne leve une exception (pages en cache et plan du site, audit I113). */
export async function fetchAllBlogPostsStrict(): Promise<BlogPost[]> {
  const sb = supabaseServer();
  const { data, error } = await sb
    .from("blog_posts")
    .select("*")
    .eq("is_published", true)
    .order("published_at", { ascending: false });
  if (error) {
    console.error("[data] fetchAllBlogPosts", safeError(error));
    if (baseAbsente()) return [];
    throw new Error("blog_posts_unavailable");
  }
  return safeArray<BlogPost>(data as BlogPost[] | null).map(withLowerSlug);
}

// Adresses d'articles en minuscules (oct. 2026) : liens, canonical,
// sitemap et donnees structurees utilisent toujours la forme en minuscules,
// meme si la base contient encore une ancienne adresse avec majuscules
// (Immobilier-Steinfort avant le SQL 26). Les anciennes adresses sont
// redirigees en 301 par le proxy.
function withLowerSlug(p: BlogPost): BlogPost {
  return p.slug ? { ...p, slug: blogSlugLower(p.slug) } : p;
}

/**
 * Article par adresse, sans tenir compte des majuscules : /blog/immobilier-steinfort
 * trouve aussi un article encore enregistre "Immobilier-Steinfort".
 * Adresse renvoyee toujours en minuscules.
 * Une erreur de lecture leve une exception (etape 1) : l'article est en cache,
 * et un "introuvable" du a une panne de la base y resterait 30 jours. Next.js
 * garde alors la version precedente de la page.
 */
export async function fetchBlogPostBySlug(slug: string): Promise<BlogPost | null> {
  const wanted = blogSlugLower(slug);
  const pattern = wanted.replace(/[\\%_]/g, (c) => `\\${c}`);
  const sb = supabaseServer();
  const { data, error } = await sb
    .from("blog_posts")
    .select("*")
    .ilike("slug", pattern)
    .eq("is_published", true)
    .limit(5);
  if (error) {
    console.error("[data] fetchBlogPostBySlug", safeError(error));
    throw new Error("blog_post_unavailable");
  }
  const rows = safeArray<BlogPost>(data as BlogPost[] | null).filter((p) => p.slug && blogSlugLower(p.slug) === wanted);
  // Deux articles ne different que par les majuscules : l'adresse exacte gagne.
  const post = rows.find((p) => p.slug === wanted) ?? rows[0];
  return post ? withLowerSlug(post) : null;
}

// Nov. 2026 : derniere ligne "Statistiques BCE" (lib/pilotage/bce.ts). Les
// anciennes lignes (saisie manuelle de mai 2026, insertions sans mois de
// reference de l'ancienne veille) sont ignorees : en tri decroissant,
// Postgres placait les mois NULL en tete. Sans ligne BCE, les appelants
// passent par effectiveRates (lib/rates.ts) : valeurs de secours datees.
export async function fetchLatestInterestRates(): Promise<InterestRates | null> {
  try {
    return await fetchLatestInterestRatesStrict();
  } catch {
    return null; // deja journalise : valeurs de secours datees
  }
}

/**
 * Meme lecture pour les pages en cache (simulateurs, capacite d'emprunt,
 * rendement locatif). 2 janv. 2027 : une panne de la base pendant la
 * regeneration remettait les valeurs de secours de septembre 2026 dans la page,
 * pour un jour (30 jours pour la capacite d'emprunt), alors qu'un mois plus
 * recent etait enregistre. Panne : exception, la page en cache est gardee.
 * Un mois auquel il manque une des 8 series est passe : le dernier mois complet
 * est rendu, avec sa propre date.
 */
export async function fetchLatestInterestRatesStrict(): Promise<InterestRates | null> {
  const sb = supabaseServer();
  const { data, error } = await sb
    .from("interest_rates")
    .select("id, rates, reference_month, source")
    .eq("source", ECB_SOURCE)
    .not("reference_month", "is", null)
    .order("reference_month", { ascending: false, nullsFirst: false })
    .limit(12);
  if (error) {
    console.error("[data] fetchLatestInterestRates", safeError(error));
    return videOuPanne(error, null);
  }
  return safeArray<InterestRates>(data as InterestRates[] | null).find((r) => tauxComplets(r.rates)) ?? null;
}
