// Prix enregistres des appartements par commune (decembre 2026).
//
// Source : Ministere du Logement, Observatoire de l'Habitat, avec l'AED,
// fichier « prix-moyen-au-metre-carre-enregistre-par-commune-2026t2.xls »,
// periode du 1er juillet 2025 au 30 juin 2026, publie le 24 septembre 2026,
// licence CC0. Copie fidele dans observatoire-appartements-2026t2.json (non
// modifiee ici). Regle de l'Observatoire : prix null si moins de 10 ventes.
//
// Module pur : le JSON est integre au code a la compilation, aucune lecture
// de fichier, de base ou de reseau au moment du calcul.

import SOURCE from "@/lib/data/observatoire-appartements-2026t2.json";

export type Fourchette = [number, number];

export interface PrixAppartementsCommune {
  commune: string;
  existant_m2: number | null;
  existant_fourchette: Fourchette | null;
  existant_ventes: number;
  vefa_m2: number | null;
  vefa_fourchette: Fourchette | null;
  vefa_ventes: number;
}

type Brut = {
  commune: string;
  existant_ventes: number;
  existant_m2: number | null;
  existant_fourchette: number[] | null;
  vefa_ventes: number;
  vefa_m2: number | null;
  vefa_fourchette: number[] | null;
};

const fourchette = (v: number[] | null): Fourchette | null =>
  Array.isArray(v) && v.length === 2 ? [v[0], v[1]] : null;

/** Periode, date de publication et source, pour les traces internes. */
export const OBSERVATOIRE_APPARTEMENTS_PERIODE: string = SOURCE.periode;
export const OBSERVATOIRE_APPARTEMENTS_PUBLIE_LE: string = SOURCE.publie_le;
export const OBSERVATOIRE_APPARTEMENTS_SOURCE: string = SOURCE.source;

/**
 * Moyennes nationales de la meme publication (Observatoire de l'Habitat,
 * 2026T2) : existant 7 712 EUR/m2, VEFA 9 839 EUR/m2. Lues dans le JSON
 * source, jamais retapees.
 */
export const MOYENNE_NATIONALE_EXISTANT_M2: number = SOURCE.moyenne_nationale.existant_m2;
export const MOYENNE_NATIONALE_VEFA_M2: number = SOURCE.moyenne_nationale.vefa_m2;

/** Seuil de l'Observatoire : en dessous de 10 ventes, aucun prix publie. */
export const VENTES_MINIMUM = 10;

/** Normalisation : minuscules, accents retires, tirets et apostrophes en espaces. */
export function normaliserCommune(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-'’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const OBSERVATOIRE_APPARTEMENTS: readonly PrixAppartementsCommune[] = (
  SOURCE.communes as Brut[]
).map((c) => ({
  commune: c.commune,
  existant_m2: c.existant_m2 ?? null,
  existant_fourchette: fourchette(c.existant_fourchette),
  existant_ventes: c.existant_ventes,
  vefa_m2: c.vefa_m2 ?? null,
  vefa_fourchette: fourchette(c.vefa_fourchette),
  vefa_ventes: c.vefa_ventes,
}));

/**
 * Correspondance des noms de l'Observatoire vers les noms officiels du
 * Registre national des localites et des rues (communes dont le nom
 * differe). Toutes les autres communes du fichier portent deja leur nom
 * officiel (verifie par scripts/test-estimateur-2026-12.mts).
 */
export const NOMS_OFFICIELS_OBSERVATOIRE: Readonly<Record<string, string>> = {
  Redange: "Redange/Attert",
  "Luxembourg-Ville": "Luxembourg",
};

/** Nom officiel du registre pour un nom du fichier de l'Observatoire. */
export const nomOfficiel = (communeObservatoire: string): string =>
  NOMS_OFFICIELS_OBSERVATOIRE[communeObservatoire] ?? communeObservatoire;

// Index par nom de l'Observatoire ET par nom officiel (normalises).
const INDEX = new Map<string, PrixAppartementsCommune>();
for (const c of OBSERVATOIRE_APPARTEMENTS) {
  INDEX.set(normaliserCommune(c.commune), c);
  INDEX.set(normaliserCommune(nomOfficiel(c.commune)), c);
}

/** Ligne de la commune (nom officiel ou nom publie par l'Observatoire), sinon null. */
export function prixAppartementsCommune(commune: string): PrixAppartementsCommune | null {
  if (!commune) return null;
  return INDEX.get(normaliserCommune(commune)) ?? null;
}

/**
 * Ligne de la capitale. L'Observatoire la publie sous le nom
 * « Luxembourg-Ville » (613 ventes, 10 269 EUR/m2 existant), la commune
 * officielle du registre s'appelle « Luxembourg » : la mission de decembre
 * 2026 prescrit ce prix pour Luxembourg-Ville et ses quartiers.
 */
export function prixAppartementsCapitale(): PrixAppartementsCommune | null {
  return INDEX.get(normaliserCommune("Luxembourg-Ville")) ?? null;
}
