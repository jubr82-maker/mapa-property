"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { HoverFlipCard } from "@/components/ui/HoverFlipCard";
import { SignatureLine } from "@/components/ui/SignatureLine";
import { FadeInOnScroll } from "@/components/ui/FadeInOnScroll";
import { TexteEntier } from "@/components/ui/NomPropre";

const typologies = [
  {
    key: "luxembourg",
    items: ["luxembourg_1", "luxembourg_2", "luxembourg_3", "luxembourg_4"],
  },
  {
    key: "trophy",
    items: ["trophy_1", "trophy_2", "trophy_3", "trophy_4"],
  },
  {
    key: "secondary",
    items: ["secondary_1", "secondary_2", "secondary_3", "secondary_4"],
  },
  {
    key: "investment",
    items: ["investment_1", "investment_2", "investment_3", "investment_4"],
  },
] as const;

type TypoKey = (typeof typologies)[number]["key"];

interface CoverageGridProps {
  /** Sprint UI-MAI : masque le header interne (eyebrow + title + subtitle)
   *  pour permettre la fusion avec ProcessTable sous un titre commun
   *  "Methode & Couverture" dans la home. Default false (rendu standalone). */
  hideHeader?: boolean;
}

export function CoverageGrid({ hideHeader = false }: CoverageGridProps = {}) {
  const t = useTranslations("coverage");
  const [expandedKey, setExpandedKey] = useState<TypoKey | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(hover: none), (max-width: 767px)");
    const update = () => setIsMobile(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  return (
    <section className="px-6 py-5 md:py-20 lg:px-10 lg:py-20">
      <div className="mx-auto max-w-[1400px]">
        {!hideHeader && (
          <header className="mb-4 max-w-2xl md:mb-12">
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-ink-soft md:text-xs">
              {t("eyebrow")}
            </p>
            <h2 className="mt-2 t-h2">
              {t("title")}
            </h2>
            <SignatureLine />
            <p className="mt-3 text-sm text-ink-mid md:text-base">{t("subtitle")}</p>
          </header>
        )}

        {/* Point de rupture (oct. 2026) : une colonne sous 640 px. Sur
            iPhone 17 Pro Max (440 px), 2 colonnes laissaient environ 150 px
            de texte par liste (environ 23 caracteres par ligne) : les
            elements les plus longs (45 caracteres en anglais, 44 en
            allemand) passaient sur 3 lignes et la liste la plus longue
            (138 caracteres, allemand) devenait illisible. En une colonne :
            environ 340 px de texte, un element par ligne. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:gap-5 lg:grid-cols-4">
          {typologies.map((typo, idx) => {
            const isFlipped = isMobile && expandedKey === typo.key;
            return (
              <FadeInOnScroll key={typo.key} delay={idx * 200} y={30} className="h-full">
              <HoverFlipCard
                className="h-full"
                minHeight="min-h-36 sm:min-h-60 md:min-h-64"
                flipped={isMobile ? expandedKey === typo.key : undefined}
                onFlipToggle={
                  isMobile
                    ? () =>
                        setExpandedKey((prev) =>
                          prev === typo.key ? null : typo.key,
                        )
                    : undefined
                }
                ariaLabel={t("card_aria", {
                  title: t(`${typo.key}_title`),
                  action: isFlipped ? t("show_less") : t("show_more"),
                })}
                front={
                  <div className="flex size-full flex-col justify-between rounded-xl border border-border-subtle bg-bg p-3 md:p-6">
                    <span className="font-mono text-[10px] font-light uppercase tracking-[0.3em] text-gold-deep">
                      {t(`${typo.key}_label`)}
                    </span>
                    {/* Finitions (dec. 2026) : titre jamais coupe. La taille suit
                        la largeur de la tuile (11 % de la largeur, cqw) sans
                        depasser la taille d'origine : le mot le plus long
                        (« Zweitwohnsitze », environ 7,6 fois la taille du
                        texte) tient avec 17 % de marge. A 1024 px, en 30 px,
                        il debordait. Coupure propre en dernier recours. */}
                    <div className="@container">
                      <h3 className="hyphens-auto font-display text-[length:min(1.125rem,11cqw)] font-black leading-tight text-ink [overflow-wrap:break-word] sm:text-[length:min(1.25rem,11cqw)] md:text-[length:min(1.875rem,11cqw)]">
                        <TexteEntier texte={t(`${typo.key}_title`)} />
                      </h3>
                    </div>
                    {/* Desktop: hint discret "Survolez →" */}
                    <span className="hidden self-end font-mono text-xs uppercase tracking-[0.25em] text-ink-soft md:block">
                      {t("hover_hint")} →
                    </span>
                    {/* Mobile: CTA accordéon "+" / VOIR PLUS */}
                    <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.25em] text-gold-deep md:hidden">
                      <span>{t("show_more")}</span>
                      <span
                        aria-hidden
                        className="flex size-6 items-center justify-center rounded-full border border-gold/60 text-base leading-none"
                      >
                        +
                      </span>
                    </span>
                  </div>
                }
                back={
                  <div className="flex size-full flex-col gap-2 rounded-xl border border-gold bg-bg-contrast p-3 text-text-contrast md:gap-3 md:p-6">
                    <span className="font-mono text-[10px] font-light uppercase tracking-[0.3em] text-gold-bright">
                      {t(`${typo.key}_label`)}
                    </span>
                    <div className="@container">
                      <h3 className="hyphens-auto font-display text-[length:min(1rem,11cqw)] font-black leading-tight [overflow-wrap:break-word] md:text-[length:min(1.5rem,11cqw)]">
                        <TexteEntier texte={t(`${typo.key}_title`)} />
                      </h3>
                    </div>
                    <ul className="mt-1 space-y-1 text-xs text-text-contrast/85 md:mt-2 md:space-y-1.5 md:text-sm">
                      {typo.items.map((it) => (
                        <li key={it} className="flex gap-2 leading-snug">
                          <span aria-hidden className="text-gold-bright">
                            ›
                          </span>
                          <span><TexteEntier texte={t(it)} /></span>
                        </li>
                      ))}
                    </ul>
                    {/* Mobile: CTA fermer "−" / FERMER */}
                    <span className="mt-auto flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.25em] text-gold-bright md:hidden">
                      <span>{t("show_less")}</span>
                      <span
                        aria-hidden
                        className="flex size-6 items-center justify-center rounded-full border border-gold-bright/60 text-base leading-none"
                      >
                        −
                      </span>
                    </span>
                  </div>
                }
              />
              </FadeInOnScroll>
            );
          })}
        </div>
      </div>
    </section>
  );
}
