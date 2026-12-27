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
import { formatDateOnly } from "@/lib/datetime";
import { insecable } from "@/lib/format/numbers";
import { typographie } from "@/lib/format/typographie";
import { TexteEntier } from "@/components/ui/NomPropre";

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
  const tg = await getTranslations({ locale, namespace: "gabarit" });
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
    <div className="page-marges pt-24 pb-16 lg:pt-36">
      <JsonLd data={articleJsonLd} />
      <PageBreadcrumb locale={locale} path={`/blog/${post.slug}`} current={title} />
      <div className="page-large">
        <BookletReader
          title={title}
          coverImage={post.cover_image}
          author={post.author}
          authorHref={isJulienAuthor(post.author) ? `/${locale}${JULIEN_AUTHOR_PATH}` : null}
          publishedAt={post.published_at}
          primaryTag={post.primary_tag}
          // Assaini cote serveur (OWASP ASVS 5.2.1) avant injection.
          // Puis espaces insecables, dans les textes seulement (typographie.ts).
          contentHtml={typographie(fillEmptyImageAlts(
            sanitizeArticleHtml(
              // Fin d'article standard (rubrique et signature), admin Blog.
              applyStandardEnding(content, ending, {
                lang: locale === "en" || locale === "de" ? locale : "fr",
                show: post.show_standard_ending !== false,
                commune: post.commune,
              }),
            ),
            title,
          ))}
          reperes={
            <div className="space-y-6 text-base text-ink">
              {post.author ? (
                <p className="hidden lg:block">
                  <span className="block text-[15px] text-ink-soft">{tg("par_auteur")}</span>
                  {isJulienAuthor(post.author) ? (
                    <Link href={JULIEN_AUTHOR_PATH} rel="author" className="font-semibold underline decoration-gold underline-offset-4 hover:text-gold-text">
                      {post.author}
                    </Link>
                  ) : (
                    <span className="font-semibold">{post.author}</span>
                  )}
                </p>
              ) : null}
              {post.published_at ? (
                <p className="hidden text-[15px] text-ink-mid lg:block">{insecable(formatDateOnly(post.published_at, locale))}</p>
              ) : null}
              {city ? (
                <p data-article-city>
                  <Link
                    href={`/villes/${city.slug}`}
                    className="inline-flex min-h-11 items-center text-base text-ink underline decoration-line underline-offset-4 transition-colors hover:text-gold-deep"
                  >
                    {tx("article_city_link", { city: city.name[locale as Locale] })}
                  </Link>
                </p>
              ) : null}
            </div>
          }
          annexes={
            related.length > 0 ? (
              <section data-related-articles>
                <h2 className="text-[15px] font-semibold text-gold-text">{tx("related_articles_title")}</h2>
                <ul className="mt-2 divide-y divide-line border-y border-line">
                  {related.map((b) => (
                    <li key={b.slug}>
                      <Link href={`/blog/${b.slug}`} className="block py-4 font-display text-lg font-bold leading-snug text-ink transition-colors hover:text-gold-text">
                        <TexteEntier texte={pickLang(b, "title", locale as Locale)} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null
          }
        />
        <FaqSection pageKey={blogFaqKey(post.slug)} locale={locale} className="mt-16" />
        <p className="lecture mt-8 font-mono text-[10px] leading-snug text-ink-soft">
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
