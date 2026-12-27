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
  const avecTarif = (k: "step_1" | "step_2" | "step_3" | "step_4" | "bref_1" | "bref_2" | "bref_3" | "bref_4") => remplirTarifs(t(k, { tarif: "{tarif}" }), tarifs, locale);
  const explications = {
    titre: t("how_title"),
    question: t("how_question"),
    etapes: (["step_1", "step_2", "step_3", "step_4"] as const).map((k) => ({ label: t(`${k}_label`), texte: avecTarif(k) })),
    bref: (["bref_1", "bref_2", "bref_3", "bref_4"] as const).map(avecTarif),
    fin: t("how_end"),
  };

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/estimer" />
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large group/estimer">
        {/* 27 dec. 2026 : le choix du bien vient tout de suite ; « Comment ça se
            passe » est place apres les cartes, par le questionnaire. Aucune
            fourchette de prix sur cette page.
            pb-2 sur le h1 : interligne serre de t-h1. */}
        <header className="mb-8 text-center lg:mb-10">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 pb-2 t-h1">
            {t("title")}
          </h1>
          {/* Consigne du premier ecran seulement : masquee pendant les questions et a la confirmation. */}
          <p className="mt-3 text-[17px] leading-relaxed text-ink-mid group-has-[[data-estimation-ecran]:not([data-estimation-ecran=type])]/estimer:hidden">{t("intro")}</p>
        </header>

        {/* Lieux reconnus (communes, quartiers VDL, localites) et commune
            proposee, calcules cote serveur : le JSON GeoNames reste hors du
            bundle client. Questionnaire une question par ecran (17 dec. 2026). */}
        <EstimateQuestionnaire places={getLuxembourgPlaces()} tarifs={tarifs} mention={textesEstimation(locale as "fr" | "en" | "de").formulaire.mention} explications={explications} />
        <OpenSearches locale={locale} className="mt-20" />
        <FaqSection pageKey="estimer" locale={locale} className="mt-20" />
      </div>
    </div>
    </>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(EstimatePage, ["common", "disclaimer", "estimate_form", "estimate_questionnaire", "rgpd"]);
