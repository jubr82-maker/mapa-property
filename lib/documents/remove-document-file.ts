// Effacement du fichier d'un document (28 dec. 2026), seul dans ce fichier :
// pnpm test:security n'autorise ici qu'une seule ecriture dans le stockage.
import { extractStoragePath } from "@/lib/storage-signed-url";
import { supabaseService } from "@/lib/supabase-service";

/**
 * Efface le fichier d'un document (28 dec. 2026) : espace "documents"
 * seulement. A appeler seulement apres la garde admin de l'action. L'adresse
 * doit etre exactement celle que notre stockage donne a ce fichier (domaine et
 * chemin), et aucun autre document ne doit l'utiliser. Ne throw jamais :
 *   - "efface" : le fichier n'est plus dans l'espace de stockage ;
 *   - "partage" : un autre document utilise ce fichier, il est garde ;
 *   - "absent" : il n'y etait deja plus (avec la cle de service, une reponse
 *     vide veut dire « introuvable », jamais « refuse ») ;
 *   - "externe" : l'adresse n'est pas dans le stockage du site, rien a effacer ;
 *   - "echec" : il est peut-etre encore la, ne pas retirer la ligne.
 *
 * `documentId` est le document qu'on efface : lui seul a le droit de citer le
 * fichier. null : aucun document n'a ce droit. A utiliser pour retirer un
 * fichier neuf apres une mise a jour en echec : si la base l'avait quand meme
 * enregistree (reponse perdue), la reponse est "partage" et rien n'est efface.
 */
export async function removeDocumentFile(
  documentId: string | null,
  storedUrl: string | null | undefined,
): Promise<"efface" | "partage" | "absent" | "externe" | "echec"> {
  if (!storedUrl || !storedUrl.includes("/storage/v1/object/")) return "externe";
  const encoded = extractStoragePath("documents", storedUrl);
  if (!encoded || /[?#]/.test(encoded)) return "echec";
  try {
    const path = decodeURIComponent(encoded);
    const service = supabaseService();
    if (service.storage.from("documents").getPublicUrl(path).data.publicUrl !== storedUrl) return "echec";
    const citations = service.from("documents").select("id").eq("file_url", storedUrl);
    const { data: others, error: othersErr } = await (documentId === null ? citations : citations.neq("id", documentId)).limit(1);
    if (othersErr || !others) return "echec";
    if (others.length > 0) return "partage";
    const { data, error } = await service.storage.from("documents").remove([path]);
    if (error || !data) return "echec";
    return data.length > 0 ? "efface" : "absent";
  } catch {
    return "echec";
  }
}
