// Chantier 2A (dec. 2026) : forme commune d'une entree de liste de sanctions,
// quelle que soit la source (Union europeenne ou Nations unies).
import type { ListeSanctions, TypeEntreeSanctions } from "@/lib/conformite/listes";
import { variantesNom } from "@/lib/conformite/noms";

export type EntreeSanctions = {
  identifiant_source: string;
  type_entree: TypeEntreeSanctions;
  nom_principal: string;
  /** Tous les noms et alias, tels qu'ecrits dans la liste. */
  noms: string[];
  /** Noms et variantes normalises (lib/conformite/noms.ts). */
  noms_normalises: string[];
  dates_naissance: string[];
  nationalites: string[];
  programme: string | null;
  // Contact complet (dec. 2026, SQL 54) : details publics affiches a cote
  // de la fiche du client quand une correspondance est a examiner.
  lieux_naissance?: string[];
  pieces?: string[];
  motifs?: string | null;
};

export type ListeLue = { liste: ListeSanctions; version: string; entrees: EntreeSanctions[] };

/** Complete une entree : nom principal, variantes normalisees sans doublon. */
export function finaliserEntree(e: Omit<EntreeSanctions, "noms_normalises" | "nom_principal"> & { nom_principal?: string }): EntreeSanctions | null {
  const noms = [...new Set(e.noms.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean))];
  if (!noms.length) return null;
  const normalises = [...new Set(noms.flatMap(variantesNom))];
  return {
    ...e,
    nom_principal: (e.nom_principal ?? noms[0]).replace(/\s+/g, " ").trim() || noms[0],
    noms,
    noms_normalises: normalises,
    dates_naissance: [...new Set(e.dates_naissance.filter(Boolean))],
    nationalites: [...new Set(e.nationalites.filter(Boolean))],
    lieux_naissance: [...new Set((e.lieux_naissance ?? []).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 10),
    pieces: [...new Set((e.pieces ?? []).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 10),
    motifs: e.motifs ? e.motifs.replace(/\s+/g, " ").trim().slice(0, 2000) || null : null,
  };
}
