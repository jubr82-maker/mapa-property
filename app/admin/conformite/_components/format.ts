// Chantier 2B (dec. 2026) : formats d'affichage de l'espace conformite
// (dates, nombres, montants), selon la langue de l'ecran. Fichier pur.
// Confort visuel (dec. 2026) : simple passage vers le module commun
// (lib/datetime.ts, lib/format/numbers.ts), plus aucun formatage local.
import { formatDateNumeric, formatDateOnly, formatDateTime, formatDateTimeShort } from "@/lib/datetime";
import { formatDecimal, formatPriceCompact, insecable } from "@/lib/format/numbers";

/** Date AAAA-MM-JJ (ou horodatage) en jj/mm/aaaa. */
export function dateCourte(s: string | null | undefined, locale: string): string {
  return formatDateNumeric(s, locale);
}

/** Date AAAA-MM-JJ en toutes lettres : 10 décembre 2026. */
export function dateLongue(s: string | null | undefined, locale: string): string {
  return insecable(formatDateOnly(s, locale));
}

// Finitions (dec. 2026) : date et heure d'un seul tenant (espaces
// insecables) : « 10 décembre 2026 à 6 h 00 » ne se coupe jamais.
export function dateHeure(s: string | null | undefined, locale: string): string {
  return insecable(formatDateTime(s, locale));
}

export function dateHeureCourte(s: string | null | undefined, locale: string): string {
  return insecable(formatDateTimeShort(s, locale));
}

export function nombre(n: number, locale: string, decimales = 0): string {
  return formatDecimal(n, locale, { maxDecimals: decimales });
}

/** Montant court : 2,4 M€ ; 850 k€. */
export function montantCourt(n: number, locale: string): string {
  return formatPriceCompact(n, locale);
}
