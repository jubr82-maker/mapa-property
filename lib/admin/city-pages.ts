// Admin « Pages villes » (etape 1B, dec. 2026) : unicite de chaque page ville
// mesuree sur le texte REEL de la page (textes du depot, biens, recherches,
// questions publiees et experience saisie par Julien). Serveur seulement.
import { getTranslations } from "next-intl/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cities, type City } from "@/lib/cities";
import { isCityIndexable } from "@/lib/city-indexing";
import type { CityExperienceRow } from "@/lib/city-experience";
import { CITY_LANGS, cityPageText, type CityLang } from "@/lib/city-page-text";
import { leastUniqueFirst, measureUniqueness, type Uniqueness } from "@/lib/city-uniqueness";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { fetchPublishedPropertiesFresh } from "@/lib/data";
import { cityFaqKey } from "@/lib/faq/keys";
import { cityForProperty } from "@/lib/internal-links";
import { fetchPublicSearches, searchCitySlugs } from "@/lib/searches/data";
import { pickLang } from "@/lib/types";

export type CityPageRow = {
  slug: string;
  city: City;
  indexable: boolean;
  /** La plus basse des trois langues (tri et couleur). */
  score: number;
  words: number;
  byLang: Record<CityLang, Uniqueness>;
  filled: Record<CityLang, boolean>;
  photos: number;
  properties: number;
};

export type CityPagesView = { rows: CityPageRow[]; tableMissing: boolean; partial: boolean };

export async function loadCityPages(supabase: SupabaseClient): Promise<CityPagesView> {
  let partial = false;
  const [texts, photos, faqs, properties, searches, longByLang] = await Promise.all([
    supabase.from("city_experiences").select("city_slug, text_fr, text_en, text_de"),
    supabase.from("city_photos").select("city_slug").eq("hidden", false).limit(1000),
    supabase.from("faqs").select("page_key, question_fr, answer_fr, question_en, answer_en, question_de, answer_de").eq("published", true).like("page_key", "ville:%").limit(1000),
    fetchPublishedPropertiesFresh().catch(() => {
      partial = true;
      return [];
    }),
    fetchPublicSearches().catch(() => {
      partial = true;
      return [];
    }),
    Promise.all(CITY_LANGS.map(async (l) => [l, longTextOf(await getTranslations({ locale: l, namespace: "seo_long" }))] as const)).then((e) => new Map(e)),
  ]);
  // Table absente (SQL pas lance) et panne de lecture ne se disent pas pareil (I206).
  const tableMissing = sqlAbsent(texts.error) || sqlAbsent(photos.error);
  if (faqs.error || (texts.error && !sqlAbsent(texts.error)) || (photos.error && !sqlAbsent(photos.error))) partial = true;
  const textBy = new Map(((texts.data as ({ city_slug: string } & CityExperienceRow)[] | null) ?? []).map((r) => [r.city_slug, r]));
  const photosBy = new Map<string, number>();
  for (const p of (photos.data as { city_slug: string }[] | null) ?? []) photosBy.set(p.city_slug, (photosBy.get(p.city_slug) ?? 0) + 1);
  const faqRows = (faqs.data as Record<string, string | null>[] | null) ?? [];
  const propsBy = new Map<string, typeof properties>();
  for (const p of properties) {
    const slug = cityForProperty(p)?.slug;
    if (slug) propsBy.set(slug, [...(propsBy.get(slug) ?? []), p]);
  }

  const extra = (c: City, l: CityLang): string[] =>
    [
      ...(c.slug === "luxembourg-ville" ? (longByLang.get(l) ?? []) : []),
      textBy.get(c.slug)?.[`text_${l}`],
      ...(propsBy.get(c.slug) ?? []).slice(0, 12).map((p) => pickLang(p, "title", l)),
      ...searches.filter((s) => s.status === "published" && searchCitySlugs(s.communes).includes(c.slug)).slice(0, 4).map((s) => s[`title_${l}`]),
      ...faqRows.filter((f) => f.page_key === cityFaqKey(c.slug)).flatMap((f) => [f[`question_${l}`], f[`answer_${l}`]]),
    ].filter((s): s is string => Boolean(s));

  const measured = Object.fromEntries(CITY_LANGS.map((l) => [l, new Map(measureUniqueness(cities.map((c) => cityPageText(c, l, extra(c, l)))).map((u) => [u.slug, u]))])) as Record<CityLang, Map<string, Uniqueness>>;

  const rows = cities.map((c): CityPageRow => {
    const byLang = Object.fromEntries(CITY_LANGS.map((l) => [l, measured[l].get(c.slug)!])) as Record<CityLang, Uniqueness>;
    const row = textBy.get(c.slug);
    const count = propsBy.get(c.slug)?.length ?? 0;
    return {
      slug: c.slug,
      city: c,
      indexable: isCityIndexable(c, count),
      score: Math.min(...CITY_LANGS.map((l) => byLang[l].score)),
      words: Math.min(...CITY_LANGS.map((l) => byLang[l].words)),
      byLang,
      filled: Object.fromEntries(CITY_LANGS.map((l) => [l, Boolean(row?.[`text_${l}`]?.trim())])) as Record<CityLang, boolean>,
      photos: photosBy.get(c.slug) ?? 0,
      properties: count,
    };
  });
  return { rows: leastUniqueFirst(rows), tableMissing, partial };
}

function longTextOf(t: { has: (k: string) => boolean; raw: (k: string) => unknown }): string[] {
  if (!t.has("city_luxembourg_ville")) return [];
  return (t.raw("city_luxembourg_ville") as { h2: string; p: string[] }[]).flatMap((s) => [s.h2, ...s.p]);
}
