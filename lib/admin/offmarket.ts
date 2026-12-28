import { canonicalPropertyType, isPropertyType } from "@/lib/taxonomy/property-types";
import { familyOf } from "@/lib/listing/families";

export type OffmarketStatus = "draft" | "published" | "sold" | "withdrawn";

export const OFFMARKET_STATUSES: OffmarketStatus[] = [
  "draft",
  "published",
  "sold",
  "withdrawn",
];

export const OFFMARKET_STATUS_LABELS: Record<OffmarketStatus, string> = {
  draft: "Brouillon",
  published: "Publié",
  sold: "Vendu",
  withdrawn: "Retiré",
};

export const OFFMARKET_STATUS_TONES: Record<OffmarketStatus, string> = {
  draft: "bg-[#3D4F63]/10 text-[#3D4F63]",
  published: "bg-emerald-100 text-emerald-800",
  sold: "bg-[#e0af6e]/15 text-[#7B5C36]",
  withdrawn: "bg-red-100 text-red-700",
};

export type OffmarketTransaction = "sale" | "rent";

export const OFFMARKET_TRANSACTIONS: OffmarketTransaction[] = ["sale", "rent"];

export const OFFMARKET_TRANSACTION_LABELS: Record<OffmarketTransaction, string> = {
  sale: "Vente",
  rent: "Location",
};

// Types de bien (dec. 2026) : la liste unique des types
// (lib/taxonomy/property-types.ts). Les anciennes valeurs de l'Off-Market
// (hotel_particulier, mixte) sont lues comme leur slug (hotel-particulier,
// immeuble-mixte, LEGACY_TYPE_ALIASES) : meme type, reecrit sous ce slug a
// la prochaine sauvegarde de la fiche.
export type PropertyType = string;

/** Type accepte a l'enregistrement d'une fiche Off-Market. */
export function isOffmarketType(v: unknown): v is PropertyType {
  return isPropertyType(v);
}

/** Type d'une fiche enregistree (slug, ancienne valeur reconnue), ou null. */
export function offmarketTypeOf(stored: string | null | undefined): PropertyType | null {
  return canonicalPropertyType(stored);
}

const fam = (type: string | null | undefined) => familyOf(canonicalPropertyType(type));

/** Chambres et pieces de vie : biens d'habitation (familles logement). */
export function offmarketShowsBedrooms(type: string | null | undefined): boolean {
  const f = fam(type);
  return f === "appartement" || f === "maison" || f === "villa" || f === "prestige";
}

/** Bureaux et surfaces professionnelles : familles commercial et projet. */
export function offmarketIsProfessional(type: string | null | undefined): boolean {
  const f = fam(type);
  return f === "commercial" || f === "projet";
}

/** Terrain : famille terrain. */
export function offmarketIsLand(type: string | null | undefined): boolean {
  return fam(type) === "terrain";
}

/**
 * Prix renseigne, donc fiche publiable : un montant (exact, minimum ou
 * maximum), un texte libre, ou un prix volontairement sur demande. Une seule
 * regle pour l'ecran et pour l'action (audit IA45).
 */
export function offmarketHasPrice(f: { price_mode?: unknown; price_on_demand?: unknown; price_estimate?: unknown; price_min?: unknown; price_max?: unknown; price_custom_text?: unknown }): boolean {
  return (
    f.price_mode === "on_request" ||
    f.price_mode === "on_demand" ||
    f.price_on_demand === true ||
    !!f.price_estimate ||
    !!f.price_min ||
    !!f.price_max ||
    !!f.price_custom_text
  );
}

export const IMMEUBLE_SUB_TYPES = [
  "rapport",
  "mixte",
  "bureaux",
  "commercial",
  "habitation",
] as const;

export type ImmeubleSubType = (typeof IMMEUBLE_SUB_TYPES)[number];

export const IMMEUBLE_SUB_TYPE_LABELS: Record<ImmeubleSubType, string> = {
  rapport: "Immeuble de rapport",
  mixte: "Immeuble mixte",
  bureaux: "Immeuble de bureaux",
  commercial: "Immeuble commercial",
  habitation: "Immeuble d'habitation",
};

export const REQUEST_STATUSES = [
  "pending",
  "qualified",
  "nda_sent",
  "nda_signed",
  "dossier_sent",
  "visit_scheduled",
  "rejected",
] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending: "En attente",
  qualified: "Qualifié",
  nda_sent: "NDA envoyé",
  nda_signed: "NDA signé",
  dossier_sent: "Dossier envoyé",
  visit_scheduled: "Visite planifiée",
  rejected: "Refusé",
};

export const REQUEST_STATUS_TONES: Record<RequestStatus, string> = {
  pending: "bg-[#3D4F63]/10 text-[#3D4F63]",
  qualified: "bg-blue-100 text-blue-700",
  nda_sent: "bg-amber-100 text-amber-800",
  nda_signed: "bg-emerald-100 text-emerald-800",
  dossier_sent: "bg-violet-100 text-violet-800",
  visit_scheduled: "bg-teal-100 text-teal-800",
  rejected: "bg-red-100 text-red-700",
};

export interface OffmarketRow {
  id: string;
  reference: string;
  status: OffmarketStatus;
  title: string | null;
  property_type: string | null;
  // AJOUT 2026-09-08 : distinction Vente/Location. Nullable côté TS
  // (colonne potentiellement absente tant que la migration n'est pas
  // appliquée sur tous les environnements) même si NOT NULL DEFAULT
  // 'sale' en base.
  transaction: OffmarketTransaction | null;
  country: string | null;
  region: string | null;
  city_anonymized: string | null;
  city_real: string | null;
  city_label: string | null;
  surface_habitable: number | null;
  surface_terrain: number | null;
  surface_hab: number | null;
  chambres: number | null;
  salles_de_bain: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  classe_energetique: string | null;
  energy_class: string | null;
  price_estimate: number | null;
  price_label: string | null;
  price_display: string | null;
  short_description: string | null;
  short_pitch: string | null;
  full_description: string | null;
  description: string | null;
  /** Textes anglais et allemands (absents tant que leur migration n'est pas passee). */
  title_en?: string | null;
  title_de?: string | null;
  short_pitch_en?: string | null;
  short_pitch_de?: string | null;
  description_en?: string | null;
  description_de?: string | null;
  highlights_en?: string[] | null;
  highlights_de?: string[] | null;
  prestations: string[] | null;
  highlights: string[] | null;
  cover_image_url: string | null;
  photo_urls: string[] | null;
  gallery_urls: string[] | null;
  photos_locked: boolean | null;
  is_published: boolean | null;
  exclusive_until: string | null;
  signed_mandate_url: string | null;
  views_count: number | null;
  requests_count: number | null;
  last_request_at: string | null;
  created_at: string | null;
  updated_at: string | null;

  // Enrichissement 2026-05-11
  sub_type: string | null;
  surface_utile: number | null;
  surface_ponderee: number | null;
  bureaux: number | null;
  wc: number | null;
  douches: number | null;
  cuisine: boolean | null;
  cuisine_m2: number | null;
  locaux_stockage: number | null;
  buanderie: boolean | null;
  dressing: boolean | null;
  terrasse_m2: number | null;
  balcon_m2: number | null;
  jardin_m2: number | null;
  has_piscine: boolean | null;
  parking_exterieur: number | null;
  parking_interieur: number | null;
  box: number | null;
  garage: number | null;

  // CHANTIER 3 BIS
  display_order: number | null;
  is_coup_de_coeur: boolean | null;
  price_mode: string | null;
  price_min: number | null;
  price_max: number | null;
  price_custom_text: string | null;
  composition_commerces: unknown;
  composition_bureaux: unknown;
  composition_logements: unknown;
}

export function generateOffmarketReference() {
  const hex = Array.from({ length: 8 }, () =>
    Math.floor(Math.random() * 16).toString(16),
  )
    .join("")
    .toUpperCase();
  return `OM-${hex}`;
}

