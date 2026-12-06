// Une seule surface principale par type de bien (etape 0, dec. 2026,
// decision de Julien) : habitable pour un logement, utile pour un commerce
// ou un bureau, terrain pour un terrain. La colonne `surface` (lue par les
// cartes, la recherche et les donnees Google) recoit la meme valeur a
// l'enregistrement ; elle reste en base, sans champ a l'ecran.
// Module pur (formulaire, fiche publique, tests, SQL 44 reproduit la regle).
import { familyOf, type ListingFamily } from "@/lib/listing/families";

export type MainSurfaceField = "living_surface" | "usable_surface" | "land_surface";

export function mainSurfaceField(family: ListingFamily | null): MainSurfaceField {
  if (family === "commercial" || family === "parking") return "usable_surface";
  if (family === "terrain") return "land_surface";
  return "living_surface";
}

export function mainSurfaceFieldOf(propertyType: string | null | undefined): MainSurfaceField {
  return mainSurfaceField(familyOf(propertyType));
}

type Surfaces = { surface?: number | null; living_surface?: number | null; usable_surface?: number | null; land_surface?: number | null };

/** Surface principale d'un bien : son champ, sinon l'ancienne surface de reference. */
export function mainSurfaceValue(p: Surfaces & { property_type?: string | null }): number | null {
  const v = p[mainSurfaceFieldOf(p.property_type)];
  if (typeof v === "number" && v > 0) return v;
  return typeof p.surface === "number" && p.surface > 0 ? p.surface : null;
}
