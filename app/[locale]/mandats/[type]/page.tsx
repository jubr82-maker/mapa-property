import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { notFound } from "next/navigation";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { GabaritTexte } from "@/components/layout/GabaritTexte";
import { Link } from "@/i18n/navigation";
import { ALL_MANDATE_SLUGS, MANDATES, mandateKey, type MandateType } from "@/lib/mandates";
import { LU_PLACES } from "@/lib/geo/lu-localities";
import { ContactForm } from "@/components/forms/ContactForm";
import { BackButton } from "@/components/ui/BackButton";
import { TexteEntier } from "@/components/ui/NomPropre";
import { LienMarcheOffmarket } from "@/components/offmarket/LienMarcheOffmarket";
import { OpenSearches } from "@/components/searches/OpenSearches";
import { pageAlternates } from "@/lib/seo";
import { withSocial } from "@/lib/seo-page-meta";
import { IntentAnswer, IntentSections, intentMetadata, rubriquesIntent } from "@/components/seo/IntentSections";

// Types fixes : une adresse inconnue repond 404 sans rendu ni cache ISR
// (oct. 2026, quotas Vercel).
export const dynamicParams = false;

export function generateStaticParams() {
  return ALL_MANDATE_SLUGS.flatMap((type) =>
    ["fr", "en", "de"].map((locale) => ({ locale, type })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; type: string }>;
}) {
  const { locale, type } = await params;
  if (!ALL_MANDATE_SLUGS.includes(type as MandateType)) return {};
  // Mandat de recherche : page d'intention (lib/intent-pages.ts).
  if (type === "recherche") return intentMetadata(locale, "search");
  const t = await getTranslations({
    locale,
    namespace: `mandate_${mandateKey(type as MandateType)}`,
  });
  return withSocial(locale, {
    // Etape 0 : titre Google dedie (30 a 60 caracteres) s'il existe.
    title: `${t.has("meta_title") ? t("meta_title") : t("title")}, MAPA Property`,
    // Meta description propre (oct. 2026), 155 caracteres au plus ; le
    // texte d'introduction affiche reste inchange.
    description: t("meta_description"),
    alternates: pageAlternates(locale, `/mandats/${type}`),
  });
}

async function MandatePage({
  params,
}: {
  params: Promise<{ locale: string; type: string }>;
}) {
  const { locale, type } = await params;
  if (!ALL_MANDATE_SLUGS.includes(type as MandateType)) notFound();
  setRequestLocale(locale);

  const config = MANDATES[type as MandateType];
  const tTitle = await getTranslations({ locale, namespace: `mandate_${mandateKey(config.slug)}` });
  return (
    <>
      <PageBreadcrumb locale={locale} path={`/mandats/${config.slug}`} current={tTitle("title")} />
      <MandateContent config={config} locale={locale} />
    </>
  );
}

// 27 et 30 dec. 2026 : aucune carte, aucun cadre, aucun filet. Les sections se
// separent par l'espace seulement.
const SECTION = "mt-20 lg:mt-24";
const COLONNES: Record<number, string> = {
  3: "sm:grid-cols-2 xl:grid-cols-3",
  4: "sm:grid-cols-2 xl:grid-cols-4",
};

async function MandateContent({ config, locale }: { config: (typeof MANDATES)[MandateType]; locale: string }) {
  const cle = mandateKey(config.slug);
  const t = await getTranslations({ locale, namespace: `mandate_${cle}` });
  const tCommon = await getTranslations({ locale, namespace: "mandate_common" });
  const recherche = config.slug === "recherche";
  // 27 dec. 2026 : meme sommaire que les pages legales.
  const rubriques = [
    { id: "pourquoi", label: tCommon("highlights") },
    { id: "inclus", label: tCommon("included_title") },
    ...(recherche ? [] : [{ id: "pack-video", label: tCommon("pack_title") }]),
    { id: "quand", label: t("when_title") },
    ...(recherche ? [{ id: "avance", label: t("advance_title") }] : []),
    { id: "contact-form", label: tCommon("form_eyebrow") },
    ...(recherche ? await rubriquesIntent(locale, "search", "mandat-recherche") : []),
  ];

  return (
    <article className="pt-24 pb-20 lg:pt-32">
      <div className="page-cadre">
        <BackButton fallback="/" className="mb-6" />

        <header className="mb-14 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start lg:gap-16">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-text">
              {tCommon("eyebrow")}
            </p>
            <h1 className="mt-2 t-h1">
              {t("title")}
            </h1>
            {recherche && (
              <IntentAnswer
                locale={locale}
                intent="search"
                className="mt-4 max-w-3xl text-base leading-relaxed text-ink sm:text-lg"
              />
            )}
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-ink-mid sm:text-lg">
              <TexteEntier texte={t("intro")} />
            </p>
            {/* Nov. 2026 (controle Google du 13/11) : lien vers les
                recherches en cours depuis le mandat de recherche. */}
            {recherche && (
              <p className="mt-4">
                <Link href="/recherches" className="inline-flex min-h-11 items-center text-base text-ink underline decoration-line underline-offset-4 transition-colors hover:text-gold-deep">
                  {tCommon("searches_link")}
                </Link>
              </p>
            )}
            {recherche && (
              <p className="mt-1">
                <LienMarcheOffmarket locale={locale} />
              </p>
            )}
          </div>

          {/* Honoraires : aucun cadre, aucun filet. */}
          <aside className="min-w-0" data-mandat-honoraires>
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-ink-soft">
              {tCommon("rate_label")}
            </p>
            <p className="mt-2 font-display text-5xl font-black leading-none tracking-tight gold-text lg:text-6xl">
              {tCommon(`rate_${cle}`)}
            </p>
            <p className="mt-3 text-sm text-ink-mid"><TexteEntier texte={tCommon(`note_${cle}`)} /></p>
            <dl className="mt-6 space-y-4 text-sm">
              <Stat label={tCommon("duration_label")} value={recherche ? tCommon("duration_recherche") : tCommon("duration_value")} />
              <Stat
                label={tCommon("included_label")}
                value={`${config.servicesIncluded}\u00a0${tCommon("services")}`}
              />
            </dl>
          </aside>
        </header>

        <GabaritTexte locale={locale} rubriques={rubriques}>
        <section>
          <h2 id="pourquoi" className="t-h2 scroll-mt-32">
            {tCommon("highlights")}
          </h2>
          <ol className={`mt-8 grid grid-cols-1 gap-x-8 gap-y-10 ${COLONNES[config.highlights]}`} data-mandat-atouts>
            {Array.from({ length: config.highlights }).map((_, i) => (
              <li key={i} className="min-w-0">
                <span aria-hidden className="block font-display text-3xl font-black leading-none gold-text">
                  0{i + 1}
                </span>
                <h3 className="mt-3 font-display text-xl font-semibold leading-snug text-ink hyphens-auto">
                  <TexteEntier texte={t(`highlight_${i + 1}_title`)} />
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-mid">
                  <TexteEntier texte={t(`highlight_${i + 1}_text`)} />
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section className={`${SECTION} grid grid-cols-1 gap-x-16 gap-y-12 ${config.servicesExcluded > 0 ? "md:grid-cols-2" : ""}`}>
          <div>
            <h2 id="inclus" className="t-h3 scroll-mt-32">
              {tCommon("included_title")}
            </h2>
            <ul className={`mt-5 ${config.servicesExcluded > 0 ? "space-y-3" : "grid gap-x-16 gap-y-3 md:grid-cols-2"}`}>
              {Array.from({ length: config.servicesIncluded }).map((_, i) => (
                <li key={i} className="flex items-start gap-3 text-base leading-relaxed text-ink">
                  <span aria-hidden className="font-bold text-gold-text">
                    ✓
                  </span>
                  <span className="min-w-0"><TexteEntier texte={t(`service_${i + 1}`)} /></span>
                </li>
              ))}
            </ul>
          </div>

          {config.servicesExcluded > 0 && (
            <div>
              <h2 className="t-h3">
                {tCommon("excluded_title")}
              </h2>
              <ul className="mt-5 space-y-3">
                {Array.from({ length: config.servicesExcluded }).map((_, i) => (
                  <li key={i} className="flex items-start gap-3 text-base leading-relaxed text-ink-mid">
                    <span aria-hidden className="text-ink-soft">
                      ×
                    </span>
                    <span className="min-w-0"><TexteEntier texte={t(`excluded_${i + 1}`)} /></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Pack Video, mandats de vente seulement. Decision de Julien du 30 dec.
            2026 : deduit des honoraires, sauf avec un mandat autonome. */}
        {!recherche && (
          <section className={SECTION} data-mandat-pack-video>
            <h2 id="pack-video" className="t-h2 scroll-mt-32">{tCommon("pack_title")}</h2>
            <dl className="mt-6 max-w-2xl space-y-4 text-base leading-relaxed sm:text-lg">
              {([1, 2, 3, 4] as const).map((n) => (
                <div key={n} className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
                  <dt className="text-ink">{tCommon(`pack_line_${n}_label`)}</dt>
                  <dd className="font-semibold text-ink">{tCommon(`pack_line_${n}_price`)}</dd>
                </div>
              ))}
            </dl>
            <p className="lecture mt-6 text-base leading-relaxed text-ink-mid sm:text-lg">
              <TexteEntier texte={tCommon(config.slug === "autonome" ? "pack_autonome" : "pack_conditions")} />
            </p>
          </section>
        )}

        <section className={SECTION}>
          <h2 id="quand" className="t-h2 scroll-mt-32">
            {t("when_title")}
          </h2>
          <p className="lecture mt-4 text-base leading-relaxed text-ink-mid sm:text-lg">
            <TexteEntier texte={t("when_text")} />
          </p>
        </section>

        {recherche && (
          <section className={SECTION}>
            <h2 id="avance" className="t-h2 scroll-mt-32">{t("advance_title")}</h2>
            <div className="lecture mt-4 space-y-4 text-base leading-relaxed text-ink-mid sm:text-lg">
              <p><TexteEntier texte={t("advance_p1")} /></p>
              <p><TexteEntier texte={t("advance_p2")} /></p>
              <p><TexteEntier texte={t("advance_p3")} /></p>
            </div>
          </section>
        )}

        {/* Comparer les mandats, avec la recommandation (NAV9) sur toutes
            les pages sauf /mandats/exclusif. Boutons : bordure cuivre, sans
            halo ; survol fond cuivre et texte sapin. Le mandat de la page
            courante est exclu (filter). */}
        <section className={SECTION}>
          {config.slug !== "exclusif" && (
            <div className="mb-10">
              <h2 className="t-h3">{tCommon("reco_label")}</h2>
              <p className="lecture mt-3 text-base leading-relaxed text-ink-mid">
                <TexteEntier texte={tCommon("reco_text")} />
              </p>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 md:gap-4">
            <span className="font-mono text-sm uppercase tracking-[0.2em] text-ink-soft">
              {tCommon("compare")}
            </span>
            {ALL_MANDATE_SLUGS.filter((s) => s !== config.slug).map((s) => (
              <Link
                key={s}
                href={`/mandats/${s}`}
                className="inline-flex min-h-11 items-center rounded-full border border-gold px-5 py-2.5 font-mono text-xs font-medium uppercase tracking-[0.18em] text-ink transition-colors hover:bg-gold hover:text-bg-contrast md:px-7 md:py-3 md:text-sm"
                data-comparator-pill
              >
                {tCommon(`label_${mandateKey(s)}`)}
              </Link>
            ))}
          </div>
        </section>

        <section id="contact-form" className={`${SECTION} scroll-mt-24`}>
          <header className="mb-8">
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-text">
              {tCommon("form_eyebrow")}
            </p>
            <h2 className="mt-2 t-h2">
              {tCommon(`cta_${cle}`)}
            </h2>
            <p className="mt-3 text-base text-ink-mid">{tCommon("form_subtitle")}</p>
          </header>
          <ContactForm
            type={config.formType}
            source={`mandate:${config.slug}`}
            defaultMessage={tCommon(`message_${cle}`)}
            luPlaces={LU_PLACES}
          />
        </section>
        {recherche && (
          <div className="mt-20 lg:mt-24">
            <OpenSearches locale={locale} sansCadre />
            <IntentSections locale={locale} intent="search" faqKey="mandat-recherche" />
          </div>
        )}
        </GabaritTexte>
      </div>
    </article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-xs uppercase tracking-[0.2em] text-ink-soft">
        {label}
      </dt>
      <dd className="mt-1 leading-relaxed text-ink"><TexteEntier texte={value} /></dd>
    </div>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(MandatePage, ["common", "form", "rgpd"]);
