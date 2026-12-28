// Calendrier des publications (25 dec. 2026) : ce qui est prevu, a valider,
// publie, et ce que chaque publication a amene.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { formatsDe } from "@/lib/reseaux/catalogue";
import { chargerPublications, resultatsParPublication, type EtatPublication } from "@/lib/reseaux/publications";
import { supabaseService } from "@/lib/supabase-service";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

export default async function ReseauxPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reseaux" });
  const svc = supabaseService();
  const [e, resultats] = await Promise.all([chargerPublications(svc), resultatsParPublication(svc)]);
  const jour = new Intl.DateTimeFormat(ADMIN_LOCALE, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const datees = e.publications.filter((p) => p.prevue_le).sort((a, b) => a.prevue_le!.localeCompare(b.prevue_le!));
  const reserve = e.publications.filter((p) => !p.prevue_le);
  const ligne = (p: EtatPublication, vignette: boolean) => {
    const r = resultats.get(p.cle);
    return (
      <li key={p.cle}>
        <Link href={`/admin/reseaux/${p.cle}`} className="kp-ligne">
          {/* eslint-disable-next-line @next/next/no-img-element -- image generee par l'admin, jamais optimisee */}
          {vignette ? <img className="kp-vignette" src={`/admin/reseaux/image/${p.cle}/fr/${formatsDe(p.modele)[0]}/0`} alt="" width={72} height={90} loading="lazy" /> : null}
          <span>
            {p.prevue_le ? <span className="k-note">{jour.format(new Date(`${p.prevue_le}T00:00:00Z`))}</span> : null}
            <strong>{t("nom", { modele: t(`modele_${p.modele}`), lieu: t(`lieu_${p.lieu}`) })}</strong>
            <span className="k-note">{t(`statut_${p.statut}`)}{r ? `. ${t("resultats", { e: r.estimations, i: r.inscriptions })}` : ""}</span>
          </span>
        </Link>
      </li>
    );
  };
  return (
    <>
    <AidePage route="/admin/reseaux" />
    <div className="k-page">
      <header className="k-head">
        <div>
          <h1 className="k-h1 k-h1-xl">{t("titre")}</h1>
          <p className="k-sub">{t("intro")}</p>
          <div className="ks-actions">
            <Link className="k-btn" href="/admin/reseaux/semaine">{t("vers_semaine")}</Link>
            <Link className="k-btn k-btn-ghost" href="/admin/reseaux/quiz">{t("vers_quiz")}</Link>
            <Link className="k-btn k-btn-ghost" href="/admin/reseaux-leads">{t("vers_leads")}</Link>
          </div>
        </div>
      </header>
      {!e.sql66 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("sql66")} /></p> : null}
      {e.erreur ? <p className="k-band k-band-jaune">{t("erreur_lecture")}</p> : null}
      <section className="k-section">
        <h2 className="k-h2">{t("calendrier")}</h2>
        <p className="k-sub">{t("calendrier_aide")}</p>
        <div className="k-wrap" data-legende-statuts>
          {[...new Set(e.publications.map((p) => p.statut))].map((s) => (
            <StatutExplique key={s} statut={`reseaux.${s}`} compact><strong>{t(`statut_${s}`)}</strong></StatutExplique>
          ))}
        </div>
        {datees.length ? <ul className="ks-liste">{datees.map((p) => ligne(p, true))}</ul> : <ListeVide cle="reseaux.calendrier" />}
      </section>
      <section className="k-section">
        <h2 className="k-h2">{t("reserve")}</h2>
        <p className="k-sub"><TexteEntier texte={t("reserve_aide")} /></p>
        {reserve.length ? <ul className="ks-liste">{reserve.map((p) => ligne(p, false))}</ul> : <ListeVide cle="reseaux.reserve" />}
      </section>
      <p className="k-note">{t("mesure")}</p>
    </div>
    </>
  );
}
