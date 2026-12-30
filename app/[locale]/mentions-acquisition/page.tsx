import type { Metadata } from "next";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ContactReveal } from "@/components/contact-reveal";
import { GabaritTexte } from "@/components/layout/GabaritTexte";
import { pageAlternates } from "@/lib/seo";
import { anneeCopyright } from "@/lib/legal/annee-copyright";
import { miseAJour } from "@/lib/legal/date-mise-a-jour";
import { Link } from "@/i18n/navigation";

import { withSocial } from "@/lib/seo-page-meta";
import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: "mentions_acquisition",
  });
  return withSocial(locale, {
    title: t("meta_title"),
    description: t("meta_description"),
    robots: {
      index: true,
      follow: true,
    },
    alternates: pageAlternates(locale, "/mentions-acquisition"),
  });
}

async function MentionsAcquisitionPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({
    locale,
    namespace: "mentions_acquisition",
  });

  const SECTIONS = [
    { titleKey: "s1_title", bodyKey: "s1_body" },
    { titleKey: "s2_title", bodyKey: "s2_body" },
    { titleKey: "s3_title", bodyKey: "s3_body" },
    { titleKey: "s4_title", bodyKey: "s4_body" },
    { titleKey: "s5_title", bodyKey: "s5_body" },
    { titleKey: "s6_title", bodyKey: "s6_body" },
    { titleKey: "s7_title", bodyKey: "s7_body" },
    { titleKey: "s8_title", bodyKey: "s8_body" },
  ] as const;

  return (
    <>
      <PageBreadcrumb locale={locale} path="/mentions-acquisition" />
    <article className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28" data-page-juridique>
      <div className="page-large">
        <header className="mb-12 lg:mb-16" data-entete-juridique>
          <p
            className="font-mono text-xs uppercase tracking-[0.3em]"
            style={{ color: "var(--gold-text)" }}
          >
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 t-h1">
            {t("title")}
          </h1>
          <p className="mt-3 text-[15px] text-ink-soft">
            {miseAJour("mentions-acquisition", locale === "en" || locale === "de" ? locale : "fr", t("modifie_le"))}
          </p>
          <p className="mt-1 text-[15px] text-ink-soft">
            {t("updated_at")}
          </p>
          <p className="lecture mt-6 text-lg leading-relaxed text-ink-mid">
            {t("intro")}
          </p>
        </header>

        <GabaritTexte
          locale={locale}
          rubriques={[
            ...SECTIONS.map((s) => ({ id: s.titleKey, label: t(s.titleKey) })),
            { id: "societe", label: t("company_block_title") },
            { id: "contact", label: t("contact_block_title") },
          ]}
        >
        <div className="space-y-12 lg:space-y-14">
          {SECTIONS.map((s) => (
            <section
              key={s.titleKey}
              id={s.titleKey}
              className="grid scroll-mt-32 gap-x-12 gap-y-4 text-[17px] leading-relaxed text-ink-mid xl:grid-cols-[15rem_minmax(0,1fr)]"
            >
              <h2 className="t-h3">
                {t(s.titleKey)}
              </h2>
              <p className="lecture whitespace-pre-line">{t(s.bodyKey)}</p>
            </section>
          ))}
        </div>

        {/* Bloc société MAPA SYNERGY Sàrl */}
        <section id="societe" className="mt-14 scroll-mt-32 border-t border-line pt-8">
          <h2 className="t-h3">
            {t("company_block_title")}
          </h2>
          <ul className="mt-3 space-y-1 font-mono text-xs text-ink-mid">
            <li>
              <span className="text-ink-soft">{t("company_name_label")} :</span>{" "}
              <strong className="text-ink">MAPA SYNERGY Sàrl</strong>
            </li>
            {/* Audit I43 : registre, TVA et autorisation seulement dans les
                mentions legales (regle du projet). */}
            <li>
              <Link href="/legal/mentions-legales" className="underline underline-offset-4 hover:text-gold-text">
                {t("company_numbers_link")}
              </Link>
            </li>
          </ul>
        </section>

        {/* Bloc contact */}
        <section id="contact" className="mt-10 scroll-mt-32 border-t border-line pt-8">
          <h2 className="t-h3">
            {t("contact_block_title")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-mid">
            {t("contact_block_intro")}
          </p>
          <div className="mt-4">
            <ContactReveal variant="full" align="left" />
          </div>
        </section>

        <p className="mt-12 font-mono text-[11px] leading-relaxed text-ink-soft">
          {t("copyright", { year: anneeCopyright() })}
        </p>
        </GabaritTexte>
      </div>
    </article>
    </>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(MentionsAcquisitionPage, ["contact"]);
