import Image from "next/image";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ContactReveal } from "@/components/contact-reveal";
import { pageAlternates, personJulien } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { BROKER_POSITION } from "@/lib/legal/broker-position";
import { anneeCopyright } from "@/lib/legal/annee-copyright";

import { withSocial } from "@/lib/seo-page-meta";
import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { TexteEntier } from "@/components/ui/NomPropre";
// Sprint IA-TRANSPARENCE : portrait local optimise (webp, cadrage buste),
// remplace l'ancienne photo distante sbUrl("photos","IMG_2461.jpg").
const JULIEN_PORTRAIT_SRC = "/images/julien-brebion-2026-portrait.webp";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about_page" });
  return withSocial(locale, {
    // Titre Google descriptif (oct. 2026) ; le slogan reste le titre visible.
    title: t("meta_title"),
    description: t("intro"),
    alternates: pageAlternates(locale, "/qui-sommes-nous"),
  });
}

async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "about_page" });
  const brokerPosition =
    BROKER_POSITION[locale as keyof typeof BROKER_POSITION] ?? BROKER_POSITION.fr;

  return (
    <>
      <PageBreadcrumb locale={locale} path="/qui-sommes-nous" />
      {/* Julien Brebion : entite Person (portrait affiche ci-dessous). */}
      <JsonLd data={personJulien(locale, { image: JULIEN_PORTRAIT_SRC })} />
    <article className="pt-24 lg:pt-32">
      <div className="page-cadre">
        <header className="mb-14">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          {/* Etape 0 (dec. 2026) : titre principal explicite (qui, quoi, ou) ;
              la devise de l'agence devient le sous-titre. */}
          <h1 className="mt-4 t-h1">
            <span className="block">{t("h1_agency_line1")}</span>{" "}
            <span className="block gold-text">{t("h1_agency_line2")}</span>
          </h1>
          <p className="mt-5 font-display text-xl font-bold text-ink sm:text-2xl">
            {t("h1_line1")} {t("h1_line2")}
          </p>
        </header>

        {/* Story */}
        <section className="mb-16 grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <div className="space-y-6 text-base leading-relaxed text-ink-mid sm:text-lg">
            <p className="font-display text-xl font-bold text-ink sm:text-2xl">
              {t("para_1")}
            </p>
            <p>{t("para_2")}</p>
            <p>{t("para_3")}</p>
            <p><TexteEntier texte={t("para_4")} /></p>
            <p>{t("para_5")}</p>
          </div>

          <aside className="lg:sticky lg:top-32">
            <div className="overflow-hidden rounded-2xl border border-gold/40 bg-bg-soft">
              <div className="relative aspect-[3/4]">
                <Image
                  src={JULIEN_PORTRAIT_SRC}
                  alt={t("portrait_alt")}
                  fill
                  sizes="(min-width: 1024px) 320px, 50vw"
                  priority
                  unoptimized
                  className="object-cover"
                />
              </div>
              <div className="p-5">
                <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-deep">
                  {t("director_label")}
                </p>
                <p className="mt-2 font-display text-xl font-bold text-ink">
                  {/* Etape 0 : lien vers la page auteur. */}
                  <Link href="/auteur/julien-brebion" className="underline-offset-4 hover:underline">
                    Julien Brebion
                  </Link>
                </p>
                <p className="text-sm text-ink-mid">Real Estate Director</p>
                <div className="mt-4">
                  <ContactReveal variant="sidebar" align="left" />
                </div>
              </div>
            </div>
          </aside>
        </section>

        {/* Où nous intervenons */}
        <section className="mb-16">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("coverage_eyebrow")}
          </p>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-ink-mid sm:text-lg">
            <TexteEntier texte={t("coverage_text")} />
          </p>
        </section>

        {/* Positionnement broker international : source unique
            lib/legal/broker-position.ts, mission "positionnement broker
            international". Prolonge la section couverture ci-dessus sans en
            dupliquer le contenu. */}
        <section className="mb-16">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {brokerPosition.title}
          </p>
          <div className="mt-4 max-w-3xl space-y-4 text-base leading-relaxed text-ink-mid sm:text-lg">
            {brokerPosition.paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="mb-20 rounded-2xl border border-gold/40 bg-gradient-to-br from-bg-soft via-bg to-bg-soft p-10 text-center sm:p-14">
          <p className="font-display text-3xl font-black leading-tight text-ink sm:text-4xl">
            {t("cta_title")}
          </p>
          <Link
            href="/contact"
            className="gold-shine-bg mt-6 inline-flex items-center gap-2 rounded-full px-8 py-4 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-bg-contrast transition-transform hover:scale-[1.02]"
          >
            {t("cta_button")} →
          </Link>
        </section>

        {/* Founding text & copyright */}
        <p className="mb-8 text-[11px] leading-relaxed text-ink-soft">
          {t("copyright", { year: anneeCopyright() })}
        </p>
      </div>
    </article>
    </>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(AboutPage, ["contact"]);
