// Sommaire des pages de texte (27 dec. 2026) : regles pures, testees sans
// navigateur (scripts/test-mise-en-page.mts).
export interface Rubrique {
  id: string;
  label: string;
}

/** Sous l'en-tete fixe (112 px) et la marge de defilement des titres (scroll-mt-32). */
export const LIGNE_DE_LECTURE = 168;

/** Derniere rubrique dont le titre est passe au-dessus de la ligne de lecture ; en bas de page, la derniere. */
export function rubriqueActive(hauts: readonly { id: string; haut: number }[], enBas: boolean): string {
  if (!hauts.length) return "";
  if (enBas) return hauts[hauts.length - 1].id;
  const passees = hauts.filter((h) => h.haut <= LIGNE_DE_LECTURE);
  return (passees[passees.length - 1] ?? hauts[0]).id;
}

/** Ancre lisible et unique : « Mandats de vente » devient « mandats-de-vente ». */
export function ancre(texte: string, rang: number): string {
  const a = texte
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return a ? `${a}-${rang + 1}` : `rubrique-${rang + 1}`;
}
