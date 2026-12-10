// Catalogue UI des types de biens du filtre du site, calcule depuis
// lib/taxonomy/property-types.ts (source de verite unique) :
//   - groupes ordonnes selon les groupes d'affichage de la taxonomie
//   - sous-types par groupe, cle i18n = valeur de match = slug taxonomie
//
// Libelles : property_types.group.<groupKey> et property_types.type.<key>.
// La valeur de match est stockee dans l'URL (?types=studio,villa) et
// passee a matchesTypeQuery cote filtrage.

import { PROPERTY_TYPE_GROUPS } from "./taxonomy/property-types";
import type { TypeGroup } from "./property-types";

export interface SubtypeEntry {
  /** Clé i18n stable = slug taxonomie. */
  key: string;
  /** Valeur de match = slug taxonomie (identique à `key`). */
  value: string;
}

export interface CategoryEntry {
  group: TypeGroup;
  /** Clé i18n pour le label catégorie (property_types.group.<groupKey>). */
  groupKey: string;
  subtypes: SubtypeEntry[];
}

export const TYPE_CATALOG: CategoryEntry[] = PROPERTY_TYPE_GROUPS.map((g) => ({
  group: g.key,
  groupKey: g.key,
  subtypes: g.types.map((t) => ({ key: t.slug, value: t.slug })),
}));

/** Retourne toutes les valeurs de match (slugs) d'un groupe. */
export function valuesForGroup(group: TypeGroup): string[] {
  const cat = TYPE_CATALOG.find((c) => c.group === group);
  return cat ? cat.subtypes.map((s) => s.value) : [];
}

/** Liste exhaustive (dédupliquée) de toutes les valeurs du catalogue. */
export function allCatalogValues(): string[] {
  const set = new Set<string>();
  for (const cat of TYPE_CATALOG) {
    for (const s of cat.subtypes) set.add(s.value);
  }
  return [...set];
}
