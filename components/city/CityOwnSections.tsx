// Sections propres a MAPA Property d'une page ville (etape 1B, dec. 2026) :
// experience ecrite par Julien, photos de la commune, biens vendus et loues
// par l'agence (biens publics seulement), prix de l'Observatoire de
// l'Habitat. Une donnee manque : la section ne s'affiche pas. Composants
// serveur, textes dans messages (namespace city_page).
import Image from "next/image";
import { formatWithUnit } from "@/lib/format/numbers";
import { Valeur } from "@/components/ui/Valeur";
import { getTranslations } from "next-intl/server";
import { PropertyCard } from "@/components/property/PropertyCard";
import type { CityExperience } from "@/lib/city-experience";
import type { CityLang } from "@/lib/city-page-text";
import { isOptimizedImageSrc } from "@/lib/image-hosts";
import { OBSERVATOIRE_URL, OBSERVATOIRE_YEAR, type ObservatoirePrice } from "@/lib/observatoire-city";
import type { fetchCityPropertiesStrict } from "@/lib/data";
import { TexteEntier } from "@/components/ui/NomPropre";

type CityProperty = Awaited<ReturnType<typeof fetchCityPropertiesStrict>>[number];

export async function CityExperienceSection({ locale, city, experience }: { locale: CityLang; city: string; experience: CityExperience }) {
  const { paragraphs, photos } = experience;
  if (!paragraphs.length && !photos.length) return null;
  const t = await getTranslations({ locale, namespace: "city_page" });
  return (
    <section className="mt-12" data-city-experience>
      <h2 className="t-h2"><TexteEntier texte={paragraphs.length ? t("experience_title") : t("photos_title", { city })} /></h2>
      {paragraphs.length ? (
        <div className="mt-4 space-y-4 text-base leading-relaxed text-ink-mid sm:text-lg">
          {paragraphs.map((p, i) => (
            <p key={i} className="whitespace-pre-line break-words">
              <TexteEntier texte={p} />
            </p>
          ))}
        </div>
      ) : null}
      {photos.length ? (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {photos.map((p, i) => (
            <li key={p.id}>
              <Image
                src={p.url}
                width={p.width}
                height={p.height}
                alt={p.alt ?? t("photo_alt", { city, n: i + 1 })}
                sizes="(min-width: 40rem) 360px, 100vw"
                unoptimized={!isOptimizedImageSrc(p.url)}
                className="h-auto w-full rounded-lg"
              />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export async function CityPricesSection({ locale, title, prices }: { locale: CityLang; title: string; prices: ObservatoirePrice[] }) {
  if (!prices.length) return null;
  const t = await getTranslations({ locale, namespace: "city_page" });
  return (
    <section className="mt-12 rounded-lg border border-line bg-bg-soft p-6" data-city-prices>
      <h2 className="t-h2"><TexteEntier texte={title} /></h2>
      <dl className="mt-6 grid gap-6 sm:grid-cols-2">
        {prices.map((p) => (
          <div key={p.kind} className="min-w-0">
            <dt className="text-sm leading-relaxed text-ink-mid">{t(`price_${p.kind}`)}</dt>
            <dd className="mt-1 font-display text-2xl font-bold text-ink"><Valeur texte={formatWithUnit(p.avg, "€/m²", locale, { maxDecimals: 0 })} /></dd>
            {p.count ? <dd className="mt-1 text-xs text-ink-soft">{t(p.kind.startsWith("asking") ? "count_ads" : "count_sales", { count: p.count })}</dd> : null}
          </div>
        ))}
      </dl>
      <p className="mt-6 text-xs leading-relaxed text-ink-soft">
        {t("prices_source", { year: String(OBSERVATOIRE_YEAR) })}{" "}
        <a href={OBSERVATOIRE_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-gold-text">
          data.public.lu
        </a>
      </p>
    </section>
  );
}

/** Biens vendus ou loues par l'agence, encore publics sur le site. */
export function CityClosedSection({ locale, title, properties, kind }: { locale: CityLang; title: string; properties: CityProperty[]; kind: "sold" | "rented" }) {
  if (!properties.length) return null;
  return (
    <section className="mt-16" data-city-closed={kind}>
      <h2 className="t-h2"><TexteEntier texte={title} /></h2>
      <ul className="mt-6 grid gap-5 sm:grid-cols-2">
        {properties.slice(0, 6).map((p) => (
          <li key={p.id}>
            <PropertyCard property={p} locale={locale} />
          </li>
        ))}
      </ul>
    </section>
  );
}
