"use client";

// Reglages gardes sur l'appareil (stockage local), lus partout de la meme
// facon. Stockage refuse par le navigateur : les valeurs d'origine, sans erreur.
import { useCallback, useSyncExternalStore } from "react";

export const CLE_RANGEMENT = "mapa-a27-rangement";
export const CLE_EPINGLES = "mapa-a27-epingles";
export const CLE_THEME = "mapa-a27-theme";
const SIGNAL = "mapa-a27-stockage";

export function lireStockage(cle: string): string | null {
  try {
    return window.localStorage.getItem(cle);
  } catch {
    return null;
  }
}

/** null : efface. Rend faux si l'appareil refuse. */
export function ecrireStockage(cle: string, valeur: string | null): boolean {
  let fait = true;
  try {
    if (valeur === null) window.localStorage.removeItem(cle);
    else window.localStorage.setItem(cle, valeur);
  } catch {
    fait = false;
  }
  window.dispatchEvent(new Event(SIGNAL));
  return fait;
}

const abonner = (f: () => void) => {
  window.addEventListener(SIGNAL, f);
  window.addEventListener("storage", f);
  return () => {
    window.removeEventListener(SIGNAL, f);
    window.removeEventListener("storage", f);
  };
};
const auServeur = () => null;

export function useStockage(cle: string): string | null {
  return useSyncExternalStore(abonner, useCallback(() => lireStockage(cle), [cle]), auServeur);
}
