// Alertes de securite (25 dec. 2026) : alertes a marquer « Vu », appareils
// inscrits aux notifications, alerte d'essai et fiche « Que faire en cas de
// fuite ». Sans le SQL 63 : « Mise a jour de la base a faire », sans erreur.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { clesVapid, listerAppareils } from "@/lib/push/envoi";
import { listerAlertes, relaisEmail, type Alerte } from "@/lib/security/alertes-suivi";
import { Notifications } from "./_components/Notifications";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

export const dynamic = "force-dynamic";

export default async function AlertesSecuritePage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_alertes_secu" });
  const [{ disponible, alertes }, inscrits] = await Promise.all([listerAlertes(), listerAppareils()]);
  const aVoir = alertes.filter((a) => !a.vu_le);
  const suite = alertes.filter((a) => a.vu_le && !a.resolu_le);
  const finies = alertes.filter((a) => a.resolu_le);
  const liste = (l: Alerte[]) => (
    <ul className="ks-liste">
      {l.map((a) => (
        <li key={a.id}>
          <Link href={`/admin/alertes-securite/${a.id}`} className="ks-lien">
            <strong>{t(`type_${a.type}`)}</strong>
            <span className="k-note">{t("ligne", { date: formatDateTime(a.ouverte_le), n: a.occurrences })}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <>
    <AidePage route="/admin/alertes-securite" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <h1 className="k-h1 k-h1-xl">{t("titre")}</h1>
          <p className="k-sub">{t("intro")}</p>
        </div>
        <Link href="/admin/alertes-securite/fuite" className="k-btn k-btn-ghost">{t("fiche_ouvrir")}</Link>
      </header>
      {!disponible ? <p className="k-band k-band-jaune"><TexteEntier texte={t("sql_absent")} /></p> : null}
      {disponible && !relaisEmail() ? <p className="k-band k-band-jaune">{t("relais_absent")}</p> : null}
      <section className="k-section">
        <div className="flex flex-wrap items-center gap-x-2"><h2 className="k-h2">{t("a_voir")}</h2><StatutExplique statut="alerte_securite.a_voir" compact /></div>
        {aVoir.length ? liste(aVoir) : <ListeVide cle="alertes.a_voir" />}
      </section>
      {suite.length ? <section className="k-section"><div className="flex flex-wrap items-center gap-x-2"><h2 className="k-h2">{t("a_resoudre")}</h2><StatutExplique statut="alerte_securite.a_resoudre" compact /></div>{liste(suite)}</section> : null}
      <Notifications cle={clesVapid()?.publique ?? null} disponible={inscrits.disponible} appareils={inscrits.appareils} />
      {finies.length ? <section className="k-section"><div className="flex flex-wrap items-center gap-x-2"><h2 className="k-h2">{t("terminees")}</h2><StatutExplique statut="alerte_securite.terminees" compact /></div>{liste(finies)}</section> : null}
    </div>
    </>
  );
}
