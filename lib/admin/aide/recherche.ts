// Entrees ajoutees a « Rechercher partout » (28 dec. 2026) : rubriques, pages
// absentes du menu, mots du lexique. Calcule cote serveur (gabarit de
// l'admin), donc seulement pour un administrateur connecte.
import { MENU_TOUTES } from "@/components/admin/admin-menu";
import { adresseRubrique, LIENS_FIXES, RUBRIQUES, RUBRIQUE_PAR_ID } from "@/components/admin/admin-rubriques";
import type { EntreeRecherche } from "@/lib/admin/menu-disposition";
import { AIDE } from "./libelles";
import { LEXIQUE } from "./lexique";
import { pagesOuvrables } from "./pages";

export function entreesRecherche(responsable: boolean): EntreeRecherche[] {
  const duMenu = new Set(MENU_TOUTES.map((p) => p.href));
  return [
    ...RUBRIQUES.map((r) => ({ id: r.id, href: adresseRubrique(r.slug), noms: [r.nom], sorte: AIDE.sorteRubrique })),
    ...LIENS_FIXES.map((l) => ({ id: `aide:${l.href}`, href: l.href, noms: [l.nom], sorte: AIDE.sorteAide })),
    ...pagesOuvrables(responsable)
      .filter((p) => !duMenu.has(p.route) && !LIENS_FIXES.some((l) => l.href === p.route))
      .map((p) => ({ id: `page:${p.route}`, href: p.route, noms: [p.titre], sorte: RUBRIQUE_PAR_ID.get(p.rubrique)!.nom })),
    ...LEXIQUE.map((m) => ({ id: `mot:${m.cle}`, href: `/admin/lexique#${m.cle}`, noms: [m.mot], sorte: AIDE.sorteLexique })),
  ];
}
