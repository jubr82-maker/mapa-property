// Chantier 2B : tableau du registre des alertes (references, dates, decisions).
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { dateCourte, type LigneRegistre } from "./regles";

export function RegistreTableau({ lignes, actuelle }: { lignes: LigneRegistre[]; actuelle?: string }) {
  const t = useTranslations("admin_alertes");
  if (!lignes.length) return <ListeVide cle="conformite.tableau" />;
  return (
    <div className="k-scroll">
      <div className="k-tw k-al-tw">
        <div className="k-al-t k-al-th k-hide-sm">
          <span className="k-lbl">{t("col_reference")}</span>
          <span className="k-lbl">{t("col_date")}</span>
          <span className="k-lbl">{t("col_dossier")}</span>
          <span className="k-lbl">{t("col_decision")}</span>
          <span className="k-lbl">{t("col_goaml")}</span>
          <span className="k-lbl">{t("col_cloture")}</span>
        </div>
        {lignes.map((l) => (
          <Link key={l.reference} href={`/admin/conformite/alertes/${l.reference}`} className="k-al-t" aria-current={l.reference === actuelle ? "page" : undefined}>
            <span className={l.reference === actuelle ? "k-ref" : undefined}>{l.reference}</span>
            <span>{dateCourte(l.signale_le)}</span>
            <span>{l.affaire_reference ?? l.dossier_reference ?? t("sans_dossier")}</span>
            <span className={l.decision === "en_analyse" ? "k-al-analyse" : undefined}>{t(`decision.${l.decision}`)}</span>
            <span>{l.declaration_goaml_le || l.reference_goaml ? [dateCourte(l.declaration_goaml_le), l.reference_goaml].filter(Boolean).join(" · ") : t("goaml_aucune")}</span>
            <span>{l.statut === "close" ? dateCourte(l.cloture_le) : t("en_cours")}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
