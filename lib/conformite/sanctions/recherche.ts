// Chantier 2A (dec. 2026) : recherche d'un nom dans une liste de sanctions,
// entierement sur le serveur : le nom recherche ne part jamais ailleurs.
//   - normalisation (accents, majuscules, ordre des mots, traits d'union) ;
//   - variantes (noms colles, sans initiales) ;
//   - score de ressemblance (0 a 1), seuil reglable (conformite_reglages) ;
//   - resultat : « aucune correspondance » ou « correspondance a examiner ».
//     Une correspondance n'est JAMAIS confirmee automatiquement : c'est le
//     responsable qui confirme, apres comparaison (date de naissance,
//     nationalite, fonction).
import { jaroWinkler, motsDuNom, nomLisible } from "@/lib/conformite/noms";
import type { ResultatFiltrage, TypeEntreeSanctions } from "@/lib/conformite/listes";
import type { EntreeSanctions } from "@/lib/conformite/sanctions/types";

/**
 * Score propre aux listes de sanctions (11 dec. 2026). Contrairement a la
 * ressemblance des doublons du CRM :
 *  - une entree d'un seul mot (alias « MARIA ») ne peut correspondre qu'a un
 *    nom d'un seul mot : « Maria Dupont » ne sort plus ;
 *  - les mots du nom le plus court doivent retrouver leur correspondant
 *    (Jaro-Winkler au moins 0,88) : tous s'il a 1 ou 2 mots, tous sauf un
 *    s'il en a 3 ou plus (deuxieme prenom ou patronyme different) ;
 *  - mot non retrouve : -0,05 ; mots en plus de l'autre cote : -0,02
 *    chacun, 0,10 au plus. Initiales ignorees cote client.
 */
export const MOT_MINIMUM = 0.88;
export function scoreSanction(nomClient: string, variante: string): number {
  const client = motsDuNom(nomClient).filter((m) => m.length > 1);
  const entree = motsDuNom(variante);
  if (!client.length || !entree.length) return 0;
  if ([...client].sort().join(" ") === [...entree].sort().join(" ") || client.join("") === entree.join("")) return 1;
  if (entree.length === 1 && client.length > 1) return 0;
  const [court, long] = client.length <= entree.length ? [client, entree] : [entree, client];
  const restants = [...long];
  let total = 0;
  let trouves = 0;
  for (const m of court) {
    let meilleur = 0;
    let idx = -1;
    restants.forEach((r, i) => {
      const s = jaroWinkler(m, r);
      if (s > meilleur) {
        meilleur = s;
        idx = i;
      }
    });
    if (meilleur >= MOT_MINIMUM) {
      total += meilleur;
      trouves++;
      restants.splice(idx, 1);
    }
  }
  const requis = court.length <= 2 ? court.length : court.length - 1;
  if (trouves < requis || trouves === 0) return 0;
  const manquants = court.length - trouves;
  const penalite = manquants * 0.05 + Math.min(0.1, Math.max(0, restants.length - manquants) * 0.02);
  return Math.max(0, Math.min(1, total / trouves - penalite));
}

function meilleurScoreSanction(nom: string, variantes: readonly string[]): number {
  let max = 0;
  for (const v of variantes) {
    const s = scoreSanction(nom, v);
    if (s > max) max = s;
    if (max === 1) break;
  }
  return max;
}

export const SEUIL_PAR_DEFAUT = 0.85;
export const MAX_CORRESPONDANCES = 10;

export type Correspondance = { identifiant_source: string; nom_principal: string; score: number; dates_naissance: string[]; nationalites: string[] };
export type ResultatRecherche = {
  resultat: Extract<ResultatFiltrage, "aucune_correspondance" | "a_examiner">;
  /** Nom impossible a comparer (lettres non latines, vide) : a verifier par une personne. */
  raison?: "nom_non_lisible";
  meilleur_score: number;
  correspondances: Correspondance[];
};

type EntreeIndexee = Pick<EntreeSanctions, "identifiant_source" | "nom_principal" | "noms_normalises" | "dates_naissance" | "nationalites" | "type_entree">;

export function rechercherNom(
  nom: string,
  entrees: readonly EntreeIndexee[],
  opts: { seuil?: number; type?: TypeEntreeSanctions } = {},
): ResultatRecherche {
  const seuil = Math.min(1, Math.max(0.5, opts.seuil ?? SEUIL_PAR_DEFAUT));
  // Audit I197 : nom que le site ne sait pas lire, jamais « aucune correspondance ».
  if (!nomLisible(nom)) return { resultat: "a_examiner", raison: "nom_non_lisible", meilleur_score: 0, correspondances: [] };
  const trouves: Correspondance[] = [];
  let meilleur = 0;
  for (const e of entrees) {
    if (opts.type && e.type_entree !== opts.type) continue;
    const score = Math.round(meilleurScoreSanction(nom, e.noms_normalises) * 1000) / 1000;
    if (score > meilleur) meilleur = score;
    if (score >= seuil) trouves.push({ identifiant_source: e.identifiant_source, nom_principal: e.nom_principal, score, dates_naissance: e.dates_naissance, nationalites: e.nationalites });
  }
  trouves.sort((a, b) => b.score - a.score);
  return { resultat: trouves.length ? "a_examiner" : "aucune_correspondance", meilleur_score: meilleur, correspondances: trouves.slice(0, MAX_CORRESPONDANCES) };
}
