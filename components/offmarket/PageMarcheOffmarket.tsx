// Page « Le marché off-market » (30 dec. 2026) : un seul rendu pour les trois
// adresses (une par langue). Mise en page des pages juridiques, sans date :
// sommaire, impression, aucun cadre ni filet.
import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LegalLayout } from "@/components/legal/LegalLayout";
import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { typographie } from "@/lib/format/typographie";
import { CHEMINS_MARCHE, MARCHE_OFFMARKET, cheminMarche, type LangueMarche } from "@/lib/offmarket/marche";
import { localizedAlternates } from "@/lib/seo";

/** Titre, description, adresse canonique et hreflang ; la page y ajoute les balises de partage. */
export async function balisesMarche(locale: string): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "seo_pages" });
  return { title: t("offmarket_market.title"), description: t("offmarket_market.description"), alternates: localizedAlternates(locale, CHEMINS_MARCHE) };
}

export async function PageMarcheOffmarket({ locale, chemin }: { locale: string; chemin: string }) {
  // Adresse d'une autre langue : le proxy redirige deja (301) ; secours ici.
  if (cheminMarche(locale) !== chemin) permanentRedirect(`/${locale}${cheminMarche(locale)}`);
  setRequestLocale(locale);
  const c = MARCHE_OFFMARKET[locale as LangueMarche] ?? MARCHE_OFFMARKET.fr;
  const tg = await getTranslations({ locale, namespace: "gabarit" });
  return (
    <>
      <PageBreadcrumb locale={locale} path={chemin} />
      <LegalLayout eyebrow={c.eyebrow} title={c.title} sommaire={tg("sommaire")} imprimer={tg("imprimer")} intro={c.intro} sections={c.sections}>
        <div className="mt-14" data-marche-fin>
          <p className="lecture t-h3">{typographie(c.fin)}</p>
          <Link
            href="/mandats/recherche"
            className="mt-6 inline-flex min-h-11 items-center rounded-full bg-ink px-6 py-3 text-[15px] font-semibold text-bg transition-opacity hover:opacity-85 print:hidden"
          >
            {c.bouton}
          </Link>
        </div>
      </LegalLayout>
    </>
  );
}
