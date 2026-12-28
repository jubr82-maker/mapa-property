/**
 * Moteur d'estimation EVS Luxembourg : 5 méthodes croisées.
 *
 * Référence : TEGoVA EVS 2020, IVSC, méthodologie Observatoire Habitat.
 * Périmètre V1 : résidentiel (appartement + maison), Luxembourg uniquement.
 *
 * Données : référentiel embedded `lib/data/luxembourg-prices.ts` (sources CC0,
 * Observatoire de l'Habitat). Pas de dépendance DB : le moteur est pur, testable,
 * sans I/O. Inputs reçoit tout le nécessaire en argument.
 *
 * Pondération par défaut (réglable via opts.weights) :
 *   - Hédoniste enrichi      : 35%
 *   - STATEC référentiel     : 30%
 *   - Comparaison directe    : 20%
 *   - Coût de remplacement   : 10%
 *   - Capitalisation         :  5%
 *
 * Output split :
 *   - client_output : 3 prix (low/mid/high) + confidence : affichage public
 *   - internal_output : détail des 5 méthodes + warnings + audit trail : BO admin
 */

import {
  LUXEMBOURG_COMMUNES_PRICES,
  VDL_QUARTIERS_PRICES,
  type CommunePrices,
  type VdlQuartierPrices,
} from "@/lib/data/luxembourg-prices";
import { calcParkingValue } from "@/lib/estimation/parking-coeff";
import {
  ANNOUNCED_DISCOUNT_LABEL,
  salePricePerM2FromAnnounced,
} from "@/lib/data/announced-discount";
import { calcLandValue, getLandZone } from "@/lib/estimation/land-zones";
import {
  MOYENNE_NATIONALE_EXISTANT_M2,
  normaliserCommune,
  prixAppartementsCapitale,
  prixAppartementsCommune,
  VENTES_MINIMUM,
} from "@/lib/data/observatoire-appartements";
import {
  ANNEXE_CAVE_EUR,
  ANNEXE_PLACE_EXTERIEURE_EUR,
  ANNEXE_PLACE_INTERIEURE_EUR,
  HAUT_FOURCHETTE_NATIONALE_AFFINEE_EXISTANT_M2,
  HAUT_FOURCHETTE_NATIONALE_BRUTE_EXISTANT_M2,
  MOYENNE_NATIONALE_AFFINEE_EXISTANT_M2,
  MOYENNE_NATIONALE_AFFINEE_VEFA_M2,
  OBSERVATOIRE_AFFINES_PERIODE,
  OBSERVATOIRE_AFFINES_PUBLIE_LE,
  prixAffinesCapitale,
  prixAffinesCommune,
} from "@/lib/data/observatoire-appartements-affines";

// ============================================================================
// Types
// ============================================================================

export type PropertyType = "appartement" | "maison" | "penthouse" | "duplex" | "villa";
// Sprint C7 : 6 etats au lieu de 4. Mapping doux des anciens :
//   to_renovate → to_renovate (idem)
//   good        → good        (idem)
//   renovated   → excellent   (rename)
//   new         → new         (idem)
// + ajouts fair (a rafraichir), major_works (gros travaux).
export type PropertyState =
  | "to_renovate"
  | "good"
  | "renovated"
  | "new"
  | "excellent"
  | "fair"
  | "major_works";
export type EnergyClass = "A++" | "A+" | "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I";

// Sprint C7 : types Observatoire pour appartements (segment='apartment').
// Tous OPTIONNELS dans EstimationInputs, avec defaults safe.
export type FloorType =
  | "basement"
  | "ground"
  | "first"
  | "middle"
  | "high"
  | "top"
  | "penthouse";
export type AtypicalType = "standard" | "studio" | "duplex" | "triplex" | "loft";

/**
 * Catégories de travaux EVS (POL3-6). 11 catégories + `piscine`.
 * Chacune : grâce (années 100 % rétention) puis décote linéaire annuelle.
 */
export type WorkCategory =
  | "toiture"
  | "facade_isolation"
  | "pac"
  | "chauffage"
  | "photovoltaique"
  | "electricite"
  | "menuiseries"
  | "cuisine"
  | "salle_de_bain"
  | "peinture"
  | "sols_revetements"
  | "amenagement_exterieur"
  | "piscine";

export interface WorkItem {
  category: WorkCategory;
  /** Année de réalisation des travaux (bornée par la route). */
  year: number;
  /** Montant € HT engagé (optionnel : 0 si non renseigné). */
  amount: number;
}

export interface EstimationInputs {
  /** Pays ISO 3166-1 alpha-2. EVS = LUXEMBOURG UNIQUEMENT. */
  country?: string;
  type: PropertyType;
  commune: string;
  quartier?: string; // si Luxembourg-Ville
  surfaceLiving: number; // m²
  surfaceLand?: number; // m² (si maison)
  bedrooms?: number;
  yearBuilt?: number;
  state: PropertyState;
  energy?: EnergyClass;
  // Spécificités
  parking?: boolean;
  /** Nombre d'emplacements de parking INTÉRIEUR (box/garage). */
  parkingInterior?: number;
  /** Nombre d'emplacements de parking EXTÉRIEUR. */
  parkingExterior?: number;
  /** Travaux récents déclarés (vétusté appliquée par catégorie). */
  works?: WorkItem[];
  terrace?: number; // m²
  view?: "open" | "blocked" | "exceptional" | "panoramic";
  floor?: number; // 0 = RDC, négatif = sous-sol
  totalFloors?: number;
  lift?: boolean;
  exposureSouth?: boolean;
  /** Surface sous-sol AMÉNAGÉ/FINI m² (maisons : annexes au-delà de 30 m²). */
  basementFinishedSqm?: number;
  // ──────────────────────────────────────────────────────────────────────
  // Sprint C7 : Methode Observatoire (appartements uniquement).
  // Tous optionnels. Si absents, defaults safe (cf. estimateObservatoire).
  // ──────────────────────────────────────────────────────────────────────
  /** Etat C7 enrichi (6 niveaux). Si absent, fallback sur `state` legacy
   *  via mapLegacyState(). */
  condition?: PropertyState;
  /** Type d'etage (apartment only). Default 'middle'. */
  floorType?: FloorType;
  /** Type atypique (apartment only). Default 'standard'. */
  atypicalType?: AtypicalType;
  /** Vente en l'etat futur d'achevement (TVA 3% logement neuf). */
  vefa?: boolean;
  /** Nombre de places de parking interieur (box/garage). Cap 5. */
  parkingIndoor?: number;
  /** Nombre de places de parking exterieur. Cap 5. */
  parkingOutdoor?: number;
  /** Cave privative presente (12 000 EUR, valeur implicite Observatoire 2025). */
  cellar?: boolean;
  /** Surface terrasse m2 (ponderation du cadastre 0,4 puis 0,3 au-dela de 20 m2). */
  terraceArea?: number;
  /** Surface balcon m² (info seulement, inclus dans prix/m²). */
  balconyArea?: number;
  /** Surface jardin m² (apartment only). 800€/m² plafond 50k€. */
  gardenArea?: number;
  // ──────────────────────────────────────────────────────────────────────
  // Sprint 2 estimations : Donnees marche commune (capitalisation locative).
  // Optionnel. Si fourni, methodIncomeCapitalization utilise ces valeurs
  // (issues de lu_market_prices_by_commune) ; sinon fallback hardcode
  // (estimatedRentPerM2Month + DEFAULT_YIELD 3.5%).
  //  - rentPerM2Month : loyer median APPARTEMENT €/m²/mois. Pour maison/villa,
  //    le moteur applique ×0.82 (mecanisme interne).
  //  - yieldRate : rendement locatif brut DECIMAL (0.0349 = 3.49%). La base
  //    stocke en POURCENTAGE, l'appelant doit diviser par 100 avant de passer.
  // ──────────────────────────────────────────────────────────────────────
  rentData?: {
    rentPerM2Month: number | null;
    yieldRate: number | null;
  };
  // Sprint Comparaison Directe : prix/m² des ventes comparables (memes
  // commune + famille de type + regle "est comparable" deux etats), deja
  // filtrees et chargees EN AMONT par la route (service_role, best-effort).
  // Le moteur reste pur/sync : il ne fait que consommer cette liste. Absente
  // ou vide -> methode non applicable -> 100% observatoire (comportement
  // historique preserve).
  comparablesPpsqm?: number[];
  // ──────────────────────────────────────────────────────────────────────
  // 16 dec. 2026 : vetuste par poste, annexes officielles, travaux a prevoir.
  // ──────────────────────────────────────────────────────────────────────
  /**
   * Annee de calcul (fournie par la route : annee de la date du serveur).
   * Le moteur ne lit jamais la date systeme. Absente : aucune estimation
   * chiffree (reponse MANUAL_ESTIMATE).
   */
  asOfYear?: number;
  /** Surface de cave ou de sous-sol non amenage (m2, 0 a 500). */
  caveArea?: number;
  /** Annee de construction ou de derniere renovation de la piscine. */
  poolYear?: number;
  /**
   * Travaux a prevoir : categories concernees (pour l'avis de valeur) et
   * montant en euros deduit de la valeur (0 a 2 000 000).
   */
  futureWorks?: { categories?: WorkCategory[]; amount?: number };
}

// ============================================================================
// Sprint C7 : Constantes methode Observatoire (placeholders commit 1).
// Les vraies valeurs sont injectees aux commits 2-7. Garder ces objets
// dans le meme fichier evite un import circulaire avec methodHedonic etc.
// ============================================================================

/** Sprint C7 : coefficients CPE A++ → I (modele hedonique Observatoire LU
 *  + green premium STATEC/Spuerkeess 2023). D = reference 1.00.
 *  Brief Julien : A++/A+ alignes sur A (Observatoire publie 9 valeurs A→I,
 *  les classes A++/A+ historiques heritent du meme coef A). */
export const CPE_COEF_C7: Record<EnergyClass, number> = {
  "A++": 1.05,
  "A+": 1.05,
  A: 1.05,
  B: 1.03,
  C: 1.01,
  D: 1.0,
  E: 0.97,
  F: 0.94,
  G: 0.9,
  H: 0.88,
  I: 0.85,
};

/** Coefficients d'etat (appartements et maisons, regle du 16 dec. 2026).
 *  « new », « excellent », « renovated » et « good » valent 1,00 : l'age et
 *  les travaux realises passent par la vetuste par poste (anciennes valeurs :
 *  new 1,08 ; excellent et renovated 1,05). « fair », « to_renovate » et
 *  « major_works » gardent leur decote (valeurs existantes, sans source
 *  officielle), sauf si un montant de travaux a prevoir est fourni : l'etat
 *  vaut alors 1,00 et seul le montant est deduit (cf. stateCoefFor). */
export const STATE_COEF_C7: Record<PropertyState, number> = {
  new: 1.0,
  excellent: 1.0,
  renovated: 1.0,
  good: 1.0, // reference
  fair: 0.95, // correct, a rafraichir
  to_renovate: 0.88, // a renover travaux moyens
  major_works: 0.8, // gros travaux necessaires
};

/** Montant de travaux a prevoir retenu (0 si absent ou invalide). */
export function futureWorksAmount(inputs: EstimationInputs): number {
  const a = Number(inputs.futureWorks?.amount);
  return Number.isFinite(a) && a > 0 ? a : 0;
}

/** Coefficient d'etat : 1,00 des qu'un montant de travaux a prevoir est fourni. */
export function stateCoefFor(state: PropertyState, inputs: EstimationInputs): number {
  if (futureWorksAmount(inputs) > 0) return 1.0;
  return STATE_COEF_C7[mapLegacyState(state)] ?? 1.0;
}

/** Sprint C7 : coefficients etage Observatoire (apartment uniquement).
 *  middle (2-3e) = reference 1.00. N/A pour segment='house' (=1.00).
 *  deriveFloorFromType() (commit 1) deduit 'penthouse' depuis PropertyType
 *  legacy = 'penthouse' si l'utilisateur n'a pas saisi floorType. */
export const FLOOR_COEF_C7: Record<FloorType, number> = {
  basement: 0.88, // sous-sol / rez-de-jardin
  ground: 0.93, // rez-de-chaussee
  first: 0.97, // 1er etage
  middle: 1.0, // 2-3e etage (reference)
  high: 1.03, // 4-5e etage
  top: 1.05, // dernier etage standard
  penthouse: 1.1, // attique / penthouse
};

/** Sprint C7 : coefficients atypique Observatoire (apartment uniquement).
 *  standard = reference 1.00. N/A pour segment='house' (=1.00).
 *  Dec. 2026 : studio 1,00 et plus de studio automatique sous 35 m2 : la
 *  surface est deja prise en compte par la courbe des classes de surface
 *  (Logement en chiffres n°20). */
export const ATYPICAL_COEF_C7: Record<AtypicalType, number> = {
  standard: 1.0, // reference
  studio: 1.0, // dec. 2026 : effet petite surface porte par la courbe de surface
  duplex: 0.95, // -5% perte de plain-pied
  triplex: 0.92, // -8% accentuation duplex
  loft: 1.05, // +5% prestige industriel
};

/** Sprint C7 : mapping doux state legacy → C7 (back-compat).
 *  `renovated` ancien → `excellent` C7 (rename, meme coef cible 1.05). */
function mapLegacyState(state: PropertyState | undefined): PropertyState {
  if (!state) return "good";
  if (state === "renovated") return "excellent";
  return state;
}

/** Sprint C7 : derive floorType + atypicalType depuis PropertyType legacy
 *  si l'utilisateur n'a pas saisi explicitement les nouveaux champs C7. */
function deriveAtypicalFromType(
  inputs: EstimationInputs,
): AtypicalType {
  if (inputs.atypicalType) return inputs.atypicalType;
  if (inputs.type === "duplex") return "duplex";
  // penthouse, appartement → standard (le penthouse passe par floorType).
  return "standard";
}

function deriveFloorFromType(inputs: EstimationInputs): FloorType {
  if (inputs.floorType) return inputs.floorType;
  if (inputs.type === "penthouse") return "penthouse";
  return "middle";
}

/** Sprint C7 : segment Observatoire derive du PropertyType legacy. */
function isHouseSegment(type: PropertyType): boolean {
  return type === "maison" || type === "villa";
}

// ============================================================================
// Annexes des appartements (decembre 2026)
// ============================================================================

/**
 * Balcons, loggias et terrasses. Norme ILNAS 101:2016 : surfaces exclues de
 * la surface habitable (surfaces accessoires). Ponderation du cadastre
 * (Administration du cadastre et de la topographie, « Calcul de la surface
 * utile et de la quote-part », 03-2022) : balcon et terrasse 0,4, reduit de
 * 0,1 (donc 0,3) pour la part au-dela de 20 m2. Des le premier m2.
 */
export const OUTDOOR_WEIGHT_FIRST = 0.4;
export const OUTDOOR_WEIGHT_BEYOND = OUTDOOR_WEIGHT_FIRST - 0.1;
export const OUTDOOR_THRESHOLD_SQM = 20;

/** Surface ponderee d'un balcon ou d'une terrasse (m2 equivalents habitables). */
export function weightedOutdoorSqm(area: number | undefined): number {
  const a = Math.max(0, Number(area) || 0);
  return (
    Math.min(a, OUTDOOR_THRESHOLD_SQM) * OUTDOOR_WEIGHT_FIRST +
    Math.max(a - OUTDOOR_THRESHOLD_SQM, 0) * OUTDOOR_WEIGHT_BEYOND
  );
}

// Jardin privatif : CHOIX MAPA existant (800 EUR/m2, plafond 50 000), inchange,
// non source officiellement.
const GARDEN_PER_SQM = 800;
const GARDEN_CAP = 50_000;
/** Plafond de places de parking prises en compte (par type de place). */
const PARKING_CAP = 5;

/** Cave presente : surface de cave > 0 ou case « cave » cochee. */
export function hasCave(inputs: EstimationInputs): boolean {
  return (Number(inputs.caveArea) || 0) > 0 || inputs.cellar === true;
}

export interface AnnexesDetail {
  parking: number;
  parking_place_interieure: number;
  parking_place_exterieure: number;
  cave: number;
  balcon: number;
  balcon_m2_ponderes: number;
  terrasse: number;
  terrasse_m2_ponderes: number;
  jardin: number;
  total: number;
}

/**
 * Annexes d'un appartement, ajoutees au prix (jamais a la surface
 * habitable). `pricePerM2` : prix au m2 du bien hors annexes, apres
 * coefficients, vetuste et plafond 1.
 *  - parking : valeurs implicites officielles 2025 de l'Observatoire de
 *    l'Habitat (prix affines) : 62 000 EUR par place interieure ou garage,
 *    30 000 EUR par place exterieure, 5 places au plus de chaque ;
 *  - cave : 12 000 EUR (meme source) si caveArea > 0 ou cellar = true ;
 *  - balcon ou loggia, terrasse : surface ponderee x prix au m2 du bien ;
 *  - jardin : CHOIX MAPA existant, inchange.
 */
export function annexesDetail(inputs: EstimationInputs, pricePerM2: number): AnnexesDetail {
  const parkingIndoor = Math.max(0, Math.min(PARKING_CAP, Math.floor(Number(inputs.parkingIndoor) || 0)));
  const parkingOutdoor = Math.max(0, Math.min(PARKING_CAP, Math.floor(Number(inputs.parkingOutdoor) || 0)));
  const parking = parkingIndoor * ANNEXE_PLACE_INTERIEURE_EUR + parkingOutdoor * ANNEXE_PLACE_EXTERIEURE_EUR;

  const cave = hasCave(inputs) ? ANNEXE_CAVE_EUR : 0;

  const balconM2 = weightedOutdoorSqm(inputs.balconyArea);
  const terrasseM2 = weightedOutdoorSqm(inputs.terraceArea);
  const balcon = balconM2 * pricePerM2;
  const terrasse = terrasseM2 * pricePerM2;

  const jardin = Math.min(GARDEN_CAP, Math.max(0, inputs.gardenArea ?? 0) * GARDEN_PER_SQM);

  return {
    parking,
    parking_place_interieure: ANNEXE_PLACE_INTERIEURE_EUR,
    parking_place_exterieure: ANNEXE_PLACE_EXTERIEURE_EUR,
    cave,
    balcon: Math.round(balcon),
    balcon_m2_ponderes: Math.round(balconM2 * 100) / 100,
    terrasse: Math.round(terrasse),
    terrasse_m2_ponderes: Math.round(terrasseM2 * 100) / 100,
    jardin,
    total: parking + cave + balcon + terrasse + jardin,
  };
}

/** Total des annexes (cf. annexesDetail). */
export function bonusAnnexes(inputs: EstimationInputs, pricePerM2: number): number {
  return annexesDetail(inputs, pricePerM2).total;
}

// ============================================================================
// Vetuste par poste (regle MAPA du 16 dec. 2026, validee par Julien)
// ============================================================================
//
// Methode de la valeur intrinseque : chaque poste du bati perd 1 % de sa
// valeur par an (duree de vie 100 ans), a partir de l'annee de sa derniere
// realisation (annee de construction s'il n'a jamais ete refait). Un poste
// refait repart a 100 % l'annee des travaux. Plancher de chaque poste : 40 %.
// L'annee de calcul est une entree (asOfYear) : aucune date systeme ici.

export type PosteBati =
  | "structure"
  | "toiture"
  | "facade_isolation"
  | "fenetres_portes"
  | "chauffage"
  | "electricite"
  | "plomberie_sdb"
  | "cuisine"
  | "sols"
  | "peintures";

/**
 * Parts des postes dans la valeur du bati neuf. CHOIX MAPA du 16/12/2026,
 * valide par Julien, non source officiellement. Totaux par famille conformes
 * a Travaux.com 2026 : gros oeuvre 55 % (structure, toiture, facade et
 * isolation), second oeuvre 35 % (fenetres et portes, chauffage,
 * electricite, plomberie et salle de bain, cuisine), finitions 10 % (sols,
 * peintures). La structure n'est pas refaisable.
 */
export const PARTS_POSTES: Readonly<Record<PosteBati, number>> = {
  structure: 0.4,
  toiture: 0.08,
  facade_isolation: 0.07,
  fenetres_portes: 0.08,
  chauffage: 0.08,
  electricite: 0.06,
  plomberie_sdb: 0.07,
  cuisine: 0.06,
  sols: 0.06,
  peintures: 0.04,
};

/** Postes des parties privatives d'un appartement (39 % du bati). */
export const POSTES_PRIVATIFS: readonly PosteBati[] = [
  "fenetres_portes",
  "chauffage",
  "plomberie_sdb",
  "cuisine",
  "sols",
  "peintures",
];

/**
 * Categories de travaux du formulaire vers les postes. photovoltaique et
 * amenagement_exterieur : hors bati, sans effet sur le prix (gardees pour
 * l'avis de valeur). piscine : traitee a part (maisons).
 */
export const CATEGORIE_VERS_POSTE: Readonly<Partial<Record<WorkCategory, PosteBati>>> = {
  toiture: "toiture",
  facade_isolation: "facade_isolation",
  menuiseries: "fenetres_portes",
  pac: "chauffage",
  chauffage: "chauffage",
  electricite: "electricite",
  salle_de_bain: "plomberie_sdb",
  cuisine: "cuisine",
  sols_revetements: "sols",
  peinture: "peintures",
};

/**
 * Perte de valeur par an : 1 % (duree de vie 100 ans, methode de la valeur
 * intrinseque). CHOIX MAPA du 16/12/2026, valide par Julien, non source
 * officiellement.
 */
export const VETUSTE_TAUX_ANNUEL = 0.01;
/**
 * Plancher de chaque poste : 40 %. CHOIX MAPA du 16/12/2026, valide par
 * Julien, non source officiellement (plancher deja utilise par
 * methodDepreciatedReplacement).
 */
export const VETUSTE_PLANCHER = 0.4;
/**
 * Bien de reference : construit en 1985, aucun poste refait. CHOIX MAPA du
 * 16/12/2026, valide par Julien, non source officiellement (meme reference
 * pour la maison de calibrage et l'ajustement des appartements).
 */
export const ANNEE_REFERENCE = 1985;

/** Part de valeur restante d'un poste realise en `annee`, calculee en `asOfYear`. */
export function valeurRestante(annee: number, asOfYear: number): number {
  const age = Math.max(0, asOfYear - annee);
  return Math.max(VETUSTE_PLANCHER, 1 - VETUSTE_TAUX_ANNUEL * age);
}

export interface PosteVetuste {
  poste: PosteBati;
  part: number;
  annee: number;
  valeur_restante: number;
}

/**
 * Detail poste par poste : annee retenue = derniere realisation (travaux
 * declares, jamais avant la construction), sinon annee de construction.
 */
export function detailVetuste(
  yearBuilt: number,
  works: WorkItem[] | undefined,
  asOfYear: number,
  postes: readonly PosteBati[] = Object.keys(PARTS_POSTES) as PosteBati[],
): PosteVetuste[] {
  const derniere = new Map<PosteBati, number>();
  for (const w of works ?? []) {
    const p = CATEGORIE_VERS_POSTE[w.category];
    const y = Number(w.year);
    if (!p || p === "structure" || !Number.isFinite(y)) continue;
    derniere.set(p, Math.max(derniere.get(p) ?? -Infinity, y));
  }
  return postes.map((poste) => {
    const annee = Math.max(yearBuilt, derniere.get(poste) ?? yearBuilt);
    return { poste, part: PARTS_POSTES[poste], annee, valeur_restante: valeurRestante(annee, asOfYear) };
  });
}

/** Somme des (part x valeur restante) d'une liste de postes. */
export function sommeVetuste(detail: readonly PosteVetuste[]): number {
  // Arrondi a 1e-12 : evite les residus de virgule flottante (1,0000000000000002).
  return Math.round(detail.reduce((s, p) => s + p.part * p.valeur_restante, 0) * 1e12) / 1e12;
}

/** Facteur de vetuste d'une maison (tous les postes) : 1 pour une maison neuve. */
export function facteurVetusteMaison(yearBuilt: number, works: WorkItem[] | undefined, asOfYear: number): number {
  return sommeVetuste(detailVetuste(yearBuilt, works, asOfYear));
}

/**
 * Ajustement de vetuste d'un appartement, en euros : surface x cout du neuf
 * x somme, sur les postes privatifs, de part x (valeur restante du bien -
 * valeur restante de reference). Reference : construit en 1985, aucun poste
 * refait. Annee de construction absente : ajustement 0.
 */
export function ajustementVetusteAppartement(
  surface: number,
  yearBuilt: number | undefined,
  works: WorkItem[] | undefined,
  asOfYear: number,
): { euros: number; detail: PosteVetuste[]; reference: PosteVetuste[] } {
  if (!yearBuilt) return { euros: 0, detail: [], reference: [] };
  const detail = detailVetuste(yearBuilt, works, asOfYear, POSTES_PRIVATIFS);
  const reference = detailVetuste(ANNEE_REFERENCE, undefined, asOfYear, POSTES_PRIVATIFS);
  const euros = surface * BATI_COST_NEW_PER_SQM * (sommeVetuste(detail) - sommeVetuste(reference));
  return { euros, detail, reference };
}

// ============================================================================
// Effet de la surface (decembre 2026)
// ============================================================================

/**
 * Prix au m2 par classe de surface, appartements, 1er juillet 2025 au 30 juin
 * 2026. Source : Logement en chiffres n°20 (septembre 2026). Chaque classe
 * est placee en son milieu (40, 60, 80, 100, 120 et 140 m2).
 */
const SURFACE_CLASSES: readonly { point: number; existant: number; vefa: number }[] = [
  { point: 40, existant: 9_435, vefa: 11_573 }, // moins de 50 m2
  { point: 60, existant: 8_108, vefa: 10_362 }, // 50 a 69 m2
  { point: 80, existant: 7_534, vefa: 9_245 }, // 70 a 89 m2
  { point: 100, existant: 7_181, vefa: 9_148 }, // 90 a 109 m2
  { point: 120, existant: 6_861, vefa: 8_879 }, // 110 a 129 m2
  { point: 140, existant: 6_441, vefa: 8_063 }, // 130 m2 et plus
];
/** Moyennes nationales de la meme publication (Logement en chiffres n°20). */
const SURFACE_NATIONAL_AVERAGE = { existant: 7_712, vefa: 9_839 } as const;

export type SurfaceSegment = "existant" | "vefa";

/** Coefficient de classe = prix de la classe / moyenne nationale (calcule, jamais tape). */
export function surfaceClassCoefs(segment: SurfaceSegment): { point: number; coef: number }[] {
  return SURFACE_CLASSES.map((c) => ({ point: c.point, coef: c[segment] / SURFACE_NATIONAL_AVERAGE[segment] }));
}

/**
 * Coefficient de surface : interpolation lineaire entre les milieux de
 * classe. Sous 40 m2 : valeur du point 40 ; au-dela de 140 m2 : valeur du
 * point 140 (pas d'extrapolation, aucune donnee pour les tres grandes
 * surfaces).
 */
export function surfaceClassCoef(surface: number, segment: SurfaceSegment): number {
  const pts = surfaceClassCoefs(segment);
  if (!(surface > pts[0].point)) return pts[0].coef;
  const last = pts[pts.length - 1];
  if (surface >= last.point) return last.coef;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (surface <= b.point) return a.coef + ((surface - a.point) / (b.point - a.point)) * (b.coef - a.coef);
  }
  return last.coef;
}

/** Retour d'erreur pays non couvert (EVS = LU only). */
export interface CountryNotCoveredError {
  error: "COUNTRY_NOT_COVERED";
  message: string;
}

export type Confidence = "HIGH" | "MEDIUM" | "LOW";

export interface MethodResult {
  applicable: boolean;
  price: number | null;
  details: Record<string, unknown>;
  warnings: string[];
}

export interface EstimationResult {
  client_output: {
    price_low: number;
    price_mid: number;
    price_high: number;
    confidence: Confidence;
  };
  internal_output: {
    methods: {
      /** Sprint 6-methodes : slot dedie au calibrage MAPA (Observatoire C7
       *  pour apparts / bati+terrain POL3-6 pour maisons). Source du
       *  client_output.price_mid par defaut (poids 1.0). */
      observatoire: MethodResult;
      sales_comparison: MethodResult;
      hedonic: MethodResult;
      income_capitalization: MethodResult;
      depreciated_replacement: MethodResult;
      statec_reference: MethodResult;
    };
    weighted_price: number;
    std_deviation_pct: number;
    confidence_score: number; // 0-100
    warnings: string[];
    inputs_snapshot: EstimationInputs;
    weights_used: MethodWeights;
    computed_at: string;
  };
}

export interface MethodWeights {
  observatoire: number;
  sales_comparison: number;
  hedonic: number;
  income_capitalization: number;
  depreciated_replacement: number;
  statec_reference: number;
}

/**
 * Ponderation par defaut du blend observatoire <-> comparaison directe.
 *
 * PROPOSITION A VALIDER PAR JULIEN : observatoire 0.7 / sales_comparison 0.3.
 * Justification : l'observatoire (baseline officielle + coefficients calibres)
 * reste le socle majoritaire ; les ventes reelles MAPA apportent un ancrage
 * marche local mais sont peu nombreuses et heterogenes -> 30% donne un signal
 * significatif sans dominer. Les 4 autres methodes restent a 0 (affichage).
 *
 * Le blend n'est actif QUE si sales_comparison est applicable (>= 1 comparable) :
 * sinon le prix reste 100% observatoire (comportement historique preserve).
 * Julien peut ensuite ajuster ces poids par estimation via les sliders admin
 * (weights_used) : override manuel post-calcul.
 */
export const DEFAULT_WEIGHTS: MethodWeights = {
  observatoire: 0.7,
  sales_comparison: 0.3,
  hedonic: 0,
  income_capitalization: 0,
  depreciated_replacement: 0,
  statec_reference: 0,
};

// ============================================================================
// Coefficients (TEGoVA EVS + Observatoire Habitat + ajustements MAPA)
// ============================================================================

/**
 * État : coefficient multiplicateur sur prix de base m².
 *
 * Recalibration POL2-6 (2026-05-19) : le brief définit l'état « bon » comme
 * −5/−10 % vs la baseline « neuf ». On retient le milieu (−7,5 %) :
 *   new = 1.20 (réf neuf) ; renovated = new −5 % ≈ 1.13 ;
 *   good = new −7,5 % ≈ 1.11 ; to_renovate = 0.80 (décote travaux ~33 % vs neuf).
 * Cf. docs/qa/EVS_RECALIBRATION_2026-05-18.md (TEGoVA EVS 2020 + Observatoire).
 */
// Sprint C7 : PropertyState etendu de 4 a 7 valeurs (mapping doux des
// anciennes : renovated → excellent). Cette table reste utilisee par les
// methodes legacy code-mort (methodHedonic / methodStatecReference /
// estimateApartment / estimateHouse). Les nouveaux etats (excellent / fair /
// major_works) heritent par defaut des coefs proches pour eviter une
// regression silencieuse des fixtures maisons (qui continuent d'utiliser
// estimateHouse → STATE_COEF).
const STATE_COEF: Record<PropertyState, number> = {
  to_renovate: 0.8,
  good: 1.11,
  renovated: 1.13,
  new: 1.2,
  // Sprint C7 ajouts (alignes sur valeurs proches existantes pour code mort) :
  excellent: 1.13, // alias renovated
  fair: 0.95, // entre to_renovate (0.8) et good (1.11)
  major_works: 0.7, // pire que to_renovate
};

/**
 * Classe énergétique : coefficient (impact sur prix au m²).
 *
 * Recalibration POL2-6 : barème brief, B = baseline (1.00) :
 *   A++/A+/A : +5/+8 %  | B : 0 % (réf) | C : −3/−5 %
 *   D : −8/−12 % (et NON −3 %) | E-F : −12/−18 % | G-H-I : −18/−25 %.
 * Valeurs retenues (extrémité la moins agressive de chaque plage pour D,
 * justifiée par le bon vieillissement du bâti early-2000s LU) :
 */
// FIGÉ : calibration finale MAPA-validée Julien (POL3-6 Étape 1.D).
// NE PAS modifier. Spec : A+/AP/A 1.10 ; "A++" = top tier → 1.10 (clé du
// type EnergyClass, alignée sur A+/A conformément au barème Julien).
const ENERGY_COEF: Record<EnergyClass, number> = {
  "A++": 1.1,
  "A+": 1.1,
  A: 1.1,
  B: 1.05,
  C: 1.02,
  D: 1.0,
  // Dec. 2026 : le saut de 1,00 (D) a 0,86 (E) n'avait aucune source. Extremes
  // gardes (D 1,00 ; G 0,80 ; H et I 0,78), lissage E 0,93 et F 0,87.
  // Bareme maisons toujours sans source officielle.
  E: 0.93,
  F: 0.87,
  G: 0.8,
  H: 0.78,
  I: 0.78,
};

/**
 * Année de construction : coefficient (POL2-6 : barème brief).
 *   2020+ : +5/+10 % | 2010-19 : baseline | 2000-09 : −8/−12 %
 *   1990-99 : −12/−18 % | 1980-89 : −18/−25 % | <1980 non rénové : −25/−35 %.
 * Si l'année est inconnue → 1.0 (neutre, pas de pénalité arbitraire).
 */
// FIGÉ : calibration finale MAPA-validée Julien (POL3-6 Étape 1.E).
// NE PAS modifier. Année absente → 1.0 (neutre, dégradation gracieuse).
// 16 dec. 2026 : methodes informatives seulement (poids 0). Les seuils
// d'annee (2020, 2010, 2000, 1990, 1980, poses en 2026) sont exprimes en age
// a la date de calcul (6, 16, 26, 36 et 46 ans) : memes valeurs en 2026,
// aucune annee fixe. Annee de calcul absente : 1,0.
function yearCoef(year: number | undefined, asOfYear: number | undefined): number {
  if (!year || !asOfYear) return 1.0;
  const age = asOfYear - year;
  if (age <= 6) return 1.0;
  if (age <= 16) return 0.96;
  if (age <= 26) return 0.92;
  if (age <= 36) return 0.88;
  if (age <= 46) return 0.84;
  return 0.78;
}

/**
 * Valeur € totale des emplacements de parking d'un bien (POL3-6).
 *
 * Coefficient PAR COMMUNE délégué à `lib/estimation/parking-coeff.ts`
 * (module dédié, valeurs Observatoire/notarié 2025-26 : box couronne
 * 28-35 k€, hyper-centre/Belair 40-50 k€).
 *
 * Rétrocompat : l'ancien drapeau `parking: boolean` (POL2-6, formulaire
 * legacy) ⇒ 1 emplacement INTÉRIEUR si parkingInterior/Exterior absents.
 */
function computeParkingValue(inputs: EstimationInputs): number {
  let interior = inputs.parkingInterior ?? 0;
  let exterior = inputs.parkingExterior ?? 0;
  if (
    inputs.parkingInterior === undefined &&
    inputs.parkingExterior === undefined &&
    inputs.parking
  ) {
    interior = 1;
  }
  if (interior <= 0 && exterior <= 0) return 0;
  return calcParkingValue(inputs.commune, inputs.quartier, interior, exterior);
}

// ============================================================================
// Travaux realises (16 dec. 2026)
// ============================================================================
//
// Ancien module « MODULE TRAVAUX / VETUSTE (POL3-6) » supprime : les montants
// des travaux realises ne changent plus le prix (calcWorksAddedValue,
// calcWorkRetention, WORKS_CATEGORIES et la prime piscine de 15 % sont
// retires du calcul). Seule l'annee des travaux compte, par la vetuste par
// poste (detailVetuste). Les montants restent dans inputs pour l'avis de
// valeur.

/** Type de bien : coefficient sur prix base appartement référence. */
const TYPE_COEF: Record<PropertyType, number> = {
  appartement: 1.0,
  maison: 1.0, // gère séparément via referenceMaison m²
  penthouse: 1.35,
  duplex: 1.1,
  villa: 1.0, // une villa est une maison, decision de Julien du 17 dec. 2026
};

/** Étage (pour appartement) : coefficient. */
function floorCoef(floor: number | undefined, totalFloors: number | undefined): number {
  if (floor === undefined) return 1.0;
  if (floor <= 0) return 0.95; // RDC ou sous-sol
  if (floor <= 2) return 1.0;
  if (floor <= 4) return 1.03;
  if (totalFloors && floor === totalFloors) return 1.07; // dernier
  return 1.05;
}

// ============================================================================
// Helpers internes
// ============================================================================

function normCommune(s: string): string {
  return s.trim().toLowerCase();
}

/** Trouve la ligne commune (insensible casse + tolérant ' ' / '-'). */
export function findCommune(name: string): CommunePrices | null {
  const norm = normCommune(name).replace(/-/g, " ");
  return (
    LUXEMBOURG_COMMUNES_PRICES.find(
      (r) => normCommune(r.commune).replace(/-/g, " ") === norm,
    ) ?? null
  );
}

/** Trouve la ligne quartier VDL. */
export function findVdlQuartier(name: string): VdlQuartierPrices | null {
  const norm = normCommune(name);
  return (
    VDL_QUARTIERS_PRICES.find((r) => normCommune(r.quartier) === norm) ?? null
  );
}

/** Récupère le prix €/m² baseline le plus fiable selon priorité notarié > annoncé décoté. */
export function getBaseline(
  type: "appartement" | "maison",
  commune: string,
  quartier?: string,
): {
  pricePerM2: number;
  source: "real_notarial" | "real_vefa" | "announced_discounted" | "fallback";
  confidence: Confidence;
  reference: string;
} | null {
  // Quartier VDL si Luxembourg-Ville
  if (quartier && normCommune(commune).startsWith("luxembourg")) {
    const q = findVdlQuartier(quartier);
    if (q) {
      if (type === "appartement" && q.estimated_appart_m2_from_ann) {
        return {
          pricePerM2: q.estimated_appart_m2_from_ann,
          source: "announced_discounted",
          confidence: "MEDIUM",
          reference: `VDL quartier ${q.quartier} (annonces ${ANNOUNCED_DISCOUNT_LABEL})`,
        };
      }
      if (type === "maison" && q.estimated_maison_m2_from_ann) {
        return {
          pricePerM2: q.estimated_maison_m2_from_ann,
          source: "announced_discounted",
          confidence: "MEDIUM",
          reference: `VDL quartier ${q.quartier} (annonces maisons ${ANNOUNCED_DISCOUNT_LABEL})`,
        };
      }
    }
  }

  // Commune
  const c = findCommune(commune);
  if (!c) return null;

  if (type === "appartement") {
    if (c.real_existing_avg_m2) {
      return {
        pricePerM2: c.real_existing_avg_m2,
        source: "real_notarial",
        confidence: "HIGH",
        reference: `${c.commune} (notarial, ${c.real_existing_count} ventes)`,
      };
    }
    if (c.estimated_appart_m2_from_ann) {
      return {
        pricePerM2: c.estimated_appart_m2_from_ann,
        source: "announced_discounted",
        confidence: "MEDIUM",
        reference: `${c.commune} (annonces ${ANNOUNCED_DISCOUNT_LABEL}, ${c.announced_appart_count} offres)`,
      };
    }
  } else if (type === "maison") {
    if (c.estimated_maison_m2_from_ann) {
      return {
        pricePerM2: c.estimated_maison_m2_from_ann,
        source: "announced_discounted",
        confidence: "MEDIUM",
        reference: `${c.commune} (annonces maisons ${ANNOUNCED_DISCOUNT_LABEL}, ${c.announced_maison_count} offres)`,
      };
    }
  }
  return null;
}

// ============================================================================
// Recalibration baseline communes périphériques LU (POL2-6, 2026-05-19)
// ============================================================================
//
// Sources : Observatoire de l'Habitat (data.public.lu, CC0) : datasets
// prix-de-vente-des-appartements-par-commune (actes notariés 2025, publication
// mars 2026) + narratif Observatoire Q4'25/Q1'26 (marché en correction/
// stabilisation après le pic 2022, volumes notariés faibles donc moyennes
// communales bruitées). estimator.lu : méthodologie publique non récupérable
// (sandbox sans egress réseau : cf. EVS_RECALIBRATION_2026-05-18.md).
//
// Problème : `real_existing_avg_m2` est une MOYENNE qui mélange tout le stock
// (1960s à neuf) sur peu de ventes. Pour les 6 communes périphériques visées,
// on segmente DANS la fourchette notariée publiée `real_existing_range` :
//   - stock vétuste / à rénover  → bas de fourchette  (revu À LA BAISSE,
//     conforme au brief « marché 2026 en correction, revoir DOWN ») ;
//   - bon état + post-2000       → haut de fourchette (segment supérieur réel
//     des comparables notariés : pratique de segmentation Observatoire).
// Puis facteur de correction marché 2026 = −3 % (Observatoire Q4'25/Q1'26).

// POL3-6 : CADRAGE MÉTIER : le moteur s'applique UNIFORMÉMENT à TOUTES
// les communes LU (aucune exclue), chacune avec SA baseline notariée. La
// segmentation dans la fourchette notariée `real_existing_range` n'est
// donc plus restreinte à 6 communes : elle s'applique à toute commune LU
// disposant d'une fourchette notariée publiée parsable (le référentiel
// `real_existing_range` couvre les communes à volume ≥10 ventes). Sinon
// (peu de ventes, range "*") → baseline standard inchangée (fallback).

/** Correction marché 2026 (Observatoire Q4'25/Q1'26 : repli marché de masse). */
const MARKET_2026_CORRECTION = 0.97;

/** Parse "4440 € - 10048 €" → { low, high } ; null si non parsable. */
function parseRange(range: string | null): { low: number; high: number } | null {
  if (!range) return null;
  const nums = range.match(/\d[\d ]*/g);
  if (!nums || nums.length < 2) return null;
  const low = Number(nums[0].replace(/\s/g, ""));
  const high = Number(nums[1].replace(/\s/g, ""));
  if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) return null;
  return { low, high };
}

/**
 * Position [0..1] dans la fourchette notariée selon état + année (POL3-6).
 *
 * Recalibrée pour V2 : `real_existing_avg_m2` est une MOYENNE qui mélange
 * tout le stock (1960s→neuf). Le segment qui correspond à un bien donné
 * doit refléter sa qualité RELATIVE dans le panel notarié de la commune :
 *  - to_renovate                   → bas de fourchette (0.00)
 *  - good (état d'usage courant)    → tiers inférieur (0.10), c'est le
 *    stock le plus représenté donc proche du bas/médian du panel
 *  - renovated                     → ~0.30
 *  - new                           → ~0.55 (sans atteindre le sommet du
 *    panel, réservé au neuf prime VEFA hors périmètre)
 * Récence : +0.15 si ≥2000, +0.30 si ≥2015 (cumulatif au seuil atteint),
 * −0.10 si <1980 (stock ancien). Plafonné [0,1]. Calibrage Observatoire
 * Q4'25/Q1'26 (marché de masse en correction post-pic 2022) ; bandes
 * cibles brief POL3-6 vérifiées par scripts/test-engine.mjs.
 */
// Calibration finale MAPA-validée Julien (POL3-6 Étape 1.C). "good" ne doit
// jamais coller au plafond : plafond réservé à "new + récent 2020+".
function rangePosition(state: PropertyState, year: number | undefined, asOfYear: number | undefined): number {
  let pos: number;
  switch (state) {
    case "to_renovate":
      pos = 0.1;
      break;
    case "good":
      pos = 0.45;
      break;
    case "renovated":
      pos = 0.7;
      break;
    case "new":
      pos = 0.9;
      break;
    default:
      pos = 0.45;
  }
  // 16 dec. 2026 : seuils exprimes en age a la date de calcul (cf. yearCoef).
  if (year !== undefined && asOfYear) {
    const age = asOfYear - year;
    if (age <= 6) pos += 0.15;
    else if (age <= 16) pos += 0.1;
    else if (age <= 26) pos += 0.05;
    else if (age > 46) pos -= 0.15;
  }
  return Math.max(0, Math.min(1.0, pos));
}

/**
 * Recalibre le €/m² baseline par SEGMENTATION dans la fourchette notariée
 * publiée `real_existing_range` de la commune (Observatoire 2025).
 *
 * POL3-6 : CADRAGE : appliqué à TOUTE commune LU disposant d'une
 * fourchette notariée parsable, pour les APPARTEMENTS. Retourne null si
 * la commune n'a pas de fourchette notariée fiable (peu de ventes →
 * fallback baseline standard, jamais d'exclusion arbitraire).
 *
 * MAISON : la fourchette notariée `real_existing_range` du référentiel
 * mixe TOUT le stock vendu (fortement pondéré appartements/VEFA, plus
 * chers au m² que les maisons individuelles dans ces communes : cf.
 * écart `estimated_maison_m2_from_ann` ≈ 0,7 × appartement). La segmenter
 * sur-évaluerait les maisons. Les maisons restent donc sur leur baseline
 * `estimated_maison_m2_from_ann` (annonces maisons décotées au taux unique de lib/data/announced-discount.ts,
 * Observatoire) via getBaseline : recalibration appartement-only.
 */
function peripheralRecalibratedBaseline(
  type: "appartement" | "maison",
  commune: string,
  state: PropertyState,
  year: number | undefined,
  asOfYear: number | undefined,
): { pricePerM2: number; reference: string } | null {
  if (type !== "appartement") return null;
  const c = findCommune(commune);
  if (!c) return null;
  const r = parseRange(c.real_existing_range);
  if (!r) return null;
  const pos = rangePosition(state, year, asOfYear);
  const segmented = r.low + pos * (r.high - r.low);
  // Correction marché 2026 segment-aware (Observatoire Q4'25/Q1'26) : le
  // repli pèse sur le marché de masse (bas/médian du panel) ; le stock
  // prime/récent (haut de fourchette) s'est montré plus résilient → la
  // correction s'atténue au-delà du 80e centile du panel.
  const corrFactor =
    pos >= 0.8 ? 1.0 : MARKET_2026_CORRECTION + (1 - MARKET_2026_CORRECTION) * (pos / 0.8);
  const corrected = Math.round(segmented * corrFactor);
  return {
    pricePerM2: corrected,
    reference: `${c.commune} : segment notarié ${Math.round(pos * 100)}% de [${r.low} à ${r.high}] €/m² (Observatoire 2025), correction 2026 ${corrFactor < 1 ? `−${Math.round((1 - corrFactor) * 100)}%` : "neutre (segment prime résilient)"}`,
  };
}

/**
 * Garde-fous Belair (POL2-6, demande Julien) : un appartement à Belair (VDL)
 * ne peut pas sortir hors de [8 500 ; 16 000] €/m² baseline : plancher CPE H-I,
 * plafond neuf A++. Source : fourchette de marché Belair 2025 (Observatoire +
 * relevés MAPA). Appliqué sur le €/m² AVANT coefficients état/énergie.
 */
const BELAIR_FLOOR_M2 = 8500;
const BELAIR_CEILING_M2 = 16000;

function applyBelairGuardrail(
  pricePerM2: number,
  commune: string,
  quartier?: string,
): number {
  const isBelair =
    normCommune(quartier ?? "") === "belair" &&
    normCommune(commune).startsWith("luxembourg");
  if (!isBelair) return pricePerM2;
  return Math.max(BELAIR_FLOOR_M2, Math.min(BELAIR_CEILING_M2, pricePerM2));
}

/**
 * Baseline €/m² EFFECTIVE = recalibration périphérique éventuelle, sinon
 * baseline standard, puis garde-fou Belair. Utilisée par hédoniste + STATEC
 * pour cohérence (POL2-6).
 */
function effectiveBaseline(
  type: "appartement" | "maison",
  inputs: EstimationInputs,
  std: { pricePerM2: number; source: string; reference: string },
): { pricePerM2: number; reference: string; recalibrated: boolean } {
  const peri = peripheralRecalibratedBaseline(
    type,
    inputs.commune,
    inputs.state,
    inputs.yearBuilt,
    inputs.asOfYear,
  );
  const raw = peri ? peri.pricePerM2 : std.pricePerM2;
  const ref = peri ? peri.reference : std.reference;
  const guarded = applyBelairGuardrail(raw, inputs.commune, inputs.quartier);
  return {
    pricePerM2: guarded,
    reference:
      guarded !== raw ? `${ref} [garde-fou Belair appliqué]` : ref,
    recalibrated: Boolean(peri),
  };
}

// ============================================================================
// MÉTHODE 1 : Comparaison directe (Sales Comparison Approach)
// Consomme inputs.comparablesPpsqm (prix/m² des ventes MAPA comparables, deja
// filtrees commune + famille de type + regle "est comparable", chargees par la
// route en service_role). Prix = mediane des prix/m² retenus x surface du bien.
// Anti-outlier IQR (Tukey 1.5) applique seulement si >= 4 comparables.
// PAS d'indexation temporelle (decision Julien : prix bruts).
// ============================================================================

/** Mediane d'une liste non vide (interpolation lineaire au milieu). */
function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const n = s.length;
  const mid = Math.floor(n / 2);
  return n % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

/** Quantile p (0..1) par interpolation lineaire sur une liste triee. */
function quantile(sorted: number[], p: number): number {
  const n = sorted.length;
  if (n === 1) return sorted[0];
  const idx = p * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (idx - lo) * (sorted[hi] - sorted[lo]);
}

/**
 * Anti-outlier robuste : bornes de Tukey [Q1 - 1.5*IQR, Q3 + 1.5*IQR].
 * N'est applique QUE si >= 4 valeurs (sinon les quartiles ne sont pas fiables
 * et on ne filtre pas : regle Julien : "si trop peu de comparables, ne pas
 * filtrer agressivement"). Si le filtre viderait la liste, on garde l'original.
 */
function filterOutliersIqr(nums: number[]): number[] {
  if (nums.length < 4) return nums;
  const s = [...nums].sort((a, b) => a - b);
  const q1 = quantile(s, 0.25);
  const q3 = quantile(s, 0.75);
  const iqr = q3 - q1;
  const lo = q1 - 1.5 * iqr;
  const hi = q3 + 1.5 * iqr;
  const kept = s.filter((v) => v >= lo && v <= hi);
  return kept.length > 0 ? kept : s;
}

export function methodSalesComparison(inputs: EstimationInputs): MethodResult {
  const raw = (inputs.comparablesPpsqm ?? []).filter(
    (v) => typeof v === "number" && Number.isFinite(v) && v > 0,
  );

  if (raw.length === 0) {
    return {
      applicable: false,
      price: null,
      details: {
        reason:
          "Aucune vente comparable en base (mapa_historical_sales) pour cette commune / famille de type.",
      },
      warnings: [
        "Méthode comparaison directe : aucun comparable disponible, estimation basée sur l'observatoire seul.",
      ],
    };
  }

  const used = filterOutliersIqr(raw);
  const medianPpsqm = median(used);
  const price = Math.round(medianPpsqm * inputs.surfaceLiving);

  return {
    applicable: true,
    price,
    details: {
      method: "sales_comparison_v1",
      n_comparables_raw: raw.length,
      n_comparables_used: used.length,
      median_ppsqm: Math.round(medianPpsqm),
      outlier_method: raw.length >= 4 ? "iqr_tukey_1.5" : "none_too_few",
      surface: inputs.surfaceLiving,
    },
    warnings: [],
  };
}

/**
 * Blend observatoire <-> comparaison directe. Retourne le prix pondere si
 * sales est applicable, SINON le prix observatoire pur (comportement
 * historique preserve). Normalise sur les 2 poids concernes uniquement.
 */
function blendWithSales(
  observatoirePrice: number,
  sales: MethodResult,
  weights: MethodWeights,
): number {
  if (!sales.applicable || sales.price == null || sales.price <= 0) {
    return observatoirePrice;
  }
  const wObs = weights.observatoire;
  const wSales = weights.sales_comparison;
  const sum = wObs + wSales;
  if (sum <= 0) return observatoirePrice;
  return Math.round((wObs * observatoirePrice + wSales * sales.price) / sum);
}

// ============================================================================
// MÉTHODE 2 : Hédoniste enrichi (Hedonic Pricing)
// Prix de base €/m² × coefficients état + énergie + étage + spécificités
// ============================================================================

export function methodHedonic(inputs: EstimationInputs): MethodResult {
  const propType = inputs.type === "maison" || inputs.type === "villa" ? "maison" : "appartement";
  const baseline = getBaseline(propType, inputs.commune, inputs.quartier);
  if (!baseline) {
    return {
      applicable: false,
      price: null,
      details: { reason: `Aucun baseline trouvé pour commune "${inputs.commune}"` },
      warnings: [`Commune introuvable dans le référentiel : ${inputs.commune}`],
    };
  }

  const eff = effectiveBaseline(propType, inputs, baseline);
  // Sprint calibrage 1 : aligne l'echelle etat sur l'Observatoire (good=1.00
  // reference, pas de majoration legacy). mapLegacyState traduit le state
  // ancien (renovated -> excellent) avant le lookup C7.
  const stateCoef = STATE_COEF_C7[mapLegacyState(inputs.state)] ?? 1.0;
  const energyCoef = inputs.energy ? ENERGY_COEF[inputs.energy] : 1.0;
  const yrCoef = yearCoef(inputs.yearBuilt, inputs.asOfYear);
  const typeCoef = TYPE_COEF[inputs.type];
  const flrCoef =
    propType === "appartement" ? floorCoef(inputs.floor, inputs.totalFloors) : 1.0;
  const liftBonus = inputs.lift && inputs.floor && inputs.floor >= 3 ? 1.05 : 1.0;
  const exposureBonus = inputs.exposureSouth ? 1.03 : 1.0;
  const viewBonus =
    inputs.view === "exceptional" ? 1.08 : inputs.view === "open" ? 1.05 : 1.0;
  // Dec. 2026 : courbe des classes de surface (Logement en chiffres n°20),
  // en remplacement de la degressivite (apparts/penthouse/
  // duplex uniquement). Pour les maisons, methodHedonic est appelee mais on
  // n'applique PAS la degressivite (les maisons ont leur barème surfaceCoef
  // legacy via estimateHouse - on ne le perturbe pas ici).
  const surfaceDegCoef =
    propType === "appartement" ? surfaceClassCoef(inputs.surfaceLiving, inputs.vefa ? "vefa" : "existant") : 1.0;

  let pricePerM2 =
    eff.pricePerM2 *
    stateCoef *
    energyCoef *
    yrCoef *
    typeCoef *
    flrCoef *
    liftBonus *
    exposureBonus *
    viewBonus *
    surfaceDegCoef;

  const bareBricks = pricePerM2 * inputs.surfaceLiving;
  let basePrice = bareBricks;

  // Bonus terrasse (€ fixes par 10m²)
  const terraceBonus =
    inputs.terrace && inputs.terrace > 0
      ? Math.round(inputs.terrace / 10) * 5000
      : 0;
  basePrice += terraceBonus;

  // Parking (POL3-6) : coefficient PAR COMMUNE (lib/estimation/parking-coeff).
  // Rétrocompat : l'ancien `parking: boolean` ⇒ 1 emplacement intérieur.
  const parkingValue = computeParkingValue(inputs);
  basePrice += parkingValue;

  // 16 dec. 2026 : les montants des travaux realises ne changent plus le
  // prix (methode informative alignee sur le moteur).
  const worksValue = 0;

  return {
    applicable: true,
    price: Math.round(basePrice),
    details: {
      baseline_per_m2: Math.round(eff.pricePerM2),
      baseline_per_m2_raw: baseline.pricePerM2,
      baseline_source: eff.recalibrated ? "peripheral_recalibrated" : baseline.source,
      baseline_reference: eff.reference,
      coefficients: {
        state: stateCoef,
        energy: energyCoef,
        year: yrCoef,
        type: typeCoef,
        floor: flrCoef,
        lift_bonus: liftBonus,
        exposure_bonus: exposureBonus,
        view_bonus: viewBonus,
        surface_degressive: surfaceDegCoef,
      },
      adjusted_per_m2: Math.round(pricePerM2),
      bonus_terrace_eur: terraceBonus,
      bonus_parking_eur: parkingValue,
      works_added_value_eur: worksValue,
    },
    warnings: baseline.source === "announced_discounted"
      ? [`Baseline issue d'annonces (décote ${ANNOUNCED_DISCOUNT_LABEL} appliquée).`]
      : [],
  };
}

// ============================================================================
// MÉTHODE 3 : Capitalisation locative (Income Approach)
// Loyer annuel estimé / yield brut commune
// ============================================================================

/** Yields bruts approximatifs LU 2025 (source: ABBL + analyses MAPA). */
const DEFAULT_YIELD = 0.035; // 3.5% pour LU-Ville et grosses communes

// POL3-6 : yieldForCommune (calibration AGENT-B) SUPPRIMÉ : retour au
// DEFAULT_YIELD unique (valeur MAPA fixée).

/**
 * Loyer €/m²/mois indicatif par type.
 *
 * Recalibration POL2-6 : les valeurs périphériques 2025 (24 €/m²/mois appart)
 * étaient sous-estimées. Le marché locatif LU 2025-26 est resté tendu malgré
 * la correction des PRIX d'acquisition (Observatoire de l'Habitat : note
 * loyers Q4'25 : loyers couronne périphérique appartements bon état
 * ~27-30 €/m²/mois). Valeur retenue : 29 €/m²/mois (couronne), 34 (LU-Ville).
 */
function estimatedRentPerM2Month(
  commune: string,
  type: "appartement" | "maison",
): number {
  const isLuxCity = normCommune(commune).startsWith("luxembourg");
  if (type === "appartement") return isLuxCity ? 34 : 29;
  return isLuxCity ? 29 : 23; // maison
}

export function methodIncomeCapitalization(
  inputs: EstimationInputs,
): MethodResult {
  const propType = inputs.type === "maison" || inputs.type === "villa" ? "maison" : "appartement";

  // Sprint 2 : si rentData fourni (issu de lu_market_prices_by_commune via
  // /api/estimate), on utilise les valeurs reelles. Le loyer en base est
  // pour appartement -> ×0.82 si maison/villa. Le yield est en DECIMAL.
  // Fallback hardcode (estimatedRentPerM2Month + DEFAULT_YIELD) si donnee
  // absente ou commune introuvable.
  const rentDataRent = inputs.rentData?.rentPerM2Month;
  const rentDataYield = inputs.rentData?.yieldRate;
  const usedRealRent = rentDataRent != null;
  const usedRealYield = rentDataYield != null;

  const rentPerM2 = usedRealRent
    ? rentDataRent * (propType === "maison" ? 0.82 : 1)
    : estimatedRentPerM2Month(inputs.commune, propType);
  const yieldRef = usedRealYield ? rentDataYield : DEFAULT_YIELD;

  const annualRent = rentPerM2 * inputs.surfaceLiving * 12;
  const price = annualRent / yieldRef;

  // Plafond legal LU : loyer annuel <= 5% du capital investi.
  const legalMaxRentMonth =
    inputs.surfaceLiving > 0 ? Math.round((price * 0.05) / 12) : null;

  const warnings: string[] = [
    "Méthode informative pour résidence principale (plus pertinente pour locatif).",
  ];
  if (usedRealRent || usedRealYield) {
    warnings.push("Loyers/rendement : données marché commune (mai 2026).");
  } else {
    warnings.push(
      "Loyers €/m² indicatifs, à affiner avec les loyers de l'Observatoire de l'Habitat.",
    );
  }

  return {
    applicable: true,
    price: Math.round(price),
    details: {
      rent_per_m2_month: rentPerM2,
      annual_rent: Math.round(annualRent),
      yield_used: yieldRef,
      reasoning: "Loyer mensuel estimé × 12 / yield brut référence LU",
      legal_max_rent_month: legalMaxRentMonth,
      legal_rent_cap_note:
        "Plafond legal LU : loyer annuel <= 5% du capital investi.",
    },
    warnings,
  };
}

// ============================================================================
// MÉTHODE 4 : Coût de remplacement déprécié (Depreciated Replacement Cost)
// Terrain + (construction neuve × (1 - dépréciation))
// ============================================================================

/** Prix €/m² terrain à bâtir LU 2025 : valeurs indicatives (Observatoire). */
const LAND_PRICE_PER_M2: Record<string, number> = {
  "luxembourg-ville": 4500,
  default: 1800,
};

/** Coût construction neuf 2026 LU : ~3200 €/m² (ITM / Chambre des Métiers). */
const CONSTRUCTION_COST_PER_M2 = 3200;

/** Dépréciation annuelle, plafonnée à 60%. */
// 16 dec. 2026 : annee de calcul fournie en entree (asOfYear), jamais la date systeme.
function depreciationFactor(yearBuilt: number | undefined, asOfYear: number | undefined): number {
  if (!yearBuilt || !asOfYear) return 1.0;
  const age = asOfYear - yearBuilt;
  if (age <= 0) return 1.0;
  return Math.max(0.4, 1 - age * 0.01); // 1% par an, plancher 40%
}

export function methodDepreciatedReplacement(
  inputs: EstimationInputs,
): MethodResult {
  // Pas applicable pour les appartements sans surface terrain spécifiée
  // (méthode pertinente pour maison/villa avec terrain, ou immeuble entier).
  const isApartment =
    inputs.type === "appartement" || inputs.type === "penthouse" || inputs.type === "duplex";
  if (isApartment && !inputs.surfaceLand) {
    return {
      applicable: false,
      price: null,
      details: {
        reason: "Méthode coût de remplacement non applicable pour appartement sans quote-part terrain.",
      },
      warnings: [],
    };
  }

  const isLuxCity = normCommune(inputs.commune).startsWith("luxembourg");
  const landM2 = isLuxCity
    ? LAND_PRICE_PER_M2["luxembourg-ville"]
    : LAND_PRICE_PER_M2.default;
  const landValue = inputs.surfaceLand ? inputs.surfaceLand * landM2 : 0;
  const constructionCost = CONSTRUCTION_COST_PER_M2 * inputs.surfaceLiving;
  const deprFactor = depreciationFactor(inputs.yearBuilt, inputs.asOfYear);
  const depreciatedConstruction = constructionCost * deprFactor;
  const price = landValue + depreciatedConstruction;

  const warnings: string[] = [];
  if (!inputs.surfaceLand) {
    warnings.push("Surface terrain absente : valeur terrain = 0 (méthode sous-évaluée).");
  }
  if (!inputs.yearBuilt) {
    warnings.push("Année de construction absente : pas de dépréciation appliquée (méthode surévaluée si bien ancien).");
  }

  return {
    applicable: true,
    price: Math.round(price),
    details: {
      land_per_m2: landM2,
      land_surface: inputs.surfaceLand ?? 0,
      land_value: Math.round(landValue),
      construction_cost_new: Math.round(constructionCost),
      depreciation_factor: deprFactor,
      depreciated_construction: Math.round(depreciatedConstruction),
    },
    warnings,
  };
}

// ============================================================================
// MÉTHODE 5 : STATEC référentiel
// Application directe du prix moyen Observatoire avec ajustements simples
// ============================================================================

export function methodStatecReference(
  inputs: EstimationInputs,
): MethodResult {
  const propType = inputs.type === "maison" || inputs.type === "villa" ? "maison" : "appartement";
  const baseline = getBaseline(propType, inputs.commune, inputs.quartier);
  if (!baseline) {
    return {
      applicable: false,
      price: null,
      details: { reason: `Aucun baseline pour ${inputs.commune}` },
      warnings: [`Commune introuvable.`],
    };
  }

  // Ajustements simples (moins de coefficients que hédoniste) : POL2-6 :
  // même baseline effective (recalibration périphérique + garde-fou Belair)
  // et coefficient année que l'hédoniste, pour cohérence inter-méthodes.
  const eff = effectiveBaseline(propType, inputs, baseline);
  // Sprint calibrage 1 : aligne sur l'echelle C7 (good=1.00 reference).
  const stateCoef = STATE_COEF_C7[mapLegacyState(inputs.state)] ?? 1.0;
  const energyCoef = inputs.energy ? ENERGY_COEF[inputs.energy] : 1.0;
  const yrCoef = yearCoef(inputs.yearBuilt, inputs.asOfYear);
  // Sprint calibrage 1 : degressivite surface (apparts/penthouse/duplex only).
  const surfaceDegCoef =
    propType === "appartement" ? surfaceClassCoef(inputs.surfaceLiving, inputs.vefa ? "vefa" : "existant") : 1.0;
  const adjusted =
    eff.pricePerM2 * stateCoef * energyCoef * yrCoef * surfaceDegCoef;
  const bareBricks = adjusted * inputs.surfaceLiving;
  // POL2-6/POL3-6 : une vente notariée bundle le parking dans le prix.
  // 16 dec. 2026 : les montants des travaux realises ne changent plus le prix.
  const parkingValue = computeParkingValue(inputs);
  const worksValue = 0;
  const price = bareBricks + parkingValue;

  return {
    applicable: true,
    price: Math.round(price),
    details: {
      baseline_per_m2: Math.round(eff.pricePerM2),
      baseline_per_m2_raw: baseline.pricePerM2,
      baseline_source: eff.recalibrated ? "peripheral_recalibrated" : baseline.source,
      baseline_reference: eff.reference,
      state_coef: stateCoef,
      energy_coef: energyCoef,
      year_coef: yrCoef,
      surface_degressive_coef: surfaceDegCoef,
      bonus_parking_eur: parkingValue,
      works_added_value_eur: worksValue,
      adjusted_per_m2: Math.round(adjusted),
    },
    warnings: baseline.source === "announced_discounted"
      ? [`Baseline issue d'annonces (décote ${ANNOUNCED_DISCOUNT_LABEL} appliquée).`]
      : [],
  };
}

// ============================================================================
// GARDE LU-ONLY + DISPATCH EVS V2
// ============================================================================

/**
 * Garde EVS = LUXEMBOURG UNIQUEMENT (CADRAGE MÉTIER NON-NÉGOCIABLE,
 * POL3-6). Le moteur travaux/parkings/vétusté/CPE/année/état s'applique
 * UNIFORMÉMENT à TOUTES les communes LU (chacune avec sa baseline). Pour
 * tout pays explicite ≠ LU (Dubai, Monaco, Paris…) le moteur retourne
 * immédiatement une erreur : JAMAIS un nombre.
 *
 * Si `country` est absent → comportement historique (commune LU implicite,
 * cf. cas test 1-6/Cas 4 commune inconnue) ; on ne bloque pas.
 */
export function isCountryCovered(country: string | undefined): boolean {
  if (country === undefined || country === null || country === "") return true;
  return country.trim().toUpperCase() === "LU";
}

export function isCountryNotCoveredError(
  r: EstimationResult | CountryNotCoveredError,
): r is CountryNotCoveredError {
  return (r as CountryNotCoveredError).error === "COUNTRY_NOT_COVERED";
}

// ============================================================================
// Deux branches (16 dec. 2026) : estimateObservatoire (appartements, prix
// affines de l'Observatoire de l'Habitat) et estimateHouse (bati + terrain,
// calibre par commune sur le prix d'annonce des maisons).
// ============================================================================

// Coefficients SURFACE (apparts ET maisons, sur le bâti). Plus c'est petit,
// plus c'est cher au m² (rareté studio) ; plus c'est grand, moins cher
// (marché de niche). FIGÉ : calibration finale Julien (Étape 1.B).
function surfaceCoef(surface: number): number {
  if (surface < 40) return 1.25; // studio rare
  if (surface < 65) return 1.15; // 1 chambre
  if (surface < 100) return 1.05; // 2 chambres
  if (surface < 140) return 0.95; // 3 chambres
  if (surface < 200) return 0.9; // 4 chambres / familial
  if (surface < 300) return 0.82; // grande maison
  return 0.75; // trophy
}

// Coûts construction LU 2026 (norme classe A obligatoire). FIGÉ Julien
// (Étape 2.B). Inclut gros œuvre + second œuvre + finitions standard.
// Source : observation marché construction LU 2026 + données internes MAPA.
// Réajusté POL3-6 (annonces réelles 2026, validé Julien) : terrain construit
// Bertrange/Strassen ~2 200-2 750 €/m² → coûts bâti relevés.
// 16 dec. 2026 : seul le cout du neuf (new, 4 250 EUR/m2) sert encore ; les
// couts par etat (3 800, 3 200, 2 200) ne s'appliquent plus (historique).
const BATI_COST_PER_SQM: Record<string, number> = {
  new: 4250,
  renovated: 3800,
  good: 3200,
  to_renovate: 2200,
};

/** Cout du neuf au m2 (BATI_COST_PER_SQM.new, valeur existante du code). */
export const BATI_COST_NEW_PER_SQM: number = BATI_COST_PER_SQM.new;

// Sous-sols aménagés (maisons), au-delà de 30 m². FIGÉ, valeur existante.
const ANNEXE_COST_PER_SQM = 1750;
const BASEMENT_INCLUDED_SQM = 30;

// HISTORIQUE (retire du calcul le 16 dec. 2026) : coefficients de marche des
// maisons par commune (ACTION 3, POL3-6) et coefficient 1,05 par defaut des
// communes a zone fonciere propre. Remplaces par le calibrage par commune
// sur le prix d'annonce des maisons (houseCommuneCoef).
/*
COMMUNE_MARKET_COEF_HOUSE = {
  luxembourg: 1.35, belair: 1.35, weimershof: 1.35, merl: 1.35,
  limpertsberg: 1.3, kirchberg: 1.3, centre: 1.3, "centre-ville": 1.3, hollerich: 1.3,
  strassen: 1.3, bertrange: 1.25, walferdange: 1.2, steinsel: 1.2, howald: 1.2,
  kopstal: 1.0, bridel: 1.2, leudelange: 1.2, bereldange: 1.15, hesperange: 1.15,
  helmsange: 1.15, mamer: 1.1, schuttrange: 1.1, alzingen: 1.1, itzig: 1.1,
  moutfort: 1.08, fentange: 1.08, contern: 1.08, sandweiler: 1.08, mersch: 1.05,
  lorentzweiler: 1.05, junglinster: 1.05, steinfort: 1.0, capellen: 1.0,
  kehlen: 1.05, koerich: 1.0, hobscheid: 0.95, kaerjeng: 0.95, "käerjeng": 0.95,
  bascharage: 0.95, "esch-sur-alzette": 1.0, differdange: 0.95, dudelange: 1.0,
  petange: 0.95, "pétange": 0.95, belvaux: 0.95, schifflange: 0.95,
  bettembourg: 1.0, wiltz: 0.9, clervaux: 0.85, ettelbruck: 0.95,
  diekirch: 1.0, vianden: 0.85,
};
defaut (zone fonciere propre, sans coefficient) : 1.05
*/

// FIX 2 (POL3-6, validé Julien) : prime type ; penthouse modulé par la
// baseline ancien €/m² du bien (tier haut/moyen/bas). 16 dec. 2026 : appelee
// pour les maisons et villas seulement. 17 dec. 2026 : villa 1,0, une villa
// est une maison, decision de Julien du 17 dec. 2026.
function getTypePremium(type: string, baselineAncien: number): number {
  const t = type?.toLowerCase();
  if (t === "penthouse") {
    if (baselineAncien > 11000) return 1.3; // tier haut : Belair, Weimershof, Hollerich, Merl
    if (baselineAncien > 9500) return 1.15; // tier moyen : Centre, Limpertsberg, Kirchberg, Gasperich, Cessange, Muhlenbach, Rollingergrund, Neudorf, Beggen, Bonnevoie
    // tier bas (Gare, Eich, Dommeldange, Cents, Weimerskirch + reste) :
    // « penthouse » en quartier moins prestigieux = DÉCOTE, pas prime.
    return 0.85;
  }
  const m: Record<string, number> = {
    studio: 1.0,
    appartement: 1.0,
    duplex: 1.05,
    loft: 1.1,
    villa: 1.0, // une villa est une maison, decision de Julien du 17 dec. 2026
    maison: 1.0,
  };
  return m[t] || 1.0;
}

/**
 * Fiabilite affichee et demi-largeur de la fourchette :
 *  - HIGH   : appartement, prix affine de la commune (au moins 10 ventes) :
 *             plus ou moins 7,5 % ;
 *  - MEDIUM : appartement, prix VEFA deduit du prix existant, ou prix
 *             d'annonce decote : plus ou moins 10 % ;
 *  - LOW    : maison (coefficient de commune calibre sur le prix d'annonce
 *             des maisons) : plus ou moins 12,5 %.
 */
export const CONFIDENCE_SPREAD: Record<Confidence, number> = {
  HIGH: 0.075,
  MEDIUM: 0.1,
  LOW: 0.125,
};

// ============================================================================
// Ratios et plafonds (16 dec. 2026). Toutes les moyennes et fourchettes
// nationales sont lues dans les fichiers de l'Observatoire de l'Habitat
// (2026T2), jamais retapees.
// ============================================================================

/**
 * VEFA sans prix affine VEFA publie : prix affine existant x 8 877 / 7 002
 * (moyennes nationales affinees VEFA et existant, Observatoire 2026T2).
 */
export const VEFA_OVER_EXISTING_RATIO = MOYENNE_NATIONALE_AFFINEE_VEFA_M2 / MOYENNE_NATIONALE_AFFINEE_EXISTANT_M2;

/**
 * Commune sans prix affine : le prix d'annonce decote est un prix annexes
 * comprises ; x 7 002 / 7 712 (moyennes nationales affinee et brute) retire
 * la part moyenne des annexes.
 */
export const AFFINE_OVER_BRUT_RATIO = MOYENNE_NATIONALE_AFFINEE_EXISTANT_M2 / MOYENNE_NATIONALE_EXISTANT_M2;

/** Plafond 1 sans fourchette : prix de depart x 10 728 / 7 002 (haut de fourchette affinee / moyenne affinee). */
export const PLAFOND1_RATIO_SANS_FOURCHETTE =
  HAUT_FOURCHETTE_NATIONALE_AFFINEE_EXISTANT_M2 / MOYENNE_NATIONALE_AFFINEE_EXISTANT_M2;

/** Haut de fourchette brute / moyenne brute : 12 033 / 7 712. */
export const HAUT_SUR_MOYENNE_BRUTE_RATIO = HAUT_FOURCHETTE_NATIONALE_BRUTE_EXISTANT_M2 / MOYENNE_NATIONALE_EXISTANT_M2;

/** Plafond 2 sans fourchette : prix de depart x (7 712 / 7 002) x (12 033 / 7 712). */
export const PLAFOND2_RATIO_SANS_FOURCHETTE = (1 / AFFINE_OVER_BRUT_RATIO) * HAUT_SUR_MOYENNE_BRUTE_RATIO;

/**
 * Garde-fou des travaux a prevoir : la valeur finale ne descend jamais sous
 * 30 % de la valeur avant deduction (sinon aucun chiffre, MANUAL_ESTIMATE).
 * CHOIX MAPA du 16/12/2026, valide par Julien, non source officiellement.
 */
export const FUTURE_WORKS_MIN_SHARE = 0.3;

/**
 * Piscine : + 12,5 % de la valeur avant piscine, reduite de 1 % par an d'age.
 * CHOIX MAPA du 16/12/2026, valide par Julien, non source officiellement
 * (etude MeilleursAgents 2022 : + 18,1 % en France pour les maisons, reduit
 * pour le Luxembourg).
 */
export const POOL_PREMIUM_RATE = 0.125;

/** Norme de places des maisons (valeur existante de lib/estimation/parking-coeff.ts). */
export const HOUSE_PARKING_NORM = 2;

/**
 * Maison de reference du calibrage par commune. CHOIX MAPA du 16/12/2026,
 * valide par Julien, non source officiellement.
 */
export const HOUSE_CALIBRATION_REFERENCE = {
  surfaceLiving: 160,
  surfaceLand: 600,
  yearBuilt: ANNEE_REFERENCE,
  energy: "C" as EnergyClass,
  state: "good" as PropertyState,
  parkingInterior: 2,
};

// ============================================================================
// Resultats
// ============================================================================

/** Raisons d'une reponse sans chiffre (la route renvoie MANUAL_ESTIMATE). */
export type ManualReason =
  | "as_of_year_missing"
  | "no_apartment_price_data"
  | "no_house_price_data"
  | "no_land_zone"
  | "future_works_over_limit"
  | "invalid_surface";

/** Resultat sans chiffre : prix a 0, raison dans le detail interne. */
function manualResult(inputs: EstimationInputs, reason: ManualReason, extra: Record<string, unknown> = {}): EstimationResult {
  const slot: MethodResult = {
    applicable: false,
    price: 0,
    details: { method: "manual_estimate", manual: true, reason, ...extra },
    warnings: [],
  };
  return {
    client_output: { price_low: 0, price_mid: 0, price_high: 0, confidence: "LOW" },
    internal_output: {
      methods: {
        observatoire: slot,
        sales_comparison: methodSalesComparison(inputs),
        hedonic: methodHedonic(inputs),
        income_capitalization: methodIncomeCapitalization(inputs),
        depreciated_replacement: methodDepreciatedReplacement(inputs),
        statec_reference: methodStatecReference(inputs),
      },
      weighted_price: 0,
      std_deviation_pct: 0,
      confidence_score: 0,
      warnings: [],
      inputs_snapshot: inputs,
      weights_used: DEFAULT_WEIGHTS,
      // Horodatage pose par la route (le moteur ne lit pas la date systeme).
      computed_at: "",
    },
  };
}

/** Vrai si le moteur n'a donne aucun chiffre (reponse MANUAL_ESTIMATE). */
export function isManualEstimate(r: EstimationResult): boolean {
  return (r.internal_output.methods.observatoire.details as { manual?: boolean }).manual === true;
}

/** Resultat chiffre : fourchette selon la fiabilite. */
function pricedResult(
  inputs: EstimationInputs,
  details: Record<string, unknown>,
  observatoirePrice: number,
  mid: number,
  confidence: Confidence,
  salesResult: MethodResult,
): EstimationResult {
  const spread = CONFIDENCE_SPREAD[confidence];
  return {
    client_output: {
      price_low: Math.round(mid * (1 - spread)),
      price_mid: mid,
      price_high: Math.round(mid * (1 + spread)),
      confidence,
    },
    internal_output: {
      methods: {
        // Valeur propre du moteur (avant melange, plafonds et travaux a prevoir).
        observatoire: { applicable: true, price: Math.round(observatoirePrice), details, warnings: [] },
        sales_comparison: salesResult,
        hedonic: methodHedonic(inputs),
        income_capitalization: methodIncomeCapitalization(inputs),
        depreciated_replacement: methodDepreciatedReplacement(inputs),
        statec_reference: methodStatecReference(inputs),
      },
      weighted_price: mid,
      std_deviation_pct: spread * 100,
      confidence_score: 75,
      warnings: [],
      inputs_snapshot: inputs,
      weights_used: DEFAULT_WEIGHTS,
      // Horodatage pose par la route (le moteur ne lit pas la date systeme).
      computed_at: "",
    },
  };
}

/**
 * Travaux a prevoir (phase 6) : montant deduit de la valeur apres plafonds.
 * Sous 30 % de la valeur avant deduction : aucun chiffre.
 */
function applyFutureWorks(
  value: number,
  inputs: EstimationInputs,
): { value: number; deduction: number; overLimit: boolean } {
  const amount = futureWorksAmount(inputs);
  if (amount <= 0) return { value, deduction: 0, overLimit: false };
  const after = value - amount;
  return { value: after, deduction: amount, overLimit: after < FUTURE_WORKS_MIN_SHARE * value };
}

// ============================================================================
// Maisons et villas (16 dec. 2026)
//
//   bati    = surface x 4 250 x coefficient de surface x energie x vetuste
//   valeur  = (bati + terrain + sous-sol amenage + cave + terrasses)
//             x coefficient de commune x prime de type (1,0 : une villa
//             est une maison, decision de Julien du 17 dec. 2026)
//             + ecart de parkings a la norme
//             x etat
//             + piscine
//   puis melange avec les ventes MAPA (70/30), plafond, travaux a prevoir.
// ============================================================================

/** Vrai si au moins un champ de parking est fourni (0 compris). */
export function parkingRenseigne(inputs: EstimationInputs): boolean {
  const fourni = (v: unknown) => v !== undefined && v !== null;
  return (
    fourni(inputs.parkingInterior) ||
    fourni(inputs.parkingExterior) ||
    fourni(inputs.parkingIndoor) ||
    fourni(inputs.parkingOutdoor) ||
    fourni(inputs.parking)
  );
}

/**
 * Ecart de parkings a la norme (2 places) : +62 000 / +30 000 par place en
 * plus, -30 000 par place manquante.
 * 16 dec. 2026 (correctif) : si aucun champ de parking n'est fourni
 * (parkingInterior, parkingExterior, parkingIndoor, parkingOutdoor,
 * parking), l'ecart vaut 0 : ni malus ni bonus. Le malus ne s'applique
 * qu'a un nombre de places explicitement fourni, 0 compris.
 */
export function houseParkingAdjustment(inputs: EstimationInputs): {
  euros: number;
  interieures: number;
  exterieures: number;
  manquantes: number;
  renseigne: boolean;
} {
  if (!parkingRenseigne(inputs)) {
    return { euros: 0, interieures: 0, exterieures: 0, manquantes: 0, renseigne: false };
  }
  const n = (v: unknown) => Math.max(0, Math.min(10, Math.floor(Number(v) || 0)));
  const legacy = inputs.parking === true && inputs.parkingInterior === undefined && inputs.parkingIndoor === undefined ? 1 : 0;
  const interior = n(inputs.parkingInterior ?? inputs.parkingIndoor ?? legacy);
  const exterior = n(inputs.parkingExterior ?? inputs.parkingOutdoor);
  const interieures = Math.max(0, interior - HOUSE_PARKING_NORM);
  // Les places exterieures comblent d'abord la norme.
  const comblement = Math.min(exterior, Math.max(0, HOUSE_PARKING_NORM - interior));
  const exterieures = exterior - comblement;
  const manquantes = Math.max(0, HOUSE_PARKING_NORM - interior - exterior);
  // Valeurs officielles Observatoire 2025 (mesurees pour les appartements) ;
  // CHOIX MAPA du 16/12/2026 de les appliquer aux maisons, valide par Julien,
  // non source officiellement pour les maisons.
  const euros =
    interieures * ANNEXE_PLACE_INTERIEURE_EUR +
    exterieures * ANNEXE_PLACE_EXTERIEURE_EUR -
    manquantes * ANNEXE_PLACE_EXTERIEURE_EUR;
  return { euros, interieures, exterieures, manquantes, renseigne: true };
}

/** Annee de derniere construction ou renovation de la piscine, sinon null. */
function poolYearOf(inputs: EstimationInputs): number | null {
  const declared = Number(inputs.poolYear);
  const fromWorks = (inputs.works ?? [])
    .filter((w) => w.category === "piscine" && Number.isFinite(Number(w.year)))
    .reduce((m, w) => Math.max(m, Number(w.year)), -Infinity);
  const y = Math.max(Number.isFinite(declared) && declared > 0 ? declared : -Infinity, fromWorks);
  return Number.isFinite(y) ? y : null;
}

/** Valeur de base d'une maison avant coefficient de commune. */
function houseBase(inputs: EstimationInputs, asOfYear: number) {
  const surface = inputs.surfaceLiving;
  // Annee de construction absente : bien de reference (1985), soit un effet
  // de vetuste neutre par rapport au calibrage (comme l'ajustement 0 des
  // appartements sans annee).
  const yearBuilt = inputs.yearBuilt || ANNEE_REFERENCE;
  const vetuste = detailVetuste(yearBuilt, inputs.works, asOfYear);
  const facteur = sommeVetuste(vetuste);
  const energie = inputs.energy ? ENERGY_COEF[inputs.energy] ?? 1.0 : 1.0;
  const coefSurface = surfaceCoef(surface);
  const bati = surface * BATI_COST_NEW_PER_SQM * coefSurface * energie * facteur;

  // Terrain : prix de la zone (Rapport d'analyse n°26), paliers et
  // coefficient de terrain construit 0,9 existants, sans prime de centre.
  const landZone = getLandZone(inputs.commune, inputs.quartier);
  // Commune sans zone ecrite (audit I80) : estimateHouse ne rend aucun chiffre.
  const land = landZone ? calcLandValue(inputs.surfaceLand || 0, landZone) : 0;

  const sousSol = Math.max(0, (Number(inputs.basementFinishedSqm) || 0) - BASEMENT_INCLUDED_SQM) * ANNEXE_COST_PER_SQM;
  // Cave ou sous-sol non amenage : 12 000 EUR (valeur implicite Observatoire 2025).
  const cave = (Number(inputs.caveArea) || 0) > 0 ? ANNEXE_CAVE_EUR : 0;
  // Terrasses et balcons : coefficients du cadastre x valeur du bati au m2.
  const batiM2 = surface > 0 ? bati / surface : 0;
  const terrasseM2 = weightedOutdoorSqm(inputs.terraceArea ?? inputs.terrace) + weightedOutdoorSqm(inputs.balconyArea);
  const terrasses = terrasseM2 * batiM2;

  return {
    bati,
    land,
    landZone,
    sousSol,
    cave,
    terrasses,
    terrasseM2,
    coefSurface,
    energie,
    facteur,
    vetuste,
    yearBuilt,
    base: bati + land + sousSol + cave + terrasses,
  };
}

/**
 * Prix d'annonce moyen des maisons retenu pour le calibrage, en EUR/m2.
 * 16 dec. 2026 (correctif) : a Luxembourg-Ville, celui du quartier
 * (VDL_QUARTIERS_PRICES, announced_maison_avg_m2) s'il existe, sinon celui
 * de la commune Luxembourg ; ailleurs, celui de la commune.
 */
export function houseAnnounceM2(
  commune: string,
  quartier?: string,
): { annonce_m2: number; source: "quartier" | "commune"; quartier: string | null } | null {
  if (isCapitalCommune(commune)) {
    const q = quartier ? findVdlQuartier(quartier) : null;
    const nom = q ? normCommune(q.quartier) : "";
    // Les lignes "Luxembourg-Ville" et "Moyenne nationale" du tableau ne
    // sont pas des quartiers.
    const estQuartier = q && nom !== normCommune("Luxembourg-Ville") && nom !== normCommune("Moyenne nationale");
    if (q && estQuartier && q.announced_maison_avg_m2) {
      return { annonce_m2: q.announced_maison_avg_m2, source: "quartier", quartier: q.quartier };
    }
    const lux = findCommune("Luxembourg")?.announced_maison_avg_m2;
    return lux ? { annonce_m2: lux, source: "commune", quartier: null } : null;
  }
  const annonce = findCommune(commune)?.announced_maison_avg_m2;
  return annonce ? { annonce_m2: annonce, source: "commune", quartier: null } : null;
}

/**
 * Coefficient de commune des maisons : (160 x prix d'annonce maisons x
 * 0,93) / valeur de la maison de reference calculee par le moteur au meme
 * endroit (commune et quartier) avec ce coefficient egal a 1. null sans
 * prix d'annonce maisons. Prix d'annonce : voir houseAnnounceM2.
 */
export function houseCommuneCoef(
  commune: string,
  asOfYear: number,
  quartier?: string,
): {
  coef: number;
  cible: number;
  reference: number;
  annonce_m2: number;
  annonce_source: "quartier" | "commune";
  quartier: string | null;
} | null {
  const a = houseAnnounceM2(commune, quartier);
  if (!a) return null;
  const cible = HOUSE_CALIBRATION_REFERENCE.surfaceLiving * salePricePerM2FromAnnounced(a.annonce_m2);
  const ref: EstimationInputs = { country: "LU", type: "maison", commune, quartier, ...HOUSE_CALIBRATION_REFERENCE };
  // Reference : etat good (1,00), 2 places interieures (norme : ecart 0),
  // sans piscine ni terrasse : sa valeur est sa base.
  const reference = houseBase(ref, asOfYear).base;
  if (!(reference > 0)) return null;
  return {
    coef: cible / reference,
    cible,
    reference,
    annonce_m2: a.annonce_m2,
    annonce_source: a.source,
    quartier: a.quartier,
  };
}

/** Plafond des maisons : surface x haut de la fourchette brute des appartements de la commune. */
function housePlafond(inputs: EstimationInputs, annonceM2: number): { plafond: number; source: string } {
  const ligne = isCapitalCommune(inputs.commune) ? prixAppartementsCapitale() : prixAppartementsCommune(inputs.commune);
  const haut = ligne?.existant_fourchette?.[1];
  if (haut) return { plafond: inputs.surfaceLiving * haut, source: "fourchette_brute_appartements_commune" };
  return {
    plafond: inputs.surfaceLiving * salePricePerM2FromAnnounced(annonceM2) * HAUT_SUR_MOYENNE_BRUTE_RATIO,
    source: "annonce_maisons_x_12033_sur_7712",
  };
}

function estimateHouse(inputs: EstimationInputs, asOfYear: number): EstimationResult {
  const commune = houseCommuneCoef(inputs.commune, asOfYear, inputs.quartier);
  if (!commune) return manualResult(inputs, "no_house_price_data");
  if (!getLandZone(inputs.commune, inputs.quartier)) return manualResult(inputs, "no_land_zone");
  // Le plafond reste celui de la commune (fourchette de la commune, ou a
  // defaut son prix d'annonce maisons), jamais celui du quartier.
  const annonceCommune = houseAnnounceM2(inputs.commune)?.annonce_m2 ?? commune.annonce_m2;

  const b = houseBase(inputs, asOfYear);
  const typePremium = getTypePremium(inputs.type, 0);
  const parking = houseParkingAdjustment(inputs);
  const state = mapLegacyState(inputs.condition ?? inputs.state);
  const stateCoef = stateCoefFor(state, inputs);

  const avantPiscine = (b.base * commune.coef * typePremium + parking.euros) * stateCoef;
  const poolYear = poolYearOf(inputs);
  const poolAge = poolYear === null ? null : Math.max(0, asOfYear - poolYear);
  const poolRate = poolAge === null ? 0 : POOL_PREMIUM_RATE * Math.max(0, 1 - VETUSTE_TAUX_ANNUEL * poolAge);
  const piscine = avantPiscine * poolRate;
  const obsValue = avantPiscine + piscine;

  const salesResult = methodSalesComparison(inputs);
  const blended = blendWithSales(Math.round(obsValue), salesResult, DEFAULT_WEIGHTS);
  const cap = housePlafond(inputs, annonceCommune);
  const plafondApplique = blended > cap.plafond;
  const capped = plafondApplique ? cap.plafond : blended;
  const fw = applyFutureWorks(capped, inputs);

  const details: Record<string, unknown> = {
    method: "maison_bati_terrain_2026_12",
    as_of_year: asOfYear,
    bati_value: Math.round(b.bati),
    bati_cout_neuf_m2: BATI_COST_NEW_PER_SQM,
    coef_surface: b.coefSurface,
    coef_energie: b.energie,
    facteur_vetuste: Math.round(b.facteur * 10_000) / 10_000,
    annee_construction_retenue: b.yearBuilt,
    vetuste: b.vetuste,
    land_value: Math.round(b.land),
    land_zone: b.landZone,
    annexes_value: Math.round(b.sousSol),
    cave_value: b.cave,
    terrasses_value: Math.round(b.terrasses),
    terrasses_m2_ponderes: Math.round(b.terrasseM2 * 100) / 100,
    market_coef: Math.round(commune.coef * 10_000) / 10_000,
    market_coef_source: "calibrage_annonce_maisons",
    calibrage: {
      annonce_maisons_m2: commune.annonce_m2,
      annonce_maisons_source: commune.annonce_source,
      annonce_maisons_quartier: commune.quartier,
      cible_maison_reference: Math.round(commune.cible),
      valeur_maison_reference_coef_1: Math.round(commune.reference),
    },
    type_premium: typePremium,
    parking_ecart_norme: parking,
    coef_etat: stateCoef,
    piscine_annee: poolYear,
    piscine_taux: Math.round(poolRate * 10_000) / 10_000,
    piscine_value: Math.round(piscine),
    valeur_avant_plafond: blended,
    plafond: Math.round(cap.plafond),
    plafond_source: cap.source,
    plafond_applique: plafondApplique,
    travaux_a_prevoir: fw.deduction,
  };
  if (fw.overLimit) return manualResult(inputs, "future_works_over_limit", details);
  return pricedResult(inputs, details, obsValue, Math.round(fw.value), "LOW", salesResult);
}

// ============================================================================
// Appartements (appartement, penthouse, duplex), 16 dec. 2026.
//
//   prix de depart au m2, hors annexes (prix affine de la commune ;
//       VEFA : affine VEFA, sinon affine existant x 8 877 / 7 002 ;
//       sans prix affine : annonce x 0,93 x 7 002 / 7 712 ;
//       Luxembourg-Ville : x indice de quartier)
//   x surface x energie x etage x atypique x etat
//   + vetuste des parties privatives (euros)
//   + annexes (parkings et cave aux valeurs officielles, balcons et
//     terrasses, jardin)
//   melange avec les ventes MAPA (70/30), puis plafond 1 (prix au m2 hors
//   annexes <= haut de la fourchette affinee) et plafond 2 (total <= surface
//   x haut de la fourchette brute), puis travaux a prevoir.
// ============================================================================

export type StartPriceSource =
  | "affine_existant"
  | "affine_vefa"
  | "affine_existant_ratio_vefa"
  | "announced_discounted"
  | "announced_discounted_ratio_vefa";

export interface StartPrice {
  pricePerM2: number;
  source: StartPriceSource;
  confidence: Confidence;
  /** Indice de quartier (Luxembourg-Ville), 1 ailleurs. */
  quartierIndex: number;
  /** Fourchette affinee (hors annexes) de la commune pour le segment, sinon null. */
  fourchette: [number, number] | null;
  /** Fourchette brute (annexes comprises) de la commune pour le segment, sinon null. */
  fourchetteBrute: [number, number] | null;
  reference: {
    commune: string;
    quartier: string | null;
    ventes: number | null;
    periode: string;
    publie_le: string;
    detail: string;
  };
}

const CAPITAL_KEYS = new Set(["luxembourg", "luxembourg ville"]);

/** Luxembourg-Ville (commune officielle « Luxembourg »). */
export function isCapitalCommune(commune: string): boolean {
  return CAPITAL_KEYS.has(normaliserCommune(commune ?? ""));
}

/**
 * Moyenne des prix d'annonce de tous les quartiers de Luxembourg-Ville,
 * ponderee par leur nombre d'annonces (VDL_QUARTIERS_PRICES :
 * announced_appart_avg_m2 et announced_appart_count). Calculee une fois.
 */
export const VDL_WEIGHTED_ANNOUNCED_M2: number = (() => {
  let somme = 0;
  let poids = 0;
  for (const q of VDL_QUARTIERS_PRICES) {
    const prix = q.announced_appart_avg_m2;
    const n = q.announced_appart_count;
    if (!prix || !n) continue;
    somme += prix * n;
    poids += n;
  }
  return poids > 0 ? somme / poids : 0;
})();

/** Indice de quartier = prix d'annonce du quartier / moyenne ponderee ; 1 sans prix. */
export function vdlQuartierIndex(quartier: string | undefined): number {
  if (!quartier || !VDL_WEIGHTED_ANNOUNCED_M2) return 1;
  const prix = findVdlQuartier(quartier)?.announced_appart_avg_m2;
  return prix ? prix / VDL_WEIGHTED_ANNOUNCED_M2 : 1;
}

/**
 * Prix de depart au m2 d'un appartement, hors annexes, sinon null.
 *  a) existant : prix affine existant de la commune (au moins 10 ventes) ;
 *  b) VEFA : prix affine VEFA de la commune, sinon prix affine existant x
 *     8 877 / 7 002 ;
 *  c) sans prix affine : prix d'annonce de la commune x (1 - 0,07) x
 *     7 002 / 7 712 (VEFA : puis x 8 877 / 7 002) ;
 *  d) sinon null : aucun chiffre (MANUAL_ESTIMATE).
 * Luxembourg-Ville : prix de la capitale x indice de quartier.
 */
export function apartmentStartPrice(
  commune: string,
  quartier: string | undefined,
  vefa: boolean,
): StartPrice | null {
  const capitale = isCapitalCommune(commune);
  const affine = capitale ? prixAffinesCapitale() : prixAffinesCommune(commune);
  const brute = capitale ? prixAppartementsCapitale() : prixAppartementsCommune(commune);
  const index = capitale ? vdlQuartierIndex(quartier) : 1;
  const ref = (ventes: number | null, detail: string): StartPrice["reference"] => ({
    commune: affine?.commune ?? commune,
    quartier: capitale ? quartier ?? null : null,
    ventes,
    periode: OBSERVATOIRE_AFFINES_PERIODE,
    publie_le: OBSERVATOIRE_AFFINES_PUBLIE_LE,
    detail,
  });
  const fourchettes = (seg: "existant" | "vefa") => ({
    fourchette: (seg === "vefa" ? affine?.vefa_fourchette : affine?.existant_fourchette) ?? null,
    fourchetteBrute: (seg === "vefa" ? brute?.vefa_fourchette : brute?.existant_fourchette) ?? null,
  });

  // Prix existant hors annexes (a, sinon c).
  let existant: { m2: number; affine: boolean; ventes: number | null; detail: string } | null = null;
  if (affine && affine.existant_m2 && affine.existant_ventes >= VENTES_MINIMUM) {
    existant = {
      m2: affine.existant_m2,
      affine: true,
      ventes: affine.existant_ventes,
      detail: "prix affine existant hors annexes, Observatoire de l'Habitat",
    };
  } else if (!capitale) {
    const annonce = findCommune(commune)?.announced_appart_avg_m2;
    if (annonce) {
      existant = {
        m2: salePricePerM2FromAnnounced(annonce) * AFFINE_OVER_BRUT_RATIO,
        affine: false,
        ventes: null,
        detail: `prix d'annonce ${ANNOUNCED_DISCOUNT_LABEL}, x 7 002 / 7 712 (hors annexes)`,
      };
    }
  }

  if (!vefa) {
    if (!existant) return null;
    return {
      pricePerM2: existant.m2 * index,
      source: existant.affine ? "affine_existant" : "announced_discounted",
      confidence: existant.affine ? "HIGH" : "MEDIUM",
      quartierIndex: index,
      ...fourchettes("existant"),
      reference: ref(existant.ventes, existant.detail),
    };
  }

  if (affine && affine.vefa_m2 && affine.vefa_ventes >= VENTES_MINIMUM) {
    return {
      pricePerM2: affine.vefa_m2 * index,
      source: "affine_vefa",
      confidence: "HIGH",
      quartierIndex: index,
      ...fourchettes("vefa"),
      reference: ref(affine.vefa_ventes, "prix affine VEFA hors annexes, Observatoire de l'Habitat"),
    };
  }
  if (!existant) return null;
  return {
    pricePerM2: existant.m2 * VEFA_OVER_EXISTING_RATIO * index,
    source: existant.affine ? "affine_existant_ratio_vefa" : "announced_discounted_ratio_vefa",
    confidence: "MEDIUM",
    quartierIndex: index,
    ...fourchettes("vefa"),
    reference: ref(existant.ventes, `${existant.detail}, x 8 877 / 7 002 (VEFA)`),
  };
}

/** Energie : « A++ » n'existe pas au Luxembourg (guichet.lu, classes A+ a I) : lue comme « A+ ». */
function normalizeEnergy(e: EnergyClass | undefined): EnergyClass | undefined {
  return e === "A++" ? "A+" : e;
}

function estimateObservatoire(inputs: EstimationInputs, asOfYear: number): EstimationResult {
  const vefa = inputs.vefa === true;
  const start = apartmentStartPrice(inputs.commune, inputs.quartier, vefa);
  if (!start) return manualResult(inputs, "no_apartment_price_data");
  const surface = inputs.surfaceLiving;

  // En VEFA, etat et energie valent 1,00 : le prix VEFA est deja celui d'un neuf.
  const energy = normalizeEnergy(inputs.energy);
  const cpe = vefa ? 1.0 : energy ? CPE_COEF_C7[energy] ?? 1.0 : 1.0;
  const state = mapLegacyState(inputs.condition ?? inputs.state);
  const stateCoef = vefa ? 1.0 : stateCoefFor(state, inputs);
  const floor = deriveFloorFromType(inputs);
  const floorCoef = FLOOR_COEF_C7[floor] ?? 1.0;
  const atypical = deriveAtypicalFromType(inputs);
  const atypicalCoef = ATYPICAL_COEF_C7[atypical] ?? 1.0;
  const segment: SurfaceSegment = vefa ? "vefa" : "existant";
  const surfCoef = surfaceClassCoef(surface, segment);

  const perM2Coefs = start.pricePerM2 * surfCoef * cpe * floorCoef * atypicalCoef * stateCoef;
  // Vetuste des parties privatives. En VEFA : 0, le prix VEFA est deja celui
  // d'un neuf (meme logique que l'etat et l'energie a 1,00).
  const vet = vefa
    ? { euros: 0, detail: [] as PosteVetuste[], reference: [] as PosteVetuste[] }
    : ajustementVetusteAppartement(surface, inputs.yearBuilt, inputs.works, asOfYear);
  const perM2Raw = perM2Coefs + vet.euros / surface;

  // Plafond 1 : haut de la fourchette affinee de la commune (segment), sinon
  // prix de depart x 10 728 / 7 002.
  const plafond1 = start.fourchette ? start.fourchette[1] : start.pricePerM2 * PLAFOND1_RATIO_SANS_FOURCHETTE;
  const annexes = annexesDetail(inputs, Math.min(perM2Raw, plafond1));
  const obsValue = surface * perM2Raw + annexes.total;

  // Melange avec les ventes MAPA comparables (70/30), avant les plafonds.
  const salesResult = methodSalesComparison(inputs);
  const blended = blendWithSales(Math.round(obsValue), salesResult, DEFAULT_WEIGHTS);
  const perM2Blended = (blended - annexes.total) / surface;
  const perM2Final = Math.min(perM2Blended, plafond1);
  const plafond1Applique = perM2Final < perM2Blended;
  let total = surface * perM2Final + annexes.total;

  // Plafond 2 : total <= surface x haut de la fourchette brute (annexes
  // comprises), sinon surface x prix de depart x (7 712 / 7 002) x (12 033 / 7 712).
  const plafond2 = start.fourchetteBrute
    ? surface * start.fourchetteBrute[1]
    : surface * start.pricePerM2 * PLAFOND2_RATIO_SANS_FOURCHETTE;
  const plafond2Applique = total > plafond2;
  if (plafond2Applique) total = plafond2;

  const fw = applyFutureWorks(total, inputs);

  const details: Record<string, unknown> = {
    method: "observatoire_affine_2026_12",
    as_of_year: asOfYear,
    base_per_m2: Math.round(start.pricePerM2),
    base_source: start.source,
    source_reference: start.reference,
    quartier_index: Math.round(start.quartierIndex * 10_000) / 10_000,
    segment,
    surface,
    coef_cpe: cpe,
    coef_etat: stateCoef,
    coef_etage: floorCoef,
    coef_atypique: atypicalCoef,
    coef_surface: Math.round(surfCoef * 10_000) / 10_000,
    prix_m2_apres_coefficients: Math.round(perM2Coefs),
    ajustement_vetuste_eur: Math.round(vet.euros),
    vetuste_bien: vet.detail,
    vetuste_reference: vet.reference,
    prix_m2_avant_plafond: Math.round(perM2Raw),
    fourchette_affinee: start.fourchette,
    fourchette_brute: start.fourchetteBrute,
    plafond1_m2: Math.round(plafond1),
    plafond1_applique: plafond1Applique,
    plafond2_total: Math.round(plafond2),
    plafond2_applique: plafond2Applique,
    prix_m2_retenu: Math.round(perM2Final),
    // Surface habitable jamais augmentee par balcons ou terrasses : annexes a part.
    annexes: Math.round(annexes.total),
    annexes_detail: annexes,
    valeur_avant_plafonds: blended,
    travaux_a_prevoir: fw.deduction,
  };
  if (fw.overLimit) return manualResult(inputs, "future_works_over_limit", details);
  return pricedResult(inputs, details, obsValue, Math.round(fw.value), start.confidence, salesResult);
}

/** Dispatcher : maisons et villas, sinon appartements. */
function estimateMain(inputs: EstimationInputs, asOfYear: number): EstimationResult {
  if (isHouseSegment(inputs.type)) return estimateHouse(inputs, asOfYear);
  return estimateObservatoire(inputs, asOfYear);
}

export function estimate(
  inputs: EstimationInputs,
): EstimationResult | CountryNotCoveredError {
  // GARDE LU-ONLY : avant tout calcul (POL3-6, Étape 6).
  if (!isCountryCovered(inputs.country)) {
    return {
      error: "COUNTRY_NOT_COVERED",
      message: "Estimation MAPA Property limitée au Luxembourg.",
    };
  }
  // country absent → comportement historique (couvert).
  // « A++ » (anciennes demandes) est lu comme « A+ », jamais propose.
  const normalized = { ...inputs, energy: normalizeEnergy(inputs.energy) };
  // Annee de calcul : entree obligatoire (fournie par la route), jamais la
  // date systeme. Absente : aucun chiffre.
  const asOfYear = Number(inputs.asOfYear);
  if (!Number.isInteger(asOfYear) || asOfYear <= 0) return manualResult(normalized, "as_of_year_missing");
  // Surface habitable nulle ou invalide : aucun chiffre (la route la refuse deja).
  if (!(Number(inputs.surfaceLiving) > 0)) return manualResult(normalized, "invalid_surface");
  return estimateMain(normalized, asOfYear);
}
