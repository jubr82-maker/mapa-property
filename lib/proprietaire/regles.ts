// Espace proprietaire (janv. 2027) : listes fermees et limites, lues par
// l'ecran et par le serveur. Module pur.
export const DUREES_LIEN = [1, 3, 6] as const;
export type DureeLien = (typeof DUREES_LIEN)[number];
export const estDureeLien = (v: unknown): v is DureeLien => DUREES_LIEN.some((d) => d === v);

export const LANGUES_PROPRIETAIRE = ["fr", "en", "de"] as const;
export type LangueProprietaire = (typeof LANGUES_PROPRIETAIRE)[number];
export const estLangueProprietaire = (v: unknown): v is LangueProprietaire => LANGUES_PROPRIETAIRE.some((l) => l === v);

export const AVIS_PRIX_MAX = 2000;
export type AvisPrix = Record<LangueProprietaire, string>;
