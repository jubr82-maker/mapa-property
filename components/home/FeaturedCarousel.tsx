"use client";

/**
 * SPRINT3 T4 — Featured dispatcher device-aware.
 *
 *  - desktop-A (>=1280px pointer fine) / pre-mount : FeaturedDesktop
 *    = comportement SPRINT1 (grid overflow-x scroll-snap + stagger
 *    IntersectionObserver gauche→droite + parallax X + bidirectionnel).
 *    INCHANGÉ.
 *  - mobile-B / tablet-A-light : FeaturedMobileEmbla = Embla pleine
 *    largeur 1 card + peek 8% du suivant, swipe natif, autoplay 4000ms,
 *    points et bouton pour arreter le defilement.
 *
 * FeaturedCard + ViewAllCTA partages entre les deux rendus.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PauseDefilement, optionsLecture } from "@/components/home/PauseDefilement";
import { Valeur } from "@/components/ui/Valeur";
import { useTranslations, useLocale } from "next-intl";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import useEmblaCarousel from "embla-carousel-react";
import Autoplay from "embla-carousel-autoplay";
import type { HomeFeatured } from "@/lib/data";
import { resolveBadgeStyles } from "@/lib/badge-style";
import { StatusBanner } from "@/components/property/StatusBanner";
import { SignatureLine } from "@/components/ui/SignatureLine";
import { OffmarketPlaceholder } from "@/components/property/OffmarketPlaceholder";
import { useDeviceMode } from "@/hooks/useDeviceMode";
import { formatPrice, priceOnDemandLabel } from "@/lib/format/numbers";
import { TexteEntier } from "@/components/ui/NomPropre";

interface Props {
  items: HomeFeatured[];
}

export function FeaturedCarousel({ items }: Props) {
  const { mode, mounted } = useDeviceMode();
  if (items.length === 0) return null;
  // Pre-mount → desktop (SSR-safe, overflow-x natif marche aussi mobile).
  // Apres mount, mobile/tablet → Embla autoplay.
  if (mounted && mode !== "desktop-A") {
    return <FeaturedMobileEmbla items={items} />;
  }
  return <FeaturedDesktop items={items} />;
}

/* ──────────────────────── DESKTOP (Sprint PIN-FIXED) ────────────────── */

type PinState = "before" | "during" | "after";

function FeaturedDesktop({ items }: Props) {
  const t = useTranslations("featured");
  const outerRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  // Sprint PIN-FIXED — pin scroll-hijack robuste via position:fixed
  // piloté JS. Validé sur /fr/test-scroll (mesures Chrome devtools +
  // captures confirmant pin visuel à scrollY 800/1000/1500/2000/3000/
  // 5000/7500 + transition vers state AFTER à 8500). Pattern :
  //
  //  - Outer wrapper : height = DIVISOR * 100vh, position: relative.
  //  - Section : 3 états pilotés en JS (rAF, scrollY + outer rect) :
  //      * BEFORE : in-flow au top de l'outer (aucun override).
  //      * DURING : position:fixed; top:0; left:0; right:0; height:100vh.
  //      * AFTER  : position:absolute; bottom:0 (collée au fond outer).
  //  - Pendant DURING : translateX track = -progress * maxX avec
  //      progress = (-outerTop) / (outerHeight - vh) clampé [0..1].
  //
  // Robuste : insensible aux parents transformés / overflow (sticky CSS
  // échouait à cause d'ancêtres avec transform — diagnostic prod).
  //
  // Reduced-motion : pas de pin, fallback flux normal + scroll horizontal
  // manuel (overflow-x:auto par défaut CSS sur trackRef).
  // SSR-safe : tous les styles pin appliqués post-mount uniquement.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!outerRef.current || !sectionRef.current || !trackRef.current) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches;
    if (reduced) return;

    const outer = outerRef.current;
    const section = sectionRef.current;
    const track = trackRef.current;

    const DIVISOR = 9;

    let raf = 0;
    let resizeRaf = 0;
    let lastY = -1;
    let lastState: PinState | null = null;
    let epingle = false;

    const applyState = (state: PinState) => {
      if (state === lastState) return;
      lastState = state;
      // Reset positioning props avant nouvelle pose.
      section.style.position = "";
      section.style.top = "";
      section.style.bottom = "";
      section.style.left = "";
      section.style.right = "";

      if (state === "before") {
        // In-flow au top de l'outer. Aucun override.
      } else if (state === "during") {
        section.style.position = "fixed";
        section.style.top = "0";
        section.style.left = "0";
        section.style.right = "0";
      } else {
        // after
        section.style.position = "absolute";
        section.style.bottom = "0";
        section.style.left = "0";
        section.style.right = "0";
      }
    };

    // Une image calculee par defilement ou changement de taille, jamais en
    // continu quand la page ne bouge pas.
    const demander = () => {
      if (!raf) raf = window.requestAnimationFrame(tick);
    };

    const tick = () => {
      raf = 0;
      const y = window.scrollY;
      if (y === lastY) return;
      lastY = y;

      const outerRect = outer.getBoundingClientRect();
      const vh = window.innerHeight;
      const outerHeight = outer.offsetHeight;

      // Détermine l'état du pin.
      let state: PinState;
      if (outerRect.top > 0) {
        state = "before";
      } else if (outerRect.bottom > vh) {
        state = "during";
      } else {
        state = "after";
      }
      applyState(state);

      // Progression et translateX.
      const courseLength = outerHeight - vh;
      const scrolledIntoOuter = -outerRect.top;
      const progress =
        courseLength > 0
          ? Math.max(0, Math.min(1, scrolledIntoOuter / courseLength))
          : 0;
      const maxX = Math.max(0, track.scrollWidth - window.innerWidth);
      track.style.transform = `translate3d(${-progress * maxX}px, 0, 0)`;
    };

    const epingler = () => {
      epingle = true;
      outer.style.position = "relative";
      outer.style.height = `${DIVISOR * 100}vh`;
      section.style.height = "100vh";
      section.style.width = "100%";
      track.style.overflowX = "visible";
      track.style.width = "max-content";
      track.style.willChange = "transform";
      lastY = -1;
      lastState = null;
      window.addEventListener("scroll", demander, { passive: true });
      demander();
    };

    const desepingler = () => {
      epingle = false;
      window.removeEventListener("scroll", demander);
      window.cancelAnimationFrame(raf);
      raf = 0;
      outer.style.position = "";
      outer.style.height = "";
      section.style.position = "";
      section.style.top = "";
      section.style.bottom = "";
      section.style.left = "";
      section.style.right = "";
      section.style.height = "";
      section.style.width = "";
      track.style.overflowX = "";
      track.style.width = "";
      track.style.transform = "";
      track.style.willChange = "";
    };

    // Finitions (dec. 2026) : epinglee, la section mesure exactement la
    // hauteur de l'ecran et coupe ce qui depasse. Sur un ecran bas
    // (1366 x 768, 1280 x 720), le bas des cartes (prix, surface) serait
    // coupe : sans la place, pas d'epinglage, defilement horizontal natif
    // de la bande (comme avec « animations reduites »).
    // Lancement (dec. 2026) : la hauteur est recalculee aussi quand la
    // fenetre change de taille ou que le telephone tourne (ResizeObserver
    // sur le titre et la bande, plus resize et rotation), une seule fois
    // par image affichee. Hauteur utile = du haut du titre au bas de la
    // bande, plus les marges interieures de la section (independante de
    // la hauteur imposee a la section, donc pas d'aller-retour).
    const hauteurContenu = () => {
      const enfants = Array.from(section.children) as HTMLElement[];
      if (enfants.length === 0) return 0;
      const cs = getComputedStyle(section);
      const haut = enfants[0].getBoundingClientRect().top;
      const bas = enfants[enfants.length - 1].getBoundingClientRect().bottom;
      return bas - haut + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    };

    // Bascule sans saut visible : si la page est deja descendue dans la
    // zone, la position est corrigee de l'ecart de hauteur.
    const basculer = (versEpingle: boolean) => {
      const haut = outer.getBoundingClientRect().top;
      const avant = outer.offsetHeight;
      if (versEpingle) epingler();
      else desepingler();
      const apres = outer.offsetHeight;
      if (haut + avant <= 0) window.scrollBy({ top: apres - avant, behavior: "instant" });
      else if (haut < 0) window.scrollTo({ top: window.scrollY + haut, behavior: "instant" });
    };

    const evaluer = () => {
      const tient = hauteurContenu() <= window.innerHeight;
      if (tient && !epingle) basculer(true);
      else if (!tient && epingle) basculer(false);
      else if (epingle) {
        lastY = -1; // force le recalcul
        demander();
      }
    };

    const onResize = () => {
      if (resizeRaf) return;
      resizeRaf = window.requestAnimationFrame(() => {
        resizeRaf = 0;
        evaluer();
      });
    };

    if (hauteurContenu() <= window.innerHeight) epingler();

    const observateur = new ResizeObserver(onResize);
    for (const enfant of Array.from(section.children)) observateur.observe(enfant);
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("orientationchange", onResize, { passive: true });

    return () => {
      observateur.disconnect();
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      desepingler();
    };
  }, []);

  return (
    <div ref={outerRef}>
      <section
        ref={sectionRef}
        className="flex min-h-screen flex-col justify-center overflow-hidden bg-bg py-5 md:py-12"
      >
        <div className="page-cadre">
          <FeaturedHeader t={t} />
        </div>
        {/* Lancement (dec. 2026) : seule la bande qui defile en largeur
            pendant le defilement de la page (cartes hors ecran a droite,
            voulu) porte data-defilement="voulu" ; le titre et le texte de
            la section restent controles. Le marqueur n'excuse que la
            largeur : un texte coupe en hauteur reste signale. */}
        <div data-defilement="voulu" className="mt-6 overflow-x-clip md:mt-8">
        <div
          ref={trackRef}
          className="flex gap-5 overflow-x-auto pb-4 md:gap-6 lg:px-[8vw]"
          style={{
            WebkitOverflowScrolling: "touch",
            scrollbarWidth: "none",
          }}
        >
          <div className="flex gap-5 md:gap-6">
            {items.map((item) => (
              <article
                key={`${item.kind}-${item.id}`}
                className="w-[78vw] shrink-0 sm:w-[48vw] lg:w-[400px]"
              >
                <FeaturedCard item={item} />
              </article>
            ))}
          </div>
          <ViewAllCTA label={t("see_all")} />
          {/* Sprint PIN-FIXED : marge de fin 22vw → CTA pleinement
              révélé à progress=1 (validé maquette + /test-scroll). */}
          <div aria-hidden className="w-[22vw] shrink-0" />
        </div>
        </div>
      </section>
    </div>
  );
}

/* ──────────────────────── MOBILE (Embla autoplay) ──────────────────── */

function FeaturedMobileEmbla({ items }: Props) {
  const t = useTranslations("featured");
  const [pause, setPause] = useState(false);
  const [emblaRef, emblaApi] = useEmblaCarousel(
    { loop: true, align: "center", containScroll: false },
    // Autoplay 4s — stopOnInteraction false : le swipe interrompt
    // momentanement, l'autoplay reprend au tick suivant (~equivalent
    // "pause au touch, reprend"). Bouton pour l'arreter sous le carrousel.
    [Autoplay({ ...optionsLecture(4000, pause), stopOnMouseEnter: false })],
  );
  // Position et nombre de points lus dans Embla, a chaque changement.
  const abonner = useCallback(
    (prevenir: () => void) => {
      if (!emblaApi) return () => {};
      emblaApi.on("select", prevenir);
      emblaApi.on("reInit", prevenir);
      return () => {
        emblaApi.off("select", prevenir);
        emblaApi.off("reInit", prevenir);
      };
    },
    [emblaApi],
  );
  const selectedIndex = useSyncExternalStore(abonner, () => emblaApi?.selectedScrollSnap() ?? 0, () => 0);
  const nbPoints = useSyncExternalStore(abonner, () => emblaApi?.scrollSnapList().length ?? 0, () => 0);

  return (
    <section className="page-marges py-5">
      <div className="page-large">
        <FeaturedHeader t={t} />
      </div>

      {/* Embla : 1 card visible (92%) + peek 8% suivant via basis-[92%].
          Finitions (dec. 2026) : les cartes hors cadre defilent dedans
          (data-defilement="voulu", outil de controle). */}
      <div ref={emblaRef} data-defilement="voulu" className="mt-6 overflow-hidden">
        <div className="flex">
          {items.map((item) => (
            <div
              key={`${item.kind}-${item.id}`}
              className="min-w-0 shrink-0 grow-0 basis-[92%] pl-3 first:pl-0"
            >
              <FeaturedCard item={item} />
            </div>
          ))}
        </div>
      </div>

      {/* Points : zone a toucher de 24 px, point visible sur le fond. */}
      {nbPoints > 1 && (
        <div className="mt-2 flex flex-wrap items-center justify-center">
          {Array.from({ length: nbPoints }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={t("go_to", { n: i + 1 })}
              aria-current={i === selectedIndex ? "true" : undefined}
              onClick={() => emblaApi?.scrollTo(i)}
              className="inline-flex size-6 items-center justify-center"
            >
              <span aria-hidden className={`size-2 rounded-full border transition-colors ${i === selectedIndex ? "border-gold-text bg-gold-text" : "border-line-strong"}`} />
            </button>
          ))}
          <PauseDefilement pause={pause} onChange={setPause} libelle={t(pause ? "resume" : "pause")} />
        </div>
      )}

      <div className="mt-5 flex justify-center">
        <ViewAllCTA label={t("see_all")} inline />
      </div>
    </section>
  );
}

/* ──────────────────────── Partagés ──────────────────── */

function FeaturedHeader({ t }: { t: ReturnType<typeof useTranslations> }) {
  return (
    <div className="mb-2 md:mb-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-ink-soft md:text-xs">
        {t("eyebrow")}
      </p>
      <h2 className="mt-2 t-h2">{t("title")}</h2>
      <SignatureLine />
      <p className="mt-3 max-w-xl text-sm text-ink-mid md:text-base">
        {t("subtitle")}
      </p>
    </div>
  );
}

function ViewAllCTA({ label, inline = false }: { label: string; inline?: boolean }) {
  const wrapperCls = inline
    ? ""
    : "flex w-[78vw] shrink-0 items-center justify-center sm:w-[48vw] lg:w-[400px]";
  return (
    <div style={inline ? undefined : { scrollSnapAlign: "start" }} className={wrapperCls}>
      <Link
        href="/biens"
        className="inline-flex items-center gap-3 rounded-full bg-gold px-8 py-5 font-mono text-xs font-bold uppercase tracking-[0.25em] text-bg-contrast"
      >
        {label}
        <span aria-hidden>→</span>
      </Link>
    </div>
  );
}

function FeaturedCard({ item }: { item: HomeFeatured }) {
  const tOff = useTranslations("offmarket");
  const tBanner = useTranslations("status_banner");
  const locale = useLocale();
  const isOffmarket = item.kind === "offmarket";
  // Bandeau (SQL 35) : biens Apimo seulement ; Vendu et Loue remplacent le prix.
  const banner = isOffmarket ? null : item.banner ?? null;
  const closedLabel = banner?.kind === "sold" ? tBanner("sold_price") : banner?.kind === "rented" ? tBanner("rented_price") : null;
  const href = isOffmarket
    ? `/off-market/${item.id}`
    : item.paths?.[locale] ?? (item.slug ? `/biens/${item.slug}` : "/biens");

  return (
    <Link
      href={href}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg transition-all hover:border-gold hover:shadow-lg"
    >
      <div className="relative h-52 overflow-hidden bg-bg-deep sm:h-auto sm:aspect-[4/3]">
        {isOffmarket ? (
          <OffmarketPlaceholder
            compact
            title={tOff("cover_title")}
            subtitle={tOff("cover_subtitle")}
            invertOnDark
          />
        ) : item.cover_url ? (
          <Image
            src={item.cover_url}
            alt={item.alts?.[locale] || item.title || ""}
            fill
            sizes="(min-width: 1024px) 400px, (min-width: 640px) 48vw, 92vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at center, color-mix(in srgb, var(--bg-contrast) 97%, white) 0%, var(--bg-contrast) 100%)",
            }}
          />
        )}
        {isOffmarket && (
          <span
            className="absolute right-3 top-3 rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.15em] backdrop-blur"
            style={{
              backgroundColor: "color-mix(in srgb, var(--copper) 15%, transparent)",
              borderColor: "color-mix(in srgb, var(--copper) 50%, transparent)",
              color: "var(--copper)",
            }}
          >
            Off-Market
          </span>
        )}
        {/* Sprint badges commerciaux : badge admin-driven sur biens apimo
            uniquement (offmarket conserve sa pilule cuivre ci-dessus). */}
        {banner && <StatusBanner banner={banner} variant="card" />}
        {/* Etiquette commerciale (Exclusivite comprise) : jamais avec un bandeau. */}
        {!isOffmarket && !banner && (() => {
          const b = resolveBadgeStyles(
            item.badge,
            item.badge_size,
            item.badge_position,
          );
          if (!b) return null;
          return (
            <span
              className={`absolute rounded-full font-mono uppercase backdrop-blur ${b.sizeClass} ${b.positionClass}`}
              style={b.inlineStyle}
            >
              {item.badge}
            </span>
          );
        })()}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5 md:gap-2 md:p-5">
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
          <TexteEntier texte={[item.country, item.city].filter(Boolean).join(" · ")} />
        </p>
        <h3 className=" font-display text-xl font-bold leading-tight text-ink group-hover:text-gold-deep">
          <TexteEntier texte={item.title} />
        </h3>
        <div className="mt-auto flex items-baseline justify-between gap-3">
          <p className="font-display text-lg font-bold gold-text">
            {closedLabel ?? (item.price ? formatPrice(item.price, locale) : priceOnDemandLabel(locale))}
          </p>
          {(item.surface || item.bedrooms) && (
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
              {item.surface ? <Valeur type="surface" valeur={item.surface} locale={locale} /> : ""}
              {item.surface && item.bedrooms ? " · " : ""}
              {item.bedrooms ? <Valeur texte={tBanner("card_bedrooms", { count: item.bedrooms })} /> : ""}
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}
