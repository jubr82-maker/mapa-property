"use client";

import { displayableImageSrc } from "@/lib/image-hosts";
import { formatDateOnly } from "@/lib/datetime";
import { insecable } from "@/lib/format/numbers";
import { CoverImage } from "@/components/blog/CoverImage";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

interface Props {
  title: string;
  coverImage: string | null;
  author: string | null;
  /** Etape 0 : lien vers la page auteur (Julien Brebion), sinon texte simple. */
  authorHref?: string | null;
  publishedAt: string | null;
  primaryTag: string | null;
  contentHtml: string;
  /** Auteur, date et commune, a cote du texte (rendu serveur). */
  reperes?: ReactNode;
  /** Articles lies, a droite du texte (rendu serveur). */
  annexes?: ReactNode;
}

// BUG T6 : l'ancien « booklet » paginait l'article horizontalement
// (translateX) -> sur desktop le corps de l'article était décalé hors
// écran à droite => perçu comme « 2 colonnes, la 2e coupée, contenu
// invisible ». Remplacé par une lecture verticale classique, mono-
// colonne, largeur de lecture confortable, typo réduite sur mobile.

export function BookletReader({
  title,
  coverImage,
  author,
  authorHref,
  publishedAt,
  primaryTag,
  contentHtml,
  reperes,
  annexes,
}: Props) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("booklet");
  // Couverture : https ou chemin du site ; hote non optimise -> chargee
  // directement (lib/image-hosts.ts).
  const coverSrc = displayableImageSrc(coverImage);

  const formattedDate = publishedAt
    ? insecable(formatDateOnly(publishedAt, locale))
    : "";

  return (
    <div className="relative">
      <div className="mb-6">
        <button
          type="button"
          onClick={() => router.push(`/${locale}/blog`)}
          aria-label={t("close")}
          className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-mid transition-colors hover:border-gold hover:text-gold-text"
        >
          ← {t("close")}
        </button>
      </div>

      {/* 27 dec. 2026 : la page utilise la largeur (titre et couverture cote a
          cote, puis reperes, texte et articles lies) ; seul le texte garde une
          mesure de lecture. */}
      <article>
        {/* En-tête / cover */}
        <header className={`mb-10 grid grid-cols-1 gap-8 lg:mb-16 lg:items-center lg:gap-14 ${coverSrc ? "lg:grid-cols-2" : ""}`}>
          <div className="flex min-w-0 flex-col items-start gap-4 sm:gap-6">
            {primaryTag && (
              <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-deep">
                {primaryTag}
              </span>
            )}
            {/* NAV6 : titre mobile réduit (-50% : text-2xl -> text-xl). */}
            <h1 className="font-display text-xl font-black leading-[1.1] tracking-tight text-ink sm:text-5xl lg:text-4xl xl:text-5xl">
              <TexteEntier texte={title} />
            </h1>
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft sm:text-[11px] lg:hidden">
              {author && authorHref ? (
                <>
                  <a href={authorHref} rel="author" className="underline underline-offset-4 hover:text-gold-deep">
                    {author}
                  </a>
                  {formattedDate ? ` · ${formattedDate}` : ""}
                </>
              ) : (
                [author, formattedDate].filter(Boolean).join(" · ")
              )}
            </p>
          </div>
          {coverSrc && (
            // Perf oct. 2026 : next/image (AVIF/WebP redimensionne) au lieu
            // du fichier source plein format. Memes hotes que BlogTeaser.
            <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl">
              <CoverImage src={coverSrc} alt={title} priority sizes="(min-width: 1024px) 660px, 100vw" className="object-cover" />
            </div>
          )}
        </header>

        {/* Corps de l'article : a 1280 px et plus, reperes a gauche, texte au
            milieu, articles lies a droite ; de 1024 a 1279 px, texte a gauche
            et le reste a droite ; en dessous, une colonne. */}
        <div className="grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_260px] lg:grid-rows-[auto_1fr] xl:grid-cols-[200px_minmax(0,1fr)_280px] xl:grid-rows-1 xl:gap-x-16">
          <div
            className="prose-mapa prose-article min-w-0 lg:row-span-2 xl:col-start-2 xl:row-span-1 xl:row-start-1"
            dangerouslySetInnerHTML={{ __html: contentHtml }}
          />
          <div className="min-w-0 lg:col-start-2 lg:row-start-1 xl:col-start-1">
            <div className="xl:sticky xl:top-32">{reperes}</div>
          </div>
          <div className="min-w-0 lg:col-start-2 lg:row-start-2 xl:col-start-3 xl:row-start-1">
            <div className="lg:sticky lg:top-32">{annexes}</div>
          </div>
        </div>
      </article>
    </div>
  );
}
