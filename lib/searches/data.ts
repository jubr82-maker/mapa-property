// Recherches en cours, lecture du site public (oct. 2026). Client anon :
// la regle d'acces (SQL 18) ne laisse lire que les recherches publiees ou
// trouvees avec l'accord du client, et les droits par colonne que les
// champs publics (PUBLIC_SEARCH_COLUMNS). Table absente : liste vide. Base en
// panne : exception, la page en cache est gardee (lib/lecture-publique.ts).
import { unstable_cache } from "next/cache";
import { videOuPanne } from "@/lib/lecture-publique";
import { supabaseServer } from "@/lib/supabase-server";
import { cityForPlace } from "@/lib/internal-links";
import { placeKey } from "@/lib/geo/lu-place-match";
import { safeError } from "@/lib/security/safe-log";
import { PUBLIC_SEARCH_COLUMNS, PUBLIC_SEARCH_STATUSES, type PublicSearch } from "@/lib/searches/search";

export const SEARCHES_TAG = "property-searches";

// Une erreur leve une exception DANS la fonction mise en cache : rien n'est
// garde, la lecture suivante reessaie (oct. 2026, meme cause que la FAQ :
// une liste vide mise en cache etait reutilisee par les builds suivants).
const fetchSearchesCached = unstable_cache(
  async (): Promise<PublicSearch[]> => {
    const { data, error } = await supabaseServer()
      .from("property_searches")
      .select(PUBLIC_SEARCH_COLUMNS)
      .in("status", PUBLIC_SEARCH_STATUSES as string[])
      .order("published_at", { ascending: false, nullsFirst: false });
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return ((data as unknown as PublicSearch[] | null) ?? []).filter((s) => Array.isArray(s.communes));
  },
  ["property-searches-public-v2"],
  { revalidate: 2592000, tags: [SEARCHES_TAG] }, // secours 30 jours ; etiquette revalidee a chaque enregistrement
);

/** Recherches lisibles ; table absente : liste vide (non mise en cache) ; panne : exception. */
async function fetchSearches(): Promise<PublicSearch[]> {
  try {
    return await fetchSearchesCached();
  } catch (e) {
    console.error("[searches] lecture publique", safeError(e));
    return videOuPanne(e, []);
  }
}

/** Recherches visibles : publiees d'abord, trouvees ensuite. */
export async function fetchPublicSearches(): Promise<PublicSearch[]> {
  const all = await fetchSearches();
  return [...all.filter((s) => s.status === "published"), ...all.filter((s) => s.status === "found")];
}

/**
 * Recherches visibles pour le plan du site (audit I113) : une panne leve une
 * exception, le fichier precedent est garde. Table absente : liste vide.
 */
export async function fetchPublicSearchesStrict(): Promise<PublicSearch[]> {
  try {
    return await fetchSearchesCached();
  } catch (e) {
    if (/property_searches.*(does not exist|schema cache)|could not find the table/i.test(e instanceof Error ? e.message : "")) return [];
    return videOuPanne(e, []);
  }
}

export async function fetchPublicSearch(reference: string): Promise<PublicSearch | null> {
  return (await fetchSearches()).find((s) => s.reference === reference) ?? null;
}

/** Etiquette des recherches d'une commune (oct. 2026, quotas Vercel). */
export function searchesCityTag(citySlug: string): string {
  return `searches-city:${citySlug}`;
}

/** Pages de villes visees par des communes (recherche avant et apres modification). */
export function searchCitySlugs(communes: unknown): string[] {
  const list = Array.isArray(communes) ? communes : [];
  return [...new Set(list.map((c) => (typeof c === "string" ? cityForPlace(c)?.slug : undefined)).filter((s): s is string => Boolean(s)))];
}

/**
 * Communes sans page de ville (etape 1B, phase 3) : cle de l'etiquette de
 * cache, "lieu-<nom sans accents ni espaces>".
 */
export function searchPlaceKeys(communes: unknown): string[] {
  const list = Array.isArray(communes) ? communes : [];
  return [...new Set(list.filter((c): c is string => typeof c === "string" && !cityForPlace(c)).map((c) => placeKey(c)).filter(Boolean).map((k) => `lieu-${k}`))];
}

/**
 * Recherches qui visent la localite d'un bien dont la commune n'a pas de page
 * (Hesperange, Bettembourg...) : meme principe que fetchSearchesForCity, cache
 * par localite. `places` : localite du bien et sa commune.
 */
export async function fetchSearchesForPlace(places: (string | null | undefined)[]): Promise<PublicSearch[]> {
  const keys = searchPlaceKeys(places);
  if (!keys.length) return [];
  try {
    return await unstable_cache(
      async (): Promise<PublicSearch[]> => {
        const { data, error } = await supabaseServer()
          .from("property_searches")
          .select(PUBLIC_SEARCH_COLUMNS)
          .eq("status", "published")
          .order("published_at", { ascending: false, nullsFirst: false });
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
        return ((data as unknown as PublicSearch[] | null) ?? []).filter((s) => searchPlaceKeys(s.communes).some((k) => keys.includes(k)));
      },
      ["property-searches-place-v1", ...keys],
      { revalidate: 2592000, tags: keys.map(searchesCityTag) },
    )();
  } catch (e) {
    console.error("[searches] lecture publique (localite)", safeError(e));
    return videOuPanne(e, []);
  }
}

/**
 * Recherches qui visent une commune (page de la commune et fiches de ses
 * biens). Cache PAR COMMUNE (oct. 2026, quotas Vercel) : modifier une
 * recherche ne rafraichit que les communes qu'elle vise, plus jamais toutes
 * les pages de villes et toutes les fiches.
 */
export async function fetchSearchesForCity(citySlug: string): Promise<PublicSearch[]> {
  try {
    return await unstable_cache(
      async (): Promise<PublicSearch[]> => {
        const { data, error } = await supabaseServer()
          .from("property_searches")
          .select(PUBLIC_SEARCH_COLUMNS)
          .eq("status", "published")
          .order("published_at", { ascending: false, nullsFirst: false });
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
        return ((data as unknown as PublicSearch[] | null) ?? []).filter((s) => Array.isArray(s.communes) && s.communes.some((c) => cityForPlace(c)?.slug === citySlug));
      },
      ["property-searches-city-v1", citySlug],
      { revalidate: 2592000, tags: [searchesCityTag(citySlug)] }, // secours 30 jours ; etiquette revalidee a chaque enregistrement
    )();
  } catch (e) {
    console.error("[searches] lecture publique (commune)", safeError(e));
    return videOuPanne(e, []);
  }
}
