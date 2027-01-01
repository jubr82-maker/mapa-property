"use client";

import { useEffect } from "react";

/**
 * Arrivee depuis le suivi du bien (#champ-...) : ouvre la partie de la fiche
 * qui contient le champ, puis le montre. A placer APRES le formulaire, qui
 * referme ses parties sur telephone au chargement.
 */
export function OuvrirChamp() {
  useEffect(() => {
    const cible = window.location.hash.slice(1);
    const champ = cible.startsWith("champ-") ? document.getElementById(cible) : null;
    if (!champ) return;
    for (let d = champ.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
    champ.scrollIntoView();
  }, []);
  return null;
}
