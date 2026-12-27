import type { Metadata } from "next";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalLayout } from "@/components/legal/LegalLayout";
import { TarifsVisite } from "@/components/legal/TarifsVisite";
import { honoraires } from "@/lib/legal/honoraires";
import { TARIFS_EN_TABLEAU } from "@/lib/legal/tableau-honoraires";
import { remplirTarifs } from "@/lib/estimation/tarifs-visite";
import { tarifsPublics } from "@/lib/estimation/tarifs-visite-publics";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
type Locale = keyof typeof honoraires;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata(locale, "fees", "/legal/honoraires");
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const data = honoraires[locale as Locale] ?? honoraires.fr;
  // Tarifs de la visite sans projet de vente : reglages du jour, toujours ecrits « X € HT + TVA 17 % ».
  const tarifs = await tarifsPublics();
  // Le paragraphe des tarifs (lu tel quel par Elena) devient ici un bloc clair, juste apres la section Estimation.
  const parle = (p: string) => p.includes("{tarif_appartement}");
  const langue = locale === "en" || locale === "de" ? locale : "fr";
  const tg = await getTranslations({ locale, namespace: "gabarit" });
  const sections = data.sections.map((s, i) => ({
    ...s,
    tableau: TARIFS_EN_TABLEAU[i],
    paragraphs: s.paragraphs.filter((p) => !parle(p)).map((p) => remplirTarifs(p, tarifs, locale)),
    suite: s.paragraphs.some(parle) ? <TarifsVisite langue={langue} tarifs={tarifs} /> : undefined,
  }));
  return (
    <>
      <PageBreadcrumb locale={locale} path="/legal/honoraires" />
    <LegalLayout
      eyebrow={data.eyebrow}
      title={data.title}
      updatedAt={data.updatedAt}
      sommaire={tg("sommaire")}
      pdfFile="MAPA_Honoraires.pdf"
      pdfLabel={data.pdfLabel}
      intro={data.intro}
      sections={sections}
      copyright={data.copyright}
    />
    </>
  );
}
