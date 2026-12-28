// Prix de reference d'une commune (27 dec. 2026), pour le PDF « Le repere de
// votre commune » et pour l'avis de valeur. Module pur : aucune base, aucun
// reseau, aucune IA.
//
// Honnetete des donnees :
//  - appartements : prix de vente officiels (Observatoire de l'Habitat, prix
//    hors annexes) ; commune sans prix publie (moins de 10 ventes) : prix des
//    annonces de la commune, ou moyenne nationale, toujours nommes ;
//  - maisons : l'Observatoire ne publie AUCUN prix de vente au m2 par commune.
//    Seul le prix moyen des annonces existe : il est donne comme tel ;
//  - terrains : prix median officiel par are de la zone (pas de la commune) ;
//  - immeuble, commerce ou bureau : aucune donnee, le prix des appartements de
//    la commune est la donnee la plus proche, et le document le dit.
// Un fichier importe dans l'admin (SQL 70) remplace la donnee integree.
import { apartmentStartPrice, findCommune, houseAnnounceM2, isCapitalCommune } from "@/lib/estimation/engine";
import { salePricePerM2FromAnnounced } from "@/lib/data/announced-discount";
import { LUXEMBOURG_DATA_AS_OF } from "@/lib/data/luxembourg-prices";
import {
  MOYENNE_NATIONALE_AFFINEE_EXISTANT_M2,
  OBSERVATOIRE_AFFINES_PERIODE,
  prixAffinesCapitale,
  prixAffinesCommune,
} from "@/lib/data/observatoire-appartements-affines";
import { normaliserCommune, VENTES_MINIMUM } from "@/lib/data/observatoire-appartements";
import { developmentCentreFactor, getLandZone, LAND_PRICE_PER_ARE, LAND_ZONE_LABEL } from "@/lib/estimation/land-zones";
import type { QType } from "@/components/forms/estimate-questionnaire-logic";

/** Genres de prix d'un fichier importe et du repere. */
export const GENRES_PRIX = ["appartement", "vefa", "maison", "terrain"] as const;
export type GenrePrix = (typeof GENRES_PRIX)[number];

/** Origine d'un prix, toujours dite au client. */
export type NaturePrix = "vente" | "annonce" | "zone" | "national" | "importe";

export interface PrixRepere {
  genre: GenrePrix;
  nature: NaturePrix;
  /** Euros par m2 (par are pour un terrain). */
  prix: number;
  /** Prix utilise pour le calcul : annonces ramenees a un prix de vente (moins 7 %), terrain au m2. */
  prixCalcul: number;
  fourchette: [number, number] | null;
  ventes: number | null;
  /** Commune, capitale ou zone de la donnee. */
  lieu: string;
  periode: string;
  source: string;
}

/** Ligne d'un fichier importe : prix au m2 (appartement, VEFA, maison) ou a l'are (terrain). */
export interface PrixImporte {
  commune: string;
  genre: GenrePrix;
  prix: number;
  periode: string;
  source: string;
}

const SOURCE_OBS = "Observatoire de l'Habitat";
const SOURCE_TERRAIN = "Observatoire de l'Habitat, Rapport d'analyse n°26";
const PERIODE_TERRAIN = "2023 à 2025";

const importe = (commune: string, genre: GenrePrix, imports: readonly PrixImporte[]): PrixRepere | null => {
  const cle = normaliserCommune(commune);
  const l = imports.find((x) => x.genre === genre && (normaliserCommune(x.commune) === cle || (isCapitalCommune(commune) && isCapitalCommune(x.commune))));
  if (!l || !(l.prix > 0)) return null;
  return { genre, nature: "importe", prix: l.prix, prixCalcul: genre === "terrain" ? l.prix / 100 : l.prix, fourchette: null, ventes: null, lieu: commune, periode: l.periode, source: l.source };
};

function appartement(commune: string, vefa: boolean, imports: readonly PrixImporte[]): PrixRepere | null {
  const genre: GenrePrix = vefa ? "vefa" : "appartement";
  const lu = importe(commune, genre, imports);
  if (lu) return lu;
  const l = isCapitalCommune(commune) ? prixAffinesCapitale() : prixAffinesCommune(commune);
  const prix = vefa ? l?.vefa_m2 : l?.existant_m2;
  const ventes = (vefa ? l?.vefa_ventes : l?.existant_ventes) ?? 0;
  if (prix && ventes >= VENTES_MINIMUM) {
    return { genre, nature: "vente", prix, prixCalcul: prix, fourchette: (vefa ? l?.vefa_fourchette : l?.existant_fourchette) ?? null, ventes, lieu: commune, periode: OBSERVATOIRE_AFFINES_PERIODE, source: SOURCE_OBS };
  }
  if (vefa) return null;
  const annonce = findCommune(commune)?.announced_appart_avg_m2;
  const depart = annonce ? apartmentStartPrice(commune, undefined, false) : null;
  if (annonce && depart) {
    return { genre, nature: "annonce", prix: Math.round(annonce), prixCalcul: Math.round(depart.pricePerM2), fourchette: null, ventes: null, lieu: commune, periode: LUXEMBOURG_DATA_AS_OF, source: SOURCE_OBS };
  }
  return null;
}

function maison(commune: string, quartier: string | undefined, imports: readonly PrixImporte[]): PrixRepere | null {
  const lu = importe(commune, "maison", imports);
  if (lu) return lu;
  const a = houseAnnounceM2(commune, quartier);
  if (!a) return null;
  return { genre: "maison", nature: "annonce", prix: Math.round(a.annonce_m2), prixCalcul: Math.round(salePricePerM2FromAnnounced(a.annonce_m2)), fourchette: null, ventes: null, lieu: a.quartier ?? commune, periode: LUXEMBOURG_DATA_AS_OF, source: SOURCE_OBS };
}

function terrain(commune: string, quartier: string | undefined, imports: readonly PrixImporte[]): PrixRepere | null {
  const lu = importe(commune, "terrain", imports);
  if (lu) return lu;
  const zone = getLandZone(commune, quartier);
  // Audit I80 : commune sans zone ecrite, aucun prix de terrain invente.
  if (!zone) return null;
  const are = Math.round(LAND_PRICE_PER_ARE[zone] * developmentCentreFactor(commune));
  return { genre: "terrain", nature: "zone", prix: are, prixCalcul: are / 100, fourchette: null, ventes: null, lieu: LAND_ZONE_LABEL[zone], periode: PERIODE_TERRAIN, source: SOURCE_TERRAIN };
}

const national = (): PrixRepere => ({
  genre: "appartement",
  nature: "national",
  prix: MOYENNE_NATIONALE_AFFINEE_EXISTANT_M2,
  prixCalcul: MOYENNE_NATIONALE_AFFINEE_EXISTANT_M2,
  fourchette: null,
  ventes: null,
  lieu: "Luxembourg",
  periode: OBSERVATOIRE_AFFINES_PERIODE,
  source: SOURCE_OBS,
});

/** Pourquoi la donnee n'est pas celle du type de bien demande dans la commune. */
export type NoteRepere = "maison_annonces" | "sans_prix_commune" | "sans_prix_type" | "terrain_zone" | "annonces_seulement" | "neuf_sans_prix";

export interface ReperePrix {
  /** Prix retenu pour le bien, ou le plus proche disponible. */
  principal: PrixRepere;
  /** Toutes les donnees de la commune, le principal compris. */
  lignes: PrixRepere[];
  notes: NoteRepere[];
}

/** Prix de la commune pour un type de bien ; toujours une donnee, toujours nommee. */
export function reperePrix(type: QType, commune: string, quartier?: string, options: { vefa?: boolean; imports?: readonly PrixImporte[] } = {}): ReperePrix {
  const imports = options.imports ?? [];
  const app = appartement(commune, false, imports);
  const neuf = appartement(commune, true, imports);
  const mai = maison(commune, quartier, imports);
  const ter = terrain(commune, quartier, imports);
  const notes: NoteRepere[] = [];
  let principal: PrixRepere | null = null;
  if (type === "terrain") principal = ter;
  else if (type === "maison") principal = mai;
  else principal = type === "appartement" && options.vefa ? (neuf ?? app) : app;

  if (type === "immeuble" || type === "commerce") notes.push("sans_prix_type");
  if (type === "maison" && principal?.nature === "annonce") notes.push("maison_annonces");
  if (type === "appartement" && options.vefa && !neuf && app) notes.push("neuf_sans_prix");
  if (principal?.nature === "zone") notes.push("terrain_zone");
  if (principal?.genre === "appartement" && principal.nature === "annonce") notes.push("annonces_seulement");
  if (!principal) {
    notes.push("sans_prix_commune");
    principal = (type === "maison" ? app : null) ?? national();
  }
  const lignes = [principal, ...[app, neuf, mai, ter].filter((l): l is PrixRepere => l !== null && l !== principal)];
  return { principal, lignes, notes };
}
