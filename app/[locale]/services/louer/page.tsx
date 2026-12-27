import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { GabaritTexte } from "@/components/layout/GabaritTexte";
import { IntentAnswer, IntentSections, intentMetadata, rubriquesIntent } from "@/components/seo/IntentSections";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return intentMetadata(locale, "rent");
}

export default async function RentPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "page_rent" });

  const cards = [
    { key: "find", href: "/biens?transaction=rent" },
    { key: "list", href: "/contact?subject=mise-en-location" },
    { key: "manage", href: "/contact?subject=gestion-locative" },
  ] as const;

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/louer" />
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large">
        <header className="mb-14 max-w-4xl">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 t-h1">
            {t("title")}
          </h1>
          <IntentAnswer locale={locale} intent="rent" />
          <p className="lecture mt-5 text-base leading-relaxed text-ink-mid sm:text-lg">
            {t("intro")}
          </p>
        </header>

        <GabaritTexte locale={locale} rubriques={[{ id: "projet", label: t("cards_title") }, ...(await rubriquesIntent(locale, "rent", "louer"))]}>
        <h2 id="projet" className="t-h2 mb-6 scroll-mt-32">{t("cards_title")}</h2>
        <div className="grid gap-5 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          {cards.map((c) => (
            <Link
              key={c.key}
              href={c.href}
              className="group flex flex-col gap-4 rounded-xl border border-line bg-bg p-6 transition-colors hover:border-gold"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-deep">
                {t(`${c.key}_label`)}
              </span>
              <h3 className="font-display text-2xl font-bold leading-tight text-ink group-hover:text-gold-deep">
                {t(`${c.key}_title`)}
              </h3>
              <p className="text-sm leading-relaxed text-ink-mid">
                {t(`${c.key}_text`)}
              </p>
              <span className="mt-auto font-mono text-[11px] uppercase tracking-[0.2em] text-gold-deep group-hover:text-gold">
                {t("learn_more")} →
              </span>
            </Link>
          ))}
        </div>

        <p className="lecture mt-12 border-l-2 border-gold pl-5 text-base leading-relaxed text-ink-mid">
          {t("legal_notice")}
        </p>

        <IntentSections locale={locale} intent="rent" faqKey="louer" />
        </GabaritTexte>
      </div>
    </div>
    </>
  );
}
