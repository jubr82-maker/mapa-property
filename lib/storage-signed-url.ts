// lib/storage-signed-url.ts : URL signee a duree limitee pour les buckets
// prives de Supabase Storage ("documents"). Le code ne genere ni ne reutilise
// jamais d'URL publique permanente pour ces buckets. La lecture publique de
// "offmarket-photos" est fermee par le SQL 02, celle de "documents" par
// supabase/manual/80_fermer_lecture_documents.sql.
//
// Cle service_role systematiquement : le lien ne depend d'aucune regle de
// storage.objects.
import { supabaseService } from "@/lib/supabase-service";

const SIGNED_URL_TTL_SECONDS = 60 * 60; // 60 minutes

/**
 * Genere une URL signee a duree limitee pour un fichier d'un bucket prive.
 * Ne throw jamais : un fichier manquant/erreur Supabase ne doit pas casser
 * l'affichage d'une page admin, retourne simplement null dans ce cas.
 */
export async function createSignedFileUrl(
  bucket: string,
  path: string,
): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabaseService()
    .storage.from(bucket)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/**
 * Extrait le chemin de fichier a partir d'une URL publique Supabase Storage
 * deja enregistree en base (colonnes historiques : documents.file_url,
 * properties_offmarket.cover_image_url / gallery_urls). Format attendu :
 * ".../storage/v1/object/public/<bucket>/<path>". Retourne null si l'URL
 * ne correspond pas a ce bucket (forme inattendue, URL deja signee, etc.).
 */
export function extractStoragePath(
  bucket: string,
  url: string | null | undefined,
): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${bucket}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  return url.slice(idx + marker.length);
}

/**
 * Derive le chemin depuis une URL permanente stockee en base puis genere
 * une URL signee. Null si l'adresse n'est pas dans ce bucket ou si la
 * signature echoue : l'ecran affiche alors « indisponible ». Jamais de repli
 * sur l'adresse permanente (audit du 28 dec. 2026, E8).
 */
export async function toSignedUrl(
  bucket: string,
  storedUrl: string | null | undefined,
): Promise<string | null> {
  const path = extractStoragePath(bucket, storedUrl);
  return path ? createSignedFileUrl(bucket, path) : null;
}
