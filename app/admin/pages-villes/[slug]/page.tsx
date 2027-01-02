import { Retour } from "@/app/admin/_k/Retour";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { CityExperienceForm } from "@/components/admin/cities/CityExperienceForm";
import { CityPhotos, type AdminCityPhoto } from "@/components/admin/cities/CityPhotos";
import { PageHeader, Section } from "@/components/admin/pilotage/ui";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { safeError } from "@/lib/security/safe-log";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { getCityBySlug } from "@/lib/cities";
import type { CityExperienceRow } from "@/lib/city-experience";
import { CITY_LANGS } from "@/lib/city-page-text";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { TexteEntier } from "@/components/ui/NomPropre";

export const dynamic = "force-dynamic";

export default async function CityPageAdmin({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdminPage();
  const { slug } = await params;
  const city = getCityBySlug(slug);
  if (!city) notFound();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_city_pages" });
  const supabase = await createSupabaseServerClient();
  const [text, photos] = await Promise.all([
    supabase.from("city_experiences").select("text_fr, text_en, text_de").eq("city_slug", city.slug).maybeSingle(),
    supabase.from("city_photos").select("id, url, hidden, alt_fr, alt_en, alt_de").eq("city_slug", city.slug).order("hidden").order("position").order("created_at").limit(200),
  ]);
  const row = text.data as CityExperienceRow | null;
  const missing = sqlAbsent(text.error) || sqlAbsent(photos.error);
  // Panne de lecture : jamais un formulaire vide a la place du texte enregistre (I206).
  const panne = missing ? null : (text.error ?? photos.error);
  if (panne) {
    console.error("[admin/pages-villes] lecture impossible", safeError(panne));
    return (
      <>
        <AidePage route="/admin/pages-villes/[slug]" />
        <LectureImpossible parent="/admin/pages-villes" erreur={panne} />
      </>
    );
  }

  return (
    <>
    <AidePage route="/admin/pages-villes/[slug]" />
    <div className="space-y-10">
      <Retour parent="/admin/pages-villes" />
      <PageHeader eyebrow={t("eyebrow")} title={city.name.fr} intro={t("city_intro")} />
      <p className="flex flex-wrap gap-4 text-sm">
        {CITY_LANGS.map((l) => (
          <a key={l} href={`/${l}/villes/${city.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-ink underline underline-offset-4 hover:no-underline">
            {t("see_page", { lang: t(`lang_${l}`) })}
          </a>
        ))}
      </p>
      {missing ? (
        <p className="rounded-xl border border-red-600/60 bg-red-600/10 p-4 text-sm font-semibold text-red-800"><TexteEntier texte={t("table_missing")} /> <ErreurExpliquee cle="site.table_absente" suite /></p>
      ) : (
        <>
          <Section title={t("experience_title")} intro={t("experience_intro")}>
            <CityExperienceForm slug={city.slug} initial={{ fr: row?.text_fr ?? "", en: row?.text_en ?? "", de: row?.text_de ?? "" }} />
          </Section>
          <Section title={t("photos_title")} intro={t("photos_intro")}>
            <CityPhotos slug={city.slug} photos={(photos.data as AdminCityPhoto[] | null) ?? []} />
          </Section>
        </>
      )}
    </div>
    </>
  );
}
