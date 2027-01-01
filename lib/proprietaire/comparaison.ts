// Espace proprietaire (janv. 2027) : prix officiels au m2 de la commune du
// bien, d'apres l'Observatoire de l'Habitat deja dans le site. Module pur.
// Jamais une annonce reprise chez un concurrent, jamais une valeur estimee ou
// decotee. Pas de donnee officielle pour ce bien : null, pas de bloc.
//   - appartement : prix des actes notaries, 12 mois glissants ;
//   - maison ou villa : l'Observatoire ne publie que des prix annonces.
import { LUXEMBOURG_COMMUNES_PRICES } from "@/lib/data/luxembourg-prices";
import { normaliserCommune, OBSERVATOIRE_APPARTEMENTS_PERIODE, OBSERVATOIRE_APPARTEMENTS_PUBLIE_LE, prixAppartementsCommune } from "@/lib/data/observatoire-appartements";
import { isLuCountry } from "@/lib/geo/lu-place-match";
import { familyOf } from "@/lib/listing/families";
import { mainSurfaceValue } from "@/lib/listing/main-surface";
import { OBSERVATOIRE_PUBLISHED, OBSERVATOIRE_YEAR } from "@/lib/observatoire-city";
import { luPlaceOfProperty } from "@/lib/search/places";

export type BienCompare = {
  transaction: string | null; property_type: string | null; country: string | null; city: string | null; commune: string | null;
  price: number | null; price_on_demand: boolean; surface: number | null; living_surface: number | null; usable_surface: number | null; land_surface: number | null;
};
export type LigneOfficielle = { genre: "appart_existant" | "appart_neuf" | "maison_annonce"; prix: number; bas: number | null; haut: number | null; n: number | null };
export type Comparaison = { commune: string; lignes: LigneOfficielle[]; /** Prix demande divise par la surface ; null si l'un des deux manque. */ bienM2: number | null; surface: number | null; du: string; au: string; publieLe: string };

export function comparer(b: BienCompare): Comparaison | null {
  if (b.transaction !== "sale" || !isLuCountry(b.country)) return null;
  const commune = luPlaceOfProperty(b.city, b.commune)?.commune;
  if (!commune) return null;
  const famille = familyOf(b.property_type);
  const surface = mainSurfaceValue(b);
  const bienM2 = surface && b.price && b.price > 0 && !b.price_on_demand ? Math.round(b.price / surface) : null;
  if (famille === "appartement") {
    const c = prixAppartementsCommune(commune);
    const lignes: LigneOfficielle[] = [];
    if (c?.existant_m2) lignes.push({ genre: "appart_existant", prix: Math.round(c.existant_m2), bas: c.existant_fourchette?.[0] ?? null, haut: c.existant_fourchette?.[1] ?? null, n: c.existant_ventes });
    if (c?.vefa_m2) lignes.push({ genre: "appart_neuf", prix: Math.round(c.vefa_m2), bas: c.vefa_fourchette?.[0] ?? null, haut: c.vefa_fourchette?.[1] ?? null, n: c.vefa_ventes });
    const [du, au] = OBSERVATOIRE_APPARTEMENTS_PERIODE.split("/");
    return lignes.length ? { commune, lignes, bienM2, surface, du, au, publieLe: OBSERVATOIRE_APPARTEMENTS_PUBLIE_LE } : null;
  }
  if (famille === "maison" || famille === "villa") {
    const c = LUXEMBOURG_COMMUNES_PRICES.find((x) => normaliserCommune(x.commune) === normaliserCommune(commune));
    if (!c?.announced_maison_avg_m2) return null;
    return { commune, lignes: [{ genre: "maison_annonce", prix: Math.round(c.announced_maison_avg_m2), bas: null, haut: null, n: c.announced_maison_count ?? null }], bienM2, surface, du: `${OBSERVATOIRE_YEAR}-01-01`, au: `${OBSERVATOIRE_YEAR}-12-31`, publieLe: OBSERVATOIRE_PUBLISHED };
  }
  return null;
}
