// Familles de champs de la fiche admin (oct. 2026, famille projet en dec.
// 2026), type de mandat, classes energie et pieces des modeles d'annonces.
// Module pur, partage par la fiche admin, les modeles d'annonces et le site.
//
// La liste des types de biens n'est PAS ici : elle vient de la source unique
// lib/taxonomy/property-types.ts, qui donne aussi la famille de chaque type
// (celle de son groupe, sauf exception declaree au type). familyOf la lit.
// Libelles : namespace next-intl admin_properties (family_*) pour les
// familles, property_types pour les groupes et les types.
import { PROPERTY_TYPE_SLUGS, propertyTypeDef } from "../taxonomy/property-types";

export const LISTING_FAMILIES = ["appartement", "maison", "villa", "prestige", "terrain", "projet", "commercial", "parking"] as const;
export type ListingFamily = (typeof LISTING_FAMILIES)[number];

/** Bloc du modele d'annonce : la famille, sauf le penthouse (bloc propre). */
export type TemplateBlock = ListingFamily | "penthouse";

/** Famille de champs d'un type de la taxonomie ; type inconnu : null. */
export function familyOf(propertyType: string | null | undefined): ListingFamily | null {
  return propertyTypeDef(propertyType)?.family ?? null;
}

export function templateBlockOf(propertyType: string | null | undefined): TemplateBlock | null {
  if (propertyType === "penthouse") return "penthouse";
  return familyOf(propertyType);
}

/** Le type est-il un type de la taxonomie (liste deroulante de la fiche) ? */
export function isListingType(v: unknown): v is string {
  return typeof v === "string" && PROPERTY_TYPE_SLUGS.includes(v);
}

/** Type de mandat (colonne properties.mandate_type). */
export const MANDATE_TYPES = ["exclusive", "semi_exclusive", "simple", "autonomous"] as const;
export type MandateType = (typeof MANDATE_TYPES)[number];

export function isMandateType(v: unknown): v is MandateType {
  return typeof v === "string" && (MANDATE_TYPES as readonly string[]).includes(v);
}

/** Classes du passeport energetique luxembourgeois (efficacite et isolation). */
export const ENERGY_CLASSES = ["A+", "A", "B", "C", "D", "E", "F", "G", "H", "I"] as const;

export function isEnergyClass(v: unknown): boolean {
  return typeof v === "string" && (ENERGY_CLASSES as readonly string[]).includes(v);
}

/** Champs de la fiche admin et familles qui les utilisent. */
// Famille projet (neuf et projets, dec. 2026) : surface utile, surface du
// terrain, usage actuel, usage possible, parking, annee et energie. Aucun
// champ "nombre de lots" n'existe dans la fiche.
const RESIDENTIAL: ListingFamily[] = ["appartement", "maison", "villa", "prestige"];
const BUILT: ListingFamily[] = ["appartement", "maison", "villa", "prestige", "commercial", "projet"];
const WITH_LAND: ListingFamily[] = ["maison", "villa", "prestige", "terrain", "projet"];

export const FIELD_FAMILIES: Record<string, ListingFamily[]> = {
  living_surface: RESIDENTIAL,
  usable_surface: BUILT,
  land_surface: WITH_LAND,
  terrace_surface: RESIDENTIAL,
  balcony_surface: ["appartement"],
  garden_surface: ["appartement", "maison", "villa", "prestige"],
  kitchen_surface: RESIDENTIAL,
  bedrooms: RESIDENTIAL,
  bathrooms: RESIDENTIAL,
  douches: RESIDENTIAL,
  wc: ["appartement", "maison", "villa", "prestige", "commercial"],
  bureaux: ["commercial"],
  locaux_stockage: ["commercial", "appartement", "maison", "villa", "prestige"],
  floor: ["appartement", "commercial"],
  has_laundry: RESIDENTIAL,
  has_dressing: RESIDENTIAL,
  has_pool: ["maison", "villa", "prestige"],
  parking: ["appartement", "maison", "villa", "prestige", "commercial", "projet", "parking"],
  energy: BUILT,
  thermal: BUILT,
  ges: BUILT,
  year: BUILT,
  current_use: ["commercial", "terrain", "projet"],
  potential_use: ["commercial", "terrain", "prestige", "projet"],
};

/** Le champ est-il utile a la famille ? Sans type choisi, tout s'affiche. */
export function fieldVisible(field: string, family: ListingFamily | null): boolean {
  if (!family) return true;
  const fams = FIELD_FAMILIES[field];
  return !fams || fams.includes(family);
}

/** Valeur du badge "Exclusivite" en base (BADGE_LABELS de l'admin). */
export const EXCLUSIVE_BADGE = "Exclusivité";

/**
 * Badge public : un bien en mandat exclusif porte le badge "Exclusivite",
 * a la place du badge choisi a la main (taille et position conservees).
 */
export function effectiveBadge(badge: string | null | undefined, mandateType: string | null | undefined): string | null {
  if (mandateType === "exclusive") return EXCLUSIVE_BADGE;
  return badge ?? null;
}

/** Pieces d'un modele modifiables dans Parametres > Modeles d'annonces. */
export const TEMPLATE_PARTS = ["title", "tronc", ...LISTING_FAMILIES, "penthouse", "search_title", "search"] as const;
export type TemplatePart = (typeof TEMPLATE_PARTS)[number];

export function isTemplatePart(v: unknown): v is TemplatePart {
  return typeof v === "string" && (TEMPLATE_PARTS as readonly string[]).includes(v);
}
