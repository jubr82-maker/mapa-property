// /off-market/arcova — sous-section ARCOVA (brief V3 CHANTIER 6).
// ARCOVA n'apparaît plus dans le header principal : il devient une
// page de sous-section accessible depuis /off-market.
import type { Metadata } from "next";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { setRequestLocale } from "next-intl/server";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { fetchOffmarketListStrict } from "@/lib/data";
import { OtherOffmarket } from "@/components/offmarket/OtherOffmarket";
import { TexteEntier } from "@/components/ui/NomPropre";
import { cheminMarche } from "@/lib/offmarket/marche";

// Nov. 2026 : la page montre les opportunites off-market publiees ;
// revalidation a la demande (app/admin/offmarket/actions.ts), minuterie de
// secours de 30 jours comme la liste (quotas Vercel).
export const revalidate = 2592000;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata(locale, "arcova", "/off-market/arcova");
}

export default async function OffmarketArcovaPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  // Base en panne : exception, la page precedente est gardee.
  const list = await fetchOffmarketListStrict(locale);
  return (
    <>
      <PageBreadcrumb locale={locale} path="/off-market/arcova" />
      <ArcovaContent />
      {/* Nov. 2026 : opportunites off-market publiees (cartes de la liste). */}
      <div className="page-cadre">
        <OtherOffmarket list={list} currentId={null} locale={locale} showArcova={false} />
      </div>
    </>
  );
}

function ArcovaContent() {
  const t = useTranslations("arcova");
  return (
    <div className="page-cadre py-32 lg:py-40">
      <Link
        href="/off-market"
        className="mb-6 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.3em] text-ink-soft transition-colors hover:text-gold"
      >
        <span aria-hidden>←</span> {t("back")}
      </Link>
      <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-line px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.3em] text-ink-mid">
        <LockIcon /> {t("eyebrow")}
      </div>
      <h1 className="t-h1">
        {t("title")}
      </h1>
      <p className="lecture mt-6 text-lg leading-relaxed text-ink-mid"><TexteEntier texte={t("intro")} /></p>

      {/* 27 dec. 2026 : deux colonnes a partir de 1024 px. */}
      <div className="mt-14 grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-2 xl:gap-x-24">
      <div className="space-y-12">
      {/* Section : Le problème du off-market non régulé */}
      <section>
        <h2 className="t-h3"><TexteEntier texte={t("problem_title")} /></h2>
        {/* 31 dec. 2026 : chiffre source, avec le lien vers la page qui cite les sources. */}
        <p className="mt-4 text-base leading-relaxed text-ink-mid">
          <TexteEntier texte={t("problem_figure")} />{" "}
          <Link href={cheminMarche(useLocale())} className="text-ink underline decoration-line underline-offset-4 transition-colors hover:text-gold-deep">
            {t("problem_figure_link")}
          </Link>
        </p>
        <p className="mt-4 text-base leading-relaxed text-ink-mid"><TexteEntier texte={t("problem_text")} /></p>
      </section>

      {/* Section : Les conséquences */}
      <section>
        <h2 className="t-h3">{t("consequences_title")}</h2>
        <ul className="mt-4 space-y-3 text-base leading-relaxed text-ink-mid">
          <li className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />{t("consequences_item_1")}</li>
          <li className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />{t("consequences_item_2")}</li>
          <li className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />{t("consequences_item_3")}</li>
          <li className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />{t("consequences_item_4")}</li>
          <li className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />{t("consequences_item_5")}</li>
          <li className="flex gap-3"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />{t("consequences_item_6")}</li>
        </ul>
      </section>

      {/* Paragraphe transition : valorisation */}
      <p className="text-base leading-relaxed text-ink-mid"><TexteEntier texte={t("valuation_text")} /></p>
      </div>

      <div className="space-y-12">
      {/* Section : La réponse ARCOVA */}
      <section>
        <h2 className="t-h3">{t("response_title")}</h2>
        <p className="mt-4 text-base leading-relaxed text-ink-mid">{t("response_text")}</p>
      </section>

      {/* Section : Ce qu'ARCOVA protège, pour chaque profil */}
      <section>
        <h2 className="t-h3">{t("protect_title")}</h2>
        <ul className="mt-4 space-y-4 text-base leading-relaxed text-ink-mid">
          <li>
            <span className="font-display font-bold text-ink">{t("protect_owners_label")}</span>
            <span className="text-ink-mid"> : {t("protect_owners_text")}</span>
          </li>
          <li>
            <span className="font-display font-bold text-ink">{t("protect_brokers_label")}</span>
            <span className="text-ink-mid"> : {t("protect_brokers_text")}</span>
          </li>
          <li>
            <span className="font-display font-bold text-ink">{t("protect_buyers_label")}</span>
            <span className="text-ink-mid"> : <TexteEntier texte={t("protect_buyers_text")} /></span>
          </li>
        </ul>
      </section>

      {/* Note finale en evidence : fond cuivre tres clair, sans filet */}
      <div className="rounded-lg bg-gold/10 p-6">
        <p className="text-base leading-relaxed text-ink">{t("platform_note")}</p>
      </div>
      </div>
      </div>

      <div className="mt-12 rounded-lg border border-line bg-bg-soft p-8">
        <h2 className="t-h3">{t("waitlist_title")}</h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-mid">{t("waitlist_text")}</p>
        {/* Sprint UI-MAI : bouton "Demander une invitation". Bug constate
            par Julien : bg-navy + text-white etait illisible en mode
            sombre car le token --navy s'inverse (#1F221A sapin en clair
            -> #F0E6CC creme en sombre), donc le bouton devenait creme
            avec texte blanc = clair sur clair. Fix : bg-ink + text-bg
            qui sont toujours opposes (bg-ink = couleur encre du theme,
            text-bg = couleur de fond inverse) -> contraste fort dans
            les 2 modes. text-ink seul aurait ete invisible sur bg-navy
            car ink et navy partagent la meme valeur dans chaque mode. */}
        <Link
          href="/contact"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 font-sans text-[12px] font-medium uppercase tracking-[0.08em] text-bg transition-opacity hover:opacity-85"
        >
          {t("waitlist_cta")}
          <span aria-hidden>→</span>
        </Link>
      </div>

      <p className="mt-12 font-mono text-[11px] uppercase tracking-[0.3em] text-ink-soft">
        {t("legal")}
      </p>
    </div>
  );
}

function LockIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V7a4 4 0 1 1 8 0v4" />
    </svg>
  );
}
