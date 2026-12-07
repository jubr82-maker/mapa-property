import { notFound } from "next/navigation";
import { withPageMessages } from "@/components/i18n/withPageMessages";
import { sanitizeArticleHtml } from "@/lib/security/sanitize";
import { blogSeoMeta } from "@/lib/blog/seo-meta";
import { fillEmptyImageAlts } from "@/lib/blog/image-alts";
import { applyStandardEnding } from "@/lib/blog/standard-ending";
import { fetchStandardEnding } from "@/lib/blog/standard-ending-data";
import { siteShareImage } from "@/lib/og";
import { displayableImageSrc } from "@/lib/image-hosts";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { fetchBlogPostBySlug, fetchRelatedPool } from "@/lib/data";
import { followingPosts, relatedPosts } from "@/lib/blog/related";
import { pickLang, type Locale } from "@/lib/types";
import { BookletReader } from "@/components/blog/BookletReader";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { blogPosting, pageAlternates, isJulienAuthor, JULIEN_AUTHOR_PATH } from "@/lib/seo";
import { FaqSection } from "@/components/faq/FaqSection";
import { withSocial } from "@/lib/seo-page-meta";
import { blogFaqKey } from "@/lib/faq/keys";
import { cityForPlace } from "@/lib/internal-links";

// Servi depuis le cache (etape 1, docs/vercel-quotas.md) : rien n'est construit
// au deploiement, chaque article l'est a sa premiere visite, puis garde 30
// jours. Enregistrer l'article, ses questions ou la fin standard dans l'admin
// le rafraichit. Adresse inconnue : refusee par proxy.ts, jamais mise en cache.
export const revalidate = 2592000;
export function generateStaticParams() {
  return [];
}

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://mapaproperty.lu";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const post = await fetchBlogPostBySlug(slug);
  if (!post) return {};
  // Titre et description Google de la langue de la page (lib/blog/seo-meta.ts).
  const tBlog = await getTranslations({ locale, namespace: "seo_pages" });
  const { title, description } = blogSeoMeta(post, locale, { title: tBlog("blog.title"), description: tBlog("blog.description") });
  // og:image : la couverture de l'article (adresse verifiee), sinon l'image du site.
  const shareImage = displayableImageSrc(post.cover_image) ?? siteShareImage();
  // Balises de partage = titre et description de la page (withSocial).
  return withSocial(locale, {
    title: { absolute: title },
    description,
    alternates: pageAlternates(locale, `/blog/${post.slug}`),
  }, { type: "article", image: shareImage });
}

async function BlogPostPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const post = await fetchBlogPostBySlug(slug);
  if (!post) notFound();
  const ending = await fetchStandardEnding();

  await getTranslations({ locale, namespace: "booklet" });
  const tAi = await getTranslations({ locale, namespace: "ai_transparency" });
  // Page de la commune de l'article (champ commune, admin Blog), si elle existe.
  const city = cityForPlace(post.commune);
  const tx = await getTranslations({ locale, namespace: "explore" });
  // Articles lies (nov. 2026, audit SEO) : meme langue, meme ville d'abord.
  // Etape 1B : puis les deux articles suivants, pour que chaque article en
  // ligne recoive des liens, meme ancien.
  const pool = await fetchRelatedPool();
  const lies = relatedPosts(post, pool, locale);
  const related = [...lies, ...followingPosts(post, pool, lies.map((b) => b.slug))];

  const title = pickLang(post, "title", locale as Locale);
  const content = pickLang(post, "content", locale as Locale);
  const excerpt = pickLang(post, "excerpt", locale as Locale);

  const tSeo = await getTranslations({ locale, namespace: "seo_pages" });
  const seo = blogSeoMeta(post, locale, { title: tSeo("blog.title"), description: tSeo("blog.description") });
  const articleJsonLd = blogPosting({
    title,
    description: seo.description || excerpt || title,
    url: `${SITE_URL}/${locale}/blog/${post.slug}`,
    image: displayableImageSrc(post.cover_image) ?? undefined,
    publishedAt: post.published_at,
    updatedAt: (post as { updated_at?: string | null }).updated_at ?? null,
    author: post.author,
  });
  return (
    <div className="px-6 pt-24 pb-16 lg:px-10 lg:pt-32">
      <JsonLd data={articleJsonLd} />
      <PageBreadcrumb locale={locale} path={`/blog/${post.slug}`} current={title} />
      {/* NAV6 : sur Mac le conteneur respire (90% viewport) ; le texte
          reste lisible (prose-mapa cappe à 65ch en interne). */}
      <div className="mx-auto max-w-4xl lg:max-w-[90vw] xl:max-w-[1400px]">
        <BookletReader
          title={title}
          coverImage={post.cover_image}
          author={post.author}
          authorHref={isJulienAuthor(post.author) ? `/${locale}${JULIEN_AUTHOR_PATH}` : null}
          publishedAt={post.published_at}
          primaryTag={post.primary_tag}
          // Assaini cote serveur (OWASP ASVS 5.2.1) avant injection.
          contentHtml={fillEmptyImageAlts(
            sanitizeArticleHtml(
              // Fin d'article standard (rubrique et signature), admin Blog.
              applyStandardEnding(content, ending, {
                lang: locale === "en" || locale === "de" ? locale : "fr",
                show: post.show_standard_ending !== false,
                commune: post.commune,
              }),
            ),
            title,
          )}
        />
        {city ? (
          <p className="mx-auto mt-12 max-w-[65ch]" data-article-city>
            <Link
              href={`/villes/${city.slug}`}
              className="inline-flex min-h-11 items-center text-base text-ink underline decoration-line underline-offset-4 transition-colors hover:text-gold-deep"
            >
              {tx("article_city_link", { city: city.name[locale as Locale] })}
            </Link>
          </p>
        ) : null}
        <FaqSection pageKey={blogFaqKey(post.slug)} locale={locale} className="mx-auto mt-16 max-w-[65ch]" />
        {related.length > 0 ? (
          <section className="mx-auto mt-16 max-w-[65ch]" data-related-articles>
            <h2 className="font-mono text-[11px] uppercase tracking-[0.3em] text-ink-soft">{tx("related_articles_title")}</h2>
            <ul className="mt-4 grid gap-3">
              {related.map((b) => (
                <li key={b.slug}>
                  <Link
                    href={`/blog/${b.slug}`}
                    className="block rounded-md border border-line bg-bg p-4 transition-colors hover:border-gold hover:text-gold-text"
                  >
                    <p className="font-display text-lg font-bold text-ink">{pickLang(b, "title", locale as Locale)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="mx-auto mt-8 max-w-[65ch] font-mono text-[10px] leading-snug text-ink-soft">
          <Link href="/legal/intelligence-artificielle" className="hover:underline">
            {tAi("note_journal")}
          </Link>
        </p>
      </div>
    </div>
  );
}

// Traductions des composants client de la page seulement (oct. 2026, quotas Vercel).
export default withPageMessages(BlogPostPage, ["booklet"]);
