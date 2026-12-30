import type { Metadata } from "next";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalLayout } from "@/components/legal/LegalLayout";
import { rgpd } from "@/lib/legal/rgpd";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
type Locale = keyof typeof rgpd;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata(locale, "privacy", "/legal/rgpd");
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const data = rgpd[locale as Locale] ?? rgpd.fr;
  const tg = await getTranslations({ locale, namespace: "gabarit" });
  return (
    <>
      <PageBreadcrumb locale={locale} path="/legal/rgpd" />
    <LegalLayout
      eyebrow={data.eyebrow}
      title={data.title}
      updatedAt={data.updatedAt}
      sommaire={tg("sommaire")}
      imprimer={tg("imprimer")}
      intro={data.intro}
      sections={data.sections}
      copyright={data.copyright}
    />
    </>
  );
}
