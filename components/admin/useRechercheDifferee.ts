"use client";

import { useEffect, useRef } from "react";

/**
 * Recherche au clavier (audit IA95) : une seule navigation, `delai` ms apres
 * la derniere lettre tapee, au lieu d'une lecture de la liste a chaque lettre.
 */
export function useRechercheDifferee(envoyer: (valeur: string) => void, delai = 300): (valeur: string) => void {
  const minuterie = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Derniere version : un filtre change pendant l'attente n'est pas perdu.
  const actuel = useRef(envoyer);
  useEffect(() => {
    actuel.current = envoyer;
  });
  useEffect(() => () => clearTimeout(minuterie.current), []);
  return (valeur) => {
    clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => actuel.current(valeur), delai);
  };
}
