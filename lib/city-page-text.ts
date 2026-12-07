// Texte propre d'une page ville, ligne par ligne (etape 1B, dec. 2026), tel
// que la page publique l'affiche : sert a mesurer l'unicite. Module pur.
import type { City } from "@/lib/cities";
import type { CityText } from "@/lib/city-uniqueness";

export type CityLang = "fr" | "en" | "de";
export const CITY_LANGS: readonly CityLang[] = ["fr", "en", "de"];

/**
 * `extra` : lignes lues en base (experience de Julien, titres des biens et
 * des recherches de la commune, questions frequentes) et textes longs.
 */
export function cityPageText(city: City, lang: CityLang, extra: readonly string[] = []): CityText {
  return {
    slug: city.slug,
    names: [city.name[lang], city.name.fr, city.nameInSentence?.[lang] ?? ""].filter(Boolean),
    lines: [
      // Une phrase par ligne : un groupe de mots ne chevauche jamais deux phrases.
      ...[city.intro[lang], ...extra].flatMap((s) => s.split(/(?<=[.!?])\s+|\n+/)),
      ...(city.highlightsByLang?.[lang] ?? city.highlights),
      ...(city.schools ?? []),
    ].map((l) => l.trim()).filter(Boolean),
  };
}
