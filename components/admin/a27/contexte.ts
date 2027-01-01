"use client";

// Etat partage du nouvel admin : theme, barre repliee, fenetres ouvertes.
// Hors du nouvel admin, useA27() rend null : les boutons propres au nouvel
// admin (Epingler, choix du theme) ne s'affichent pas dans l'ancien.
import { createContext, useContext } from "react";
import type { ThemeA27 } from "@/lib/admin2027/themes";

export type EtatCoque = {
  theme: ThemeA27;
  /** Applique tout de suite ; faux si l'appareil refuse de retenir le choix. */
  choisirTheme: (t: ThemeA27) => boolean;
  repliee: boolean;
  basculerRepli: () => void;
  ouvrirRecherche: () => void;
  ouvrirTout: () => void;
};

export const ContexteA27 = createContext<EtatCoque | null>(null);
export const useA27 = () => useContext(ContexteA27);
