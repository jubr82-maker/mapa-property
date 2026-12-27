import type { Metadata } from "next";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { WaitlistForm } from "@/components/forms/WaitlistForm";
import { adminLuPlaces } from "@/lib/admin/property-location";
import { SignatureLine } from "@/components/ui/SignatureLine";
import { pageAlternates } from "@/lib/seo";

import { withSocial } from "@/lib/seo-page-meta";
import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "waitlist_page" });
  return withSocial(locale, {
    title: `${t("title")}, MAPA Property`,
    // Meta description propre (oct. 2026), 155 caracteres au plus ; le
    // paragraphe d'introduction affiche reste inchange.
    description: t("meta_description"),
    alternates: pageAlternates(locale, "/liste-attente"),
    // Nov. 2026 (audit SEO) : page de formulaire, sans contenu a indexer.
    robots: { index: false, follow: true },
  });
}

async function WaitlistPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "waitlist_page" });

  return (
    <>
      <PageBreadcrumb locale={locale} path="/liste-attente" />
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large grid grid-cols-1 gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-x-24">
        <header className="lg:sticky lg:top-32 lg:self-start">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 t-h1">{t("title")}</h1>
          <SignatureLine />
          <p className="mt-4 text-base leading-relaxed text-ink-mid sm:text-lg">
            {t("intro")}
          </p>
        </header>
        <WaitlistForm places={adminLuPlaces()} />
      </div>
    </div>
    </>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(WaitlistPage, ["form", "waitlist_page"]);
