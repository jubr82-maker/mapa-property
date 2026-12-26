"use client";

// Navigation de l'admin sur telephone, sous 768 px (oct. 2026, menu en six
// espaces le 27 dec. 2026) :
//  - en-tete compact en haut : titre de la page et deconnexion ;
//  - barre fixe en bas, a portee du pouce : Accueil, Leads, Biens,
//    Activite, et Menu qui ouvre le tiroir ;
//  - tiroir a gauche : le meme menu que sur ordinateur (recherche, espaces,
//    personnalisation, bloc fixe Compte et securite), toutes les entrees
//    lisibles, zones de toucher de 44 px au moins. Cmd+K ou Ctrl+K ouvre le
//    tiroir sur la recherche. Tab reste dans le tiroir ouvert ; a la
//    fermeture, le curseur revient sur le bouton Menu. Echap ferme le
//    tiroir, sauf s'il sert deja a annuler un glisser au clavier. Une
//    personnalisation en cours est gardee si l'on ferme puis rouvre.
// Marges de securite de l'iPhone (encoche et barre d'accueil) respectees.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Menu, X } from "lucide-react";
import { MENU_POUCE, PAGE_PAR_ID, pageCourante } from "@/components/admin/admin-menu";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import { NavBadge } from "@/components/admin/NavBadge";
import { AdminMenu } from "@/components/admin/menu/AdminMenu";
import { useNomsMenu } from "@/components/admin/menu/noms";
import { pendingTotal } from "@/lib/admin/pending-format";

const POUCE = MENU_POUCE.map((p) => ({ ...p, page: PAGE_PAR_ID.get(p.id)! })).filter((p) => p.page);
const PASTILLES_POUCE = POUCE.map((p) => p.page.pastille).filter(Boolean) as string[];

// Seconde passe (oct. 2026) : un seul titre par page sur telephone. L'en-tete
// reprend le texte du h1 de la page (nom du bien, du lead...), masque dans
// la page par admin-mobile.css ; a defaut, le nom de la page dans le menu.
const PAGE_H1 = "main[data-admin-main] h1";
/** Elements que la touche Tab peut atteindre dans le tiroir. */
const FOCUSABLES = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
const PAGE_INTRO = "main[data-admin-main] h1 + p";

export function AdminMobileHeader() {
  const t = useTranslations("admin_nav");
  const pathname = usePathname();
  const { espaces } = useAdminNav();
  const { nomOrigine } = useNomsMenu();
  const courante = pageCourante(pathname);
  const nomCourant = courante ? (espaces.flatMap((e) => e.pages).find((p) => p.page.id === courante.id)?.nom ?? nomOrigine(courante.id)) : null;
  const [pageTitle, setPageTitle] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      const text = document.querySelector(PAGE_H1)?.textContent?.trim();
      setPageTitle(text || null);
    };
    read();
    const main = document.querySelector("main[data-admin-main]");
    if (!main) return;
    const observer = new MutationObserver(read);
    observer.observe(main, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname]);

  // Description de la page : une ligne, depliee ou repliee d'une touche.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const intro = (e.target as Element | null)?.closest?.(PAGE_INTRO);
      if (!intro) return;
      if (intro.hasAttribute("data-expanded")) intro.removeAttribute("data-expanded");
      else intro.setAttribute("data-expanded", "");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return (
    <header
      data-admin-mobile-header
      className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-gold bg-ink px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-bg md:hidden"
    >
      <p className="min-w-0 break-words font-display text-xl font-bold leading-tight" data-admin-mobile-title tabIndex={-1}>
        {pageTitle ?? nomCourant ?? t("header_title")}
      </p>
      <AdminLogoutButton />
    </header>
  );
}

export function AdminMobileNav() {
  const t = useTranslations("admin_nav");
  const tm = useTranslations("admin_menu");
  const pathname = usePathname();
  const { counts } = useAdminNav();
  const [open, setOpen] = useState(false);
  const [focusRecherche, setFocusRecherche] = useState(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLButtonElement | null>(null);
  const tiroirRef = useRef<HTMLDivElement | null>(null);
  // Fermeture par la personne (Echap, croix, fond) : le curseur revient sur
  // le bouton Menu, toujours present dans la barre du bas.
  const fermer = () => {
    setOpen(false);
    menuRef.current?.focus();
  };

  // Fermeture a chaque changement de page. Si le tiroir etait ouvert, le
  // curseur va sur le titre de la nouvelle page (en-tete du telephone), pas
  // sur le bouton Menu, qui ne vole pas le curseur a la page.
  const [lastPath, setLastPath] = useState(pathname);
  const [versTitre, setVersTitre] = useState(0);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    if (open) setVersTitre((n) => n + 1);
    setOpen(false);
  }
  useEffect(() => {
    if (versTitre === 0) return;
    document.querySelector<HTMLElement>("[data-admin-mobile-title]")?.focus({ preventScroll: true });
  }, [versTitre]);

  // Cmd+K ou Ctrl+K sur telephone (clavier relie) : ouvre le tiroir sur la recherche.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k" || e.altKey || e.shiftKey) return;
      if (window.matchMedia("(min-width: 768px)").matches || open) return;
      e.preventDefault();
      setFocusRecherche(true);
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    if (!focusRecherche) closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Echap deja traite plus bas (glisser au clavier annule par dnd-kit,
      // champ de nom, recherche videe) : le tiroir reste ouvert.
      // A la souris ou au doigt, dnd-kit annule sans marquer la touche : un
      // element encore marque « en cours de glisser » suffit a garder le tiroir.
      if (e.key === "Escape") {
        const glisse = tiroirRef.current?.querySelector("[data-glisse]");
        if (!e.defaultPrevented && !glisse) {
          setOpen(false);
          menuRef.current?.focus();
        }
        return;
      }
      // Tab reste dans le tiroir : du dernier element au premier, et inversement.
      if (e.key !== "Tab") return;
      const boite = tiroirRef.current;
      if (!boite) return;
      const elements = [...boite.querySelectorAll<HTMLElement>(FOCUSABLES)].filter((el) => !el.closest("[hidden]") && el.getClientRects().length > 0);
      if (!elements.length) return;
      const premier = elements[0];
      const dernier = elements[elements.length - 1];
      const actif = document.activeElement;
      if (e.shiftKey && (actif === premier || !boite.contains(actif))) {
        e.preventDefault();
        dernier.focus();
      } else if (!e.shiftKey && (actif === dernier || !boite.contains(actif))) {
        e.preventDefault();
        premier.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, focusRecherche]);

  const courante = pageCourante(pathname);
  const thumbActive = POUCE.some((p) => p.id === courante?.id);
  // Pastille du bouton Menu : points en attente des pages absentes de la barre.
  const menuCount = pendingTotal(Object.fromEntries(Object.entries(counts).filter(([k]) => !PASTILLES_POUCE.includes(k))));

  return (
    <>
      <nav
        aria-label={t("mobile_nav")}
        data-admin-bottom-nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/15 bg-bg pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="grid grid-cols-5">
          {POUCE.map(({ id, thumb, page }) => {
            const Icon = page.icon;
            const active = courante?.id === id;
            return (
              <li key={id}>
                <Link
                  href={page.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-center text-[14px] leading-tight ${
                    active ? "font-semibold text-ink" : "text-ink-mid"
                  }`}
                >
                  <span className="relative inline-flex">
                    <Icon className={`size-6 ${active ? "text-gold-deep" : ""}`} aria-hidden />
                    <NavBadge count={page.pastille ? counts[page.pastille] : undefined} className="absolute -right-3 -top-1.5" />
                  </span>
                  <span className="break-words text-center leading-tight">{t(thumb)}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              ref={menuRef}
              type="button"
              onClick={() => {
                setFocusRecherche(false);
                setOpen(true);
              }}
              aria-expanded={open}
              aria-controls="admin-mobile-menu"
              aria-label={tm("ouvrir_menu")}
              className={`flex min-h-16 w-full flex-col items-center justify-center gap-1 px-1 text-[14px] leading-tight ${
                !thumbActive ? "font-semibold text-ink" : "text-ink-mid"
              }`}
            >
              <span className="relative inline-flex">
                <Menu className="size-6" aria-hidden />
                <NavBadge count={menuCount} className="absolute -right-3 -top-1.5" />
              </span>
              <span aria-hidden>{t("thumb_menu")}</span>
            </button>
          </li>
        </ul>
      </nav>

      {open && (
        <div className="md:hidden">
          <div className="km-tiroir-fond" aria-hidden onClick={fermer} />
          <div ref={tiroirRef} id="admin-mobile-menu" role="dialog" aria-modal="true" aria-label={t("menu")} data-admin-menu className="km-tiroir">
            <div className="km-tiroir-tete">
              <p className="km-marque-grand">{t("menu")}</p>
              <button ref={closeRef} type="button" onClick={fermer} aria-label={tm("fermer_menu")} className="km-icone-bouton">
                <X className="km-icone" aria-hidden />
              </button>
            </div>
            <AdminMenu focusRecherche={focusRecherche} />
          </div>
        </div>
      )}
    </>
  );
}
