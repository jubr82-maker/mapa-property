import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { notFound } from "next/navigation";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { GabaritTexte } from "@/components/layout/GabaritTexte";
import { Link } from "@/i18n/navigation";
import { ALL_MANDATE_SLUGS, MANDATES, type MandateType } from "@/lib/mandates";
import { LU_PLACES } from "@/lib/geo/lu-localities";
import { ContactForm } from "@/components/forms/ContactForm";
import { BackButton } from "@/components/ui/BackButton";
import { TexteEntier } from "@/components/ui/NomPropre";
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
    namespace: `mandate_${type.replace("-", "_")}`,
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
  const tTitle = await getTranslations({ locale, namespace: `mandate_${config.slug.replace("-", "_")}` });
  return (
    <>
      <PageBreadcrumb locale={locale} path={`/mandats/${config.slug}`} current={tTitle("title")} />
      <MandateContent config={config} locale={locale} />
    </>
  );
}

async function MandateContent({ config, locale }: { config: (typeof MANDATES)[MandateType]; locale: string }) {
  const t = await getTranslations({ locale, namespace: `mandate_${config.slug.replace("-", "_")}` });
  const tCommon = await getTranslations({ locale, namespace: "mandate_common" });
  const recherche = config.slug === "recherche";
  // 27 dec. 2026 : meme sommaire que les pages legales.
  const rubriques = [
    { id: "pourquoi", label: tCommon("highlights") },
    { id: "inclus", label: tCommon("included_title") },
    { id: "quand", label: t("when_title") },
    ...(recherche ? [{ id: "avance", label: t("advance_title") }] : []),
    { id: "contact-form", label: tCommon("form_eyebrow") },
    ...(recherche ? await rubriquesIntent(locale, "search", "mandat-recherche") : []),
  ];

  return (
    <article className="pt-24 lg:pt-32">
      <div className="page-cadre">
        <BackButton fallback="/" className="mb-6" />

        {/* NAV9 : recommandation mandat exclusif — sur tous les mandats
            SAUF /mandats/exclusif. Encadré or discret, italique léger,
            ≤ 3 lignes (label texte, pas d'emoji — règle projet). */}
        {config.slug !== "exclusif" && (
          <div className="mb-8 rounded-lg border border-gold/40 bg-gold/5 px-4 py-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-deep">
              {tCommon("reco_label")}
            </p>
            <p className="mt-1 text-sm italic leading-relaxed text-ink-mid">
              {tCommon("reco_text")}
            </p>
          </div>
        )}

        {/* Hero */}
        <header className="mb-14 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-end">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
              {tCommon("eyebrow")}
            </p>
            <h1 className="mt-2 t-h1">
              {t("title")}
            </h1>
            {config.slug === "recherche" && (
              <IntentAnswer
                locale={locale}
                intent="search"
                className="mt-4 max-w-xl text-base leading-relaxed text-ink sm:text-lg"
              />
            )}
            <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-mid sm:text-lg">
              {t("intro")}
            </p>
            {/* Nov. 2026 (controle Google du 13/11) : lien vers les
                recherches en cours depuis le mandat de recherche. */}
            {config.slug === "recherche" && (
              <p className="mt-4">
                <Link href="/recherches" className="inline-flex min-h-11 items-center text-base text-ink underline decoration-line underline-offset-4 transition-colors hover:text-gold-deep">
                  {tCommon("searches_link")}
                </Link>
              </p>
            )}
          </div>

          <aside className="rounded-2xl border border-gold/40 bg-gradient-to-br from-bg-soft via-bg to-bg-soft p-6">
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-deep">
              {tCommon("rate_label")}
            </p>
            <p className="mt-2 font-display text-5xl font-black tracking-tight gold-text">
              {config.rate}
            </p>
            <p className="mt-1 text-xs text-ink-soft">{config.rateNote}</p>
            <div className="mt-4 grid gap-2 border-t border-line pt-4 text-sm">
              <Stat label={tCommon("duration_label")} value={config.duration} />
              <Stat
                label={tCommon("included_label")}
                value={`${config.servicesIncluded} ${tCommon("services")}`}
              />
            </div>
          </aside>
        </header>

        <GabaritTexte locale={locale} rubriques={rubriques}>
        {/* ZONE : le mandat en detail (highlights + inclus/exclus regroupes
            dans un seul bloc borde, pour une lecture en diagonale sans
            empiler des sections isolees de meme poids visuel). */}
        <section className="mb-16 rounded-2xl border border-line p-6 sm:p-8 lg:p-10">
          <h2 id="pourquoi" className="scroll-mt-32 font-mono text-xs uppercase tracking-[0.3em] text-ink-soft">
            {tCommon("highlights")}
          </h2>
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 sm:[&>:last-child:nth-child(odd)]:col-span-2">
            {Array.from({ length: config.highlights }).map((_, i) => (
              <li
                key={i}
                className="rounded-xl border border-line bg-bg-soft p-6"
              >
                <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-deep">
                  0{i + 1}
                </span>
                <h3 className="mt-2 t-h3">
                  <TexteEntier texte={t(`highlight_${i + 1}_title`)} />
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-mid">
                  <TexteEntier texte={t(`highlight_${i + 1}_text`)} />
                </p>
              </li>
            ))}
          </ul>

          <div className="mt-10 grid gap-6 border-t border-line pt-10 xl:grid-cols-2">
            <div className="rounded-xl border border-line bg-bg p-6">
              <h3 id="inclus" className="scroll-mt-32 font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
                {tCommon("included_title")}
              </h3>
              <ul className="mt-5 space-y-2.5">
                {Array.from({ length: config.servicesIncluded }).map((_, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm text-ink-mid">
                    <span aria-hidden className="mt-0.5 text-gold-deep">
                      ✓
                    </span>
                    <span><TexteEntier texte={t(`service_${i + 1}`)} /></span>
                  </li>
                ))}
              </ul>
            </div>

            {config.servicesExcluded > 0 && (
              <div className="rounded-xl border border-line bg-bg-soft p-6">
                <h3 className="font-mono text-xs uppercase tracking-[0.3em] text-ink-soft">
                  {tCommon("excluded_title")}
                </h3>
                <ul className="mt-5 space-y-2.5">
                  {Array.from({ length: config.servicesExcluded }).map((_, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-3 text-sm text-ink-soft"
                    >
                      <span aria-hidden className="mt-0.5">
                        ×
                      </span>
                      <span><TexteEntier texte={t(`excluded_${i + 1}`)} /></span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        {/* ZONE : pourquoi ce mandat (process + avance sur frais recherche
            regroupes dans le meme bloc, plutot que deux sections isolees). */}
        <section className="mb-16 rounded-2xl border border-line bg-bg p-8">
          <h2 id="quand" className="t-h2 scroll-mt-32">
            {t("when_title")}
          </h2>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-ink-mid">
            {t("when_text")}
          </p>

          {config.slug === "recherche" && (
            <div className="mt-10 border-t border-line pt-10">
              <h3 id="avance" className="t-h3 scroll-mt-32">{t("advance_title")}</h3>
              <div className="mt-3 max-w-3xl space-y-3 text-base leading-relaxed text-ink-mid">
                <p>{t("advance_p1")}</p>
                <p>{t("advance_p2")}</p>
                <p>{t("advance_p3")}</p>
              </div>
            </div>
          )}
        </section>

        {/* ZONE : comparer et demarrer.
            SPRINT0 : Comparator agrandi 2x + bordure lime mur sur les pills.
            Auparavant : pills compactes border-line. Maintenant : padding
            20px 32px / text-base / bordure 2px lime / hover background lime
            + texte sapin. Le mandat de la page courante est exclu (filter). */}
        <div className="mb-16 flex flex-wrap items-center gap-4 text-base">
          <span className="font-mono text-sm uppercase tracking-[0.2em] text-ink-soft">
            {tCommon("compare")}
          </span>
          {ALL_MANDATE_SLUGS.filter((s) => s !== config.slug).map((s) => (
            <Link
              key={s}
              href={`/mandats/${s}`}
              className="halo-accent rounded-xl px-4 py-2.5 font-mono text-xs font-medium uppercase tracking-[0.18em] text-ink transition-colors md:px-8 md:py-5 md:text-base"
              style={{
                // CORRECTION 3 : bordure discrete 1px rgba lime 0.4 (vs 2px
                // solid #CFE542 vif) + .halo-accent unifie au halo accueil.
                border: "1px solid rgba(207, 229, 66, 0.4)",
              }}
              data-comparator-pill
            >
              {tCommon(`label_${s.replace("-", "_")}`)}
            </Link>
          ))}
        </div>

        {/* Form */}
        <section
          id="contact-form"
          className="mb-20 scroll-mt-32 rounded-2xl border border-gold/40 bg-bg-soft p-6 sm:p-12 lg:p-8 xl:p-12"
        >
          <header className="mb-8 max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
              {tCommon("form_eyebrow")}
            </p>
            <h2 className="mt-2 t-h2">
              {config.formCta}
            </h2>
            <p className="mt-3 text-base text-ink-mid">{tCommon("form_subtitle")}</p>
          </header>
          <ContactForm
            type={config.formType}
            source={`mandate:${config.slug}`}
            defaultMessage={config.defaultMessage}
            luPlaces={LU_PLACES}
          />
        </section>
        {config.slug === "recherche" && (
          <div className="mb-20">
            <OpenSearches locale={locale} />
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
    <div className="flex items-baseline justify-between gap-3">
      <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
        {label}
      </span>
      <span className="font-display text-sm font-bold text-ink">{value}</span>
    </div>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(MandatePage, ["common", "form", "rgpd"]);
