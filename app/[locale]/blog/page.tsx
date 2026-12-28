import type { Metadata } from "next";
import { Valeur } from "@/components/ui/Valeur";
import { seoPageMetadata } from "@/lib/seo-page-meta";
import { displayableImageSrc } from "@/lib/image-hosts";
import { CoverImage } from "@/components/blog/CoverImage";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { fetchAllBlogPostsStrict } from "@/lib/data";
import { pickLang, type Locale } from "@/lib/types";

import { PageBreadcrumb } from "@/components/seo/PageBreadcrumb";
import { TexteEntier } from "@/components/ui/NomPropre";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata(locale, "blog", "/blog");
}

export default async function BlogIndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Base en panne : exception, la page precedente est gardee.
  const posts = await fetchAllBlogPostsStrict();
  const t = await getTranslations({ locale, namespace: "blog_page" });
  const ta = await getTranslations({ locale, namespace: "author_page" });

  return (
    <>
      <PageBreadcrumb locale={locale} path="/blog" />
    <div className="page-marges pt-32 pb-20 lg:pt-40 lg:pb-28">
      <div className="page-large">
        <header className="mb-14 max-w-3xl">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-deep">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 t-h1">
            {t("title")}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-mid">
            <TexteEntier texte={t("intro")} />
          </p>
          {/* Etape 0 : page auteur de Julien Brebion. */}
          <p className="mt-3 text-sm text-ink-mid">
            <Link href="/auteur/julien-brebion" rel="author" className="underline underline-offset-4 hover:text-gold-deep">
              {ta("author_link")}
            </Link>
          </p>
        </header>

        {posts.length === 0 ? (
          <div className="rounded-xl border border-line bg-bg-soft px-6 py-16 text-center">
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-ink-soft">
              {t("empty")}
            </p>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => {
              const title = pickLang(post, "title", locale as Locale);
              const excerpt = pickLang(post, "excerpt", locale as Locale);
              return (
                <Link
                  key={post.id}
                  href={`/blog/${post.slug}`}
                  className="group flex flex-col overflow-hidden rounded-xl border border-line bg-bg transition-colors hover:border-gold"
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-bg-deep">
                    {displayableImageSrc(post.cover_image) ? (
                      <CoverImage src={displayableImageSrc(post.cover_image)!} alt={title} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 90vw" className="object-cover transition-transform duration-500 group-hover:scale-105" />
                    ) : null}
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-6">
                    {post.primary_tag && (
                      <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-deep">
                        {post.primary_tag}
                      </span>
                    )}
                    <h2 className=" font-display text-xl font-bold leading-tight text-ink group-hover:text-gold-deep">
                      <TexteEntier texte={title} />
                    </h2>
                    {excerpt && (
                      <p className=" text-sm leading-relaxed text-ink-mid">
                        <TexteEntier texte={excerpt} />
                      </p>
                    )}
                    <div className="mt-auto flex items-center justify-between">
                      {post.published_at && (
                        <time
                          dateTime={post.published_at}
                          className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft"
                        >
                          <Valeur type="dateLongue" valeur={post.published_at} locale={locale} />
                        </time>
                      )}
                      <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold-deep group-hover:text-gold">
                        {t("read")} →
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
    </>
  );
}
