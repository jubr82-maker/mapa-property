"use client";

// Un seul bloc, sans cadre ni fond, pose sur la page : ce qui s'est passe et
// quoi faire, selon la vraie cause (lib/admin/erreur-page.ts). Jamais le texte
// de l'erreur : il peut contenir une donnee. Ses textes sont dans
// admin_security, le seul groupe charge meme sans session complete.
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { CasErreur } from "@/lib/admin/erreur-page";

export function BlocErreur({ cas, code = null, children }: { cas: CasErreur; code?: string | null; children?: ReactNode }) {
  const t = useTranslations("admin_security");
  const faire = cas !== "site" ? t(`erreur_${cas}_faire`) : code ? t("erreur_site_faire", { code }) : t("erreur_site_sans_code");
  return (
    <div role="alert" className="ka-panne" data-erreur={cas}>
      <p><strong>{t("erreur_passe")}</strong> <TexteEntier texte={t(`erreur_${cas}_passe`)} /></p>
      <p><strong>{t("erreur_faire")}</strong> <TexteEntier texte={faire} /></p>
      {children}
    </div>
  );
}
