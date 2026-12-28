"use client";

// Etat partage du menu de l'admin (27 dec. 2026) : disposition du menu en
// six espaces (barre laterale et tiroir du telephone), pastilles « en
// attente », voyant de securite et theme de couleurs. Le serveur fournit la
// disposition enregistree, les comptes et l'etat de securite au chargement ;
// a chaque changement de page, comptes et voyant sont relus en une seule
// serie groupee (refreshPendingCountsAction). Le titre de l'onglet commence
// par le total des pastilles entre parentheses, par exemple « (5) ».
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { resoudre, versRubriques, type Disposition, type EntreeRecherche, type EspaceAffiche } from "@/lib/admin/menu-disposition";
import { pendingTotal, titleWithCount } from "@/lib/admin/pending-format";
import { refreshPendingCountsAction, saveFondAction } from "@/app/admin/nav-actions";
import type { EtatSecurite } from "@/lib/admin/menu-securite";
import type { Fond } from "@/lib/admin/fonds";

type NavState = {
  /** Disposition enregistree (null : menu d'origine). */
  disposition: Disposition | null;
  setDisposition: (d: Disposition | null) => void;
  /** Table admin_menu_preferences presente (SQL 69 lance). */
  disponible: boolean;
  /** Disposition non lue au chargement : rien ne s'enregistre (I204). */
  illisible: boolean;
  /** Pages a ne pas montrer a cet administrateur (reservees au responsable). */
  masquees: readonly string[];
  /** Menu a afficher. */
  espaces: EspaceAffiche[];
  /** Rubriques, pages hors du menu et lexique, pour « Rechercher partout ». */
  recherche: readonly EntreeRecherche[];
  counts: Record<string, number>;
  securite: EtatSecurite;
  personnalisation: boolean;
  setPersonnalisation: (v: boolean) => void;
  /**
   * Disposition en cours de personnalisation, pas encore enregistree (null :
   * pas de personnalisation en cours). Gardee ici, et non dans le menu, pour
   * survivre a la fermeture du tiroir du telephone jusqu'a Terminer ou
   * Retablir ; partagee par la barre laterale et le tiroir.
   */
  brouillon: Disposition | null;
  setBrouillon: React.Dispatch<React.SetStateAction<Disposition | null>>;
  /** Nom affiche sur le bouton du compte (nom du profil, sinon adresse e-mail). */
  compte: string;
  /** Relit les comptes tout de suite (etape 1D : avis relu, inscriptions vues). */
  refreshCounts: () => void;
  /** Chantier 2B : theme de couleurs choisi (admin_nav_prefs.fond, onglet « Mes couleurs »). */
  fond: Fond;
  /** Applique le theme tout de suite ; vrai si le choix est aussi enregistre pour le compte. */
  setFond: (f: Fond) => Promise<boolean>;
};

const Ctx = createContext<NavState | null>(null);
const SANS_RECHERCHE: readonly EntreeRecherche[] = [];

export function useAdminNav(): NavState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdminNav hors de AdminNavProvider");
  return v;
}

export function AdminNavProvider({
  initialDisposition,
  disponible,
  illisible = false,
  initialCounts,
  initialSecurite,
  compte = "",
  masquees = [],
  recherche = SANS_RECHERCHE,
  initialFond = "gris",
  children,
}: {
  initialDisposition: Disposition | null;
  disponible: boolean;
  illisible?: boolean;
  initialCounts: Record<string, number>;
  initialSecurite: EtatSecurite;
  compte?: string;
  masquees?: readonly string[];
  recherche?: readonly EntreeRecherche[];
  initialFond?: Fond;
  children: React.ReactNode;
}) {
  const [disposition, setDisposition] = useState<Disposition | null>(initialDisposition);
  const [personnalisation, setPersonnalisation] = useState(false);
  const [brouillon, setBrouillon] = useState<Disposition | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>(initialCounts);
  const [securite, setSecurite] = useState<EtatSecurite>(initialSecurite);
  const [fond, setFondState] = useState<Fond>(initialFond);
  // Dix rubriques (28 dec. 2026) : une disposition de l'ancien menu est reprise.
  const espaces = useMemo(() => resoudre(versRubriques(disposition), masquees), [disposition, masquees]);

  // Theme applique tout de suite au cadre de l'admin (attribut data-fond,
  // lu par admin-theme.css), puis enregistre ; en cas d'echec (base sans le
  // SQL 51 pour « creme », par exemple), le choix reste pour cette visite.
  const setFond = useCallback(async (f: Fond) => {
    setFondState(f);
    document.querySelector<HTMLElement>("[data-admin-shell]")?.setAttribute("data-fond", f);
    try {
      return (await saveFondAction(f)).ok;
    } catch {
      return false;
    }
  }, []);

  const relire = useCallback((vivant: () => boolean = () => true) => {
    refreshPendingCountsAction()
      .then((r) => {
        if (!vivant() || !r.ok) return;
        setCounts(r.counts);
        setSecurite(r.securite);
      })
      .catch(() => undefined);
  }, []);
  // Relecture a la demande (etape 1D) : apres « Marquer comme relu » ou a
  // l'ouverture d'une liste dont les lignes affichees viennent d'etre vues.
  const refreshCounts = useCallback(() => relire(), [relire]);

  // Comptes et voyant relus a chaque changement de page (le gabarit de
  // l'admin ne se recharge pas lors d'une navigation interne).
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let live = true;
    relire(() => live);
    return () => {
      live = false;
    };
  }, [pathname, relire]);

  // Titre de l'onglet : « (5) MAPA · Administration ». Next.js remplace le
  // titre a chaque page : il est recompose a chaque changement.
  const total = pendingTotal(counts);
  useEffect(() => {
    const apply = () => {
      const want = titleWithCount(document.title, total);
      if (document.title !== want) document.title = want;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [total, pathname]);

  const value = useMemo<NavState>(
    () => ({ disposition, setDisposition, disponible, illisible, masquees, espaces, recherche, counts, securite, personnalisation, setPersonnalisation, brouillon, setBrouillon, compte, refreshCounts, fond, setFond }),
    [disposition, disponible, illisible, masquees, espaces, recherche, counts, securite, personnalisation, brouillon, compte, refreshCounts, fond, setFond],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
