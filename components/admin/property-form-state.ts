// Etat du formulaire d'un bien (etape 0, dec. 2026) : module pur, sans
// import serveur, partage par PropertyEditForm et les tests. Regles du tri
// du formulaire : statut Brouillon ou Publie (ancien Vendu = Publie avec le
// bandeau Vendu, ancien Retire = Brouillon), surface principale du type
// preremplie avec l'ancienne surface de reference.
import { mainSurfaceFieldOf, type MainSurfaceField } from "@/lib/listing/main-surface";

export interface PropertyEditFormInitial {
  property_type: string | null;
  mandate_type: string | null;
  title_fr: string | null;
  title_en: string | null;
  title_de: string | null;
  description_fr: string | null;
  description_en: string | null;
  description_de: string | null;
  short_description_fr: string | null;
  short_description_en: string | null;
  short_description_de: string | null;
  surface: number | null;
  living_surface: number | null;
  usable_surface: number | null;
  land_surface: number | null;
  terrace_surface: number | null;
  balcony_surface: number | null;
  garden_surface: number | null;
  kitchen_surface: number | null;
  area_total: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  douches: number | null;
  wc: number | null;
  bureaux: number | null;
  locaux_stockage: number | null;
  floor: string | null;
  has_laundry: boolean;
  has_dressing: boolean;
  has_pool: boolean;
  parking: number | null;
  energy: string | null;
  thermal: string | null;
  ges: string | null;
  year: number | null;
  year_built: number | null;
  price: number | null;
  price_on_demand: boolean;
  price_min: number | null;
  price_max: number | null;
  amenities: string | null;
  current_use: string | null;
  potential_use: string | null;
  status: string;
  /** Etat reel du bien sur le site : il decide du statut montre (IA64, 28 dec. 2026). */
  is_published?: boolean;
  badge: string | null;
  badge_size: string | null;
  badge_position: string | null;
  /** Bandeau de la premiere photo (SQL 35), null si aucun ou colonne absente. */
  status_banner: string | null;
  banner_position: string | null;
  banner_color: string | null;
}

export interface FormState {
  property_type: string;
  mandate_type: string;
  title_fr: string;
  title_en: string;
  title_de: string;
  description_fr: string;
  description_en: string;
  description_de: string;
  short_description_fr: string;
  short_description_en: string;
  short_description_de: string;
  surface: string;
  living_surface: string;
  usable_surface: string;
  land_surface: string;
  terrace_surface: string;
  balcony_surface: string;
  garden_surface: string;
  kitchen_surface: string;
  area_total: string;
  bedrooms: string;
  bathrooms: string;
  douches: string;
  wc: string;
  bureaux: string;
  locaux_stockage: string;
  floor: string;
  has_laundry: boolean;
  has_dressing: boolean;
  has_pool: boolean;
  parking: string;
  energy: string;
  thermal: string;
  ges: string;
  year: string;
  year_built: string;
  price: string;
  price_on_demand: boolean;
  price_min: string;
  price_max: string;
  amenities: string;
  current_use: string;
  potential_use: string;
  status: string;
  badge: string;
  badge_size: string;
  badge_position: string;
  status_banner: string;
  banner_position: string;
  banner_color: string;
}

export function toFormState(initial: PropertyEditFormInitial): FormState {
  const s = (v: string | null) => v ?? "";
  const n = (v: number | null) => (v == null ? "" : String(v));
  // Surface principale du type : son champ, sinon l'ancienne surface de
  // reference (reprise, comme le fera le SQL 44).
  const main = mainSurfaceFieldOf(initial.property_type);
  const mainPrefill = initial[main] ?? initial.surface;
  const base: FormState = {
    property_type: s(initial.property_type),
    mandate_type: s(initial.mandate_type),
    title_fr: s(initial.title_fr),
    title_en: s(initial.title_en),
    title_de: s(initial.title_de),
    description_fr: s(initial.description_fr),
    description_en: s(initial.description_en),
    description_de: s(initial.description_de),
    short_description_fr: s(initial.short_description_fr),
    short_description_en: s(initial.short_description_en),
    short_description_de: s(initial.short_description_de),
    surface: n(initial.surface),
    living_surface: n(initial.living_surface),
    usable_surface: n(initial.usable_surface),
    land_surface: n(initial.land_surface),
    terrace_surface: n(initial.terrace_surface),
    balcony_surface: n(initial.balcony_surface),
    garden_surface: n(initial.garden_surface),
    kitchen_surface: n(initial.kitchen_surface),
    area_total: n(initial.area_total),
    bedrooms: n(initial.bedrooms),
    bathrooms: n(initial.bathrooms),
    douches: n(initial.douches),
    wc: n(initial.wc),
    bureaux: n(initial.bureaux),
    locaux_stockage: n(initial.locaux_stockage),
    floor: s(initial.floor),
    has_laundry: initial.has_laundry,
    has_dressing: initial.has_dressing,
    has_pool: initial.has_pool,
    parking: n(initial.parking),
    energy: s(initial.energy),
    thermal: s(initial.thermal),
    ges: s(initial.ges),
    year: n(initial.year),
    year_built: n(initial.year_built),
    price: n(initial.price),
    price_on_demand: initial.price_on_demand,
    price_min: n(initial.price_min),
    price_max: n(initial.price_max),
    amenities: s(initial.amenities),
    current_use: s(initial.current_use),
    potential_use: s(initial.potential_use),
    status: initial.is_published !== undefined ? (initial.is_published ? "published" : "draft") : initial.status === "sold" ? "published" : initial.status === "withdrawn" ? "draft" : initial.status,
    badge: s(initial.badge),
    badge_size: initial.badge_size ?? "M",
    badge_position: initial.badge_position ?? "top-left",
    // Ancien statut « Vendu » : publie avec le bandeau Vendu (meme regle que le SQL 44).
    status_banner: initial.status === "sold" && !initial.status_banner ? "sold" : s(initial.status_banner),
    banner_position: initial.banner_position ?? "straight",
    banner_color: initial.banner_color ?? "sapin",
  };
  return { ...base, ...mainPrefillOf(main, mainPrefill) };
}

function mainPrefillOf(main: MainSurfaceField, v: number | null): Partial<FormState> {
  return { [main]: v == null ? "" : String(v) } as Partial<FormState>;
}

