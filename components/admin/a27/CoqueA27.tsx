"use client";

// Coquille du nouvel admin (janv. 2027) : barre laterale, barre du telephone,
// « Rechercher ou agir » (Ctrl K, Cmd K sur Mac). Affichee seulement quand le
// cookie du nouvel admin est pose ; les gardes restent celles de l'admin.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { retenirRepliAction, retenirThemeAction } from "@/app/admin/apparence-actions";
import { choixRetenu, type Refus } from "@/lib/admin2027/choix-retenu";
import { estTheme, type ThemeA27 } from "@/lib/admin2027/themes";
import { BarreLaterale } from "./BarreLaterale";
import { BarreTelephone } from "./BarreTelephone";
import { ContexteA27, type EtatCoque } from "./contexte";
import { Recherche } from "./Recherche";
import { CLE_THEME, ecrireStockage, lireStockage } from "./stockage";
import { ToutPiloter } from "./ToutPiloter";

export function CoqueA27({ theme: themeServeur, repliee: replieeServeur, outils, children }: { theme: ThemeA27; repliee: boolean; outils?: ReactNode; children: ReactNode }) {
  const t = useTranslations("admin_2027");
  const [theme, setTheme] = useState(themeServeur);
  const [repliee, setRepliee] = useState(replieeServeur);
  const [refus, setRefus] = useState<Refus | null>(null);
  const [ouverte, setOuverte] = useState<"recherche" | "tout" | null>(null);

  // Refuse par le serveur : l'ancien choix revient, a l'ecran et sur l'appareil, et le message le dit.
  const [retenuTheme] =useState(() => choixRetenu(themeServeur, { appliquer: (x) => { setTheme(x); ecrireStockage(CLE_THEME, x); }, envoyer: retenirThemeAction, dire: setRefus }));
  const [retenuRepli] =useState(() => choixRetenu(replieeServeur, { appliquer: setRepliee, envoyer: retenirRepliAction, dire: setRefus }));

  // Cookie perdu mais choix toujours sur l'appareil : le choix revient si le serveur l'accepte. Julien n'a rien demande : aucun message.
  useEffect(() => {
    const garde = lireStockage(CLE_THEME);
    if (!estTheme(garde) || garde === themeServeur) return;
    let vivant = true;
    retenirThemeAction(garde).then((r) => (r.ok && vivant ? retenuTheme.accepter(garde) : undefined), () => undefined);
    return () => {
      vivant = false;
    };
  }, [themeServeur, retenuTheme]);

  const choisirTheme = useCallback((x: ThemeA27) => {
    void retenuTheme.choisir(x);
    return lireStockage(CLE_THEME) === x;
  }, [retenuTheme]);
  const basculerRepli = useCallback(() => void retenuRepli.choisir(!repliee), [retenuRepli, repliee]);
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
        <div className="a27-refus" role="status">
          {refus ? (
            <p>
              <span>{refus === "session" ? t("choix_session") : t("choix_refuse")}</span>
              <button type="button" className="a27-btn a27-btn-sapin" onClick={() => setRefus(null)}>{t("fermer")}</button>
            </p>
          ) : null}
        </div>
        {ouverte === "recherche" ? <Recherche surFermeture={fermer} /> : null}
        {ouverte === "tout" ? <ToutPiloter surFermeture={fermer} /> : null}
        {outils}
      </div>
    </ContexteA27.Provider>
  );
}
