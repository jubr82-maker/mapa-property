// Source : Observatoire de l'Habitat, Rapport d'analyse n°26 (29 septembre
// 2026), prix medians des terrains a batir par are, 2023 a 2025, par zone
// du modele (6 zones concentriques autour de Luxembourg-Ville). Recalage
// de decembre 2026 (mission « estimateur recale sur les donnees
// officielles »). Remplace les valeurs du Rapport n°19 (oct. 2025).

export type LandZone = 1 | 2 | 3 | 4 | 5 | 6;

/** Prix medians par are (Rapport d'analyse n°26, 2023 a 2025). */
export const LAND_PRICE_PER_ARE: Record<LandZone, number> = {
  1: 259_159, // Luxembourg-Ville
  2: 139_652, // 1re couronne
  3: 105_987, // 2e couronne
  4: 97_231, // 3e couronne
  5: 67_219, // Centre-nord
  6: 45_981, // Nord
};

/** Libelles des zones de l'Observatoire (il n'existe pas de zone « Sud »). */
export const LAND_ZONE_LABEL: Record<LandZone, string> = {
  1: "Luxembourg-Ville",
  2: "1re couronne",
  3: "2e couronne",
  4: "3e couronne",
  5: "Centre-nord",
  6: "Nord",
};

/**
 * Prix au m2 (1 are = 100 m2), arrondi a l'euro : 2 592 ; 1 397 ; 1 060 ;
 * 972 ; 672 ; 460 (memes valeurs que le Rapport n°26 rapporte au m2).
 */
export const LAND_PRICE_PER_SQM: Record<LandZone, number> = {
  1: Math.round(LAND_PRICE_PER_ARE[1] / 100),
  2: Math.round(LAND_PRICE_PER_ARE[2] / 100),
  3: Math.round(LAND_PRICE_PER_ARE[3] / 100),
  4: Math.round(LAND_PRICE_PER_ARE[4] / 100),
  5: Math.round(LAND_PRICE_PER_ARE[5] / 100),
  6: Math.round(LAND_PRICE_PER_ARE[6] / 100),
};

// Mapping commune → zone terrain
export const COMMUNE_TO_LAND_ZONE: Record<string, LandZone> = {
  // ============ Zone 1 : Luxembourg-Ville et ses 19 quartiers ============
  luxembourg: 1,
  "luxembourg-ville": 1,
  "luxembourg ville": 1,
  belair: 1,
  centre: 1,
  "centre-ville": 1,
  "centre ville": 1,
  hollerich: 1,
  merl: 1,
  weimershof: 1,
  limpertsberg: 1,
  kirchberg: 1,
  gasperich: 1,
  "gasperich-cloche-d-or": 1,
  "cloche-d-or": 1,
  "cloche d or": 1,
  cessange: 1,
  muhlenbach: 1,
  rollingergrund: 1,
  neudorf: 1,
  gare: 1,
  beggen: 1,
  bonnevoie: 1,
  eich: 1,
  dommeldange: 1,
  cents: 1,
  weimerskirch: 1,

  // ============ Zone 2 : 1ère couronne premium ============
  strassen: 2,
  bertrange: 2,
  walferdange: 2,
  hesperange: 2,
  bereldange: 2,
  steinsel: 2,
  howald: 2,
  helmsange: 2,
  leudelange: 2,
  bridel: 2,
  kopstal: 2,

  // ============ Zone 3 : 2ème couronne ============
  mamer: 3,
  mersch: 3,
  lorentzweiler: 3,
  schuttrange: 3,
  alzingen: 3,
  itzig: 3,
  moutfort: 3,
  fentange: 3,
  sandweiler: 3,
  contern: 3,
  roeser: 3,
  olm: 3,
  heisdorf: 3,
  nospelt: 3,

  // ============ Zone 4 : 3ème couronne ============
  steinfort: 4,
  capellen: 4,
  kehlen: 4,
  koerich: 4,
  hobscheid: 4,
  kaerjeng: 4,
  "käerjeng": 4,
  kleinbettingen: 4,
  junglinster: 4,
  gonderange: 4,
  bascharage: 4,
  hagen: 4,
  eischen: 4,
  mondercange: 4,
  grevenmacher: 4,
  hautcharage: 4,
  dippach: 4,
  pontpierre: 4,
  rollingen: 4,
  oetrange: 4,
  aspelt: 4,
  frisange: 4,
  hellange: 4,
  garnich: 4,

  // ============ Anciennes communes de la zone « Sud » ============
  // Rapport n°26 : il n'existe pas de zone « Sud ». Rattachement des
  // communes du sud verifie pour Dudelange (zone 3) et Esch-sur-Alzette
  // (zone 4) ; autres communes du sud placees en zone 4 par defaut, carte
  // officielle non lisible.
  "esch-sur-alzette": 4,
  "esch sur alzette": 4,
  esch: 4,
  differdange: 4,
  dudelange: 3,
  petange: 4,
  "pétange": 4,
  belvaux: 4,
  schifflange: 4,
  bettembourg: 4,
  soleuvre: 4,
  sanem: 4,
  rumelange: 4,
  kayl: 4,
  belval: 4,
  lamadelaine: 4,
  tetange: 4,
  oberkorn: 4,
  niederkorn: 4,
  rodange: 4,
  "mondorf-les-bains": 4,
  "mondorf les bains": 4,
  remich: 4,
  mertert: 4,
  wasserbillig: 4,
  filsdorf: 4,
  peppange: 4,
  burmerange: 4,

  // ============ Zone 5 : Centre-nord ============
  // Rattachement geographique, non verifie sur la carte officielle.
  bissen: 5,
  "colmar-berg": 5,
  schieren: 5,

  // ============ Zone 6 : Nord ============
  wiltz: 6,
  clervaux: 6,
  ettelbruck: 6,
  diekirch: 6,
  vianden: 6,
  larochette: 6,
  medernach: 6,
  mertzig: 6,
  beaufort: 6,
  echternach: 6,
  consdorf: 6,
  beckerich: 6,
  redange: 6,
  // Graphie officielle du registre (oct. 2026) : meme zone, pas une
  // nouvelle calibration.
  "redange/attert": 6,
  weiswampach: 6,
  pissange: 6,
  grosbous: 6,
  "erpeldange-sur-sure": 6,
  "erpeldange-sur-sûre": 6,
  lintgen: 6,
  bettendorf: 6,
  heffingen: 6,
  beidweiler: 6,
  warken: 6,
  blaschette: 6,
  "boevange-sur-attert": 6,
  stegen: 6,
  folschette: 6,
  clemency: 6,
};

/**
 * Zone ecrite dans la table, ou null. Audit I80 (28 dec. 2026) : une commune
 * absente n'est plus comptee « 3e couronne » (972 EUR/m2 au lieu de 460 pour
 * le nord). Sans zone, pas de prix de terrain.
 */
export function getLandZone(commune: string, quartier?: string): LandZone | null {
  if (!commune) return null;
  const norm = (s: string) =>
    s
      .toLowerCase()
      .trim()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "");
  // Quartier Luxembourg-Ville prioritaire
  if (quartier) {
    const q = norm(quartier);
    const z = COMMUNE_TO_LAND_ZONE[q];
    if (z !== undefined) return z;
  }
  const key = norm(commune);
  return COMMUNE_TO_LAND_ZONE[key] ?? null;
}

/**
 * Centres de developpement : ecart de prix par rapport a leur zone
 * (Observatoire de l'Habitat, Rapport d'analyse n°26, 29 septembre 2026,
 * Tableau 4). Multiplicateur du prix du terrain de ces communes.
 * Nordstad = Ettelbruck, Erpeldange-sur-Sure et Diekirch.
 */
export const DEVELOPMENT_CENTRE_PREMIUM: Record<string, number> = {
  "esch sur alzette": 0.29,
  ettelbruck: 0.38,
  "erpeldange sur sure": 0.38,
  diekirch: 0.38,
  mersch: 0.21,
  remich: 0.2,
  junglinster: 0.18,
  "mondorf les bains": 0.16,
  echternach: 0.15,
  dudelange: 0.12,
  wiltz: 0.11,
  clervaux: 0.09,
};

function normCentre(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-'’]/g, " ")
    .replace(/\s+/g, " ");
}

/** Multiplicateur du centre de developpement (1 si la commune n'en est pas un). */
export function developmentCentreFactor(commune: string): number {
  if (!commune) return 1;
  return 1 + (DEVELOPMENT_CENTRE_PREMIUM[normCentre(commune)] ?? 0);
}

// Coef occupation : terrain construit (POL3-6, annonces réelles 2026 ,
// terrain construit Bertrange/Strassen ≈ 90-95 % du nu équivalent, validé
// Julien : 0.75 sous-évaluait structurellement toutes les maisons).
// Valeur non sourcee officiellement (maisons seulement, inchangee).
const TERRAIN_CONSTRUIT_RATIO = 0.9;

// Paliers occupation : surface excédentaire vaut moins (saturation marché).
// Maisons seulement, sans prime de centre de developpement (dec. 2026).
// `multiplier` : 1 par defaut.
export function calcLandValue(surfaceTerrain: number, zone: LandZone, multiplier = 1): number {
  if (!surfaceTerrain || surfaceTerrain <= 0) return 0;
  const pricePerSqm = LAND_PRICE_PER_SQM[zone] * multiplier;
  let value = 0;

  // Palier 1 : 0-500 m² à 100%
  const t1 = Math.min(surfaceTerrain, 500);
  value += t1 * pricePerSqm;

  if (surfaceTerrain > 500) {
    // Palier 2 : 500-1000 m² à 70%
    const t2 = Math.min(surfaceTerrain - 500, 500);
    value += t2 * pricePerSqm * 0.7;
  }
  if (surfaceTerrain > 1000) {
    // Palier 3 : 1000-2000 m² à 50%
    const t3 = Math.min(surfaceTerrain - 1000, 1000);
    value += t3 * pricePerSqm * 0.5;
  }
  // Au-delà de 2000 m² : ignoré (saturation marché)

  // Coef terrain construit
  return value * TERRAIN_CONSTRUIT_RATIO;
}

// ---------------------------------------------------------------------------
// Terrain a batir seul (decembre 2026)
// ---------------------------------------------------------------------------

/** Au-dela de 2 000 m2, aucun chiffre automatique (avis de valeur sur visite). */
export const LAND_PLOT_MAX_SQM = 2_000;
/** Fourchette affichee : moins 15 % a plus 15 %. */
export const LAND_PLOT_SPREAD = 0.15;

export type LandPlotEstimate =
  | {
      kind: "estimate";
      low: number;
      mid: number;
      high: number;
      zone: LandZone;
      zoneLabel: string;
      pricePerSqm: number;
      centreFactor: number;
    }
  | { kind: "manual"; reason: "surface_over_max" | "no_surface" | "no_zone" };

/**
 * Terrain a batir : surface x prix median de la zone x ecart du centre de
 * developpement eventuel. Sans le coefficient de terrain construit ni les
 * paliers (reserves aux maisons). Fonction pure.
 */
export function estimateLandPlot(
  commune: string,
  quartier: string | undefined,
  surface: number,
): LandPlotEstimate {
  if (!Number.isFinite(surface) || surface <= 0) return { kind: "manual", reason: "no_surface" };
  if (surface > LAND_PLOT_MAX_SQM) return { kind: "manual", reason: "surface_over_max" };
  const zone = getLandZone(commune, quartier);
  if (!zone) return { kind: "manual", reason: "no_zone" };
  const centreFactor = developmentCentreFactor(commune);
  const pricePerSqm = LAND_PRICE_PER_SQM[zone] * centreFactor;
  const mid = Math.round(surface * pricePerSqm);
  return {
    kind: "estimate",
    low: Math.round(mid * (1 - LAND_PLOT_SPREAD)),
    mid,
    high: Math.round(mid * (1 + LAND_PLOT_SPREAD)),
    zone,
    zoneLabel: LAND_ZONE_LABEL[zone],
    pricePerSqm: Math.round(pricePerSqm),
    centreFactor,
  };
}
