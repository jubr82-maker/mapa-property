// Indice officiel des prix des logements (annee -> indice), pour remettre un
// prix d'achat a la valeur d'aujourd'hui dans l'avis de valeur.
//
// VIDE (27 dec. 2026) : aucune serie officielle n'est dans le projet, et aucun
// chiffre n'est invente. Emplacement prevu : recopier ici la serie publiee par
// le STATEC, avec sa source et sa date. Tant qu'elle est vide, l'avis montre
// le prix d'achat sans calcul d'ecart (lib/estimation/avis.ts, coherence).
export const INDICE_PRIX: Readonly<Record<number, number>> = {};
export const INDICE_PRIX_SOURCE = "";
