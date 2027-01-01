import { setRequestLocale, getTranslations } from "next-intl/server";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { BorrowingCapacitySimulator } from "@/components/simulators/BorrowingCapacitySimulator";
import { fetchLatestInterestRatesStrict } from "@/lib/data";
import { pageAlternates } from "@/lib/seo";

import { withSocial } from "@/lib/seo-page-meta";
import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "borrowing_capacity" });
  return withSocial(locale, {
    title: t("meta_title"),
    description: t("meta_description"),
    alternates: pageAlternates(locale, "/services/capacite-emprunt"),
  });
}

async function CapaciteEmpruntPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "borrowing_capacity" });
  const rates = await fetchLatestInterestRatesStrict();

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/capacite-emprunt" />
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

        <BorrowingCapacitySimulator rates={rates} />
      </div>
    </div>
    </>
  );
}

// Etape 0 (dec. 2026, quotas Vercel) : la page ne lit ni l'adresse ni les
// cookies ; elle etait rendue a chaque visite pour afficher le dernier taux
// BCE. Desormais ISR 30 jours, regeneree des qu'un nouveau mois de taux
// arrive (lib/pilotage/bce.ts, RATE_PAGES).
export const revalidate = 2592000;

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(CapaciteEmpruntPage, ["borrowing_capacity"]);
