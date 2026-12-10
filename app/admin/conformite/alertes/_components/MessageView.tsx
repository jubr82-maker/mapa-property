// Chantier 2B : page de refus (administrateur qui n'est ni responsable ni
// suppleant) et messages d'erreur des alertes internes.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { EnteteAlertes } from "./Entete";
import type { ErreurAlerte } from "./regles";
import { TexteEntier } from "@/components/ui/NomPropre";

export function RefusView() {
  const t = useTranslations("admin_alertes");
  return (
    <div className="k-page">
      <EnteteAlertes fil={t("fil_registre")} titre={t("refus_titre")} />
      <section className="k-section k-stack">
        <div className="k-band k-band-orange" role="alert">
          <strong><TexteEntier texte={t("refus_texte")} /></strong>
        </div>
        <p className="k-sub">{t("refus_journal")}</p>
        <p className="k-sub">{t("refus_signaler")}</p>
        <div className="k-wrap">
          <Link className="k-btn" href="/admin/conformite/alertes/nouvelle">
            {t("signaler_lien")}
          </Link>
        </div>
      </section>
    </div>
  );
}

export function ErreurAlerteView({ erreur }: { erreur: ErreurAlerte }) {
  const t = useTranslations("admin_alertes");
  return (
    <div className="k-page">
      <EnteteAlertes fil={t("fil_registre")} titre={t("titre")} />
      <section className="k-section k-stack">
        <p className="k-error" role="alert">{t(`err.${erreur}`)}</p>
        <div className="k-wrap">
          <Link className="k-a" href="/admin/conformite/alertes">
            {t("retour_registre")}
          </Link>
        </div>
      </section>
    </div>
  );
}
