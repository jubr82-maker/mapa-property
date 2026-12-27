// Tarifs de visite pour les tests seulement (27 dec. 2026). Le site n'a plus
// aucun tarif de secours : sans ces lignes dans reglages_prix, il ecrit
// « Tarif communique sur demande ».
import type { TarifsVisite } from "../../lib/estimation/tarifs-visite";

export const TARIFS: TarifsVisite = { appartement: 350, maison: 500, grand: 650, tva: 17 };

/** Lignes de reglages_prix, comme celles ajoutees par le SQL 74. */
export const lignesTarifs = (t: TarifsVisite = TARIFS) => [
  { genre: "montant", cle: "visite_appartement_ht", valeur: t.appartement },
  { genre: "montant", cle: "visite_maison_ht", valeur: t.maison },
  { genre: "montant", cle: "visite_grand_ht", valeur: t.grand },
  { genre: "divers", cle: "visite_tva", valeur: t.tva },
];
