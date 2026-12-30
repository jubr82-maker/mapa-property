// Adresse allemande de la page « Le marché off-market ».
import type { Metadata } from "next";
import { PageMarcheOffmarket, balisesMarche } from "@/components/offmarket/PageMarcheOffmarket";
import { withSocial } from "@/lib/seo-page-meta";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return withSocial(locale, await balisesMarche(locale));
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  return <PageMarcheOffmarket locale={locale} chemin="/off-market/off-market-immobilien" />;
}
