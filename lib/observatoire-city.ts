// Prix de l'Observatoire de l'Habitat d'une page ville (etape 1B, dec. 2026).
// Valeurs officielles du depot (lib/data/luxembourg-prices.ts), jamais les
// valeurs estimees ni decotees. Luxembourg-Ville et communes : prix des actes
// notaries et prix annonces ; quartier de la capitale : prix annonces du
// quartier seulement. Aucune donnee : liste vide, la section ne s'affiche pas.
import type { City } from "@/lib/cities";
import { LUXEMBOURG_COMMUNES_PRICES, VDL_QUARTIERS_PRICES } from "@/lib/data/luxembourg-prices";
import { LUXEMBOURG_CITY_SLUG, placeKey } from "@/lib/geo/lu-place-match";

/** Annee des prix et date de publication (en-tete de luxembourg-prices.ts). */
export const OBSERVATOIRE_YEAR = 2025;
export const OBSERVATOIRE_PUBLISHED = "2026-03-26";
export const OBSERVATOIRE_URL = "https://data.public.lu";

export type ObservatoirePrice = {
  kind: "existing" | "new_build" | "asking_flat" | "asking_house";
  /** Prix moyen au m2, arrondi a l'euro. */
  avg: number;
  /** Ventes notariees ou annonces comptees ; null si inconnu. */
  count: number | null;
};

const price = (kind: ObservatoirePrice["kind"], avg: number | null | undefined, count: number | null | undefined): ObservatoirePrice[] =>
  typeof avg === "number" && avg > 0 ? [{ kind, avg: Math.round(avg), count: typeof count === "number" && count > 0 ? count : null }] : [];

export function observatoirePrices(city: City): ObservatoirePrice[] {
  if (city.country !== "LU") return [];
  const key = placeKey(city.slug === LUXEMBOURG_CITY_SLUG ? "Luxembourg" : city.name.fr);
  const commune = LUXEMBOURG_COMMUNES_PRICES.find((c) => placeKey(c.commune) === key);
  if (commune) {
    return [
      ...price("existing", commune.real_existing_avg_m2, commune.real_existing_count),
      ...price("new_build", commune.real_vefa_avg_m2, commune.real_vefa_count),
      ...price("asking_flat", commune.announced_appart_avg_m2, commune.announced_appart_count),
      ...price("asking_house", commune.announced_maison_avg_m2, commune.announced_maison_count),
    ];
  }
  const q = VDL_QUARTIERS_PRICES.find((x) => placeKey(x.quartier) === key);
  return q ? [...price("asking_flat", q.announced_appart_avg_m2, q.announced_appart_count), ...price("asking_house", q.announced_maison_avg_m2, q.announced_maison_count)] : [];
}
