// Fiche « Que faire en cas de fuite » (25 dec. 2026), tiree du plan de reprise
// (docs/securite/plan-de-reprise.md). A faire valider par un avocat.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AidePage } from "@/components/admin/aide/AidePage";

export const dynamic = "force-dynamic";

const ETAPES = [1, 2, 3, 4, 5, 6, 7] as const;

export default async function FicheFuitePage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_alertes_secu" });
  return (
    <>
    <AidePage route="/admin/alertes-securite/fuite" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <Link href="/admin/alertes-securite" className="k-retour"><span>{t("retour")}</span></Link>
          <h1 className="k-h1 k-h1-xl">{t("fiche_titre")}</h1>
        </div>
      </header>
      <p className="k-band k-band-jaune"><TexteEntier texte={t("fiche_avocat")} /></p>
      <section className="k-section">
        <ol className="ks-etapes">
          {ETAPES.map((n) => (
            <li key={n}><strong>{t(`fiche_${n}_titre`)}</strong> {t(`fiche_${n}`)}</li>
          ))}
        </ol>
        <div className="ks-actions">
          <Link href="/admin/securite" className="k-btn">{t("fiche_couper")}</Link>
          <Link href="/admin/journal-securite" className="k-btn k-btn-ghost">{t("fiche_journal")}</Link>
        </div>
      </section>
    </div>
    </>
  );
}
