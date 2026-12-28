// Un quiz (D1 et D2, 27 dec. 2026) : saisie, validation, images, apercu du
// Reel et textes a copier. `nouveau` : formulaire vide.
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Retour } from "@/app/admin/_k/Retour";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { lireQuiz } from "@/lib/quiz/donnees";
import { LANGUES_QUIZ, textesACopier, type LangueQuiz } from "@/lib/quiz/quiz";
import { supabaseService } from "@/lib/supabase-service";
import { Editeur } from "../_components/Editeur";
import { Visuels } from "../_components/Visuels";

export const dynamic = "force-dynamic";

export default async function UnQuizPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const q = id === "nouveau" ? null : await lireQuiz(supabaseService(), id);
  if (q === null && id !== "nouveau") notFound();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_quiz" });
  // Base en panne : jamais « page introuvable », ni un formulaire vide qui creerait un double.
  if (q === undefined) {
    const tr = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_reseaux" });
    return (
      <>
      <AidePage route="/admin/reseaux/quiz/[id]" />
      <div className="kn-page">
        <header className="kn-pile">
          <Retour parent="/admin/reseaux/quiz" />
          <h1 className="kn-h1">{t("titre_un")}</h1>
          <p className="kn-bandeau kn-bandeau-alerte" role="alert">{tr("erreur_lecture")}</p>
        </header>
      </div>
      </>
    );
  }
  const pretes = q ? LANGUES_QUIZ.filter((l) => q.contenu[l]?.question && q.contenu[l].reponses[q.bonne]) : [];
  const textes = Object.fromEntries(pretes.map((l) => [l, textesACopier(q!, l)])) as Partial<Record<LangueQuiz, ReturnType<typeof textesACopier>>>;
  const version = q ? JSON.stringify([q.contenu, q.bonne, q.source, q.statut]) : "";
  return (
    <>
    <AidePage route="/admin/reseaux/quiz/[id]" />
    <div className="kn-page">
      <header className="kn-pile">
        <Retour parent="/admin/reseaux/quiz" />
        <h1 className="kn-h1">{t(q ? "titre_un" : "titre_nouveau")}</h1>
        {q?.exemple ? <p className="kn-bandeau kn-bandeau-alerte">{t("exemple_bandeau")}</p> : null}
      </header>
      <Editeur key={version} quiz={q} />
      {q && pretes.length ? <Visuels key={`v${version}`} id={q.id} code={q.code} valide={q.statut === "valide"} langues={pretes} textes={textes} /> : null}
    </div>
    </>
  );
}
