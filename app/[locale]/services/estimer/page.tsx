import type { Metadata } from "next";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { EstimateQuestionnaire } from "@/components/forms/EstimateQuestionnaire";
import { getLuxembourgPlaces } from "@/lib/estimation/coverage";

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

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/estimer" />
    <div className="px-6 pt-32 pb-20 lg:px-10 lg:pt-40 lg:pb-28">
      <div className="mx-auto max-w-4xl">
        {/* Sprint A : le sous-titre 'Notre simulateur...' s'empilait
            visuellement sur la 2e ligne du h1 'Quel est le prix juste...'
            (line-height tres tendu 1.04 sur t-h1 + clamp font-size jusqu'a
            4rem). Solution : pb-2 sur le h1 pour reserver de l'espace
            descendant + mt-6 sur le p (au lieu de mt-5). */}
        <header className="mb-10 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 pb-2 t-h1">
            {t("title")}
          </h1>
          <p className="mt-6 max-w-2xl mx-auto text-base leading-relaxed text-ink-mid">
            {t("intro")}
          </p>
        </header>

        {/* Lieux reconnus (communes, quartiers VDL, localites) et commune
            proposee, calcules cote serveur : le JSON GeoNames reste hors du
            bundle client. Questionnaire une question par ecran (17 dec. 2026). */}
        <EstimateQuestionnaire places={getLuxembourgPlaces()} />
        <OpenSearches locale={locale} className="mx-auto mt-16 max-w-3xl" />
        <FaqSection pageKey="estimer" locale={locale} className="mx-auto mt-16 max-w-3xl" />
      </div>
    </div>
    </>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(EstimatePage, ["common", "disclaimer", "estimate_form", "estimate_questionnaire", "rgpd"]);
