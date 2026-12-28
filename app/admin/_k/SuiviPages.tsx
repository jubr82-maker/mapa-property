"use client";

// Documents exacts (11 dec. 2026) : historique des pages de l'admin visitees
// dans cet onglet (sessionStorage, chemins et parametres seulement, jamais
// de donnee saisie). Sert au bouton « Retour a ... » (Retour.tsx). La regle
// (ajout, remplacement, retour arriere) est dans lib/admin/retour.ts.
import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { suivrePages } from "@/lib/admin/retour";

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

function ecrire(pages: string[]) {
  try {
    window.sessionStorage.setItem(CLE, JSON.stringify(pages.slice(-MAX)));
  } catch {
    /* stockage indisponible : le bouton ramene a la page parente */
  }
}

const adresse = () => window.location.pathname + window.location.search;

/** Page ouverte par « precedent » ou « suivant » du navigateur, ou null (audit IA9). */
let parHistorique: string | null = null;
if (typeof window !== "undefined") {
  const nav = window.performance?.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (nav?.type === "back_forward") parHistorique = adresse();
}

/** Page de l'admin visitee juste avant la page actuelle (ou null). */
export function pagePrecedente(): string | null {
  if (typeof window === "undefined") return null;
  const url = adresse();
  const pages = suivrePages(lire(), url, parHistorique === url);
  return pages[pages.length - 2] ?? null;
}

function Suivi() {
  const chemin = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    const noter = () => {
      parHistorique = adresse();
    };
    // Page rendue telle quelle par le navigateur : aucun effet ne repasse.
    const revenue = (e: PageTransitionEvent) => {
      if (e.persisted) ecrire(suivrePages(lire(), adresse(), true));
    };
    window.addEventListener("popstate", noter);
    window.addEventListener("pageshow", revenue);
    return () => {
      window.removeEventListener("popstate", noter);
      window.removeEventListener("pageshow", revenue);
    };
  }, []);
  useEffect(() => {
    const url = chemin + (params.toString() ? `?${params.toString()}` : "");
    ecrire(suivrePages(lire(), url, parHistorique !== null && parHistorique.split("?")[0] === chemin));
    parHistorique = null;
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
