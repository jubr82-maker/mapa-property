// Questions frequentes, lecture du site public (oct. 2026). Client anon :
// la regle d'acces (SQL 23) ne laisse lire que les lignes publiees. Table
// absente : liste vide. Base en panne : exception pour les pages en cache
// (lib/lecture-publique.ts), liste vide pour Elena.
import { unstable_cache } from "next/cache";
import { videOuPanne } from "@/lib/lecture-publique";
import { supabaseServer } from "@/lib/supabase-server";
import { remplirTarifs } from "@/lib/estimation/tarifs-visite";
import { tarifsPublics } from "@/lib/estimation/tarifs-visite-publics";
import type { FaqLang } from "@/lib/faq/keys";
import { safeError } from "@/lib/security/safe-log";

export const FAQS_TAG = "faqs";
/** Toutes les questions publiees (contexte d'Elena), sans page associee. */
export const FAQS_ALL_TAG = "faqs:all";

export type FaqRow = {
  id: string;
  page_key: string;
  question_fr: string | null;
  answer_fr: string | null;
  question_en: string | null;
  answer_en: string | null;
  question_de: string | null;
  answer_de: string | null;
  position: number;
};

const COLUMNS = "id, page_key, question_fr, answer_fr, question_en, answer_en, question_de, answer_de, position";

/** Etiquette des questions d'une page (oct. 2026, quotas Vercel). */
export function faqTag(pageKey: string): string {
  return `faqs:${pageKey}`;
}

// Lecture mise en cache PAR PAGE (oct. 2026, quotas Vercel) : enregistrer
// une question ne rafraichit que les pages de sa page_key (etiquette
// faqs:<page_key>), plus jamais toutes les pages qui affichent une FAQ.
// L'etiquette "faqs" reste posee sur toutes, pour un rafraichissement
// general exceptionnel. Une ERREUR leve une exception DANS la fonction
// cachee : rien n'est mis en cache, la lecture suivante reessaie (cause
// prouvee le 2026-10-16 : un [] mis en cache etait reutilise par les
// builds suivants).
function fetchPageCached(pageKey: string): Promise<FaqRow[]> {
  return unstable_cache(
    async (): Promise<FaqRow[]> => {
      const { data, error } = await supabaseServer()
        .from("faqs")
        .select(COLUMNS)
        .eq("published", true)
        .eq("page_key", pageKey)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return (data as FaqRow[] | null) ?? [];
    },
    ["faqs-page-v3", pageKey],
    { revalidate: 2592000, tags: [FAQS_TAG, faqTag(pageKey)] }, // secours 30 jours ; etiquette revalidee a chaque enregistrement
  )();
}

/** Questions publiees d'une page ; table absente : liste vide (non mise en cache) ; panne : exception, la page en cache est gardee. */
async function fetchPublished(pageKey: string): Promise<FaqRow[]> {
  try {
    return await fetchPageCached(pageKey);
  } catch (e) {
    console.error("[faq] lecture publique", safeError(e));
    return videOuPanne(e, []);
  }
}

export type FaqItem = { id: string; question: string; answer: string };

/**
 * Questions publiees d'une page, dans la langue de la page. Une question
 * sans traduction dans cette langue n'est pas affichee (jamais de repli
 * sur une autre langue).
 */
export async function fetchFaqItems(pageKey: string, lang: FaqLang): Promise<FaqItem[]> {
  return traduites(await fetchPublished(pageKey), lang);
}

/** {tarif} dans une reponse : le tarif HT du jour de la visite (Pilotage, Reglages des prix). */
async function traduites(rows: FaqRow[], lang: FaqLang): Promise<FaqItem[]> {
  const items = rows
    .map((r) => ({ id: r.id, question: (r[`question_${lang}`] ?? "").trim(), answer: (r[`answer_${lang}`] ?? "").trim() }))
    .filter((r) => r.question && r.answer);
  if (!items.some((r) => r.answer.includes("{tarif"))) return items;
  const tarifs = await tarifsPublics();
  return items.map((r) => ({ ...r, answer: remplirTarifs(r.answer, tarifs, lang) }));
}

// Etape 0 (dec. 2026) : toutes les questions publiees (hors page 'elena'),
// contenu valide fourni a Elena (lib/elena/claude-answer.ts). Meme cache de
// 30 jours ; etiquette "faqs:all", revalidee a chaque enregistrement de FAQ
// (app/admin/faq/actions.ts). Aucune page ne l'utilise : pas d'ecriture ISR.
const fetchAllCached = unstable_cache(
  async (): Promise<FaqRow[]> => {
    const { data, error } = await supabaseServer()
      .from("faqs")
      .select(COLUMNS)
      .eq("published", true)
      .neq("page_key", "elena")
      .order("page_key", { ascending: true })
      .order("position", { ascending: true });
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return (data as FaqRow[] | null) ?? [];
  },
  ["faqs-all-v1"],
  { revalidate: 2592000, tags: [FAQS_ALL_TAG] },
);

/** Toutes les questions publiees dans une langue ; erreur : liste vide. */
export async function fetchAllFaqItems(lang: FaqLang): Promise<FaqItem[]> {
  try {
    return await traduites(await fetchAllCached(), lang);
  } catch (e) {
    console.error("[faq] lecture de toutes les questions impossible", safeError(e));
    return [];
  }
}
