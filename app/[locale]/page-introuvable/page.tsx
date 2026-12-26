// Page introuvable servie en HTML complet (serie 6, 26 dec. 2026).
//
// Pourquoi une page a part : quand une page appelle notFound() pendant le
// rendu, Next.js 16 repond bien 404, mais le HTML envoye est une coquille
// vide ; la page introuvable n'apparait qu'une fois le JavaScript charge
// (le rendu serveur de React n'execute pas les limites d'erreur). Pour une
// adresse inconnue, proxy.ts sert donc CETTE page, preparee a l'avance dans
// chaque langue (menu, pied de page, h1, recherche, liens), avec le statut
// 404 (lib/page-introuvable.ts). Aucune lecture de la requete ici.
//
// Adresse jamais liee ; proxy.ts ne s'execute pas sur elle (matcher). Une
// visite directe la recoit avec le statut 200 et « noindex ».
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ContenuIntrouvable, metadataIntrouvablePour } from "@/components/not-found/PageIntrouvable";

// Trois langues seulement (generateStaticParams de la mise en page).
export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return metadataIntrouvablePour(locale);
}

export default async function PageIntrouvablePreparee({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ContenuIntrouvable locale={locale} />;
}
