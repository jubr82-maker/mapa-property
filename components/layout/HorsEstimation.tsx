"use client";

import type { ReactNode } from "react";
import { usePathname } from "@/i18n/navigation";

/** Parcours d'estimation et pages de mandat : un seul appel a l'action, celui du formulaire (27 dec. 2026). */
const PARCOURS = ["/services/estimer", "/services/estimer/immeuble-de-rapport"];

/** N'affiche son contenu que hors de ces pages a formulaire, dans toutes les langues. */
export function HorsEstimation({ children }: { children: ReactNode }) {
  const chemin = usePathname();
  return PARCOURS.includes(chemin) || chemin.startsWith("/mandats/") ? null : children;
}
