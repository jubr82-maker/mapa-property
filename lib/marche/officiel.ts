// Donnees officielles du marche (30 dec. 2026) : calculs purs, sans base ni
// reseau. PREPARATION : rien n'est branche. L'estimateur ne lit pas ce module ;
// l'interrupteur donneesOfficiellesActives() est eteint par defaut.
// Tables : supabase/manual/86_donnees_officielles_marche.sql.
// Import : scripts/opendata/importer.mts.
// Mode d'emploi : docs/nuit-2026-12-29/estimateur-donnees-officielles.md.
import { OFFICIAL_COMMUNES } from "@/lib/geo/luxembourg-localities-official";
import { nomOfficiel, normaliserCommune } from "@/lib/data/observatoire-appartements";

/** Interrupteur : allume seulement si la variable vaut exactement « 1 ». */
export const donneesOfficiellesActives = (): boolean => process.env.DONNEES_OFFICIELLES_ESTIMATEUR === "1";

export const JEUX = {
  appartements_existants: "commune",
  appartements_vefa: "commune",
  appartements_affines: "commune",
  appartements_annonces: "commune",
  terrains: "commune",
  maisons_region: "region",
} as const;
export type Jeu = keyof typeof JEUX;
export const estJeu = (v: unknown): v is Jeu => typeof v === "string" && Object.hasOwn(JEUX, v);

export const UNITES = ["eur_m2", "eur_are", "eur"] as const;
export type Unite = (typeof UNITES)[number];

export interface ValeurOfficielle {
  jeu: Jeu;
  /** Commune (nom officiel du registre) ou region de l'Observatoire. */
  zone: string;
  /** « 2026T2 ». */
  trimestre: string;
  valeur: number;
  valeur_min: number | null;
  valeur_max: number | null;
  /** Null quand le fichier ne donne pas le nombre de ventes. */
  nb_ventes: number | null;
  unite: Unite;
  source: string;
  publie_le: string;
}

const COMMUNES = new Map(OFFICIAL_COMMUNES.map((c) => [normaliserCommune(c), c]));

/** Nom officiel de la commune, ou null si elle n'existe pas (jamais devine). */
export function communeOfficielle(nom: string): string | null {
  const propre = nom.trim();
  const capitale = normaliserCommune(propre) === "luxembourg ville" ? "Luxembourg" : nomOfficiel(propre);
  return COMMUNES.get(normaliserCommune(capitale)) ?? null;
}

// ---------------------------------------------------------------------------
// Trimestres
// ---------------------------------------------------------------------------

/** Rang d'un trimestre (« 2026T2 »), pour compter les ecarts. Null si illisible. */
export function rangTrimestre(t: string): number | null {
  const m = /^(\d{4})T([1-4])$/.exec(t);
  return m ? Number(m[1]) * 4 + Number(m[2]) - 1 : null;
}

export const trimestreDuRang = (rang: number): string => `${Math.floor(rang / 4)}T${(rang % 4) + 1}`;

// ---------------------------------------------------------------------------
// Confiance selon le nombre de ventes
// ---------------------------------------------------------------------------

export type NiveauConfiance = "elevee" | "moyenne" | "faible" | "insuffisante" | "inconnue";

/**
 * Seuils et elargissement de la fourchette. 10 ventes : regle de
 * l'Observatoire (aucun prix publie en dessous). 30 et 100, ainsi que les
 * coefficients : choix de MAPA, a valider par Julien avant tout branchement.
 */
export const PALIERS_CONFIANCE: readonly { min: number; niveau: NiveauConfiance; elargissement: number }[] = [
  { min: 100, niveau: "elevee", elargissement: 1 },
  { min: 30, niveau: "moyenne", elargissement: 1.25 },
  { min: 10, niveau: "faible", elargissement: 1.6 },
  { min: 0, niveau: "insuffisante", elargissement: 2 },
];

export interface Confiance {
  niveau: NiveauConfiance;
  elargissement: number;
  /** Mention a afficher (messages, marche_officiel.peu_de_ventes), ou null. */
  mention: "peu_de_ventes" | null;
}

export function indiceConfiance(nbVentes: number | null): Confiance {
  // Nombre inconnu : traite comme un petit nombre, sans l'affirmer au client.
  if (nbVentes === null || !Number.isFinite(nbVentes) || nbVentes < 0) return { niveau: "inconnue", elargissement: 1.6, mention: null };
  const p = PALIERS_CONFIANCE.find((x) => nbVentes >= x.min)!;
  return { niveau: p.niveau, elargissement: p.elargissement, mention: nbVentes < 30 ? "peu_de_ventes" : null };
}

/** Fourchette autour d'une valeur, elargie quand il y a peu de ventes. */
export function elargirFourchette(basse: number, centre: number, haute: number, nbVentes: number | null): { basse: number; haute: number; confiance: Confiance } {
  if (!(basse > 0 && basse <= centre && centre <= haute)) throw new RangeError("fourchette_invalide");
  const confiance = indiceConfiance(nbVentes);
  return {
    // Jamais zero ni negatif, meme avec une fourchette deja tres large.
    basse: Math.max(centre * 0.1, centre - (centre - basse) * confiance.elargissement),
    haute: centre + (haute - centre) * confiance.elargissement,
    confiance,
  };
}

// ---------------------------------------------------------------------------
// Tendance par commune
// ---------------------------------------------------------------------------

export interface Tendance {
  de: string;
  a: string;
  /** Variation totale : 0.05 = 5 % de hausse. */
  variation: number;
  /** Variation ramenee a un an. */
  parAn: number;
  /** Confiance du trimestre qui compte le moins de ventes. */
  confiance: Confiance;
}

/**
 * Tendance entre le dernier trimestre connu et le meme trimestre un an (4) ou
 * deux ans (8) avant. Ces prix sont des moyennes sur douze mois glissants :
 * comparer deux trimestres voisins n'aurait pas de sens. S'il manque le
 * trimestre exact, aucun chiffre n'est donne (jamais de valeur approchee).
 */
export function tendance(valeurs: readonly ValeurOfficielle[], jeu: Jeu, zone: string, trimestres: 4 | 8): Tendance | null {
  const cle = normaliserCommune(zone);
  const serie = new Map<number, ValeurOfficielle>();
  for (const v of valeurs) {
    if (v.jeu !== jeu || normaliserCommune(v.zone) !== cle) continue;
    const r = rangTrimestre(v.trimestre);
    if (r !== null && v.valeur > 0) serie.set(r, v);
  }
  if (serie.size === 0) return null;
  const dernier = Math.max(...serie.keys());
  const fin = serie.get(dernier)!;
  const debut = serie.get(dernier - trimestres);
  if (!debut || debut.unite !== fin.unite) return null;
  const rapport = fin.valeur / debut.valeur;
  const ventes = debut.nb_ventes === null || fin.nb_ventes === null ? null : Math.min(debut.nb_ventes, fin.nb_ventes);
  return { de: debut.trimestre, a: fin.trimestre, variation: rapport - 1, parAn: rapport ** (4 / trimestres) - 1, confiance: indiceConfiance(ventes) };
}

// ---------------------------------------------------------------------------
// Marge de negociation : prix annonces / prix payes
// ---------------------------------------------------------------------------

export interface MargeNegociation {
  trimestre: string;
  annonce: number;
  paye: number;
  /** Part du prix annonce qui n'est pas payee : 0.06 = 6 %. */
  ecart: number;
  /**
   * « indicatif » : ecart positif et plausible. « a_verifier » : ecart negatif
   * ou superieur a 25 %, signe que les deux moyennes ne portent pas sur les
   * memes biens. A ne jamais montrer a un client dans ce cas.
   */
  statut: "indicatif" | "a_verifier";
  confiance: Confiance;
}

const ECART_MAX_PLAUSIBLE = 0.25;

/** Ecart moyen d'une commune, au dernier trimestre commun aux deux jeux. */
export function margeNegociation(valeurs: readonly ValeurOfficielle[], zone: string): MargeNegociation | null {
  const cle = normaliserCommune(zone);
  const de = (jeu: Jeu) => new Map(valeurs.filter((v) => v.jeu === jeu && v.unite === "eur_m2" && v.valeur > 0 && normaliserCommune(v.zone) === cle).map((v) => [v.trimestre, v]));
  const annonces = de("appartements_annonces");
  const payes = de("appartements_existants");
  const commun = [...annonces.keys()].filter((t) => payes.has(t) && rangTrimestre(t) !== null).sort().pop();
  if (!commun) return null;
  const a = annonces.get(commun)!;
  const p = payes.get(commun)!;
  const ecart = (a.valeur - p.valeur) / a.valeur;
  return {
    trimestre: commun,
    annonce: a.valeur,
    paye: p.valeur,
    ecart,
    statut: ecart >= 0 && ecart <= ECART_MAX_PLAUSIBLE ? "indicatif" : "a_verifier",
    confiance: indiceConfiance(p.nb_ventes),
  };
}
