// Chantier 2B (dec. 2026) : formats d'affichage de l'espace conformite
// (dates, nombres, montants), selon la langue de l'ecran. Fichier pur.
import { formatDateTime, formatDateTimeShort } from "@/lib/datetime";

/** Date AAAA-MM-JJ (ou horodatage) en jj/mm/aaaa. */
export function dateCourte(s: string | null | undefined, locale: string): string {
  if (!s) return "";
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00Z`) : new Date(s);
  if (Number.isNaN(jour.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Luxembourg" }).format(jour);
}

/** Date AAAA-MM-JJ en toutes lettres : 10 décembre 2026. */
export function dateLongue(s: string | null | undefined, locale: string): string {
  if (!s) return "";
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00Z`) : new Date(s);
  if (Number.isNaN(jour.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Luxembourg" }).format(jour);
}

export function dateHeure(s: string | null | undefined, locale: string): string {
  return formatDateTime(s, locale);
}

export function dateHeureCourte(s: string | null | undefined, locale: string): string {
  return formatDateTimeShort(s, locale);
}

export function nombre(n: number, locale: string, decimales = 0): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: decimales, minimumFractionDigits: 0 }).format(n);
}

/** Montant court : 2,4 M€ ; 850 k€. */
export function montantCourt(n: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 }).format(n);
}
