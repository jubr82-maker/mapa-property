import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { STATUTS } from "@/lib/admin/aide/statuts";
import { PageHeader, Pill, Section, Stat, Table, Td } from "@/components/admin/pilotage/ui";
import { loadCityPages, type CityPageRow } from "@/lib/admin/city-pages";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { cities } from "@/lib/cities";
import { CITY_LANGS } from "@/lib/city-page-text";
import { LOW_UNIQUENESS, SHORT_PAGE_WORDS } from "@/lib/city-uniqueness";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { NomPropre, TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

// Gestion > Pages villes (etape 1B, dec. 2026) : unicite de chaque page ville,
// les moins uniques en premier, en rouge.
export default async function CityPagesAdmin() {
  await requireAdminPage();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_city_pages" });
  const { rows, tableMissing, partial } = await loadCityPages(await createSupabaseServerClient());
  const shown = rows.filter((r) => r.indexable);
  const hidden = rows.filter((r) => !r.indexable);
  const name = (slug: string | null) => cities.find((c) => c.slug === slug)?.name.fr ?? "";
  const tone = (r: CityPageRow) => (r.score < LOW_UNIQUENESS ? "critical" : r.words < SHORT_PAGE_WORDS ? "warning" : "ok");

  const table = (list: CityPageRow[]) => (
    <Table head={[t("col_city"), t("col_score"), t("col_closest"), t("col_words"), t("col_experience"), t("col_photos"), t("col_action")]} nums={[5]}>
      {list.map((r) => {
        const worst = CITY_LANGS.map((l) => r.byLang[l]).sort((a, b) => b.resemblance - a.resemblance)[0];
        return (
          <tr key={r.slug} data-city-row={r.slug} className={tone(r) === "critical" ? "bg-red-600/5" : undefined}>
            <Td>
              <span className={`font-semibold ${tone(r) === "critical" ? "text-red-700" : ""}`}><NomPropre texte={r.city.name.fr} /></span>
            </Td>
            <Td>
              <span className="flex flex-wrap gap-1">
                {CITY_LANGS.map((l) => (
                  <Pill key={l} tone={r.byLang[l].score < LOW_UNIQUENESS ? "critical" : "ok"}>
                    {t("score_lang", { lang: l.toUpperCase(), score: r.byLang[l].score })}
                  </Pill>
                ))}
              </span>
            </Td>
            <Td>{worst.closest ? t("closest", { percent: worst.resemblance, city: name(worst.closest) }) : t("closest_none")}</Td>
            <Td>{r.words < SHORT_PAGE_WORDS ? <Pill tone="warning">{t("words_short", { count: r.words })}</Pill> : t("words", { count: r.words })}</Td>
            <Td>
              {CITY_LANGS.some((l) => r.filled[l]) ? (
                <Pill tone={CITY_LANGS.every((l) => r.filled[l]) ? "ok" : "warning"}>{CITY_LANGS.filter((l) => r.filled[l]).map((l) => l.toUpperCase()).join(" ")}</Pill>
              ) : (
                t("experience_empty")
              )}
            </Td>
            <Td num>{r.photos}</Td>
            <Td>
              <Link href={`/admin/pages-villes/${r.slug}`} className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4 hover:no-underline">
                {t("open")}
              </Link>
            </Td>
          </tr>
        );
      })}
    </Table>
  );

  return (
    <>
    <AidePage route="/admin/pages-villes" />
    <div className="space-y-10">
      <PageHeader eyebrow={t("eyebrow")} title={t("title")} intro={t("intro")} />
      {tableMissing ? <p className="rounded-xl border border-red-600/60 bg-red-600/10 p-4 text-sm font-semibold text-red-800"><TexteEntier texte={t("table_missing")} /> <ErreurExpliquee cle="site.table_absente" suite /></p> : null}
      {partial ? <p className="rounded-xl border border-amber-500/60 bg-amber-500/10 p-4 text-sm text-amber-900">{t("partial")} <ErreurExpliquee cle="commun.lecture" suite /></p> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Stat label={t("stat_low")} value={shown.filter((r) => r.score < LOW_UNIQUENESS).length} hint={t("stat_low_hint", { score: LOW_UNIQUENESS })} tone="critical" />
        <Stat label={t("stat_short")} value={shown.filter((r) => r.words < SHORT_PAGE_WORDS).length} hint={t("stat_short_hint", { count: SHORT_PAGE_WORDS })} tone="warning" />
        <Stat label={t("stat_filled")} value={t("stat_filled_value", { done: shown.filter((r) => r.filled.fr).length, total: shown.length })} />
      </div>
      <p className="flex flex-wrap gap-x-6 text-sm text-ink">
        <StatutExplique statut="page_ville.unique"><Pill tone="ok">{STATUTS["page_ville.unique"].nom}</Pill></StatutExplique>
        <StatutExplique statut="page_ville.trop_proche"><Pill tone="critical">{STATUTS["page_ville.trop_proche"].nom}</Pill></StatutExplique>
        <StatutExplique statut="page_ville.courte"><Pill tone="warning">{STATUTS["page_ville.courte"].nom}</Pill></StatutExplique>
      </p>
      <Section title={t("section_shown")} intro={t("section_shown_intro")}>
        {table(shown)}
      </Section>
      {hidden.length ? (
        <Section title={t("section_hidden")} intro={t("section_hidden_intro")}>
          {table(hidden)}
        </Section>
      ) : null}
    </div>
    </>
  );
}
