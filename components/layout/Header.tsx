"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Logo } from "@/components/brand/Logo";
import { HeaderBurger } from "@/components/layout/HeaderBurger";
import { LanguageSwitcher } from "@/components/layout/LanguageSwitcher";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { SERVICES_ITEMS, RENT_ITEMS, AGENCY_ITEMS } from "@/lib/navigation";

const leftDropdowns = [
  {
    label: "buy",
    items: [
      { href: "/biens", key: "all_properties" },
      { href: "/mandats/recherche", key: "search_mandate" },
      { href: "/recherches", key: "our_searches" },
      // NAV1 : "Off-Market" retiré (doublon — désormais onglet principal).
    ],
  },
  {
    label: "sell",
    items: [
      { href: "/services/vendre", key: "all_mandates" },
      { href: "/mandats/exclusif", key: "mandate_exclusive" },
      { href: "/mandats/semi-exclusif", key: "mandate_semi" },
      { href: "/mandats/simple", key: "mandate_simple" },
      { href: "/mandats/autonome", key: "mandate_autonomous" },
      { href: "/services/estimer", key: "estimate" },
    ],
  },
  {
    // Sprint menu restructure : LOUER devient dropdown (etait link simple).
    label: "rent",
    items: RENT_ITEMS,
  },
] as const;

const rightDropdowns = [
  {
    label: "services",
    // Nov. 2026 : le titre de la rubrique mene a la page Services.
    href: "/services",
    // Sprint menu restructure : SERVICES reduit a 3 items.
    items: SERVICES_ITEMS,
  },
  {
    // Sprint menu restructure : NOUVEAU L'AGENCE — remplace JOURNAL top-level.
    label: "agency",
    items: AGENCY_ITEMS,
  },
] as const;

export function Header() {
  const t = useTranslations("nav");
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      data-entete-site=""
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
        scrolled
          ? // 27 dec. 2026 : fond plein. Avant, bg-bg/85 et bg-bg/95 : le titre
            // de la page se lisait a travers l'en-tete pendant le defilement.
            "border-b border-line bg-bg"
          : "border-b border-transparent bg-bg"
      }`}
    >
      {/* Lancement (10 dec. 2026, decision de Julien) : menu complet a
          partir de 1366 px (variante « menu: », app/globals.css), burger en
          dessous. Deux paliers, logo exactement centre dans les 3 langues :
          - 1366 a 1599 px : libelles 15 px, interlettrage 0,02em, 6 px de
            chaque cote, logo 64 px de haut (305 px de large), marges 16 ;
          - a partir de 1600 px (« grandmenu: ») : libelles 17 px,
            interlettrage 0,02em, 8 px de chaque cote, logo 76 px (362).
          Calcul en allemand, langue la plus longue, avec les metriques
          d'Archivo (fichiers de police du projet, graisse 500 = moyenne
          des instances 400 et 600) : voir docs/lancement-20261210/calcul-menu.md (script scripts/mesure-menu.cjs).
          Palier 1 : droite OFF-MARKET 113 + LEISTUNGEN 126 + DIE AGENTUR
          132 = 371, + 8 + bloc langue et jour/nuit 101 = 479 ; les deux
          colonnes 1fr valent donc 479 ; 2 x 479 + logo 305 + 16 + 2 x 12
          + 2 x 16 = 1 336 px, sous 1 366 - 17 (barre de defilement
          Windows) = 1 349. Palier 2 : 2 x 540 + 362 + 32 + 32 + 48 =
          1 554 px, sous 1 600 - 17. 1 280 px impossible sans reduire le
          logo a 48 px ou les libelles a 14 px (detail au bilan). */}
      {/* BUG T8 : header élargi 1400 -> 1600px (logo inchangé 56/96px,
          la nav respire et s'éloigne du centre). */}
      {/* POL2-4 : onglets + gaps doublés (POL3-4 : taille onglets
          ramenée 20px → 17px, text-[17px])
          (lg:gap-4→lg:gap-8, nav gap-1→gap-2). Bloc FR/jour-nuit
          extrême droite (ml-auto, POL3 préservé). Burger mobile
          inchangé. (C) « cluster aligné à la largeur visuelle MAPA »
          structurellement impossible pour une nav 6 onglets ×1.5 —
          documenté docs/qa/POL2-4_ALIGNEMENT_NOTE.md. */}
      <div className="mx-auto grid h-20 max-w-[1680px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-4 sm:gap-4 sm:px-6 lg:h-28 lg:gap-8 lg:px-10 menu:gap-3 menu:px-4 grandmenu:gap-4 grandmenu:px-6">
        {/* Slot GAUCHE — burger (mobile, à gauche) / nav desktop
            resserrée vers le centre (POL3 : justify-end ≥lg). */}
        <div className="flex items-center justify-start gap-1 menu:justify-end">
          <div className="menu:hidden">
            <HeaderBurger />
          </div>
          {/* Nav desktop only — POL3-P5 : lg:mt-3 baseline texte 12px
              plus basse (alignement optique vs logo, desktop). */}
          <nav data-menu-complet="" className="hidden items-center gap-0 menu:mt-3 menu:flex grandmenu:gap-1">
            {/* NAV1 : onglet MANDATS retiré (tout est dans VENDRE).
                Ordre avant logo : ACHETER, VENDRE, LOUER. */}
            {leftDropdowns.map((d) => (
              <DropdownItem key={d.label} label={t(d.label)} items={d.items} t={t} />
            ))}
          </nav>
        </div>

        {/* Slot CENTRE — logo centré sur TOUS supports (BUG 10).
            POL3-P5 : lg:px-12 → +96px de respiration autour du logo
            (push mécanique des navs latérales loin du centre). */}
        <div data-logo-centre="" className="flex justify-center menu:px-2 grandmenu:px-4">
          {/* POL2 : logo -20% (96->76 desktop, 56->44 mobile) +
              descendu de 8px (pt-2). */}
          <Link
            href="/"
            aria-label={`MAPA Property, ${t("home")}`}
            className="inline-flex shrink-0 pt-2 transition-opacity hover:opacity-80"
          >
            <span className="lg:hidden">
              {/* Perf mobile (oct. 2026) : plus de preload. Les deux logos
                  (mobile et ordinateur) etaient precharges sur chaque page,
                  en concurrence avec l'image principale (LCP). */}
              {/* Derniers defauts (11 dec. 2026) : logo de 36 px sous 360 px
                  et colonnes laterales egales (minmax(0,1fr)). Avant, a
                  320 px, la colonne du burger (40 px) etait plus large que
                  sa part : le logo etait pousse de 8 px a droite (17 px en
                  mode jour, logo plus large). */}
              <Logo height={44} fond="auto" loading="eager" className="max-[359px]:h-9 max-[359px]:w-auto" />
            </span>
            <span className="hidden lg:inline-block">
              <Logo height={76} fond="auto" loading="eager" className="menu:h-16 menu:w-auto grandmenu:h-[76px]" />
            </span>
          </Link>
        </div>

        {/* Slot DROITE — nav desktop resserrée vers le centre, FR +
            jour/nuit isolés à l'extrême droite (POL3) ; vide sur mobile */}
        <div className="flex items-center justify-end gap-1 menu:justify-start">
          <div className="hidden items-center gap-2 menu:flex menu:w-full">
            {/* POL3-P5 : <nav> introduite à droite pour porter lg:mt-3
                (baseline 12px plus basse) sans descendre les toggles
                FR/dark — qui restent à leur hauteur originale via la
                div ml-auto sœur. */}
            <nav className="flex items-center gap-0 menu:mt-3 grandmenu:gap-1">
              {/* NAV1 : ordre après logo — OFF-MARKET, SERVICES, JOURNAL.
                  Sprint C1 : whitespace-nowrap pour eviter le wrap
                  'OFF-' / 'MARKET' sur 2 lignes en viewports moyens
                  (1024-1280px) avec uppercase + tracking 0.05em. */}
              <Link
                href="/off-market"
                className="whitespace-nowrap px-1.5 py-2 font-sans text-[15px] font-medium uppercase tracking-[0.02em] text-ink transition-colors hover:text-gold grandmenu:px-2 grandmenu:text-[17px]"
              >
                {t("off_market")}
              </Link>
              {rightDropdowns.map((d) => (
                <DropdownItem key={d.label} label={t(d.label)} href={"href" in d ? d.href : undefined} items={d.items} t={t} />
              ))}
            </nav>
            {/* POL3 : poussé à l'extrême droite (ml-auto). */}
            <div className="ml-auto flex items-center gap-1 border-l border-line pl-2">
              <LanguageSwitcher variant="light" />
              <ThemeToggle />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

function DropdownItem({
  label,
  href,
  items,
  t,
}: {
  label: string;
  /** Titre de rubrique cliquable (page de la rubrique), sinon simple bouton. */
  href?: string;
  items: readonly { href: string; key: string }[];
  t: ReturnType<typeof useTranslations>;
}) {
  // Titre fantome (27 dec. 2026) : la liste ne s'ouvrait et ne se fermait
  // qu'au survol. Apres un clic, l'en-tete reste en place pendant que la page
  // change : la souris est toujours sur « Honoraires », la liste restait donc
  // ouverte par-dessus le titre de la nouvelle page. Un clic la ferme
  // maintenant, jusqu'a ce que la souris quitte l'onglet.
  // Clavier et ecran tactile (28 dec. 2026) : le bouton ouvre et ferme la
  // liste (clic, Entree, Espace) ; Echap ferme et rend le focus au bouton ; la
  // liste se ferme quand le focus quitte la rubrique.
  const [etat, setEtat] = useState<"repos" | "ouvert" | "ferme">("repos");
  const idListe = useId();
  const bouton = useRef<HTMLButtonElement>(null);
  const ouvert = etat === "ouvert";
  const basculer = () => setEtat(ouvert ? "ferme" : "ouvert");
  const commande = { ref: bouton, type: "button" as const, "aria-expanded": ouvert, "aria-controls": idListe, onClick: basculer };
  const texteCls =
    "inline-flex whitespace-nowrap items-center py-2 font-sans text-[15px] font-medium uppercase tracking-[0.02em] text-ink transition-colors group-hover:text-gold grandmenu:text-[17px]";
  const triggerCls = `${texteCls} gap-1 px-1.5 grandmenu:px-2`;
  const chevron = (
    <svg
      aria-hidden
      viewBox="0 0 12 12"
      className={`size-2.5 transition-transform group-hover:rotate-180 ${ouvert ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <path d="m3 4 3 3 3-3" />
    </svg>
  );
  return (
    <div
      className="group relative"
      onMouseLeave={() => setEtat("repos")}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setEtat("repos");
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !ouvert) return;
        setEtat("ferme");
        bouton.current?.focus();
      }}
    >
      {href ? (
        // Services : le titre reste un lien, la fleche est un bouton a part
        // (meme largeur qu'avant : 4 px entre les deux, 6 ou 8 px au bord).
        <span className="inline-flex items-center">
          <Link href={href} className={`${texteCls} pl-1.5 pr-1 grandmenu:pl-2`} onClick={() => setEtat("ferme")}>
            {label}
          </Link>
          <button {...commande} aria-label={t("submenu", { rubrique: label })} className={`${texteCls} self-stretch pr-1.5 grandmenu:pr-2`}>
            {chevron}
          </button>
        </span>
      ) : (
        <button {...commande} className={triggerCls}>
          {label}
          {chevron}
        </button>
      )}
      <div
        id={idListe}
        data-liste-menu={ouvert ? "ouverte" : etat === "ferme" ? "fermee" : "au-survol"}
        className={`absolute left-1/2 top-full -translate-x-1/2 pt-2 ${
          ouvert
            ? "visible opacity-100"
            : etat === "ferme"
              ? "invisible opacity-0"
              : "invisible opacity-0 transition-all duration-200 group-hover:visible group-hover:opacity-100"
        }`}
      >
        <div className="min-w-[240px] overflow-hidden rounded-md border border-line bg-bg shadow-lg shadow-ink/10">
          <ul className="py-2">
            {items.map((it) => (
              <li key={it.href}>
                <Link
                  href={it.href}
                  onClick={() => setEtat("ferme")}
                  className="block px-4 py-2 font-sans text-sm text-ink-mid transition-colors hover:bg-bg-soft hover:text-gold-text"
                >
                  {t(it.key)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
