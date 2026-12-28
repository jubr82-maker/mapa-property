export type MandateType = "exclusif" | "semi-exclusif" | "simple" | "autonome" | "recherche";

/**
 * Reglages des mandats. Tous les textes (taux, note, duree, bouton, message
 * du formulaire) sont dans messages/{fr,en,de}.json, espace mandate_common,
 * avec la cle de mandateKey() (27 dec. 2026).
 */
export interface MandateConfig {
  slug: MandateType;
  formType: string;
  servicesIncluded: number; // count, content via i18n
  servicesExcluded: number;
  highlights: number;
}

export const MANDATES: Record<MandateType, MandateConfig> = {
  exclusif: {
    slug: "exclusif",
    formType: "mandate_exclusive",
    servicesIncluded: 6,
    servicesExcluded: 1,
    highlights: 4,
  },
  "semi-exclusif": {
    slug: "semi-exclusif",
    formType: "mandate_semi",
    servicesIncluded: 5,
    servicesExcluded: 2,
    highlights: 3,
  },
  simple: {
    slug: "simple",
    formType: "mandate_simple",
    servicesIncluded: 4,
    servicesExcluded: 3,
    highlights: 3,
  },
  autonome: {
    slug: "autonome",
    formType: "mandate_autonomous",
    servicesIncluded: 3,
    servicesExcluded: 5,
    highlights: 3,
  },
  recherche: {
    slug: "recherche",
    formType: "search_mandate",
    servicesIncluded: 6,
    servicesExcluded: 0,
    highlights: 4,
  },
};

/**
 * Taux des mandats de vente, en pourcent hors TVA, pour les cartes de
 * l'accueil. scripts/test-audit-7-lisibilite.mts verifie que ce sont ceux de
 * lib/legal/honoraires.ts (audit du 28 dec. 2026, I25).
 */
export const TAUX_VENTE = { exclusif: 3, "semi-exclusif": 4, simple: 5, autonome: 1 } as const satisfies Partial<Record<MandateType, number>>;

export const ALL_MANDATE_SLUGS: MandateType[] = [
  "exclusif",
  "semi-exclusif",
  "simple",
  "autonome",
  "recherche",
];

/** Fin des cles de traduction : semi-exclusif devient semi_exclusif. */
export function mandateKey(slug: MandateType): string {
  return slug.replace("-", "_");
}
