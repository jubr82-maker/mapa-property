// Mesure d'audience (28 dec. 2026) : ce qui a le droit de sortir du
// navigateur vers Vercel, Google Analytics et notre table de suivi.
//  - avantEnvoi : filtre donne a Vercel Analytics et Speed Insights. Leurs
//    scripts restent dans la page apres un retrait de l'accord ; ce filtre
//    relit l'accord a chaque envoi et rend null sans lui, ou sur une page a
//    jeton personnel ;
//  - rechercheMesuree : seulement les filtres connus de la liste des biens,
//    avec une valeur attendue. Jamais le texte libre (q) ni la ville saisie
//    (city) : un visiteur peut y ecrire un nom ou un numero.
import { estPageAJeton } from "@/lib/consent/pages-a-jeton";
import { hasStatsConsent } from "@/lib/consent/store";

const MOTS = /^[a-z][a-z_-]{1,30}(?:,[a-z][a-z_-]{1,30}){0,20}$/;
const NOMBRE = /^\d{1,9}$/;
const CAMPAGNE = /^[A-Za-z0-9_.-]{1,60}$/;

const FILTRES: Record<string, RegExp> = {
  transaction: /^(?:sale|rent|offmarket)$/,
  pays: /^(?:LU|FR|autre|tous)$/,
  country: /^[A-Za-z]{2}$/,
  near: /^1$/,
  zone: MOTS,
  type: MOTS,
  types: MOTS,
  equip: MOTS,
  budget_min: NOMBRE,
  budget_max: NOMBRE,
  min_bedrooms: NOMBRE,
  min_surface: NOMBRE,
  utm_source: CAMPAGNE,
  utm_medium: CAMPAGNE,
  utm_campaign: CAMPAGNE,
};

/** Partie « ?... » d'une adresse, reduite aux filtres connus ("" si rien). */
export function rechercheMesuree(recherche: string): string {
  const garde = new URLSearchParams();
  for (const [cle, valeur] of new URLSearchParams(recherche)) if (Object.hasOwn(FILTRES, cle) && FILTRES[cle].test(valeur)) garde.append(cle, valeur);
  const s = garde.toString();
  return s ? `?${s}` : "";
}

/** Adresse complete reduite aux filtres connus, sans ancre ; "" si illisible. */
export function adresseMesuree(adresse: string): string {
  try {
    const u = new URL(adresse);
    return `${u.origin}${u.pathname}${rechercheMesuree(u.search)}`;
  } catch {
    return "";
  }
}

/** Filtre « beforeSend » de Vercel Analytics et Speed Insights. */
export function avantEnvoi<E extends { url: string }>(evenement: E): E | null {
  if (!hasStatsConsent() || estPageAJeton(evenement.url)) return null;
  const url = adresseMesuree(evenement.url);
  return url ? { ...evenement, url } : null;
}
