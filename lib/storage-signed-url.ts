// Chemin d'un fichier du stockage Supabase a partir de son adresse enregistree.
// Le site ne cree plus aucun lien signe (audit du 28 dec. 2026, E7) : un
// document prive s'ouvre par app/api/admin/documents/[id], qui verifie la
// session et ecrit une ligne au journal. Une adresse enregistree n'est jamais
// montree a l'ecran.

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
