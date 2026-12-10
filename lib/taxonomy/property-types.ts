// Taxonomie officielle MAPA des types de biens (dec. 2026). SOURCE UNIQUE de
// la liste des types : back-office (fiche bien, creation, filtres, ventes,
// recherches, Off-Market, CRM, imports) et site public (filtres, recherche
// en texte libre, Elena, fiches, donnees structurees). Ajouter, retirer ou
// regrouper un type ICI et nulle part ailleurs (scripts/test-types-biens.mts
// verifie qu'aucun autre fichier ne declare de liste de types).
//
// Chaque type porte :
// - son slug (colonne properties.property_type, adresses de recherche
//   ?types=...) : JAMAIS renomme, aucun bien ne doit changer de type ;
// - son groupe d'affichage (listes deroulantes, filtres du site) ;
// - sa famille de champs (champs de la fiche admin et bloc du modele
//   d'annonce, lib/listing/families.ts) : celle du groupe, sauf exception ;
// - son type large eventuel (parent) pour la recherche hierarchique ;
// - des synonymes de recherche (fr, en, de, en minuscules sans accents) en
//   plus des libelles, qui viennent des messages next-intl
//   (property_types.type.<slug>, property_types.group.<groupe>).
import type { ListingFamily } from "../listing/families";

export const PROPERTY_TYPE_GROUP_KEYS = [
  "appartements",
  "maisons",
  "professionnel_commercial",
  "immeubles_investissement",
  "neuf_projets",
  "terrains",
  "parkings_annexes",
  "ruraux_specifiques",
  "prestige_atypique",
] as const;
export type PropertyTypeGroupKey = (typeof PROPERTY_TYPE_GROUP_KEYS)[number];

interface TypeDef {
  slug: string;
  /** Famille de champs, si differente de celle du groupe. */
  family?: ListingFamily;
  /** Type large qui le contient pour la recherche (ex. studio -> appartement). */
  parent?: string;
  /** Synonymes de recherche, en plus des libelles fr, en, de. */
  terms?: string[];
  /** Maison individuelle au sens de schema.org (SingleFamilyResidence). */
  singleFamily?: true;
}

interface GroupDef {
  key: PropertyTypeGroupKey;
  /** Famille de champs par defaut des types du groupe. */
  family: ListingFamily;
  types: TypeDef[];
}

const GROUPS: GroupDef[] = [
  {
    key: "appartements",
    family: "appartement",
    types: [
      { slug: "appartement", terms: ["appartements", "apparts", "appart", "appt", "apartments", "flats", "flat", "wohnungen", "etagenwohnung", "eigentumswohnung"] },
      { slug: "studio", parent: "appartement", terms: ["studios"] },
      { slug: "chambre", terms: ["colocation", "wg zimmer"] },
      { slug: "penthouse", parent: "appartement", terms: ["penthouses"] },
      { slug: "loft", parent: "appartement", terms: ["lofts"] },
      { slug: "duplex", parent: "appartement" },
      { slug: "triplex", parent: "appartement" },
      { slug: "souplex", parent: "appartement" },
      { slug: "rez-de-jardin", parent: "appartement", terms: ["rez de jardin", "garden flat", "garden apartment"] },
      { slug: "appartement-terrasse", parent: "appartement", terms: ["appartement terrasse", "terrace flat", "dachterrassenwohnung"] },
    ],
  },
  {
    key: "maisons",
    family: "maison",
    types: [
      { slug: "maison", terms: ["maisons", "houses", "house", "haus", "hauser", "haeuser"] },
      { slug: "maison-individuelle", parent: "maison", singleFamily: true, terms: ["maison isolee", "detached house", "freistehendes haus"] },
      { slug: "maison-jumelee", parent: "maison", terms: ["semi detached house", "doppelhaus"] },
      { slug: "maison-mitoyenne", parent: "maison", terms: ["terraced house", "reihenhaus"] },
      { slug: "maison-plain-pied", parent: "maison", singleFamily: true, terms: ["plain pied", "single storey house", "single story house"] },
      { slug: "maison-bifamiliale", parent: "maison", terms: ["maison bifamiliale", "bifamiliale", "bi familiale", "two family house", "zweifamilienhaus"] },
      { slug: "maison-de-rapport", parent: "maison", terms: ["mehrparteienhaus"] },
      { slug: "villa", family: "villa", parent: "maison", terms: ["villas"] },
      { slug: "chalet", parent: "maison", terms: ["chalets"] },
      { slug: "bungalow", parent: "maison", singleFamily: true, terms: ["bungalows"] },
      { slug: "maison-de-maitre", parent: "maison" },
      // Chateau et domaine : famille prestige (celle de la fiche admin depuis oct. 2026).
      { slug: "chateau", family: "prestige", parent: "maison", terms: ["chateaux", "castle", "schloss"] },
      { slug: "propriete-domaine", family: "prestige", parent: "maison", terms: ["domaine", "estate", "anwesen"] },
    ],
  },
  {
    key: "professionnel_commercial",
    family: "commercial",
    types: [
      { slug: "local-professionnel", terms: ["locaux professionnels", "gewerbe", "gewerberaum"] },
      { slug: "bureau", parent: "local-professionnel", terms: ["bureaux", "offices", "office", "office space", "buero", "bueros", "buros", "buroflache"] },
      { slug: "commerce", parent: "local-professionnel", terms: ["commerces", "shop", "retail", "laden", "geschaft", "local commercial"] },
      { slug: "local-commercial", parent: "local-professionnel", terms: ["commerces", "commerce", "shop", "retail", "laden", "geschaft"] },
      { slug: "surface-commerciale", parent: "local-professionnel", terms: ["local commercial"] },
      { slug: "entrepot", parent: "local-professionnel", terms: ["warehouse", "lager", "lagerhalle", "industriel", "industrial"] },
      { slug: "depot", parent: "local-professionnel", terms: ["industriel", "industrial"] },
      { slug: "atelier", parent: "local-professionnel", terms: ["workshop", "industriel", "industrial"] },
      { slug: "local-industriel", parent: "local-professionnel", terms: ["industriel", "industrial"] },
      { slug: "fonds-de-commerce", parent: "local-professionnel", terms: ["local commercial"] },
      { slug: "cabinet-liberal", parent: "local-professionnel", terms: ["cabinet medical", "cabinet liberal", "medical practice", "arztpraxis", "praxis"] },
      { slug: "restaurant-cafe", parent: "local-professionnel", terms: ["restaurant", "restaurants", "cafe", "brasserie", "gaststatte"] },
      { slug: "cession-de-bail", parent: "local-professionnel", terms: ["reprise de bail", "lease transfer"] },
    ],
  },
  {
    key: "immeubles_investissement",
    family: "commercial",
    types: [
      { slug: "immeuble", terms: ["immeubles", "building", "buildings", "mehrfamilienhaus", "gebaude"] },
      { slug: "immeuble-residentiel", parent: "immeuble" },
      { slug: "immeuble-de-rapport", parent: "immeuble", terms: ["investment building", "zinshaus"] },
      { slug: "immeuble-mixte", parent: "immeuble" },
      { slug: "immeuble-de-bureaux", parent: "immeuble" },
      { slug: "immeuble-commercial", parent: "immeuble" },
      { slug: "ensemble-immobilier", parent: "immeuble" },
      { slug: "residence" },
      { slug: "residence-services" },
      { slug: "hotel", terms: ["hotels"] },
      { slug: "residence-hoteliere" },
    ],
  },
  {
    key: "neuf_projets",
    family: "projet",
    types: [
      { slug: "projet-immobilier", terms: ["vefa", "off plan", "neubauprojekt", "projet neuf", "programme neuf", "new development"] },
      { slug: "projet-residentiel", parent: "projet-immobilier" },
      { slug: "projet-mixte", parent: "projet-immobilier" },
      { slug: "projet-commercial", parent: "projet-immobilier" },
      { slug: "residence-neuve", terms: ["vefa", "off plan", "neubauprojekt"] },
      { slug: "immeuble-a-developper" },
      { slug: "immeuble-a-renover-transformer", terms: ["immeuble a renover", "immeuble a transformer"] },
    ],
  },
  {
    key: "terrains",
    family: "terrain",
    types: [
      { slug: "terrain", terms: ["terrains", "plot", "plots", "land", "grundstuck", "grundstueck", "grundstucke", "terrain a batir", "building plot", "bauland", "baugrundstuck"] },
      { slug: "terrain-a-batir", parent: "terrain", terms: ["baugrundstuck", "baugrundstueck"] },
      { slug: "terrain-constructible", parent: "terrain" },
      { slug: "terrain-viabilise", parent: "terrain", terms: ["serviced land"] },
      { slug: "terrain-lotissement", parent: "terrain", terms: ["lotissement"] },
      { slug: "terrain-avec-permis", parent: "terrain" },
      { slug: "terrain-agricole", parent: "terrain" },
      { slug: "prairie-pature", parent: "terrain", terms: ["prairie", "pature", "meadow", "pasture", "wiese", "weide"] },
      { slug: "terrain-forestier", parent: "terrain", terms: ["foret", "forest", "wald"] },
      { slug: "terrain-commercial", parent: "terrain" },
      { slug: "terrain-industriel", parent: "terrain" },
      { slug: "terrain-de-loisirs", parent: "terrain" },
      { slug: "terrain-non-constructible", parent: "terrain" },
    ],
  },
  {
    key: "parkings_annexes",
    family: "parking",
    types: [
      { slug: "parking", terms: ["parkings", "parkplatz", "stellplatze"] },
      { slug: "garage", parent: "parking" },
      { slug: "box", parent: "parking" },
      { slug: "emplacement-moto", parent: "parking", terms: ["parking moto", "motorbike space"] },
      { slug: "cave-debarras", terms: ["debarras", "storage room", "abstellraum", "kellerabteil"] },
    ],
  },
  {
    key: "ruraux_specifiques",
    family: "maison",
    types: [
      { slug: "ferme-fermette", terms: ["ferme", "fermette", "farm", "farmhouse", "bauernhaus", "bauernhof"] },
      { slug: "grange" },
      { slug: "exploitation-agricole", family: "terrain" },
      { slug: "propriete-equestre", family: "prestige", terms: ["haras", "reiterhof"] },
      { slug: "domaine-viticole", family: "terrain", terms: ["vignoble", "vineyard", "winery", "weingut"] },
      { slug: "moulin", terms: ["moulins", "mill", "muhle", "muehle"] },
    ],
  },
  {
    key: "prestige_atypique",
    family: "prestige",
    types: [
      { slug: "propriete-de-prestige" },
      { slug: "maison-d-architecte" },
      { slug: "hotel-particulier", parent: "maison", terms: ["stadtpalais"] },
      { slug: "manoir", parent: "maison" },
      { slug: "bien-atypique" },
    ],
  },
];

export interface PropertyTypeDef {
  slug: string;
  group: PropertyTypeGroupKey;
  family: ListingFamily;
  parent: string | null;
  /** Synonymes de recherche (normalises : minuscules, sans accents). */
  terms: readonly string[];
  /** Maison individuelle au sens de schema.org (SingleFamilyResidence). */
  singleFamily: boolean;
}

export interface PropertyTypeGroup {
  key: PropertyTypeGroupKey;
  family: ListingFamily;
  types: readonly PropertyTypeDef[];
}

/** Groupes d'affichage, dans l'ordre, avec leurs types. */
export const PROPERTY_TYPE_GROUPS: readonly PropertyTypeGroup[] = GROUPS.map((g) => ({
  key: g.key,
  family: g.family,
  types: g.types.map((t) => ({ slug: t.slug, group: g.key, family: t.family ?? g.family, parent: t.parent ?? null, terms: t.terms ?? [], singleFamily: t.singleFamily === true })),
}));

/** Tous les types, a plat, dans l'ordre d'affichage. */
export const PROPERTY_TYPES: readonly PropertyTypeDef[] = PROPERTY_TYPE_GROUPS.flatMap((g) => g.types);

/**
 * Ancien nom des groupes, garde pour la verification de type de l'action
 * de creation (app/admin/properties/actions.ts, figee par les tests des
 * etapes 1c et 1d). Meme objet que PROPERTY_TYPE_GROUPS, aucune copie.
 */
export const PROPERTY_TYPE_FAMILIES = PROPERTY_TYPE_GROUPS;

/** Tous les slugs, dans l'ordre d'affichage. */
export const PROPERTY_TYPE_SLUGS: readonly string[] = PROPERTY_TYPES.map((t) => t.slug);

const BY_SLUG = new Map(PROPERTY_TYPES.map((t) => [t.slug, t] as const));

export function isPropertyType(v: unknown): v is string {
  return typeof v === "string" && BY_SLUG.has(v);
}

/** Definition d'un type (slug exact), ou undefined. */
export function propertyTypeDef(slug: string | null | undefined): PropertyTypeDef | undefined {
  return slug ? BY_SLUG.get(slug) : undefined;
}

/** Groupe d'affichage d'un type (slug exact), ou null. */
export function propertyTypeGroupOf(slug: string | null | undefined): PropertyTypeGroupKey | null {
  return propertyTypeDef(slug)?.group ?? null;
}

/**
 * Anciennes valeurs de l'Off-Market (lib/admin/offmarket.ts avant dec. 2026)
 * qui ne sont pas des slugs : meme type, autre ecriture. Lues comme le slug
 * correspondant ; jamais proposees dans une liste.
 */
export const LEGACY_TYPE_ALIASES: Readonly<Record<string, string>> = {
  hotel_particulier: "hotel-particulier",
  mixte: "immeuble-mixte",
};

/**
 * Slug de la taxonomie d'une valeur saisie ou stockee : minuscules, accents
 * retires, espaces, soulignes et apostrophes en tirets, anciennes valeurs
 * de l'Off-Market. Inconnue : null.
 */
export function canonicalPropertyType(v: string | null | undefined): string | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  if (BY_SLUG.has(raw)) return raw;
  if (LEGACY_TYPE_ALIASES[raw]) return LEGACY_TYPE_ALIASES[raw];
  const s = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s_'’‘]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return BY_SLUG.has(s) ? s : null;
}

/**
 * Types de bien des recherches de clients du CRM (colonne
 * crm_contacts.types_bien, liste fermee verifiee par le SQL 50, dans cet
 * ordre). Chaque code est un type large de la taxonomie ; un bien du site
 * y est rattache par crmSearchTypeOf.
 */
export const CRM_SEARCH_TYPES = ["maison", "appartement", "terrain", "bureau", "commerce", "immeuble"] as const;
export type CrmSearchType = (typeof CRM_SEARCH_TYPES)[number];

/**
 * Type de recherche CRM d'un type du site : le groupe (appartements,
 * terrains, immeubles), la famille maison ou villa, le type large maison ;
 * dans le groupe professionnel, bureau pour les bureaux et locaux
 * professionnels, commerce pour le reste. Sans correspondance : null.
 */
export function crmSearchTypeOf(slug: string | null | undefined): CrmSearchType | null {
  const t = propertyTypeDef(canonicalPropertyType(slug));
  if (!t) return null;
  if (t.group === "appartements") return "appartement";
  if (t.group === "terrains") return "terrain";
  if (t.group === "immeubles_investissement" || t.slug.startsWith("immeuble")) return "immeuble";
  if (t.group === "professionnel_commercial") return t.slug === "bureau" || t.slug === "local-professionnel" ? "bureau" : "commerce";
  if (t.group === "maisons" || t.parent === "maison" || t.family === "maison" || t.family === "villa" || t.slug.startsWith("maison")) return "maison";
  return null;
}

/** Entree slug et libelle francais (etats du bien, types de transaction). */
export interface PropertyTypeEntry {
  slug: string;
  label: string;
}

export const PROPERTY_STATES: PropertyTypeEntry[] = [
  { slug: "existant-ancien", label: "Existant / Ancien" },
  { slug: "neuf", label: "Neuf" },
  { slug: "vefa", label: "VEFA" },
  { slug: "en-construction", label: "En construction" },
  { slug: "a-renover", label: "À rénover" },
  { slug: "a-transformer", label: "À transformer" },
  { slug: "renove", label: "Rénové" },
];

export const TRANSACTION_TYPES: PropertyTypeEntry[] = [
  { slug: "vente", label: "Vente" },
  { slug: "location", label: "Location" },
  { slug: "location-saisonniere", label: "Location saisonnière" },
  { slug: "vente-en-viager", label: "Vente en viager" },
  { slug: "vente-occupee", label: "Vente occupée" },
  { slug: "location-avec-option-d-achat", label: "Location avec option d'achat" },
  { slug: "cession-de-fonds-de-commerce", label: "Cession de fonds de commerce" },
  { slug: "cession-de-bail", label: "Cession de bail" },
];

// properties.transaction reste un binaire sale/rent (CHECK constraint SQL
// existante, cohérente avec tout le code : mapTransaction() Apimo,
// PropertyCard, FilterBar, matchesTypeQuery...). Les 8 types de
// TRANSACTION_TYPES sont un vocabulaire plus riche, saisi au formulaire et
// stocké en plus dans transaction_detail — jamais à la place de
// transaction. Ce regroupement décide quel binaire chaque type riche
// alimente :
// - "Cession de fonds de commerce" -> sale : transfert définitif d'un actif
//   (le fonds de commerce), argent contre propriété — même logique
//   économique qu'une vente, même si l'objet cédé n'est pas le bien
//   immobilier lui-même.
// - "Cession de bail" -> rent : transfert d'un droit d'occupation locatif
//   en cours (le bail) — la relation sous-jacente au bien reste locative,
//   pas une vente.
const TRANSACTION_TO_BASE_SALE = new Set([
  "vente",
  "vente-en-viager",
  "vente-occupee",
  "cession-de-fonds-de-commerce",
]);
const TRANSACTION_TO_BASE_RENT = new Set([
  "location",
  "location-saisonniere",
  "location-avec-option-d-achat",
  "cession-de-bail",
]);

/** Regroupe un slug TRANSACTION_TYPES vers le binaire sale/rent attendu par
 * properties.transaction. Retourne null si le slug est inconnu. */
export function transactionToBase(
  slug: string | null | undefined,
): "sale" | "rent" | null {
  if (!slug) return null;
  if (TRANSACTION_TO_BASE_SALE.has(slug)) return "sale";
  if (TRANSACTION_TO_BASE_RENT.has(slug)) return "rent";
  return null;
}

/** Libellé riche d'un slug TRANSACTION_TYPES (ex. "vente-en-viager" ->
 * "Vente en viager"), pour l'affichage fiche via transaction_detail. */
export function transactionDetailLabel(
  slug: string | null | undefined,
): string | undefined {
  if (!slug) return undefined;
  return TRANSACTION_TYPES.find((t) => t.slug === slug)?.label;
}

// Hierarchie parent -> enfants pour la recherche, calculee depuis le champ
// parent des types. Un type LARGE (cle de cette table) regroupe des types
// precis : filtrer sur le large remonte le large lui-meme ET tous ses
// enfants ; filtrer sur un enfant ne remonte que lui-meme (aucune remontee
// inverse enfant -> large). Les types sans parent ni enfant restent
// autonomes.
export const PARENT_TO_CHILDREN: Record<string, string[]> = PROPERTY_TYPES.reduce<Record<string, string[]>>((acc, t) => {
  if (t.parent) (acc[t.parent] ??= []).push(t.slug);
  return acc;
}, {});

/** Table inverse : enfant -> type large qui le contient. */
export const CHILD_TO_PARENT: Record<string, string> = Object.fromEntries(
  PROPERTY_TYPES.filter((t) => t.parent).map((t) => [t.slug, t.parent as string] as const),
);

/**
 * Élargit un slug pour la recherche : si `slug` est un type large, retourne
 * [slug, ...ses enfants] ; sinon retourne [slug] seul (type précis, ou type
 * sans hiérarchie déclarée).
 */
export function expandType(slug: string): string[] {
  const children = PARENT_TO_CHILDREN[slug];
  return children ? [slug, ...children] : [slug];
}
