/**
 * Opacite d'une section pendant le defilement : 0,3 quand elle est hors de
 * l'ecran, 1 quand elle est entierement visible OU quand elle remplit l'ecran.
 * La part visible se compare a ce qui peut etre vu au mieux (la hauteur de la
 * section ou celle de l'ecran) : une section plus haute que l'ecran reste
 * pleinement lisible (audit du 28 dec. 2026, J25).
 */
export function opaciteSection(visible: number, hauteurSection: number, hauteurEcran: number): number {
  const possible = Math.min(hauteurSection, hauteurEcran);
  if (possible <= 0) return 1;
  return 0.3 + 0.7 * Math.min(1, Math.max(0, visible / possible));
}

/** Seuils de l'observateur : tous les 2 %, assez fins pour une section tres haute. */
export const SEUILS_OPACITE: number[] = Array.from({ length: 51 }, (_, i) => i / 50);
