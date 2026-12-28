// Adresses lisibles des fiches de biens (oct. 2026), cote serveur : memes
// mots que le site (messages listing_model.vocab, listing_model.seo et
// property_types.type), lus une fois depuis les fichiers de messages.
import "server-only";
import { photoAlt, typeName } from "@/lib/listing/listing-seo";
import { seoContext } from "@/lib/listing/property-paths-core";
import type { ListingLang } from "@/lib/listing/listing-data";
import { formatArea } from "@/lib/listing/language";

export { seoContext, propertyPathFor, propertyPaths, canonicalPropertyPaths, seoPropertyOf, type PathSource } from "@/lib/listing/property-paths-core";

/**
 * Texte alternatif de la photo principale d'un bien, par langue (oct. 2026) :
 * type, localite et surface ("Maison a Steinfort, 180 m2"), jamais d'adresse.
 * La surface distingue deux biens du meme type au meme endroit, montres sur la
 * meme page (H16, 28 dec. 2026). Vide si le type est inconnu (le titre de
 * l'annonce sert alors de repli).
 */
export function coverAlts(p: { property_type?: string | null; city?: string | null; surface?: number | null }): Record<ListingLang, string> {
  const out = {} as Record<ListingLang, string>;
  for (const lang of ["fr", "en", "de"] as ListingLang[]) {
    const c = seoContext(lang);
    const typeLabel = typeName(p.property_type ?? null, lang, c.types, c.subtypes[p.property_type ?? ""]);
    if (!typeLabel) {
      out[lang] = "";
      continue;
    }
    // Meme regle que les photos de la fiche, sans numero de photo.
    const withPhoto = photoAlt({ index: 0, typeLabel, city: p.city ?? null, title: "" }, c.seo);
    const surface = Number(p.surface);
    out[lang] = withPhoto.replace(/,\s*(photo|Foto)\s+1$/, "") + (surface > 0 ? `, ${formatArea(surface, lang)}` : "");
  }
  return out;
}
