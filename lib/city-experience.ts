// « Notre expérience ici » et photos d'une commune (etape 1B, dec. 2026,
// SQL 46) : texte ecrit par Julien dans l'admin « Pages villes », jamais
// genere. Lecture publique (client anon), cache PAR COMMUNE : enregistrer ne
// rafraichit que les trois pages de cette commune (quotas Vercel). Table
// absente : rien n'est affiche. Panne : exception, la page en cache est gardee.
import { unstable_cache } from "next/cache";
import { displayableImageSrc } from "@/lib/image-hosts";
import { videOuPanne } from "@/lib/lecture-publique";
import { supabaseServer } from "@/lib/supabase-server";
import type { CityLang } from "@/lib/city-page-text";

export const CITY_TEXT_MAX = 6000;
export const CITY_ALT_MAX = 160;
export const CITY_PHOTOS_MAX = 12;

export type CityExperienceRow = { text_fr: string | null; text_en: string | null; text_de: string | null };
export type CityPhotoRow = { id: string; url: string; width: number | null; height: number | null; alt_fr: string | null; alt_en: string | null; alt_de: string | null };
type Stored = { text: CityExperienceRow | null; photos: CityPhotoRow[] };

/** Etiquette de cache d'une commune. */
export function cityExperienceTag(citySlug: string): string {
  return `city-experience:${citySlug}`;
}

function readCached(citySlug: string): Promise<Stored> {
  return unstable_cache(
    async (): Promise<Stored> => {
      const db = supabaseServer();
      const [text, photos] = await Promise.all([
        db.from("city_experiences").select("text_fr, text_en, text_de").eq("city_slug", citySlug).maybeSingle(),
        db.from("city_photos").select("id, url, width, height, alt_fr, alt_en, alt_de").eq("city_slug", citySlug).eq("hidden", false).order("position").order("created_at").limit(CITY_PHOTOS_MAX),
      ]);
      const erreur = text.error ?? photos.error;
      if (erreur) throw Object.assign(new Error(erreur.message), { code: erreur.code });
      return { text: (text.data as CityExperienceRow | null) ?? null, photos: (photos.data as CityPhotoRow[] | null) ?? [] };
    },
    ["city-experience-v1", citySlug],
    { revalidate: 2592000, tags: [cityExperienceTag(citySlug)] }, // secours 30 jours ; etiquette revalidee a chaque enregistrement
  )();
}

export type CityExperience = { paragraphs: string[]; photos: { id: string; url: string; width: number; height: number; alt: string | null }[] };

/** Contenu affiche dans UNE langue : jamais de repli sur une autre langue. */
export function cityExperienceIn(stored: Stored, lang: CityLang): CityExperience {
  return {
    paragraphs: (stored.text?.[`text_${lang}`] ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
    photos: stored.photos.flatMap((p) => {
      const url = displayableImageSrc(p.url);
      return url ? [{ id: p.id, url, width: p.width || 1600, height: p.height || 1067, alt: p[`alt_${lang}`]?.trim() || null }] : [];
    }),
  };
}

export async function fetchCityExperience(citySlug: string, lang: CityLang): Promise<CityExperience> {
  try {
    return cityExperienceIn(await readCached(citySlug), lang);
  } catch (e) {
    console.error("[city-experience] lecture publique impossible");
    return videOuPanne(e, { paragraphs: [], photos: [] });
  }
}
