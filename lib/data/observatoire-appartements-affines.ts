// Prix affines des appartements par commune, hors annexes (decembre 2026).
//
// Source : Ministere du Logement, Observatoire de l'Habitat, avec l'AED,
// fichier « prix-affine-au-metre-carre-par-commune-2026t2-v2.xls », periode
// du 1er juillet 2025 au 30 juin 2026, publie le 2 octobre 2026, licence CC0.
// Copie fidele dans observatoire-appartements-affines-2026t2.json (non
// modifiee ici). Prix « affines » : garages, places et caves retires du prix
// par modele statistique. Regle de l'Observatoire : prix null si moins de 10
// ventes.
//
// Meme normalisation des noms et meme table de correspondance que
// lib/data/observatoire-appartements.ts (prix bruts, annexes comprises).
//
// Module pur : le JSON est integre au code a la compilation, aucune lecture
// de fichier, de base ou de reseau au moment du calcul.

import SOURCE from "@/lib/data/observatoire-appartements-affines-2026t2.json";
import SOURCE_BRUTE from "@/lib/data/observatoire-appartements-2026t2.json";
import {
  nomOfficiel,
  normaliserCommune,
  type Fourchette,
  type PrixAppartementsCommune,
} from "@/lib/data/observatoire-appartements";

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
export const OBSERVATOIRE_AFFINES_PERIODE: string = SOURCE.periode;
export const OBSERVATOIRE_AFFINES_PUBLIE_LE: string = SOURCE.publie_le;
export const OBSERVATOIRE_AFFINES_SOURCE: string = SOURCE.source;

/**
 * Moyennes nationales affinees de la meme publication (Observatoire de
 * l'Habitat, 2026T2) : existant 7 002 EUR/m2 (fourchette 4 312 a 10 728),
 * VEFA 8 877 EUR/m2. Lues dans le JSON source, jamais retapees.
 */
export const MOYENNE_NATIONALE_AFFINEE_EXISTANT_M2: number = SOURCE.moyenne_nationale.existant_m2;
export const MOYENNE_NATIONALE_AFFINEE_VEFA_M2: number = SOURCE.moyenne_nationale.vefa_m2;
export const HAUT_FOURCHETTE_NATIONALE_AFFINEE_EXISTANT_M2: number =
  SOURCE.moyenne_nationale.existant_fourchette[1];

/**
 * Haut de la fourchette nationale BRUTE (annexes comprises) des appartements
 * existants, meme periode : 12 033 EUR/m2 (Observatoire de l'Habitat,
 * 2026T2, observatoire-appartements-2026t2.json). La moyenne nationale brute
 * (7 712) est exportee par lib/data/observatoire-appartements.ts.
 */
export const HAUT_FOURCHETTE_NATIONALE_BRUTE_EXISTANT_M2: number =
  SOURCE_BRUTE.moyenne_nationale.existant_fourchette[1];

/**
 * Valeurs implicites moyennes 2025 des annexes, retirees des prix par le
 * modele de l'Observatoire (data.public.lu, description du jeu « prix
 * affines ») : garage ou place interieure 62 000 EUR, place exterieure
 * 30 000 EUR, cave 12 000 EUR. Lues dans le JSON source.
 */
export const ANNEXE_PLACE_INTERIEURE_EUR: number =
  SOURCE.valeurs_implicites_annexes_2025.garage_ou_place_interieure;
export const ANNEXE_PLACE_EXTERIEURE_EUR: number =
  SOURCE.valeurs_implicites_annexes_2025.place_exterieure;
export const ANNEXE_CAVE_EUR: number = SOURCE.valeurs_implicites_annexes_2025.cave;

export const OBSERVATOIRE_APPARTEMENTS_AFFINES: readonly PrixAppartementsCommune[] = (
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

// Index par nom de l'Observatoire ET par nom officiel (normalises).
const INDEX = new Map<string, PrixAppartementsCommune>();
for (const c of OBSERVATOIRE_APPARTEMENTS_AFFINES) {
  INDEX.set(normaliserCommune(c.commune), c);
  INDEX.set(normaliserCommune(nomOfficiel(c.commune)), c);
}

/** Ligne affinee de la commune (nom officiel ou nom publie), sinon null. */
export function prixAffinesCommune(commune: string): PrixAppartementsCommune | null {
  if (!commune) return null;
  return INDEX.get(normaliserCommune(commune)) ?? null;
}

/** Ligne affinee de la capitale (publiee sous « Luxembourg-Ville »). */
export function prixAffinesCapitale(): PrixAppartementsCommune | null {
  return INDEX.get(normaliserCommune("Luxembourg-Ville")) ?? null;
}
