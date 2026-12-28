// Fenetres au clavier (28 dec. 2026) : menu burger, banniere des cookies,
// photos et videos en plein ecran. A l'ouverture, le focus entre dans la
// fenetre ; la touche Tab y reste ; a la fermeture, il revient a l'element
// qui l'avait avant.
import { useEffect, type RefObject } from "react";

const ATTEIGNABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, video[controls], iframe, [tabindex]:not([tabindex="-1"])';

/** Rang a prendre quand Tab sortirait de la fenetre, sinon null (le navigateur avance seul). */
export function rangSuivant(total: number, rang: number, arriere: boolean): number | null {
  if (total === 0) return null;
  if (arriere) return rang <= 0 ? total - 1 : null;
  return rang < 0 || rang === total - 1 ? 0 : null;
}

/**
 * @param fenetre  element de la fenetre (tabIndex -1 si elle recoit elle-meme le focus)
 * @param ouverte  fenetre affichee
 * @param premier  element qui recoit le focus a l'ouverture (la fenetre sinon)
 */
export function usePiegeFocus(fenetre: RefObject<HTMLElement | null>, ouverte: boolean, premier?: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!ouverte) return;
    const avant = document.activeElement as HTMLElement | null;
    (premier ?? fenetre).current?.focus({ preventScroll: true });
    const surTouche = (e: KeyboardEvent) => {
      const cadre = fenetre.current;
      if (e.key !== "Tab" || !cadre) return;
      const liste = [...cadre.querySelectorAll<HTMLElement>(ATTEIGNABLES)].filter((x) => x.getClientRects().length > 0);
      const cible = rangSuivant(liste.length, liste.indexOf(document.activeElement as HTMLElement), e.shiftKey);
      if (cible === null) return;
      e.preventDefault();
      liste[cible].focus();
    };
    document.addEventListener("keydown", surTouche);
    return () => {
      document.removeEventListener("keydown", surTouche);
      avant?.focus?.({ preventScroll: true });
    };
  }, [fenetre, ouverte, premier]);
}
