// Calcul de l'avis de valeur (27 dec. 2026), partage par le serveur, le PDF et
// l'ecran de l'admin (recalcul immediat). Separe de lib/estimation/avis.ts
// pour que les coefficients du moteur ne partent jamais dans le navigateur.
import { delaiReponseHeures, type QType } from "@/components/forms/estimate-questionnaire-logic";
import { INDICE_PRIX } from "@/lib/data/indice-prix";
import { roundDisplayPrice } from "@/lib/estimation/display-price";
import type { NaturePrix, NoteRepere } from "@/lib/estimation/prix-reference";

/** Fourchette affichee au client et seuil d'alerte de coherence, en %. */
export const DIVERS = { fourchette: 5, seuil_coherence: 20 } as const;

export interface LigneAvis {
  critere: string;
  option: string;
  /** Ponderation retenue, en %. */
  pct: number;
  /** Ponderation par defaut le jour ou l'avis a ete prepare (apprentissage). */
  defaut: number;
}
export interface MontantAvis {
  cle: string;
  /** Quantite (places, m2) pour l'affichage. */
  quantite: number;
  /** Surface ponderee x prix au m2 ajuste, si le montant suit le prix. */
  m2?: number;
  montant: number;
  /** Montant change a la main : ne suit plus le prix au m2. */
  manuel?: boolean;
}
export interface Avis {
  version: 1;
  type: QType;
  commune: string;
  quartier: string | null;
  prix: number;
  prixSource: { nature: NaturePrix; genre: string; lieu: string; periode: string; source: string; affiche: number };
  notes: NoteRepere[];
  /** Ajustement de la commune, en %. */
  ajustement: number;
  surface: number;
  lignes: LigneAvis[];
  montants: MontantAvis[];
  fourchettePct: number;
}
export interface ResultatAvis {
  prixAjuste: number;
  base: number;
  totalPct: number;
  apresPonderations: number;
  annexes: number;
  /** Valeur arrondie aux 5 000 euros, bornes de la fourchette arrondies de meme. */
  valeur: number;
  bas: number;
  haut: number;
}

export const montantDe = (m: MontantAvis, prixAjuste: number): number => (m.m2 !== undefined && !m.manuel ? Math.round(m.m2 * prixAjuste) : m.montant);

/** Calcul complet, rejoue a chaque changement. */
export function calculerAvis(a: Pick<Avis, "prix" | "ajustement" | "surface" | "lignes" | "montants" | "fourchettePct">): ResultatAvis {
  const prixAjuste = a.prix * (1 + a.ajustement / 100);
  const base = prixAjuste * a.surface;
  const totalPct = a.lignes.reduce((s, l) => s + l.pct, 0);
  const apresPonderations = Math.max(0, base * (1 + totalPct / 100));
  const annexes = a.montants.reduce((s, m) => s + montantDe(m, prixAjuste), 0);
  const brut = Math.max(0, apresPonderations + annexes);
  return {
    prixAjuste: Math.round(prixAjuste * 100) / 100,
    base: Math.round(base),
    totalPct: Math.round(totalPct * 10) / 10,
    apresPonderations: Math.round(apresPonderations),
    annexes: Math.round(annexes),
    valeur: roundDisplayPrice(brut),
    bas: roundDisplayPrice(brut * (1 - a.fourchettePct / 100)),
    haut: roundDisplayPrice(brut * (1 + a.fourchettePct / 100)),
  };
}

// ---------------------------------------------------------------------------
// Coherence avec le prix d'achat
// ---------------------------------------------------------------------------
export type Coherence =
  | { etat: "sans_achat" }
  | { etat: "sans_indice"; prixAchat: number; annee: number | null }
  | { etat: "ok" | "alerte"; prixAchat: number; annee: number; actualise: number; ecartPct: number; seuil: number };

const nombre = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Prix d'achat remis a jour avec l'indice officiel ; sans serie dans le projet : « sans_indice ». */
export function coherenceAchat(
  i: Record<string, unknown>,
  valeur: number,
  r: { divers: Record<string, number> },
  indice: Readonly<Record<number, number>> = INDICE_PRIX,
): Coherence {
  const prixAchat = nombre(i.prixAchat);
  const annee = nombre(i.anneeAchat) || null;
  if (!prixAchat) return { etat: "sans_achat" };
  const derniere = Math.max(0, ...Object.keys(indice).map(Number));
  if (!annee || !indice[annee] || !indice[derniere]) return { etat: "sans_indice", prixAchat, annee };
  const actualise = Math.round((prixAchat * indice[derniere]) / indice[annee]);
  const ecartPct = Math.round(((valeur - actualise) / actualise) * 1000) / 10;
  const seuil = r.divers.seuil_coherence ?? DIVERS.seuil_coherence;
  return { etat: Math.abs(ecartPct) > seuil ? "alerte" : "ok", prixAchat, annee, actualise, ecartPct, seuil };
}

// ---------------------------------------------------------------------------
// Delai : 24 h, 48 h si la demande arrive le week-end
// ---------------------------------------------------------------------------
export const echeanceAvis = (recuLe: string | Date): Date => {
  const d = new Date(recuLe);
  return new Date(d.getTime() + delaiReponseHeures(d) * 3_600_000);
};
/** Minutes restantes, negatives si le delai est passe. */
export const minutesRestantes = (echeance: string | Date, maintenant: Date = new Date()): number => Math.floor((new Date(echeance).getTime() - maintenant.getTime()) / 60_000);
