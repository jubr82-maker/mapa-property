// Pilotage > Reseaux et leads (E, 27 dec. 2026) : clics des liens suivis,
// demandes d'estimation et resultats de story, sur huit semaines. Aucune
// donnee de client. Sans donnee : « pas encore de donnees », jamais un zero.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE, formatWeekday } from "@/lib/datetime";
import { formatDecimal } from "@/lib/format/numbers";
import { listerQuiz } from "@/lib/quiz/donnees";
import { chargerResultats,NOMBRE_SEMAINES, type LigneResultat } from "@/lib/reseaux/leads";
import { EMPLACEMENTS_META } from "@/lib/reseaux/meta";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

export default async function ReseauxLeadsPage() {
  await requireAdminPage();
  const sb = supabaseService();
  const [t, tr, tq, r, { quiz }] = await Promise.all([
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reseaux_leads" }),
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reseaux" }),
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_quiz" }),
    chargerResultats(sb),
    listerQuiz(sb),
  ]);
  const questions = new Map(quiz.map((q) => [q.id, q.contenu.fr.question]));
  const leJour = (iso: string) => formatWeekday(iso, ADMIN_LOCALE);
  const nombre = (n: number | null) => (n === null ? <span className="kn-vide">{t("pas_de_donnees")}</span> : <b>{formatDecimal(n, ADMIN_LOCALE)}</b>);
  const cette = r.semaines[r.semaines.length - 1];
  const nom = (l: LigneResultat) =>
    l.semaine
      ? l.semaine.titre || questions.get(l.semaine.quiz_id ?? "") || tq(`format_${l.semaine.format}`)
      : tr("nom", { modele: tr(`modele_${l.catalogue!.modele}`), lieu: tr(`lieu_${l.catalogue!.lieu}`) });
  const graphique = (champ: "clics" | "demandes") => {
    const max = Math.max(1, ...r.semaines.map((s) => s[champ] ?? 0));
    const lisible = r.semaines.some((s) => s[champ] !== null);
    return (
      <section className="kn-bloc">
        <h2 className="kn-h2">{t(`par_semaine_${champ}`)}</h2>
        {lisible ? (
          <ul className="kn-pile">
            {r.semaines.map((s) => (
              <li key={s.lundi}>
                <div className="kn-entete"><span>{t("semaine_du", { jour: leJour(s.lundi) })}</span><span className="kn-fort">{formatDecimal(s[champ] ?? 0, ADMIN_LOCALE)}</span></div>
                <div className={`kn-barre${champ === "demandes" ? " kn-barre-cuivre" : ""}`} aria-hidden="true"><span style={{ width: `${((s[champ] ?? 0) / max) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        ) : <ListeVide cle={champ === "clics" ? "reseaux.ouvertures" : "reseaux.demandes"} />}
      </section>
    );
  };
  return (
    <>
    <AidePage route="/admin/reseaux-leads" />
    <div className="kn-page">
      <header className="kn-pile">
        <h1 className="kn-h1">{t("titre")}</h1>
        <p>{t("intro", { n: NOMBRE_SEMAINES })}</p>
      </header>
      <section className="kn-pile" aria-labelledby="cette-semaine">
        <h2 className="kn-h2" id="cette-semaine">{t("cette_semaine")}</h2>
        <div className="kn-tuiles">
          <div className="kn-tuile kn-apparait"><span>{t("publications")}</span>{nombre(cette.publiees)}</div>
          <div className="kn-tuile kn-apparait"><span>{t("clics")}</span>{nombre(cette.clics)}</div>
          <div className="kn-tuile kn-apparait"><span>{t("demandes")}</span>{nombre(cette.demandes)}</div>
        </div>
      </section>
      <div className="kn-deux">
        {graphique("clics")}
        {graphique("demandes")}
      </div>
      <section className="kn-bloc">
        <h2 className="kn-h2">{t("par_publication")}</h2>
        <p className="kn-note">{t("par_publication_aide")}</p>
        {r.lignes.length ? (
          <ul className="kn-lignes">
            {r.lignes.map((l) => (
              <li key={l.code} className="kn-longue">
                <div>
                  <p className="kn-fort">{nom(l)}</p>
                  <p className="kn-note">
                    {l.semaine ? t("detail_semaine", { jour: leJour(l.semaine.jour), format: tq(`format_${l.semaine.format}`), langue: tq(`langue_${l.semaine.langue}`) }) : t("detail_catalogue", { langue: tr(`langue_${l.catalogue!.langue}`) })}
                  </p>
                  {l.pcts ? <p>{t("story", { liste: l.pcts.map((n, i) => `${"ABCD"[i]} ${n}\u00a0%`).join(", ") })}</p> : null}
                </div>
                <p className="kn-valeur">
                  <span className="kn-etiquette">{l.clics === null ? t("clics_absents") : t("n_clics", { n: l.clics })}</span>
                  <span className="kn-etiquette kn-etiquette-vive">{l.demandes === null ? t("demandes_absentes") : t("n_demandes", { n: l.demandes })}</span>
                </p>
              </li>
            ))}
          </ul>
        ) : <ListeVide cle="reseaux.resultats" />}
        <p><Link className="kn-a" href="/admin/reseaux/semaine">{t("vers_semaine")}</Link></p>
      </section>
      <section className="kn-bloc">
        <h2 className="kn-h2">{t("meta_titre")}</h2>
        <p>{t("meta_aide")}</p>
        <p><StatutExplique statut="reseaux_liaison.eteint" compact><strong>{t("eteint")}</strong></StatutExplique></p>
        <ul className="kn-lignes">
          {EMPLACEMENTS_META.map((e) => (
            <li key={e.cle}><p>{t(`meta_${e.cle}`)}</p><p className="kn-valeur"><span className="kn-etiquette">{t("eteint")}</span></p></li>
          ))}
        </ul>
      </section>
    </div>
    </>
  );
}
