import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ALL_MANDATE_SLUGS, mandateKey } from "@/lib/mandates";
import { FadeInOnScroll } from "@/components/ui/FadeInOnScroll";
import { GabaritTexte } from "@/components/layout/GabaritTexte";
import { IntentAnswer, IntentSections, intentMetadata, rubriquesIntent } from "@/components/seo/IntentSections";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { OpenSearches } from "@/components/searches/OpenSearches";
import { TexteEntier } from "@/components/ui/NomPropre";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return intentMetadata(locale, "sell");
}

export default async function SellPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "page_sell" });
  const tMandate = await getTranslations({ locale, namespace: "mandate_common" });
  const sellableMandates = ALL_MANDATE_SLUGS.filter((m) => m !== "recherche");

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/vendre" />
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large">
        <header className="mb-14 max-w-4xl">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 t-h1">
            {t("title")}
          </h1>
          <IntentAnswer locale={locale} intent="sell" />
          <p className="lecture mt-5 text-base leading-relaxed text-ink-mid sm:text-lg">
            {t("intro")}
          </p>
        </header>

        <GabaritTexte
          locale={locale}
          rubriques={[
            { id: "etapes", label: t("steps_title") },
            { id: "mandats", label: t("choose_mandate") },
            { id: "estimation", label: t("estimate_title") },
            ...(await rubriquesIntent(locale, "sell", "vendre")),
          ]}
        >
        {/* Steps */}
        <FadeInOnScroll>
        <section className="mb-20">
          <h2 id="etapes" className="t-h2 mb-6 scroll-mt-32">{t("steps_title")}</h2>
          <ol className="grid gap-6 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            {(["one", "two", "three"] as const).map((s, i) => (
              <li
                key={s}
                className="rounded-xl border border-line bg-bg-soft p-6"
              >
                <span className="font-display text-5xl font-black gold-text">
                  0{i + 1}
                </span>
                <h3 className="mt-4 t-h3">
                  {t(`step_${s}_title`)}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-mid">
                  <TexteEntier texte={t(`step_${s}_text`)} />
                </p>
              </li>
            ))}
          </ol>
        </section>
        </FadeInOnScroll>

        {/* Mandates picker */}
        <FadeInOnScroll>
        <section className="mb-16">
          <h2 id="mandats" className="t-h2 mb-6 scroll-mt-32">
            {t("choose_mandate")}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {sellableMandates.map((slug) => {
              return (
                <Link
                  key={slug}
                  href={`/mandats/${slug}`}
                  className="group flex flex-col gap-3 rounded-xl border border-line bg-bg p-6 transition-colors hover:border-gold"
                >
                  <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-deep">
                    {tMandate(`label_${mandateKey(slug)}`)}
                  </p>
                  <p className="font-display text-3xl font-black gold-text">
                    {tMandate(`rate_${mandateKey(slug)}`)}
                  </p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
                    {tMandate("rate_label")}
                  </p>
                  <span className="mt-auto text-xs text-ink-mid group-hover:text-gold">
                    {t("see_mandate")} →
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
        </FadeInOnScroll>

        {/* Estimate CTA */}
        <FadeInOnScroll>
        <section className="rounded-2xl border border-gold/40 bg-gradient-to-br from-bg-soft via-bg to-bg-soft p-8 sm:p-12">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-center">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
                {t("estimate_eyebrow")}
              </p>
              <h2 id="estimation" className="mt-2 t-h2 scroll-mt-32">
                {t("estimate_title")}
              </h2>
              <p className="mt-3 text-base text-ink-mid">{t("estimate_text")}</p>
              <p className="mt-3 text-sm text-ink-mid">
                <Link href="/services/estimer/immeuble-de-rapport" className="underline underline-offset-4 hover:text-ink">
                  {t("immeuble_link")}
                </Link>
              </p>
            </div>
            <Link
              href="/services/estimer"
              className="gold-shine-bg inline-flex items-center justify-center gap-2 self-start rounded-full px-6 py-3 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-bg-contrast transition-transform hover:scale-[1.02] lg:self-end"
            >
              {t("estimate_cta")} →
            </Link>
          </div>
        </section>
        </FadeInOnScroll>

        <OpenSearches locale={locale} />
        <IntentSections locale={locale} intent="sell" faqKey="vendre" />
        </GabaritTexte>
      </div>
    </div>
    </>
  );
}
