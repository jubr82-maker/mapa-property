// Libelles des types de biens (dec. 2026) cote serveur : lus dans les
// messages next-intl (property_types.type.<slug>, property_types.group.<cle>),
// jamais recopies. Pour les modules sans contexte next-intl : donnees
// structurees, recherche en texte libre, Elena, exports, import d'annonce.
// Les composants passent par useTranslations / getTranslations("property_types").
import fr from "@/messages/fr.json";
import en from "@/messages/en.json";
import de from "@/messages/de.json";
import { PROPERTY_TYPES, canonicalPropertyType, type PropertyTypeGroupKey } from "./property-types";

export type TypeLabelLocale = "fr" | "en" | "de";
export const TYPE_LABEL_LOCALES: readonly TypeLabelLocale[] = ["fr", "en", "de"];

type Labels = { group: Record<string, string>; type: Record<string, string> };
const LABELS: Record<TypeLabelLocale, Labels> = {
  fr: fr.property_types as Labels,
  en: en.property_types as Labels,
  de: de.property_types as Labels,
};

const localeOf = (l: string | null | undefined): TypeLabelLocale => (l === "en" || l === "de" ? l : "fr");

/** Libelle d'un type (slug ou ancienne valeur reconnue) ; inconnu : undefined. */
export function propertyTypeLabel(value: string | null | undefined, locale: string = "fr"): string | undefined {
  const slug = canonicalPropertyType(value);
  return slug ? LABELS[localeOf(locale)].type[slug] : undefined;
}

/** Libelle d'un groupe d'affichage. */
export function propertyTypeGroupLabel(key: PropertyTypeGroupKey, locale: string = "fr"): string {
  return LABELS[localeOf(locale)].group[key] ?? key;
}

/**
 * Mots de recherche de chaque type : libelles fr, en, de et synonymes de la
 * taxonomie (bruts : la recherche les normalise).
 */
export function propertyTypeSearchPhrases(): { slug: string; labels: string[]; terms: readonly string[] }[] {
  return PROPERTY_TYPES.map((t) => ({
    slug: t.slug,
    labels: TYPE_LABEL_LOCALES.map((l) => LABELS[l].type[t.slug]).filter((x): x is string => Boolean(x)),
    terms: t.terms,
  }));
}
