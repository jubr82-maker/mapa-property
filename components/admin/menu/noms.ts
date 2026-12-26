"use client";

// Noms affiches dans le menu (27 dec. 2026) : nom choisi par l'administrateur,
// sinon nom d'origine (namespace next-intl "admin_menu").
import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { cleTexte } from "@/components/admin/admin-menu";
import type { EspaceAffiche } from "@/lib/admin/menu-disposition";

export function useNomsMenu() {
  const t = useTranslations("admin_menu");
  const nomOrigine = useCallback((id: string) => t(cleTexte(id)), [t]);
  const nomEspace = useCallback((e: Pick<EspaceAffiche, "id" | "nom">) => e.nom ?? nomOrigine(e.id), [nomOrigine]);
  return { nomOrigine, nomEspace };
}
