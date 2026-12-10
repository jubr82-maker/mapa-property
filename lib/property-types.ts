// lib/property-types.ts — dérivé de lib/taxonomy/property-types.ts (source de
// vérité unique). Regroupe les slugs de la taxonomie par groupe d'affichage
// (TYPE_GROUPS) et fournit la recherche hiérarchique (matchesTypeQuery) :
// un type LARGE (ex. "appartement") remonte lui-même ET tous ses enfants
// (studio, penthouse, loft, duplex, triplex) ; un type PRÉCIS (ex.
// "penthouse") ne remonte que lui-même. Utilisé par la recherche
// (SearchBar / FilterBar / TypeFilterMultiSelect / filtrage biens).
//
// Pur, sans dépendance runtime hors lib/taxonomy, testable isolément
// (scripts/test-property-types.mjs).

import {
  PROPERTY_TYPE_GROUPS,
  PROPERTY_TYPE_GROUP_KEYS,
  expandType,
  type PropertyTypeGroupKey,
} from "./taxonomy/property-types";

/** Slugs de chaque groupe d'affichage, calcules depuis la taxonomie. */
export const TYPE_GROUPS = Object.fromEntries(
  PROPERTY_TYPE_GROUPS.map((g) => [g.key, g.types.map((t) => t.slug)] as const),
) as unknown as Record<PropertyTypeGroupKey, readonly string[]>;

export type TypeGroup = PropertyTypeGroupKey;

// Normalisation : minuscules, accents retirés, espaces/underscores/
// apostrophes -> tiret. Aligne toute variante de format (legacy Apimo,
// query Eléna avec underscores, saisie humaine) sur le slug kebab-case
// canonique de la taxonomie (ex. "Maison jumelée" / "maison_jumelee" /
// "maison-jumelee" -> "maison-jumelee").
const norm = (s: string | null | undefined): string =>
  (s ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[\s_'’‘]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * Famille (groupe) d'un type, ou null si type inconnu/vide.
 */
export function getTypeGroup(type: string | null | undefined): TypeGroup | null {
  const t = norm(type);
  if (!t) return null;
  for (const group of PROPERTY_TYPE_GROUP_KEYS) {
    if (TYPE_GROUPS[group].includes(t)) return group;
  }
  return null;
}

/**
 * Types équivalents d'un type donné pour la recherche : lui-même + ses
 * enfants s'il est un type large (cf. expandType), lui seul sinon.
 */
export function getEquivalentTypes(type: string | null | undefined): string[] {
  const t = norm(type);
  return t ? expandType(t) : [];
}

/**
 * Le type d'un bien matche-t-il un type recherché ?
 *
 * Règle hiérarchique unique, identique en requête simple (string, legacy
 * ?type=) et en multi-select (string[], UI actuelle) : chaque terme de
 * requête est élargi indépendamment via expandType avant comparaison.
 * - type LARGE (ex. "appartement") -> remonte lui-même ET tous ses enfants.
 * - type PRÉCIS (ex. "penthouse") -> remonte SEULEMENT ce type.
 *
 * Cas limites : queryType vide/null/[] -> true (pas de filtre).
 * propertyType vide/null + queryType présent -> false.
 */
export function matchesTypeQuery(
  propertyType: string | null | undefined,
  queryType: string | string[] | null | undefined,
): boolean {
  if (queryType == null) return true;
  const p = norm(propertyType);
  if (Array.isArray(queryType)) {
    if (queryType.length === 0) return true;
    if (!p) return false;
    return queryType.some((q) => expandType(norm(q)).includes(p));
  }
  const q = norm(queryType);
  if (!q) return true;
  if (!p) return false;
  return expandType(q).includes(p);
}
