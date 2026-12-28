// lib/format/numbers.ts : formatage partagé des prix et surfaces pour
// TOUT le rendu HTML/texte du site (fiches publiques, listes admin,
// e-mails). Une seule définition, utilisée partout, pour remplacer les
// définitions concurrentes historiques (PropertyCard, PropertyPrice,
// pages admin mandats/offmarket/estimations, e-mails d'estimation…).
//
// Utilise Intl.NumberFormat natif (jamais de regroupement fait main) :
// espace insécable en français (fr-FR), point en allemand (de-LU), virgule
// en anglais (en-IE, style € préfixé déjà retenu par ce projet).
//
// EXCEPTION DÉLIBÉRÉE — exports PDF : lib/admin/exports/format.ts garde
// son propre formatteur (espace ASCII construite à la main), PAS celui-ci.
// Raison documentée dans ce fichier (2026-09-22) : Intl.NumberFormat("fr-FR")
// produit une espace fine insécable (U+202F) que les polices standard PDF
// (encodage WinAnsi, pdfkit) n'affichent pas correctement ("700 /000 €").
// Unifier aveuglément aurait réintroduit ce bug déjà corrigé — cf. rapport
// de mission "surfaces décimales, formats de nombres...".

export type UILocale = "fr" | "en" | "de";

function normalizeLocale(locale: string): UILocale {
  return locale === "en" || locale === "de" ? locale : "fr";
}

// fr → "500 000 €" (espace insécable, convention française).
// en → "€500,000" (virgule, € préfixé — style déjà retenu par ce projet,
//      cf. ancien commentaire de components/property/PropertyPrice.tsx).
// de → "500.000 €" (point, convention allemande/luxembourgeoise).
const PRICE_LOCALE: Record<UILocale, string> = {
  fr: "fr-FR",
  en: "en-IE",
  de: "de-LU",
};

// Même convention de séparateur que les prix, sans devise.
const NUMBER_LOCALE: Record<UILocale, string> = {
  fr: "fr-FR",
  en: "en-US",
  de: "de-LU",
};

const ON_DEMAND_LABEL: Record<UILocale, string> = {
  fr: "Prix sur demande",
  en: "Price on request",
  de: "Preis auf Anfrage",
};

export function priceOnDemandLabel(locale: string): string {
  return ON_DEMAND_LABEL[normalizeLocale(locale)];
}

// Suffixe des loyers (10 dec. 2026) : « / mois » etait affiche tel quel en
// anglais et en allemand. Memes textes que status_banner.card_per_month.
const PER_MONTH_SUFFIX: Record<UILocale, string> = {
  fr: " / mois",
  en: " / month",
  de: " / Monat",
};

export function perMonthSuffix(locale: string): string {
  return PER_MONTH_SUFFIX[normalizeLocale(locale)];
}

/** Espace insecable (U+00A0) : jamais de coupure entre un nombre et son unite. */
export const NBSP = "\u00a0";

/**
 * 500000 → "500 000 €" (fr) / "€500,000" (en) / "500.000 €" (de).
 * decimals: 2 pour les montants au centime ("1 234,50 €" : commissions,
 * remunerations).
 */
export function formatPrice(value: number, locale: string, options?: { decimals?: 0 | 2 }): string {
  const decimals = options?.decimals ?? 0;
  const nf = new Intl.NumberFormat(PRICE_LOCALE[normalizeLocale(locale)], {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  });
  return nf.format(value);
}

/**
 * Montant abrege : 850000 → "850 k€" (fr), "€850K" (en), "850.000 €" (de :
 * Intl n'abrege pas les milliers en allemand) ; 2400000 → "2,4 M€" (fr).
 * Espaces insecables (Intl) : l'unite ne se separe jamais du nombre.
 */
export function formatPriceCompact(value: number, locale: string): string {
  return new Intl.NumberFormat(PRICE_LOCALE[normalizeLocale(locale)], {
    style: "currency",
    currency: "EUR",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

/**
 * 186 → "186 m²" ; 136.9 → "136,9 m²" (fr) — jusqu'à 2 décimales, sans
 * zéro superflu (maximumFractionDigits seul, pas de minimum). Passer
 * withUnit:false pour la seule valeur numérique (ex. libellé qui porte
 * déjà "(m²)" lui-même, cf. fiches mandats admin).
 */
export function formatSurface(
  value: number,
  locale: string,
  options?: { withUnit?: boolean },
): string {
  const nf = new Intl.NumberFormat(NUMBER_LOCALE[normalizeLocale(locale)], {
    maximumFractionDigits: 2,
  });
  const formatted = nf.format(value);
  // Espace insecable avant "m²" : l'unite ne passe jamais seule a la ligne.
  return options?.withUnit === false ? formatted : `${formatted}${NBSP}m²`;
}

/**
 * Taux stocke en FRACTION (0.06) -> "6 %" (fr) / "6%" (en) / "6 %" (de),
 * jusqu'a 3 decimales sans zero superflu (0.00715 -> "0,715 %").
 * Bug corrige (oct. 2026) : le plan de financement affichait la fraction
 * suivie de "%" ("0.06 %" pour 6 %). Les moteurs lib/acquisition/countries
 * stockent tous leurs taux en fraction.
 */
export function formatRateFraction(fraction: number, locale: string): string {
  return new Intl.NumberFormat(NUMBER_LOCALE[normalizeLocale(locale)], {
    style: "percent",
    maximumFractionDigits: 3,
  }).format(fraction);
}

/**
 * Pourcentage donne EN POURCENT (12.5 → "12,5 %" fr, "12.5%" en,
 * "12,5 %" de), jusqu'a `maxDecimals` decimales sans zero superflu, ou
 * exactement `decimals` decimales si fourni (taux d'interet "3,25 %").
 * Pour une fraction (0.06), voir formatRateFraction.
 */
export function formatPercent(value: number, locale: string, options?: { maxDecimals?: number; decimals?: number }): string {
  const max = options?.decimals ?? options?.maxDecimals ?? 2;
  return new Intl.NumberFormat(NUMBER_LOCALE[normalizeLocale(locale)], {
    style: "percent",
    maximumFractionDigits: max,
    minimumFractionDigits: options?.decimals ?? 0,
  }).format(value / 100);
}

/** Nombre decimal sans unite (1234.5 → "1 234,5" fr), meme convention de separateur. */
export function formatDecimal(value: number, locale: string, options?: { maxDecimals?: number; decimals?: number }): string {
  const max = options?.decimals ?? options?.maxDecimals ?? 2;
  return new Intl.NumberFormat(NUMBER_LOCALE[normalizeLocale(locale)], {
    maximumFractionDigits: max,
    minimumFractionDigits: options?.decimals ?? 0,
  }).format(value);
}

/**
 * Nombre suivi d'une unite libre ("1,5 s", "12 ares", "€/m²") : espace
 * insecable entre les deux, l'unite ne passe jamais seule a la ligne.
 */
export function formatWithUnit(value: number, unit: string, locale: string, options?: { maxDecimals?: number; decimals?: number }): string {
  return `${formatDecimal(value, locale, options)}${NBSP}${unit}`;
}

/**
 * Valeur deja formatee inseree dans une phrase traduite (date "1 janvier
 * 2026", montant) : espaces ordinaires remplacees par des espaces
 * insecables, la valeur ne se coupe jamais en fin de ligne.
 */
export function insecable(texte: string): string {
  return texte.replace(/ /g, NBSP);
}

/** Nombre simple (compteurs, etc.), sans unité, même convention de séparateur. */
export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(NUMBER_LOCALE[normalizeLocale(locale)], {
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * Valeur d'un champ de saisie : "1234,56" (virgule decimale, sans separateur
 * de milliers, pour etre relue par parseDecimalInput). Pas un affichage.
 */
export function formatInputDecimal(value: number, decimals = 2): string {
  return value.toFixed(decimals).replace(".", ",");
}

/**
 * Convertit une saisie utilisateur tolérante (virgule OU point comme
 * séparateur décimal, espaces superflus) en nombre fini, arrondi à 2
 * décimales — ou null si vide/non numérique. Utilisé par les champs de
 * surface de l'administration (mission "surfaces décimales").
 */
export function parseDecimalInput(raw: string): number | null {
  // \s comprend les espaces insecables (« 1 234,5 » copie d'une page).
  const trimmed = raw.replace(/\s/g, "");
  if (!trimmed) return null;
  const normalized = trimmed.replace(",", ".");
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}
