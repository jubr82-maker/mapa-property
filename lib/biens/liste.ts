// Liste des biens du nouvel admin (janv. 2027) : etat, filtres et tri. Module
// pur, valeurs fermees lues dans l'adresse.
import type { Qualite } from "@/lib/biens/qualite";
import { sansAccents } from "@/lib/conformite/noms";
import { bannerOf } from "@/lib/property-banner";

export const ETATS_BIEN = ["a_vendre", "a_louer", "compromis", "vendu", "loue"] as const;
export type EtatBien = (typeof ETATS_BIEN)[number];
export const LIGNES_BIEN = ["en_ligne", "brouillon"] as const;
export const TRIS_BIEN = ["recent", "qualite", "demandes", "compatibles", "prix"] as const;
export type TriBien = (typeof TRIS_BIEN)[number];

export type BienSuivi = {
  id: string;
  reference: string | null;
  slug: string | null;
  titre: string | null;
  ville: string | null;
  transaction: string | null;
  etat: EtatBien;
  enLigne: boolean;
  prix: number | null;
  surDemande: boolean;
  photo: string | null;
  qualite: Qualite;
  /** Demandes envoyees depuis le site ; null : lecture impossible. */
  demandes: number | null;
  /** Recherches de clients ; null : lecture impossible ; undefined : bien vendu ou loue, rien a chercher. */
  compatibles: number | null | undefined;
  creeLe: string | null;
};

/** Le bandeau du site donne l'etat ; sans bandeau, le bien est a vendre ou a louer. */
export function etatDuBien(row: { status_banner?: unknown; transaction?: string | null }): EtatBien {
  const b = bannerOf(row)?.kind;
  if (b === "sold") return "vendu";
  if (b === "rented") return "loue";
  if (b === "under_compromise") return "compromis";
  return row.transaction === "rent" ? "a_louer" : "a_vendre";
}
export const estConclu = (e: EtatBien): boolean => e === "vendu" || e === "loue";

export type FiltresBiens = { q: string; etat: EtatBien | null; ligne: (typeof LIGNES_BIEN)[number] | null; tri: TriBien };
const dans = <T extends string>(l: readonly T[], v: unknown): T | null => l.find((x) => x === v) ?? null;
export function lireFiltresBiens(sp: Record<string, string | string[] | undefined>): FiltresBiens {
  return { q: typeof sp.q === "string" ? sp.q.trim().slice(0, 120) : "", etat: dans(ETATS_BIEN, sp.etat), ligne: dans(LIGNES_BIEN, sp.ligne), tri: dans(TRIS_BIEN, sp.tri) ?? "recent" };
}

const plat = (s: string) => sansAccents(s).toLowerCase();
const part = (q: Qualite) => (q.demandes ? q.remplis / q.demandes : 0);
/** Nombre decroissant, l'inconnu toujours a la fin. */
const decroissant = (a: number | null | undefined, b: number | null | undefined) => (b ?? -1) - (a ?? -1);
const COMPARER: Record<TriBien, (a: BienSuivi, b: BienSuivi) => number> = {
  recent: (a, b) => (b.creeLe ?? "").localeCompare(a.creeLe ?? ""),
  // Les annonces a ameliorer d'abord.
  qualite: (a, b) => part(a.qualite) - part(b.qualite),
  demandes: (a, b) => decroissant(a.demandes, b.demandes),
  compatibles: (a, b) => decroissant(a.compatibles, b.compatibles),
  prix: (a, b) => decroissant(a.surDemande ? null : a.prix, b.surDemande ? null : b.prix),
};
export function trierEtFiltrer(l: readonly BienSuivi[], f: FiltresBiens): BienSuivi[] {
  const cherches = plat(f.q).split(/\s+/).filter(Boolean);
  return l
    .filter((b) => {
      if (f.etat && b.etat !== f.etat) return false;
      if (f.ligne && b.enLigne !== (f.ligne === "en_ligne")) return false;
      const texte = plat(`${b.reference ?? ""} ${b.titre ?? ""} ${b.ville ?? ""}`);
      return cherches.every((m) => texte.includes(m));
    })
    .sort((a, b) => COMPARER[f.tri](a, b) || a.id.localeCompare(b.id));
}
