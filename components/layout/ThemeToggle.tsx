"use client";

/**
 * STEP3a — Toggle dark/light global pilote par l'utilisateur.
 *
 * - Persistance localStorage cle "mapa_theme" (valeurs "dark" | "light").
 * - Au 1er chargement, sans choix garde : mode nuit.
 * - Manipule directement la classe ".dark" sur <html>, comme le script
 *   pose avant l'affichage dans layout.tsx (meme cle pour next-themes).
 * - Le bouton mesure 40x40, icone soleil/lune contextuelle, couleur
 *   var(--gold-text), lisible dans les 2 modes.
 */

import { useEffect, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

const CLE = "mapa_theme";
const EVENEMENT = "mapa-theme-change";

const abonner = (prevenir: () => void) => {
  window.addEventListener(EVENEMENT, prevenir);
  return () => window.removeEventListener(EVENEMENT, prevenir);
};
// La classe posee sur <html> avant l'affichage (layout) dit le mode en cours,
// meme si le navigateur refuse le stockage.
const estNuit = () => document.documentElement.classList.contains("dark");
const choixGarde = () => {
  try {
    return localStorage.getItem(CLE) !== "light";
  } catch {
    return estNuit();
  }
};

function appliquer(nuit: boolean) {
  document.documentElement.classList.toggle("dark", nuit);
  try {
    localStorage.setItem(CLE, nuit ? "dark" : "light");
  } catch {
    // Stockage refuse : le mode change, il n'est pas garde.
  }
  window.dispatchEvent(new Event(EVENEMENT));
}

export function ThemeToggle({ className = "" }: { className?: string } = {}) {
  const t = useTranslations("nav");
  // null au rendu serveur : le mode n'est connu que du navigateur.
  const isDark = useSyncExternalStore<boolean | null>(abonner, estNuit, () => null);

  // STEP3a-bis : premier visiteur OU choix 'dark' → MODE NUIT par défaut
  // (le réglage du système n'est pas suivi : choix de Julien).
  // Le choix gardé est reposé à chaque montage : un changement de langue peut
  // recréer <html> sans sa classe.
  useEffect(() => appliquer(choixGarde()), []);

  const toggle = () => appliquer(!estNuit());

  if (isDark === null)
    return (
      <div
        className={className}
        style={{ width: 40, height: 40 }}
        aria-hidden
      />
    );

  return (
    <button
      onClick={toggle}
      type="button"
      aria-label={t(isDark ? "theme_to_light" : "theme_to_dark")}
      title={t(isDark ? "theme_to_light" : "theme_to_dark")}
      className={className}
      style={{
        width: 40,
        height: 40,
        borderRadius: 999,
        border: "1px solid currentColor",
        background: "transparent",
        color: "var(--gold-text)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        transition: "all 0.3s ease",
        flexShrink: 0,
      }}
    >
      {isDark ? (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <circle cx="12" cy="12" r="4" />
          <path
            d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path
            d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
}
