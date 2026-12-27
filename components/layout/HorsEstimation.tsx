"use client";

import type { ReactNode } from "react";
import { usePathname } from "@/i18n/navigation";

/** Parcours d'estimation : un seul appel a l'action, celui du formulaire (27 dec. 2026). */
const PARCOURS = ["/services/estimer", "/services/estimer/immeuble-de-rapport"];

/** N'affiche son contenu que hors des parcours d'estimation, dans toutes les langues. */
export function HorsEstimation({ children }: { children: ReactNode }) {
  const chemin = usePathname();
  return PARCOURS.includes(chemin) ? null : children;
}
