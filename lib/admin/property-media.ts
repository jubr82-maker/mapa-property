// Fichiers d'un bien dans le stockage (audit du 28 dec. 2026, E12, E13, C16).
// Le dossier du bien fait foi, pas les lignes property_images : l'original
// d'une photo amelioree ou une photo retiree n'ont plus de ligne, mais leur
// fichier reste public. Serveur seulement.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/lib/validators/input";

export const PHOTO_BUCKET = "property-images";
const PAGE = 1000;
/** Arret de securite : 20 000 fichiers pour un seul bien. */
const PAGES_MAX = 20;

/** Adresse publique d'un dossier de bien dans le stockage du site. */
const dossierPublic = (id: string) => `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "")}/storage/v1/object/public/${PHOTO_BUCKET}/${id}/`;

/** « .. », meme encode (%2e) ou avec une barre inverse : l'adresse sortirait du dossier du bien. */
const sortDuDossier = (url: string) => /\.\.|%2e|%5c|\\/i.test(url);

/** Vrai pour une photo du dossier de CE bien, sur le stockage du site (E30). */
export function estPhotoDuBien(id: string, url: string): boolean {
  return url.startsWith(dossierPublic(id)) && !sortDuDossier(url);
}

/** Vrai pour une photo placee dans un de ces dossiers (dossiersDejaUtilises). */
export function dansUnDossier(dossiers: string[], url: string): boolean {
  return !sortDuDossier(url) && dossiers.some((d) => url.startsWith(d));
}

const ADRESSE_STOCKAGE = /^https?:\/\/[^/?#\s]+\/storage\/v1\/object\/public\//;

/**
 * Dossiers de CE bien deja employes par ses photos enregistrees. Une nouvelle
 * photo y est acceptee meme si l'adresse du stockage a change depuis (ou n'est
 * pas dans les variables). Un autre site ne peut pas s'y ajouter : il faudrait
 * qu'une photo du bien y soit deja enregistree.
 */
export function dossiersDejaUtilises(id: string, enregistrees: string[]): string[] {
  const dossiers = new Set<string>();
  for (const url of enregistrees) {
    const base = url.match(ADRESSE_STOCKAGE)?.[0];
    if (base && url.startsWith(`${base}${PHOTO_BUCKET}/${id}/`) && !sortDuDossier(url)) dossiers.add(`${base}${PHOTO_BUCKET}/${id}/`);
  }
  return [...dossiers];
}

/** Chemins de tous les fichiers du bien ; null si la liste est illisible (jamais « aucun fichier »). */
export async function fichiersDuBien(supabase: SupabaseClient, id: string): Promise<string[] | null> {
  // L'identifiant sert de dossier : sans UUID, la liste porterait sur tout l'espace.
  if (!isUuid(id)) return null;
  const chemins: string[] = [];
  for (let p = 0; p < PAGES_MAX; p++) {
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).list(id, { limit: PAGE, offset: p * PAGE, sortBy: { column: "name", order: "asc" } });
    if (error || !data) return null;
    chemins.push(...data.map((f) => `${id}/${f.name}`));
    if (data.length < PAGE) return chemins;
  }
  return null;
}

/**
 * Efface ces fichiers, puis verifie dans le dossier : sans le droit d'effacer,
 * le stockage repond « reussi » et ne fait rien. Rend le nombre de fichiers
 * encore la, ou null si l'effacement ou la verification a echoue.
 */
export async function effacerFichiersDuBien(supabase: SupabaseClient, id: string, chemins: string[]): Promise<number | null> {
  if (!chemins.every((c) => c.startsWith(`${id}/`) && !c.includes(".."))) return null;
  for (let i = 0; i < chemins.length; i += PAGE) {
    const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(chemins.slice(i, i + PAGE));
    if (error) return null;
  }
  const reste = await fichiersDuBien(supabase, id);
  return reste ? reste.filter((c) => chemins.includes(c)).length : null;
}
