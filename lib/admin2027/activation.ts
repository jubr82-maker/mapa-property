// Nouvel admin : actif ou non sur cet appareil (janv. 2027). Serveur seulement.
// Sans cookie, l'ancien admin s'affiche, inchange. Ce cookie ne donne aucun
// droit : toutes les gardes de l'admin restent les memes.
import { cookies } from "next/headers";
import { COOKIE_ACTIF, COOKIE_REPLI, COOKIE_THEME, lireTheme, type ThemeA27 } from "./themes";

export type EtatA27 = { actif: boolean; theme: ThemeA27; repliee: boolean };

export async function etatA27(): Promise<EtatA27> {
  const c = await cookies();
  return {
    actif: c.get(COOKIE_ACTIF)?.value === "1",
    theme: lireTheme(c.get(COOKIE_THEME)?.value),
    repliee: c.get(COOKIE_REPLI)?.value === "1",
  };
}
