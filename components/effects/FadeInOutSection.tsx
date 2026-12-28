"use client";

/**
 * FadeInOutSection — POL3-7a (AGENT ANTOINE)
 *
 * Wrapper opacity dynamique BIDIRECTIONNEL (in ET out au scroll) — diffère
 * de FadeInOnScroll (POL3-7 sage one-shot in seulement). Calcule l'opacité
 * dans lib/ui/opacite-section.ts : section entière ou qui remplit l'écran =
 * pleine opacité (1.0), section en bordure haute/basse = réduite (0.3).
 * Transition CSS opacity 500 ms ease-out pour smoother le pas du callback IO.
 *
 * Cohabite avec FadeInOnScroll existant (double-wrap autour autorisé par
 * le brief Julien — fade-in first-shot puis modulation continue).
 *
 * prefers-reduced-motion → opacity figée à 1.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { SEUILS_OPACITE, opaciteSection } from "@/lib/ui/opacite-section";

interface Props {
  children: ReactNode;
  className?: string;
}

export function FadeInOutSection({ children, className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  // Start at 1 to avoid invisible flash for SSR / first paint.
  const [opacity, setOpacity] = useState(1);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReduced) {
      setOpacity(1);
      return;
    }
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        // De 0,3 à 1 (jamais totalement invisible : c'est une respiration,
        // pas un masque). Une section qui remplit l'écran vaut toujours 1.
        setOpacity(opaciteSection(entry.intersectionRect.height, entry.boundingClientRect.height, entry.rootBounds?.height ?? window.innerHeight));
      },
      { threshold: SEUILS_OPACITE },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`transition-opacity duration-500 ease-out ${className}`}
      style={{ opacity }}
    >
      {children}
    </div>
  );
}
