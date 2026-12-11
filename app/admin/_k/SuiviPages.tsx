"use client";

// Documents exacts (11 dec. 2026) : historique des pages de l'admin visitees
// dans cet onglet (sessionStorage, chemins et parametres seulement, jamais
// de donnee saisie). Sert au bouton « Retour a ... » (Retour.tsx).
import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const CLE = "mapa-admin-pages";
const MAX = 30;

function lire(): string[] {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(CLE) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Page de l'admin visitee juste avant la page actuelle (ou null). */
export function pagePrecedente(): string | null {
  if (typeof window === "undefined") return null;
  const pages = lire();
  const actuelle = window.location.pathname + window.location.search;
  const i = pages.lastIndexOf(actuelle);
  const avant = i > 0 ? pages[i - 1] : pages.length && pages[pages.length - 1] !== actuelle ? pages[pages.length - 1] : null;
  return avant ?? null;
}

function Suivi() {
  const chemin = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    const url = chemin + (params.toString() ? `?${params.toString()}` : "");
    const pages = lire();
    // Meme page avec d'autres filtres : on remplace (le retour garde les derniers).
    const memeChemin = pages.length && pages[pages.length - 1].split("?")[0] === chemin;
    const suite = memeChemin ? [...pages.slice(0, -1), url] : pages[pages.length - 1] === url ? pages : [...pages, url];
    try {
      window.sessionStorage.setItem(CLE, JSON.stringify(suite.slice(-MAX)));
    } catch {
      /* stockage indisponible : le bouton ramene a la page parente */
    }
  }, [chemin, params]);
  return null;
}

export function SuiviPages() {
  return (
    <Suspense fallback={null}>
      <Suivi />
    </Suspense>
  );
}
