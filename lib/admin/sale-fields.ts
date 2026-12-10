// Ventes realisees (oct. 2026) : types et champs du formulaire. Module pur,
// partage par le formulaire (app/admin/ventes-realisees/SaleForm.tsx) et la
// validation serveur (lib/admin/sales-auth.ts).
//
// Types : la liste unique des types de biens (lib/taxonomy/property-types.ts),
// memes libelles que partout (property_types). Les anciennes valeurs des
// ventes deja enregistrees (maison, immeuble) sont des types de cette liste.
import { familyOf, isListingType, type ListingFamily } from "@/lib/listing/families";

export function isSaleType(v: unknown): v is string {
  return isListingType(v);
}

export function saleFamily(type: string | null | undefined): ListingFamily | null {
  return familyOf(type);
}

export type SaleField = "surface_habitable" | "surface_terrain" | "chambres" | "classe_energie" | "annee_construction" | "etat";
export type FieldRule = "required" | "optional" | "hidden";

const RESIDENTIAL: Record<SaleField, FieldRule> = {
  surface_habitable: "required",
  surface_terrain: "optional",
  chambres: "optional",
  classe_energie: "optional",
  annee_construction: "optional",
  etat: "optional",
};

const RULES: Record<ListingFamily, Record<SaleField, FieldRule>> = {
  appartement: { ...RESIDENTIAL, surface_terrain: "hidden" },
  maison: RESIDENTIAL,
  villa: RESIDENTIAL,
  prestige: RESIDENTIAL,
  // Surface utile facultative ; pas de chambres.
  commercial: { ...RESIDENTIAL, surface_habitable: "optional", chambres: "hidden" },
  terrain: {
    surface_habitable: "hidden",
    surface_terrain: "required",
    chambres: "hidden",
    classe_energie: "hidden",
    annee_construction: "hidden",
    etat: "hidden",
  },
  // Neuf et projets : surface utile et terrain facultatifs, pas de chambres.
  projet: { ...RESIDENTIAL, surface_habitable: "optional", chambres: "hidden" },
  parking: {
    surface_habitable: "optional",
    surface_terrain: "hidden",
    chambres: "hidden",
    classe_energie: "hidden",
    annee_construction: "optional",
    etat: "optional",
  },
};

/** Regle de chaque champ selon le type ; type inconnu : regles d'un logement. */
export function saleFieldRules(type: string | null | undefined): Record<SaleField, FieldRule> {
  const f = saleFamily(type);
  return f ? RULES[f] : RESIDENTIAL;
}

/** Libelle de la surface principale : habitable (logement) ou utile (autres). */
export function surfaceLabelKey(type: string | null | undefined): "form.livingSurface" | "form.usableSurface" {
  const f = saleFamily(type);
  return f === "commercial" || f === "projet" || f === "parking" ? "form.usableSurface" : "form.livingSurface";
}
