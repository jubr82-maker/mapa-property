"use client";

// Coquille du nouvel admin (janv. 2027) : barre laterale, barre du telephone,
// « Rechercher ou agir » (Ctrl K, Cmd K sur Mac). Affichee seulement quand le
// cookie du nouvel admin est pose ; les gardes restent celles de l'admin.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { retenirRepliAction, retenirThemeAction } from "@/app/admin/apparence-actions";
import { estTheme, type ThemeA27 } from "@/lib/admin2027/themes";
import { BarreLaterale } from "./BarreLaterale";
import { BarreTelephone } from "./BarreTelephone";
import { ContexteA27, type EtatCoque } from "./contexte";
import { Recherche } from "./Recherche";
import { CLE_THEME, ecrireStockage, lireStockage } from "./stockage";
import { ToutPiloter } from "./ToutPiloter";

/**
 * Choix retenu par le serveur pour le prochain chargement. Un echec (reseau,
 * session finie) ne change rien a l'ecran : le choix vaut pour cette visite.
 */
const retenir = (envoi: Promise<unknown>) => void envoi.catch(() => undefined);

export function CoqueA27({ theme: themeServeur, repliee: replieeServeur, outils, children }: { theme: ThemeA27; repliee: boolean; outils?: ReactNode; children: ReactNode }) {
  const [theme, setTheme] = useState(themeServeur);
  const [repliee, setRepliee] = useState(replieeServeur);
  const [ouverte, setOuverte] = useState<"recherche" | "tout" | null>(null);

  // Cookie perdu mais choix toujours sur l'appareil : le choix revient.
  useEffect(() => {
    const garde = lireStockage(CLE_THEME);
    if (!estTheme(garde) || garde === themeServeur) return;
    retenir(retenirThemeAction(garde));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(garde);
  }, [themeServeur]);

  const choisirTheme = useCallback((t: ThemeA27) => {
    setTheme(t);
    // Sur l'appareil d'abord : la reponse du serveur ne doit pas ramener l'ancien theme.
    const garde = ecrireStockage(CLE_THEME, t);
    retenir(retenirThemeAction(t));
    return garde;
  }, []);
  const basculerRepli = useCallback(() => {
    retenir(retenirRepliAction(!repliee));
    setRepliee(!repliee);
  }, [repliee]);
  const ouvrirRecherche = useCallback(() => setOuverte("recherche"), []);
  const ouvrirTout = useCallback(() => setOuverte("tout"), []);
  const fermer = useCallback(() => setOuverte(null), []);

  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      setOuverte((o) => (o === "recherche" ? null : "recherche"));
    };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, []);

  const etat = useMemo<EtatCoque>(() => ({ theme, choisirTheme, repliee, basculerRepli, ouvrirRecherche, ouvrirTout }), [theme, choisirTheme, repliee, basculerRepli, ouvrirRecherche, ouvrirTout]);

  return (
    <ContexteA27.Provider value={etat}>
      <div data-admin-shell data-admin-2027 data-fond="blanc" data-a27-theme={theme} data-a27-repliee={repliee ? "" : undefined} className="a27-coque">
        <BarreLaterale />
        <main data-admin-main className="a27-principal">
          <div className="a27-scene">{children}</div>
        </main>
        <BarreTelephone />
        {ouverte === "recherche" ? <Recherche surFermeture={fermer} /> : null}
        {ouverte === "tout" ? <ToutPiloter surFermeture={fermer} /> : null}
        {outils}
      </div>
    </ContexteA27.Provider>
  );
}
