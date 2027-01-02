"use client";

// Page de l'admin en panne (audit IA2, refait le 2 janv. 2027) : le menu reste
// en place, le message dit la vraie cause et quoi faire, le bouton relance la
// page. data-a27-page : dans le nouvel admin, le texte se pose sur le fond du
// theme, sans feuille autour.
import { useTranslations } from "next-intl";
import { BlocErreur } from "@/components/admin/BlocErreur";
import { casDeLEcran, codeDeLEcran } from "@/lib/admin/erreur-page";

export default function ErreurAdmin({ error, retry }: { error: Error & { digest?: string }; reset: () => void; retry: () => void }) {
  const t = useTranslations("admin_security");
  return (
    <div data-a27-page="">
      <BlocErreur cas={casDeLEcran(error)} code={codeDeLEcran(error.digest)}>
        <button type="button" onClick={() => retry()} className="ka-panne-bouton">{t("erreur_reessayer")}</button>
      </BlocErreur>
    </div>
  );
}
