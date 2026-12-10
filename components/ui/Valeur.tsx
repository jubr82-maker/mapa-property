// Confort visuel (dec. 2026) : affichage UNIQUE des montants, prix au m²,
// surfaces, pourcentages et dates, sur le site public et dans l'admin.
//
//  - le texte vient du module commun (lib/format/numbers.ts pour les
//    nombres, lib/datetime.ts pour les dates), jamais d'un formatage local ;
//  - classe globale "valeur" (app/globals.css) : white-space: nowrap et
//    chiffres a chasse fixe (font-variant-numeric: tabular-nums). Le nombre
//    et son unite ("10 180 €", "835 m²", "28 févr. 2027") ne se separent
//    jamais, a aucune largeur.
//
// Composant serveur sans etat ni hook : utilisable aussi dans un composant
// client. Pas de classe Tailwind "whitespace-nowrap" : sur telephone, la
// feuille de l'admin remet ces classes en retour a la ligne.
import type { ReactNode } from "react";
import {
  formatDecimal,
  formatNumber,
  formatPercent,
  formatPrice,
  formatPriceCompact,
  formatRateFraction,
  formatSurface,
} from "@/lib/format/numbers";
import { formatDateOnly, formatDateShort, formatDateTime, formatDateTimeShort, formatMonthYear } from "@/lib/datetime";

export type TypeValeur =
  | "prix" // 500000 -> "500 000 €"
  | "prixCentimes" // 1234.5 -> "1 234,50 €"
  | "prixCompact" // 850000 -> "850 k€"
  | "surface" // 835 -> "835 m²"
  | "pourcentage" // 12.5 (en pourcent) -> "12,5 %"
  | "taux" // 0.06 (fraction) -> "6 %"
  | "nombre" // 1234 -> "1 234"
  | "decimal" // 1234.56 -> "1 234,56"
  | "date" // "28 févr. 2027"
  | "dateLongue" // "28 février 2027"
  | "dateHeure" // "28 février 2027 à 14 h 32"
  | "dateHeureCourte" // "28/02/2027 14 h 32"
  | "moisAnnee" // "février 2027"
  | "moisAnneeCourt"; // "févr. 2027"

type Brut = number | string | Date | null | undefined;

function nombre(v: Brut): number | null {
  if (v === null || v === undefined || v === "" || v instanceof Date) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Texte formate d'une valeur ("" si absente ou invalide). */
export function formatValeur(type: TypeValeur, valeur: Brut, locale = "fr", decimales?: number): string {
  switch (type) {
    case "date":
      return formatDateShort(valeur, locale);
    case "dateLongue":
      return formatDateOnly(valeur, locale);
    case "dateHeure":
      return formatDateTime(valeur, locale);
    case "dateHeureCourte":
      return formatDateTimeShort(valeur, locale);
    case "moisAnnee":
      return formatMonthYear(valeur, locale, "long");
    case "moisAnneeCourt":
      return formatMonthYear(valeur, locale, "short");
    default:
      break;
  }
  const n = nombre(valeur);
  if (n === null) return "";
  const opts = decimales === undefined ? undefined : { decimals: decimales };
  switch (type) {
    case "prix":
      return formatPrice(n, locale);
    case "prixCentimes":
      return formatPrice(n, locale, { decimals: 2 });
    case "prixCompact":
      return formatPriceCompact(n, locale);
    case "surface":
      return formatSurface(n, locale);
    case "pourcentage":
      return formatPercent(n, locale, opts);
    case "taux":
      return formatRateFraction(n, locale);
    case "nombre":
      return decimales === undefined ? formatNumber(n, locale) : formatDecimal(n, locale, opts);
    case "decimal":
      return formatDecimal(n, locale, opts);
    default:
      return "";
  }
}

type ValeurProps = {
  /** Valeur brute a formater (avec `type`)... */
  type?: TypeValeur;
  valeur?: Brut;
  /** ...ou texte deja forme (libelle traduit qui porte un nombre). */
  texte?: string | null;
  locale?: string;
  /** Nombre exact de decimales (pourcentage, nombre, decimal). */
  decimales?: number;
  /** Affiche a la place d'une valeur absente. */
  vide?: ReactNode;
  className?: string;
  title?: string;
};

/** Montant, surface, pourcentage ou date : jamais coupe, chiffres alignes. */
export function Valeur({ type, valeur, texte, locale = "fr", decimales, vide = null, className = "", title }: ValeurProps) {
  const contenu = texte ?? (type ? formatValeur(type, valeur, locale, decimales) : "");
  if (!contenu) return <>{vide}</>;
  return (
    <span className={className ? `valeur ${className}` : "valeur"} title={title}>
      {contenu}
    </span>
  );
}

/**
 * Date suivie d'une pastille (« À VENIR ») : la date reste entiere et la
 * pastille passe proprement dessous (classe globale "date-pastille").
 */
export function DateAvecPastille({
  valeur,
  locale = "fr",
  type = "date",
  pastille,
  className = "",
}: {
  valeur: Brut;
  locale?: string;
  type?: TypeValeur;
  pastille?: ReactNode;
  className?: string;
}) {
  if (!pastille) return <Valeur type={type} valeur={valeur} locale={locale} className={className} />;
  return (
    <span className="date-pastille">
      <Valeur type={type} valeur={valeur} locale={locale} className={className} />
      {pastille}
    </span>
  );
}
