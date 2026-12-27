import type { Metadata } from "next";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { EstimateQuestionnaire } from "@/components/forms/EstimateQuestionnaire";
import { textesEstimation } from "@/lib/estimation/avis-textes";
import { getLuxembourgPlaces } from "@/lib/estimation/coverage";
import { remplirTarifs } from "@/lib/estimation/tarifs-visite";
import { tarifsPublics } from "@/lib/estimation/tarifs-visite-publics";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { FaqSection } from "@/components/faq/FaqSection";
import { OpenSearches } from "@/components/searches/OpenSearches";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata(locale, "estimate", "/services/estimer");
}

async function EstimatePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "estimate_page" });
  // Tarif de la visite sans projet de vente : reglages du jour, toujours ecrits « X € HT + TVA 17 % ».
  const tarifs = await tarifsPublics();

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/estimer" />
    <div className="px-6 pt-32 pb-20 lg:px-10 lg:pt-40 lg:pb-28">
      <div className="mx-auto max-w-4xl">
        {/* 27 dec. 2026 : texte de transparence valide par Julien, avant le
            questionnaire. Aucune fourchette de prix sur cette page.
            pb-2 sur le h1 : interligne serre de t-h1. */}
        <header className="mb-10 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 pb-2 t-h1">
            {t("title")}
          </h1>
        </header>
        <section className="mx-auto mb-14 max-w-2xl text-ink" data-estimation-transparence>
          <h2 className="text-center font-display text-2xl font-bold leading-snug sm:text-3xl">{t("intro")}</h2>
          <p className="mt-4 text-center text-[17px] leading-relaxed">{t("how_1")}</p>
          <ol className="mt-6 flex flex-col gap-5">
            {(["step_1", "step_2", "step_3", "step_4"] as const).map((k, i) => (
              <li key={k} className="grid grid-cols-[36px_minmax(0,1fr)] items-start gap-3 text-[17px] leading-relaxed">
                <span aria-hidden="true" className="font-display text-3xl font-bold leading-none text-gold-text">
                  {i + 1}
                </span>
                <span>
                  <strong className="font-semibold">{t(`${k}_label`)}</strong> {remplirTarifs(t(k, { tarif: "{tarif}" }), tarifs, locale)}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-center text-[17px] font-semibold">{t("how_end")}</p>
        </section>

        {/* Lieux reconnus (communes, quartiers VDL, localites) et commune
            proposee, calcules cote serveur : le JSON GeoNames reste hors du
            bundle client. Questionnaire une question par ecran (17 dec. 2026). */}
        <EstimateQuestionnaire places={getLuxembourgPlaces()} tarifs={tarifs} mention={textesEstimation(locale as "fr" | "en" | "de").formulaire.mention} />
        <OpenSearches locale={locale} className="mx-auto mt-16 max-w-3xl" />
        <FaqSection pageKey="estimer" locale={locale} className="mx-auto mt-16 max-w-3xl" />
      </div>
    </div>
    </>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(EstimatePage, ["common", "disclaimer", "estimate_form", "estimate_questionnaire", "rgpd"]);
