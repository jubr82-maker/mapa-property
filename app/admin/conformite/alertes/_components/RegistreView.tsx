// Chantier 2B : registre des alertes internes (responsable et suppleant).
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AsideAlertes } from "./AlerteView";
import { EnteteAlertes } from "./Entete";
import { RegistreTableau } from "./RegistreTableau";
import type { LigneRegistre, Responsables } from "./regles";

export type RegistreViewProps = { lignes: LigneRegistre[]; erreur?: boolean; responsables: Responsables };

export function RegistreView({ lignes, erreur = false, responsables }: RegistreViewProps) {
  const t = useTranslations("admin_alertes");
  const ouvertes = lignes.filter((l) => l.statut === "ouverte").length;
  return (
    <div className="k-page">
      <EnteteAlertes fil={t("fil_registre")} titre={t("titre_registre")} />
      <div className="k-cols">
        <div className="k-main">
          <section className="k-section">
            <div className="k-wrap-lg" style={{ justifyContent: "space-between", marginBottom: 12 }}>
              <h2 className="k-h2">{t("registre_titre")}</h2>
              <Link className="k-btn" href="/admin/conformite/alertes/nouvelle">
                {t("nouvelle_alerte")}
              </Link>
            </div>
            {/* Lecture en panne : aucun « 0 alerte » (audit IA20). */}
            {erreur ? null : <p className="k-sub">{t("registre_compte", { ouvertes, total: lignes.length })}</p>}
            {erreur ? <p className="k-error">{t("lecture_erreur")}</p> : <RegistreTableau lignes={lignes} />}
            <p className="k-sub" style={{ marginTop: 10 }}>{t("registre_note")}</p>
          </section>
        </div>
        <AsideAlertes responsables={responsables} />
      </div>
    </div>
  );
}
