"use client";

// Etat partage du menu de l'admin (etape 1C, dec. 2026) : ordre choisi par
// l'administrateur (barre laterale et menu du telephone) et pastilles « en
// attente ». Le serveur fournit l'ordre enregistre et les comptes au
// chargement ; a chaque changement de page, les comptes sont relus en une
// seule serie groupee (refreshPendingCountsAction). Le titre de l'onglet
// commence par le total entre parentheses, par exemple « (5) ».
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { AdminNavGroup } from "@/components/admin/admin-nav";
import { applyNavOrder, defaultNavOrder, orderOf, type NavOrder } from "@/lib/admin/nav-order";
import { pendingTotal, titleWithCount } from "@/lib/admin/pending-format";
import { refreshPendingCountsAction, saveFondAction, saveNavOrderAction } from "@/app/admin/nav-actions";
import type { Fond } from "@/lib/admin/fonds";

type NavState = {
  groups: AdminNavGroup[];
  counts: Record<string, number>;
  /** Nouvel ordre affiche ; `persist` : enregistre aussi en base (fin du glisser, fleche). */
  setGroups: (next: AdminNavGroup[], persist?: boolean) => void;
  /** Enregistre l'ordre affiche (fin d'un glisser-deposer). */
  persist: () => void;
  reset: () => void;
  arranging: boolean;
  setArranging: (v: boolean) => void;
  /** Relit les comptes tout de suite (etape 1D : avis relu, inscriptions vues). */
  refreshCounts: () => void;
  /** Chantier 2B : theme de couleurs choisi (admin_nav_prefs.fond, onglet « Mes couleurs »). */
  fond: Fond;
  /** Applique le theme tout de suite ; vrai si le choix est aussi enregistre pour le compte. */
  setFond: (f: Fond) => Promise<boolean>;
};

const Ctx = createContext<NavState | null>(null);

export function useAdminNav(): NavState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdminNav hors de AdminNavProvider");
  return v;
}

/** Retire du menu affiche les entrees masquees (chantier 2B : alertes internes hors responsables). */
function visibles(groups: AdminNavGroup[], hidden: readonly string[]): AdminNavGroup[] {
  if (!hidden.length) return groups;
  return groups.map((g) => ({ ...g, items: g.items.filter((i) => !hidden.includes(i.key)) }));
}

export function AdminNavProvider({
  initialOrder,
  initialCounts,
  hidden = [],
  initialFond = "gris",
  children,
}: {
  initialOrder: NavOrder | null;
  initialCounts: Record<string, number>;
  /** Cles du menu a ne pas montrer a cet administrateur. */
  hidden?: readonly string[];
  initialFond?: Fond;
  children: React.ReactNode;
}) {
  const [groups, setGroupsState] = useState<AdminNavGroup[]>(() => visibles(applyNavOrder(initialOrder), hidden));
  const [fond, setFondState] = useState<Fond>(initialFond);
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
  const [counts, setCounts] = useState<Record<string, number>>(initialCounts);
  const [arranging, setArranging] = useState(false);
  const latest = useRef<AdminNavGroup[]>(groups);

  const save = useCallback((g: AdminNavGroup[] | null) => {
    void saveNavOrderAction(g ? orderOf(g) : null).catch(() => undefined);
  }, []);
  const setGroups = useCallback(
    (next: AdminNavGroup[], persist = true) => {
      setGroupsState(next);
      latest.current = next;
      if (persist) save(next);
    },
    [save],
  );
  const persist = useCallback(() => save(latest.current), [save]);
  const reset = useCallback(() => {
    const def = visibles(applyNavOrder(defaultNavOrder()), hidden);
    setGroupsState(def);
    latest.current = def;
    save(null);
  }, [save, hidden]);

  // Relecture a la demande (etape 1D) : apres « Marquer comme relu » ou a
  // l'ouverture d'une liste dont les lignes affichees viennent d'etre vues.
  const refreshCounts = useCallback(() => {
    refreshPendingCountsAction()
      .then((r) => {
        if (r.ok) setCounts(r.counts);
      })
      .catch(() => undefined);
  }, []);

  // Comptes relus a chaque changement de page (le gabarit de l'admin ne se
  // recharge pas lors d'une navigation interne).
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let live = true;
    refreshPendingCountsAction()
      .then((r) => {
        if (live && r.ok) setCounts(r.counts);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [pathname]);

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
    () => ({ groups, counts, setGroups, persist, reset, arranging, setArranging, refreshCounts, fond, setFond }),
    [groups, counts, setGroups, persist, reset, arranging, refreshCounts, fond, setFond],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
