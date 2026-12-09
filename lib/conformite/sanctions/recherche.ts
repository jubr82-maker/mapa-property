// Chantier 2A (dec. 2026) : recherche d'un nom dans une liste de sanctions,
// entierement sur le serveur : le nom recherche ne part jamais ailleurs.
//   - normalisation (accents, majuscules, ordre des mots, traits d'union) ;
//   - variantes (noms colles, sans initiales) ;
//   - score de ressemblance (0 a 1), seuil reglable (conformite_reglages) ;
//   - resultat : « aucune correspondance » ou « correspondance a examiner ».
//     Une correspondance n'est JAMAIS confirmee automatiquement : c'est le
//     responsable qui confirme, apres comparaison (date de naissance,
//     nationalite, fonction).
import { meilleureRessemblance, motsDuNom } from "@/lib/conformite/noms";
import type { ResultatFiltrage, TypeEntreeSanctions } from "@/lib/conformite/listes";
import type { EntreeSanctions } from "@/lib/conformite/sanctions/types";

export const SEUIL_PAR_DEFAUT = 0.85;
export const MAX_CORRESPONDANCES = 10;

export type Correspondance = { identifiant_source: string; nom_principal: string; score: number; dates_naissance: string[]; nationalites: string[] };
export type ResultatRecherche = { resultat: Extract<ResultatFiltrage, "aucune_correspondance" | "a_examiner">; meilleur_score: number; correspondances: Correspondance[] };

type EntreeIndexee = Pick<EntreeSanctions, "identifiant_source" | "nom_principal" | "noms_normalises" | "dates_naissance" | "nationalites" | "type_entree">;

export function rechercherNom(
  nom: string,
  entrees: readonly EntreeIndexee[],
  opts: { seuil?: number; type?: TypeEntreeSanctions } = {},
): ResultatRecherche {
  const seuil = Math.min(1, Math.max(0.5, opts.seuil ?? SEUIL_PAR_DEFAUT));
  const mots = motsDuNom(nom);
  if (!mots.length) return { resultat: "aucune_correspondance", meilleur_score: 0, correspondances: [] };
  const trouves: Correspondance[] = [];
  let meilleur = 0;
  for (const e of entrees) {
    if (opts.type && e.type_entree !== opts.type) continue;
    const score = Math.round(meilleureRessemblance(nom, e.noms_normalises) * 1000) / 1000;
    if (score > meilleur) meilleur = score;
    if (score >= seuil) trouves.push({ identifiant_source: e.identifiant_source, nom_principal: e.nom_principal, score, dates_naissance: e.dates_naissance, nationalites: e.nationalites });
  }
  trouves.sort((a, b) => b.score - a.score);
  return { resultat: trouves.length ? "a_examiner" : "aucune_correspondance", meilleur_score: meilleur, correspondances: trouves.slice(0, MAX_CORRESPONDANCES) };
}
