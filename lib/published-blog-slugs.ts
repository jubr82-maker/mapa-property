// Adresses des articles publies du Journal (etape 1, dec. 2026, quotas Vercel).
// Les articles sont servis depuis le cache : le proxy doit donc refuser les
// adresses inconnues, sinon chaque adresse essayee par un robot creerait une
// entree de cache. Meme principe que lib/published-property-keys.ts : lecture
// anonyme, cache memoire de 5 minutes par instance, une relecture (30 s au plus
// entre deux) pour reconnaitre aussitot un article tout juste publie.
import { createClient } from "@supabase/supabase-js";
import { blogSlugLower } from "@/lib/blog/slug";

const TTL_MS = 5 * 60_000;
const MISS_REFRESH_MS = 30_000;
let cache: { at: number; slugs: Set<string> } | null = null;
let lastMissRefresh = 0;

async function load(): Promise<Set<string> | null> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.slugs;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const sb = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await sb.from("blog_posts").select("slug").eq("is_published", true);
    if (error) {
      console.error("[blog] adresses publiees : lecture impossible", { code: error.code ?? null });
      return null;
    }
    const slugs = new Set(((data as { slug: string | null }[] | null) ?? []).flatMap((r) => (r.slug ? [blogSlugLower(r.slug)] : [])));
    cache = { at: Date.now(), slugs };
    return slugs;
  } catch {
    console.error("[blog] adresses publiees : lecture impossible");
    return null;
  }
}

/** Article publie ? null si la liste est illisible (la page decide alors). */
export async function isPublishedBlogSlug(segment: string): Promise<boolean | null> {
  let slug: string;
  try {
    slug = blogSlugLower(decodeURIComponent(segment));
  } catch {
    return false;
  }
  let slugs = await load();
  if (slugs && !slugs.has(slug) && Date.now() - lastMissRefresh > MISS_REFRESH_MS) {
    lastMissRefresh = Date.now();
    cache = null;
    slugs = await load();
  }
  return slugs ? slugs.has(slug) : null;
}

/** Tests seulement : repart d'une memoire vide. */
export function resetPublishedBlogSlugs(): void {
  cache = null;
  lastMissRefresh = 0;
}
