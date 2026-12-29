// Types et limite de la page « Tester la protection des noms » (27 dec. 2026),
// sans aucun code des barrieres : seul fichier de lib/ia lu par le navigateur.
export type Raison = "nom" | "telephone" | "email" | "iban" | "adresse" | "naissance" | "cadastre" | "piece" | "doute";
export type Morceau = { texte: string; raison: Raison | null };
export type ResultatTest = {
  morceaux: Morceau[];
  /** Vrai si au moins une barriere a reagi : en vrai, rien ne partirait. */
  bloque: boolean;
};
export const TEXTE_MAX = 4000;
