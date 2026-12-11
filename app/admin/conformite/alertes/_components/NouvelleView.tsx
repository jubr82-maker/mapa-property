// Chantier 2B : signalement d'un fait (tout administrateur). Le dossier et
// l'affaire sont preremplis par leur reference ; rien n'est ecrit dans le
// dossier du client.
import { useTranslations } from "next-intl";
import { EnteteAlertes } from "./Entete";
import { SignalementForm } from "./SignalementForm";
import { montantEuros, type ContexteSignalement, type ErreurAlerte } from "./regles";

export type NouvelleViewProps = { contexte: ContexteSignalement; erreur?: ErreurAlerte | null; estResponsable: boolean };

export function NouvelleView({ contexte, erreur = null, estResponsable }: NouvelleViewProps) {
  const t = useTranslations("admin_alertes");
  return (
    <div className="k-page">
      <EnteteAlertes fil={t("fil_nouvelle")} titre={t("titre_nouvelle")} retour="/admin/conformite/alertes" />
      <div className="k-cols">
        <div className="k-main">
          <p className="k-sub">{t("nouvelle_intro")}</p>
          {erreur ? <p className="k-error" role="alert">{t(`err.${erreur}`)}</p> : null}
          <SignalementForm
            contexte={contexte}
            operationInitiale={montantEuros(contexte.prix)}
            estResponsable={estResponsable}
          />
        </div>
        <aside className="k-side k-al-side">
          <section className="k-section">
            <h2 className="k-h2">{t("nouvelle_aside_titre")}</h2>
            <p className="k-sub">{t("nouvelle_aside_1")}</p>
            <p className="k-sub">{t("nouvelle_aside_2")}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
