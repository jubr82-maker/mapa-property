// Chantier 2B : alerte interne et declaration de soupcon (maquette 6).
// Vue sans acces base : la page lit, controle et journalise, puis passe ici
// des donnees simples.
import { useTranslations } from "next-intl";
import { EnteteAlertes } from "./Entete";
import { FicheAlerteForm } from "./FicheAlerteForm";
import { RegistreTableau } from "./RegistreTableau";
import { dateCourte, EMAIL_SANCTIONS, LIENS_OFFICIELS, type FicheAlerte, type LigneRegistre, type Responsables } from "./regles";
import { TexteEntier } from "@/components/ui/NomPropre";

export type AlerteViewProps = { fiche: FicheAlerte; registre: LigneRegistre[]; registreErreur?: boolean; responsables: Responsables };

export function AlerteView({ fiche, registre, registreErreur = false, responsables }: AlerteViewProps) {
  const t = useTranslations("admin_alertes");
  return (
    <div className="k-page">
      <EnteteAlertes fil={t("fil", { ref: fiche.reference })} titre={t("titre")} retour="/admin/conformite/alertes" />
      <div className="k-cols">
        <div className="k-main">
          <FicheAlerteForm fiche={fiche} />

          <section className="k-al-sanctions" aria-labelledby="al-sanctions">
            <h2 className="k-h2" id="al-sanctions">{t("sanctions_titre")}</h2>
            <ol>
              <li>{t("sanctions_1")}</li>
              <li>{t("sanctions_2")}</li>
              <li>{t("sanctions_3", { email: EMAIL_SANCTIONS })}</li>
              <li>{t("sanctions_4")}</li>
              <li><TexteEntier texte={t("sanctions_5")} /></li>
            </ol>
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("s4_titre")}</h2>
            {registreErreur ? <p className="k-error">{t("lecture_erreur")}</p> : <RegistreTableau lignes={registre} actuelle={fiche.reference} />}
            <p className="k-sub" style={{ marginTop: 10 }}>{t("registre_note")}</p>
          </section>
        </div>
        <AsideAlertes responsables={responsables} />
      </div>
    </div>
  );
}

export function AsideAlertes({ responsables }: { responsables: Responsables }) {
  const t = useTranslations("admin_alertes");
  return (
    <aside className="k-side k-al-side">
      <section className="k-section">
        <h2 className="k-h2">{t("responsables_titre")}</h2>
        <div className="k-r k-al-side-r">
          <span>{t("responsable")}</span>
          <strong>{responsables.responsable_nom || t("non_renseigne")}</strong>
        </div>
        <div className="k-r k-al-side-r">
          <span>{t("suppleant")}</span>
          <strong>{responsables.suppleant_nom || t("non_renseigne")}</strong>
        </div>
        <div className="k-r k-al-side-r">
          <span>{t("goaml_actif")}</span>
          {responsables.goaml_acces_le ? <strong>{t("depuis_le", { date: dateCourte(responsables.goaml_acces_le) })}</strong> : <strong className="k-orange-texte">{t("non_renseigne")}</strong>}
        </div>
      </section>
      <section className="k-section">
        <h2 className="k-h2">{t("refs_titre")}</h2>
        {LIENS_OFFICIELS.map((l) => (
          <a key={l.href} className="k-lk" href={l.href} target="_blank" rel="noopener noreferrer">
            {t(l.cle)}
          </a>
        ))}
      </section>
    </aside>
  );
}
