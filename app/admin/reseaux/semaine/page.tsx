// Calendrier de la semaine (D3, 27 dec. 2026) : publications du calendrier et
// du catalogue, jour par jour, avec leur mode, leurs etapes et les resultats
// de story notes a la main.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Retour } from "@/app/admin/_k/Retour";
import { EtapesPublication, ResultatStory } from "@/components/admin/EtapesPublication";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE, formatDateTime, formatWeekday } from "@/lib/datetime";
import { listerQuiz } from "@/lib/quiz/donnees";
import { ajouterJours } from "@/lib/reseaux/catalogue";
import { adresseCourte } from "@/lib/reseaux/liens";
import { chargerPublications } from "@/lib/reseaux/publications";
import { aujourdhuiLuxembourg, chargerSemaine, estJour, ETAPES, expireLe, lundiDe, resultatANoter } from "@/lib/reseaux/semaine";
import { supabaseService } from "@/lib/supabase-service";
import { Ajout } from "./_components/Ajout";
import { LienCourt, Retirer } from "./_components/Gestes";

export const dynamic = "force-dynamic";

export default async function SemainePage({ searchParams }: { searchParams: Promise<{ lundi?: string }> }) {
  await requireAdminPage();
  const maintenant = new Date();
  const aujourdhui = aujourdhuiLuxembourg(maintenant);
  const { lundi: demande } = await searchParams;
  const lundi = lundiDe(estJour(demande) ? demande : aujourdhui);
  const dimanche = ajouterJours(lundi, 6);
  const sb = supabaseService();
  const [t, tr, tq, semaine, catalogue, { quiz }] = await Promise.all([
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_semaine" }),
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reseaux" }),
    getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_quiz" }),
    chargerSemaine(sb, lundi, dimanche),
    chargerPublications(sb),
    listerQuiz(sb),
  ]);
  const parId = new Map(quiz.map((q) => [q.id, q]));
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i));

  const prevues = semaine.publications.length + catalogue.publications.filter((p) => p.prevue_le && jours.includes(p.prevue_le)).length;

  return (
    <>
    <AidePage route="/admin/reseaux/semaine" />
    <div className="kn-page">
      <header className="kn-pile">
        <Retour parent="/admin/reseaux" />
        <h1 className="kn-h1">{t("titre", { jour: formatWeekday(lundi, ADMIN_LOCALE) })}</h1>
        <p>{t("intro")}</p>
        <nav className="kn-rang" aria-label={t("changer_semaine")}>
          <Link className="kn-btn kn-btn-2" href={`/admin/reseaux/semaine?lundi=${ajouterJours(lundi, -7)}`}>{t("avant")}</Link>
          <Link className="kn-btn kn-btn-2" href="/admin/reseaux/semaine">{t("cette_semaine")}</Link>
          <Link className="kn-btn kn-btn-2" href={`/admin/reseaux/semaine?lundi=${ajouterJours(lundi, 7)}`}>{t("apres")}</Link>
          <Link className="kn-a" href="/admin/reseaux-leads">{t("vers_leads")}</Link>
        </nav>
      </header>
      {!semaine.disponible ? <p className="kn-bandeau">{t("erreur_sql72")}</p> : null}
      <Ajout
        disponible={semaine.disponible}
        jour={jours.includes(aujourdhui) ? aujourdhui : lundi}
        quiz={quiz.map((q) => ({ id: q.id, titre: q.contenu.fr.question, valide: q.statut === "valide" }))}
      />
      {semaine.publications.length ? (
        <div className="kn-rang" data-legende-statuts>
          {ETAPES.map((e) => (
            <StatutExplique key={e} statut={`reseaux_etape.${e}`} compact><strong>{t(`etape_${e}`)}</strong></StatutExplique>
          ))}
        </div>
      ) : null}
      {semaine.disponible && !catalogue.erreur && prevues === 0 ? <ListeVide cle="reseaux.semaine" /> : null}
      {jours.map((jour) => {
        const propres = semaine.publications.filter((p) => p.jour === jour);
        const autres = catalogue.publications.filter((p) => p.prevue_le === jour);
        return (
          <section key={jour} className="kn-bloc" aria-labelledby={`j-${jour}`}>
            <h2 className="kn-h2" id={`j-${jour}`}>{formatWeekday(jour, ADMIN_LOCALE)}{jour === aujourdhui ? ` (${t("aujourdhui")})` : ""}</h2>
            {!propres.length && !autres.length ? <p className="kn-note">{t("rien")}</p> : null}
            {propres.length || autres.length ? (
              <ul className="kn-lignes">
                {propres.map((p) => {
                  const q = p.quiz_id ? parId.get(p.quiz_id) : undefined;
                  const titre = p.titre || q?.contenu.fr.question || tq(`format_${p.format}`);
                  const expire = expireLe(p);
                  return (
                    <li key={p.id} className="kn-longue">
                      <div className="kn-pile">
                        <p className="kn-fort">{t("a_heure", { heure: p.heure, titre })}</p>
                        <p className="kn-rang">
                          <span className="kn-etiquette">{tq(`format_${p.format}`)}</span>
                          <span className="kn-etiquette">{tq(`langue_${p.langue}`)}</span>
                          <span className="kn-etiquette kn-etiquette-vive">{t(`mode_${p.mode}`)}</span>
                          {q ? <Link className="kn-a" href={`/admin/reseaux/quiz/${q.id}`}>{t("ouvrir_quiz")}</Link> : null}
                        </p>
                        {q && q.statut !== "valide" ? <p className="kn-note">{t("quiz_brouillon")}</p> : null}
                        <EtapesPublication id={p.id} etapes={p.etapes ?? []} titre={titre} />
                        <LienCourt adresse={adresseCourte(p.code)} />
                        {p.publiee_le ? <p className="kn-note">{t("publiee", { date: formatDateTime(p.publiee_le, ADMIN_LOCALE) })}</p> : null}
                        {p.resultats ? <p className="kn-fort">{t("resultats", { liste: p.resultats.pcts.map((n, i) => `${"ABCD"[i]} ${n}\u00a0%`).join(", ") })}</p> : null}
                        {resultatANoter(p, maintenant) ? (
                          <>
                            <p className="kn-note">{t("expire", { date: formatDateTime(expire, ADMIN_LOCALE) })}</p>
                            <ResultatStory id={p.id} reponses={q?.contenu[p.langue].reponses.length || 3} />
                          </>
                        ) : null}
                      </div>
                      {!p.publiee_le ? <p className="kn-valeur"><Retirer id={p.id} titre={titre} /></p> : null}
                    </li>
                  );
                })}
                {autres.map((p) => (
                  <li key={p.cle} className="kn-longue">
                    <div className="kn-pile">
                      <p className="kn-fort"><Link className="kn-a" href={`/admin/reseaux/${p.cle}`}>{tr("nom", { modele: tr(`modele_${p.modele}`), lieu: tr(`lieu_${p.lieu}`) })}</Link></p>
                      <p className="kn-rang">
                        <StatutExplique statut={`reseaux.${p.statut}`} compact><span className="kn-etiquette">{tr(`statut_${p.statut}`)}</span></StatutExplique>
                        <span className="kn-etiquette kn-etiquette-vive">{t(p.modele.startsWith("sondage") ? "mode_instagram_main" : "mode_business_suite")}</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
    </>
  );
}
