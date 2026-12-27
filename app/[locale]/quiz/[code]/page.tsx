// Page publique d'un quiz (D2, 27 dec. 2026) : une adresse par question et par
// langue. Seul un quiz valide par Julien existe ici. La reponse du visiteur
// reste dans son navigateur : rien n'est enregistre.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { QuizReponse } from "@/components/quiz/QuizReponse";
import { quizPublic } from "@/lib/quiz/donnees";
import { estLangueQuiz } from "@/lib/quiz/quiz";
import { lireOrigine } from "@/lib/reseaux/liens";
import { pageAlternates } from "@/lib/seo";
import { withSocial } from "@/lib/seo-page-meta";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; code: string }>; searchParams: Promise<{ utm_campaign?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, code } = await params;
  const q = estLangueQuiz(locale) ? await quizPublic(code) : null;
  if (!q || !estLangueQuiz(locale)) return { robots: { index: false } };
  const t = await getTranslations({ locale, namespace: "quiz_page" });
  return withSocial(locale, { title: q.contenu[locale].question, description: t("description"), alternates: pageAlternates(locale, `/quiz/${q.code}`) });
}

async function QuizPage({ params, searchParams }: Props) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const q = estLangueQuiz(locale) ? await quizPublic(code) : null;
  if (!q || !estLangueQuiz(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "quiz_page" });
  // La source suit le visiteur jusqu'a l'estimateur, dans l'adresse seulement.
  const { utm_campaign: c } = await searchParams;
  const origine = lireOrigine(Array.isArray(c) ? c[0] : c);
  const estimer = `/${locale}/services/estimer${origine ? `?utm_source=reseaux&utm_medium=social&utm_campaign=${origine.campagne}` : ""}`;
  const x = q.contenu[locale];
  return (
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large grid grid-cols-1 gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:gap-x-24">
        <div className="min-w-0">
        <p className="text-base font-semibold text-ink">{t("eyebrow")}</p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight text-ink sm:text-5xl">{x.question}</h1>
        <QuizReponse reponses={x.reponses} bonne={q.bonne} explication={x.explication} source={q.source} />
        </div>
        <section className="border-t border-ink/20 pt-10 lg:self-start lg:border-t-0 lg:pt-0">
          <h2 className="font-display text-3xl font-bold leading-tight text-ink">{t("estimer_titre")}</h2>
          <p className="mt-3 text-[17px] leading-relaxed text-ink">{t("estimer_texte")}</p>
          <a href={estimer} className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-full bg-gold px-7 py-3 text-center text-base font-semibold text-[var(--bg-contrast)]">{t("estimer")}</a>
          <p className="mt-6 text-base text-ink">{t("signature")}</p>
        </section>
      </div>
    </div>
  );
}

export default withPageMessages(QuizPage, ["quiz_page"]);
