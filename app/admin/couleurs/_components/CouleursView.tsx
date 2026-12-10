// Chantier 2B (dec. 2026) : page « Mes couleurs ». Vue sans acces base
// (rendue aussi par scripts/captures-2b/ecrans-couleurs.tsx).
import { useTranslations } from "next-intl";
import { ChoixCouleurs } from "./ChoixCouleurs";

export function CouleursView() {
  const t = useTranslations("admin_couleurs");
  return (
    <div className="k-page" data-couleurs>
      <header className="k-head k-head-rule">
        <div>
          <p className="k-lbl">{t("surtitre")}</p>
          <h1 className="k-h1">{t("titre")}</h1>
          <p className="k-sub">{t("intro")}</p>
        </div>
      </header>
      <ChoixCouleurs />
      <p className="k-note">{t("note")}</p>
    </div>
  );
}
