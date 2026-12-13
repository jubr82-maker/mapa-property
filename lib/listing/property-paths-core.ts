// Adresses lisibles des fiches de biens (oct. 2026) : memes mots que le
// site (messages listing_model.vocab, listing_model.seo et
// property_types.type). Sans marque "server-only" : utilise aussi par
// proxy.ts (anciennes adresses redirigees directement vers la fiche
// actuelle). Le reste du code passe par lib/listing/property-paths.ts.
import fr from "@/messages/fr.json";
import en from "@/messages/en.json";
import de from "@/messages/de.json";
import type { ListingLang } from "@/lib/listing/listing-data";
import { propertyPath, type ListingSeoVocab, type SeoProperty } from "@/lib/listing/listing-seo";
import type { ListingVocab } from "@/lib/listing/generate";

// Acces statiques (fr.listing_model..., jamais ALL[lang]) : le build ne
// garde que ces parties des messages, le proxy reste leger.
type Ctx = { vocab: ListingVocab; seo: ListingSeoVocab; subtypes: Record<string, string> };
const CTX: Record<ListingLang, Ctx> = {
  fr: { vocab: fr.listing_model.vocab, seo: fr.listing_model.seo, subtypes: fr.property_types.type } as unknown as Ctx,
  en: { vocab: en.listing_model.vocab, seo: en.listing_model.seo, subtypes: en.property_types.type } as unknown as Ctx,
  de: { vocab: de.listing_model.vocab, seo: de.listing_model.seo, subtypes: de.property_types.type } as unknown as Ctx,
};

export function seoContext(lang: ListingLang) {
  const m = CTX[lang];
  return { types: m.vocab.types, titleTx: m.vocab.title_tx, seo: m.seo, subtypes: m.subtypes, vocab: m.vocab };
}

/** Adresse de la fiche dans une langue ("/biens/appartement-duplex-2-chambres-steinfort-86388715"). */
export function propertyPathFor(p: SeoProperty, lang: ListingLang): string {
  const c = seoContext(lang);
  return propertyPath(p, lang, c.types, c.seo, c.subtypes[p.property_type ?? ""]);
}

export function propertyPaths(p: SeoProperty): Record<ListingLang, string> {
  return { fr: propertyPathFor(p, "fr"), en: propertyPathFor(p, "en"), de: propertyPathFor(p, "de") };
}

/** Champs d'un bien qui forment son adresse (ligne de la base, brute). */
export type PathSource = {
  slug: string | null;
  property_type?: string | null;
  transaction?: string | null;
  bedrooms?: number | null;
  surface?: number | null;
  living_surface?: number | null;
  city?: string | null;
  price?: number | null;
  price_on_demand?: boolean | null;
};

/** Ligne de la base vers les champs de l'adresse (null sans slug). */
export function seoPropertyOf(row: PathSource): SeoProperty | null {
  if (!row.slug) return null;
  return {
    slug: row.slug,
    property_type: row.property_type ?? null,
    transaction: row.transaction ?? null,
    bedrooms: row.bedrooms ?? null,
    surface: row.surface ?? null,
    living_surface: row.living_surface ?? null,
    city: row.city ?? null,
    price: row.price ?? null,
    price_on_demand: row.price_on_demand ?? false,
  };
}

/**
 * Adresse canonique d'un bien, par langue (dec. 2026) : SEULE fonction
 * utilisee par le sitemap, la balise canonical, les liens hreflang, les
 * biens similaires et les cartes. Toujours appelee APRES les caches
 * (lib/data.ts), jamais dedans : une adresse ne survit pas a un changement
 * des mots des types de biens.
 */
export function canonicalPropertyPaths(row: PathSource): Record<ListingLang, string> | undefined {
  const p = seoPropertyOf(row);
  return p ? propertyPaths(p) : undefined;
}
