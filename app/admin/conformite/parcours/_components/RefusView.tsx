// Refonte KYC, etape 2 (23 dec. 2026) : dossier introuvable, journal
// indisponible (aucune ouverture sans trace), base pas prete ou cle absente.
import { useTranslations } from "next-intl";

export function RefusView({ raison, reference }: { raison: string; reference?: string }) {
  const t = useTranslations("admin_parcours");
  const connue = ["introuvable", "journal", "lecture", "sql61", "cle_absente"].includes(raison) ? raison : "lecture";
  return (
    <div className="pq">
      <div className="pq-col">
        <h1 className="pq-titre">{t(`refus.${connue}_titre`)}</h1>
        <p className="pq-aide">{t(`refus.${connue}`)}</p>
        <a className="pq-lien" href={reference ? `/admin/conformite/dossiers/${reference}` : "/admin/conformite/dossiers"}>
          {t("refus.retour")}
        </a>
      </div>
    </div>
  );
}
