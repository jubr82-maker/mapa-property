import type { Metadata } from "next";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { luxembourgCommunes, regionsInternationales } from "@/lib/markets";
import { FadeInOnScroll } from "@/components/ui/FadeInOnScroll";
import { DisclaimerLegal } from "@/components/ui/DisclaimerLegal";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { ExploreLinks } from "@/components/seo/ExploreLinks";
import { GabaritTexte } from "@/components/layout/GabaritTexte";
import { indexableCities } from "@/lib/city-indexing";
import { fetchAllPropertiesWithCover } from "@/lib/data";
import { cityForPlace } from "@/lib/internal-links";
import { TexteEntier } from "@/components/ui/NomPropre";
import { nomPays } from "@/lib/geo/pays";
import { anneeCopyright } from "@/lib/legal/annee-copyright";
import type { Locale } from "@/lib/types";

// Nov. 2026 (audit SEO) : chaque commune pointe vers sa page de ville quand
// elle existe (nom ou alias, cityForPlace ; pas de renvoi vers la page d'une
// autre localite, controle du 13/11/2026), sinon
// vers la liste des biens filtree sur la commune. Plus aucun lien vers
// la liste filtree par pays et ville, adresses bloquees par robots.txt.
function communeHref(commune: string): string {
  const page = cityForPlace(commune);
  return page ? `/villes/${page.slug}` : `/biens?city=${encodeURIComponent(commune)}`;
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata(locale, "markets", "/services/marches-actifs");
}

async function ActiveMarketsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: "markets_page" });
  const tLiens = await getTranslations({ locale, namespace: "explore" });

  return (
    <>
      <PageBreadcrumb locale={locale} path="/services/marches-actifs" />
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large">
        <header className="mb-14 max-w-3xl">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 t-h1">
            <TexteEntier texte={t("title")} />
          </h1>
        </header>

        {/* 27 dec. 2026 : meme sommaire que les pages legales. Les deux listes
            sont l'une sous l'autre, pour que la rubrique lue soit exacte. */}
        <GabaritTexte
          locale={locale}
          rubriques={[
            { id: "luxembourg", label: nomPays("LU", locale as Locale) },
            { id: "international", label: "International" },
            { id: "marches-par-ville", label: tLiens("title_cities") },
          ]}
        >
        {/* Founding text — section 13 du brief */}
        <FadeInOnScroll>
        <section className="mb-16 max-w-3xl space-y-4 text-base leading-relaxed text-ink-mid">
          <p className="t-h3">
            {t("found_p1")}
          </p>
          <p>{t("found_p2")}</p>
          <p><TexteEntier texte={t("found_p3")} /></p>
          <p><TexteEntier texte={t("found_p4")} /></p>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">
            {t("found_source", { year: anneeCopyright() })}
          </p>
        </section>
        </FadeInOnScroll>

        <FadeInOnScroll>
        <div className="grid gap-10">
          {/* Luxembourg */}
          <section className="rounded-xl border border-line bg-bg p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 id="luxembourg" className="t-h2 scroll-mt-32">
                {nomPays("LU", locale as Locale)}
              </h2>
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-gold-deep">
                {t("lu_coverage")}
              </span>
            </div>
            <p className="mt-3 text-sm text-ink-mid"><TexteEntier texte={t("lu_text")} /></p>
            <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3 xl:grid-cols-4">
              {luxembourgCommunes.map((c) => (
                <li key={c}>
                  <Link
                    href={communeHref(c)}
                    className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-mid hover:text-gold"
                  >
                    {c}
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          {/* International */}
          <section className="rounded-xl border border-line bg-bg p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 id="international" className="t-h2 scroll-mt-32">
                International
              </h2>
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-gold-deep">
                {t("intl_coverage")}
              </span>
            </div>
            <p className="mt-3 text-sm text-ink-mid"><TexteEntier texte={t("intl_text")} /></p>
            <ul className="mt-6 space-y-4">
              {regionsInternationales(locale).map((r) => (
                <li key={r.region}>
                  <span className="block font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
                    {r.region}
                  </span>
                  <span className="mt-1 block text-sm text-ink-mid">
                    {r.cities.join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        </FadeInOnScroll>

        {/* Sprint juridique : disclaimer unifie sous les tableaux de
            donnees STATEC/Observatoire (remplace l'ancienne mention custom). */}
        <DisclaimerLegal className="mt-12" />
        {/* Maillage (oct. 2026) : les pages villes. Nov. 2026 (controle
            Google du 13/11) : seulement les villes indexables (toutes celles
            du Luxembourg, et les villes etrangeres qui ont un bien publie,
            comme Algarve et Metz), jamais une page en noindex. */}
        <section id="marches-par-ville" className="mt-16 scroll-mt-32 border-t border-line pt-10">
          <ExploreLinks cities={indexableCities(await fetchAllPropertiesWithCover())} showAllCities={false} />
        </section>
        </GabaritTexte>
      </div>
    </div>
    </>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(ActiveMarketsPage, ["disclaimer"]);
