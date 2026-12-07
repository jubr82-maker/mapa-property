// Articles lies (nov. 2026, audit SEO, partie D1) : 3 articles publies de la
// meme langue (titre dans la langue de la page), priorite a ceux qui citent
// la meme ville (champ commune, rattache a la meme page de ville), puis les
// plus recents. Module pur.
import { cityForPlace } from "@/lib/internal-links";

type Post = { slug: string | null; commune?: string | null; published_at: string | null; is_published?: boolean | null; title_fr?: string | null; title_en?: string | null; title_de?: string | null };

/**
 * Articles suivants (etape 1B, phase 3) : le bloc "articles lies" vise
 * toujours les plus recents, et les anciens ne recevaient qu'un lien (la liste
 * du Journal). Les articles sont ranges en cercle, du plus recent au plus
 * ancien : chacun montre aussi les deux qui le suivent, donc chacun est montre
 * par les deux qui le precedent. Meme liste que la page du Journal.
 */
export function followingPosts<P extends Post>(current: P, all: P[], exclude: (string | null)[] = [], count = 2): P[] {
  const time = (p: P) => (p.published_at ? new Date(p.published_at).getTime() || 0 : 0);
  const ring = all.filter((p) => p.slug && p.is_published !== false).sort((a, b) => time(b) - time(a) || (a.slug! < b.slug! ? -1 : 1));
  const i = ring.findIndex((p) => p.slug === current.slug);
  if (i < 0) return [];
  return [...ring.slice(i + 1), ...ring.slice(0, i)].slice(0, count).filter((p) => !exclude.includes(p.slug));
}

export function relatedPosts<P extends Post>(current: P, all: P[], locale: string, count = 3): P[] {
  const l = locale === "en" || locale === "de" ? locale : "fr";
  const cityOf = (p: P) => cityForPlace(p.commune ?? null)?.slug ?? null;
  const here = cityOf(current);
  const time = (p: P) => (p.published_at ? new Date(p.published_at).getTime() || 0 : 0);
  return all
    .filter((p) => p.slug && p.slug !== current.slug && p.is_published !== false && (p[`title_${l}` as keyof P] as string | null | undefined)?.trim())
    .map((p) => ({ p, same: here !== null && cityOf(p) === here ? 1 : 0 }))
    .sort((a, b) => b.same - a.same || time(b.p) - time(a.p))
    .slice(0, count)
    .map((x) => x.p);
}
