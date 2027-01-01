import type { Metadata } from "next";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { fetchLatestInterestRatesStrict } from "@/lib/data";
import { SimulatorTabs } from "@/components/simulators/SimulatorTabs";
import { RatesTable } from "@/components/simulators/RatesTable";
import { DisclaimerLegal } from "@/components/ui/DisclaimerLegal";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
// Taux BCE (nov. 2026) : page regeneree au plus une fois par jour, et tout
// de suite quand la veille enregistre un nouveau mois (lib/pilotage/bce.ts).
// Avant : page figee au deploiement (revalidate false).
export const revalidate = 86400;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata(locale, "simulators", "/services/simulateurs");
}

async function SimulatorsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const rates = await fetchLatestInterestRatesStrict();
  const t = await getTranslations({ locale, namespace: "simulators_page" });

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/simulateurs" />
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large">
        <header className="mb-10">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 t-h1">
            {t("title")}
          </h1>
          <p className="lecture mt-5 text-base leading-relaxed text-ink-mid">
            {t("intro")}
          </p>
        </header>

        <SimulatorTabs rates={rates} />

        <RatesTable row={rates} locale={locale} className="mt-14" />

        {/* Sprint juridique : disclaimer unifie sous les chiffres calcules
            (remplace l'ancienne mention custom simulators_page.disclaimer_*). */}
        <DisclaimerLegal className="mt-12" />
      </div>
    </div>
    </>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(SimulatorsPage, ["disclaimer", "simulators"]);
