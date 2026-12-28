// Quiz des reseaux sociaux (D1, 27 dec. 2026) : liste, exemple fictif, nouveau.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Retour } from "@/app/admin/_k/Retour";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { listerQuiz } from "@/lib/quiz/donnees";
import { QUIZ_EXEMPLE, type Quiz } from "@/lib/quiz/quiz";
import { TexteEntier } from "@/components/ui/NomPropre";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

export default async function QuizPage() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_quiz" });
  const { quiz, disponible } = await listerQuiz(supabaseService());
  const ligne = (q: Quiz) => (
    <li key={q.id}>
      <div>
        <p className="kn-fort"><Link className="kn-a" href={`/admin/reseaux/quiz/${q.id}`}>{q.contenu.fr.question}</Link></p>
        {q.source ? <p className="kn-note">{t("source_ligne", { source: q.source })}</p> : null}
      </div>
      <p className="kn-valeur"><StatutExplique statut={`reseaux_quiz.${q.exemple ? "exemple" : q.statut}`} compact><span className={`kn-etiquette${q.statut === "valide" ? "" : " kn-etiquette-vive"}`}>{t(q.exemple ? "statut_exemple" : `statut_${q.statut}`)}</span></StatutExplique></p>
    </li>
  );
  return (
    <>
    <AidePage route="/admin/reseaux/quiz" />
    <div className="kn-page">
      <header className="kn-entete">
        <div className="kn-pile">
          <Retour parent="/admin/reseaux" />
          <h1 className="kn-h1">{t("titre")}</h1>
          <p>{t("intro")}</p>
        </div>
        <div className="kn-rang">
          <Link className="kn-btn kn-btn-3" href="/admin/reseaux/quiz/nouveau">{t("nouveau")}</Link>
          <Link className="kn-btn kn-btn-2" href="/admin/reseaux/semaine">{t("vers_semaine")}</Link>
        </div>
      </header>
      {!disponible ? <p className="kn-bandeau"><TexteEntier texte={t("erreur_sql72")} /></p> : null}
      <section className="kn-bloc">
        <h2 className="kn-h2">{t("liste")}</h2>
        {quiz.length ? <ul className="kn-lignes">{quiz.map(ligne)}</ul> : disponible ? <ListeVide cle="reseaux.quiz" /> : null}
      </section>
      <section className="kn-bloc">
        <h2 className="kn-h2">{t("exemple_titre")}</h2>
        <p className="kn-note">{t("exemple_aide")}</p>
        <ul className="kn-lignes">{ligne(QUIZ_EXEMPLE)}</ul>
      </section>
    </div>
    </>
  );
}
