import type { Metadata } from "next";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { fetchLatestInterestRates } from "@/lib/data";
import { effectiveRates, formatRateMonth } from "@/lib/rates";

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
  // Title et description propres (oct. 2026) : la page heritait de ceux de
  // l'accueil (contenu en double signale par pnpm test:seo).
  return seoPageMetadata(locale, "yield", "/services/rendement-locatif");
}

export default async function RendementLocatifPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "rendement_locatif" });
  const { month: rateMonth } = effectiveRates(await fetchLatestInterestRates());

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/rendement-locatif" />
    <article className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-2 xl:gap-x-24">
        <div>
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
          {t("eyebrow")}
        </p>
        <h1 className="mt-2 t-h1">
          {t("title")}
        </h1>
        <p className="mt-6 text-base leading-relaxed text-ink-mid md:text-lg">
          {t("intro")}
        </p>
        <ul className="mt-6 space-y-3 text-base text-ink-mid">
          <li>
            <Link href="/services/simulateurs" className="underline underline-offset-4 hover:text-ink">
              {t("simulator_link")}
            </Link>
          </li>
          <li>
            <Link href="/services/estimer/immeuble-de-rapport" className="underline underline-offset-4 hover:text-ink">
              {t("immeuble_link")}
            </Link>
          </li>
        </ul>
        </div>

        <div className="rounded-2xl bg-bg-soft p-8">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-deep">
            {t("coming_label")}
          </p>
          <h2 className="mt-2 t-h2">
            {t("coming_title")}
          </h2>
          <ul className="mt-4 space-y-2 text-sm text-ink-mid">
            <li>· {t("feature_1")}</li>
            <li>· {t("feature_2")}</li>
            <li>· {t("feature_3")}</li>
            <li>· {t("feature_4")}</li>
          </ul>
          <Link
            href="/contact"
            className="mt-6 inline-flex items-center gap-2 rounded-full border border-gold/60 px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-gold-text hover:border-gold hover:text-gold-text"
          >
            {t("cta")} →
          </Link>
        </div>

        <p className="font-mono text-[10px] lg:col-span-2 uppercase tracking-[0.2em] text-ink-soft">
          {t("source", { month: formatRateMonth(rateMonth, locale) })}
        </p>
      </div>
    </article>
    </>
  );
}
