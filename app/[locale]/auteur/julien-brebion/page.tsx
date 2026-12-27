// Page auteur de Julien Brebion (etape 0, dec. 2026) : une adresse par
// langue (/fr, /en, /de), entite Person reliee a l'agence (#organization),
// profils publics LinkedIn et Instagram. Le blog et les pages cles y
// renvoient. Contenu factuel seulement (textes : author_page).
import Image from "next/image";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { JULIEN_AUTHOR_PATH, JULIEN_INSTAGRAM_URL, JULIEN_LINKEDIN_URL, pageAlternates, personJulien } from "@/lib/seo";
import { withSocial } from "@/lib/seo-page-meta";

const PORTRAIT_SRC = "/images/julien-brebion-2026-portrait.webp";

export const revalidate = 2592000;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "author_page" });
  return withSocial(locale, {
    title: t("meta_title"),
    description: t("meta_description"),
    alternates: pageAlternates(locale, JULIEN_AUTHOR_PATH),
  });
}

export default async function AuthorJulienPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "author_page" });
  return (
    <>
      <PageBreadcrumb locale={locale} path={JULIEN_AUTHOR_PATH} />
      <JsonLd data={personJulien(locale, { image: PORTRAIT_SRC })} />
      <article className="page-marges pt-24 pb-20 lg:pt-32">
        <div className="page-large grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(300px,420px)] lg:items-start lg:gap-16">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">{t("eyebrow")}</p>
            <h1 className="mt-3 t-h1">Julien Brebion</h1>
            <p className="mt-4 font-display text-xl font-bold text-ink sm:text-2xl">{t("role")}</p>
            <div className="lecture mt-8 space-y-5 text-base leading-relaxed text-ink-mid sm:text-lg">
              <p>{t("p1")}</p>
              <p>{t("p2")}</p>
              <p>{t("p3")}</p>
            </div>
            <h2 className="mt-10 t-h2">{t("profiles_title")}</h2>
            <ul className="mt-4 space-y-2 text-base">
              <li>
                <a href={JULIEN_LINKEDIN_URL} rel="me noopener noreferrer" target="_blank" className="text-ink underline underline-offset-4 hover:text-gold-deep">
                  {t("linkedin")}
                </a>
              </li>
              <li>
                <a href={JULIEN_INSTAGRAM_URL} rel="me noopener noreferrer" target="_blank" className="text-ink underline underline-offset-4 hover:text-gold-deep">
                  {t("instagram")}
                </a>
              </li>
            </ul>
            <h2 className="mt-10 t-h2">{t("links_title")}</h2>
            <ul className="mt-4 space-y-2 text-base">
              <li>
                <Link href="/blog" className="text-ink underline underline-offset-4 hover:text-gold-deep">{t("link_blog")}</Link>
              </li>
              <li>
                <Link href="/qui-sommes-nous" className="text-ink underline underline-offset-4 hover:text-gold-deep">{t("link_about")}</Link>
              </li>
              <li>
                <Link href="/agence-immobiliere-luxembourg" className="text-ink underline underline-offset-4 hover:text-gold-deep">{t("link_agency")}</Link>
              </li>
            </ul>
          </div>
          <div className="relative mx-auto aspect-[4/5] w-full max-w-[420px] overflow-hidden rounded-2xl bg-bg-deep">
            <Image src={PORTRAIT_SRC} alt={t("portrait_alt")} fill sizes="(min-width: 1024px) 420px, 100vw" className="object-cover" />
          </div>
        </div>
      </article>
    </>
  );
}
