// Biens « a completer » (etape 1D, dec. 2026). Module pur, utilise par la
// pastille du menu, le filtre « A completer » de la page Biens et les tests.
//
// Un bien est a completer s'il est publie (is_published = true, meme regle
// que le site public et que l'interrupteur « Publie » de la liste) et s'il a
// au moins un de ces manques :
//   no_photo           aucune photo affichable (meme regle que le site :
//                      selectPublicImages, URL vide ignoree) ;
//   no_price           aucun prix (vide ou pas superieur a 0, meme regle que
//                      l'affichage du prix sur le site) alors que « prix sur
//                      demande » n'est pas coche ;
//   type_unclassified  type de bien rempli mais hors de la liste actuelle
//                      (affiche « Type actuel non classe » dans la fiche).
import { familyOf } from "@/lib/listing/families";
import { selectPublicImages, type SortableImage } from "@/lib/property-images";

export const PROPERTY_GAPS = ["no_photo", "no_price", "type_unclassified"] as const;
export type PropertyGap = (typeof PROPERTY_GAPS)[number];

export type PropertyGapInput = {
  is_published?: boolean | null;
  property_type?: string | null;
  price?: number | string | null;
  price_on_demand?: boolean | null;
  property_images?: unknown;
};

/** Colonnes lues pour le calcul (pastille et page Biens). */
export const PROPERTY_GAP_COLUMNS = "property_type,price,price_on_demand,property_images(url,sort)";

function hasPrice(price: PropertyGapInput["price"]): boolean {
  if (price == null || price === "") return false;
  const n = typeof price === "number" ? price : Number(price);
  return Number.isFinite(n) && n > 0;
}

/** Manques d'un bien, dans l'ordre fixe de PROPERTY_GAPS (vide si rien ne manque). */
export function propertyGaps(row: PropertyGapInput): PropertyGap[] {
  const gaps: PropertyGap[] = [];
  const images = Array.isArray(row.property_images) ? (row.property_images as SortableImage[]) : [];
  if (selectPublicImages(images).length === 0) gaps.push("no_photo");
  if (row.price_on_demand !== true && !hasPrice(row.price)) gaps.push("no_price");
  const type = row.property_type ?? "";
  if (type !== "" && !familyOf(type)) gaps.push("type_unclassified");
  return gaps;
}

/** Bien publie avec au moins un manque. */
export function isPropertyToComplete(row: PropertyGapInput): boolean {
  return row.is_published === true && propertyGaps(row).length > 0;
}
