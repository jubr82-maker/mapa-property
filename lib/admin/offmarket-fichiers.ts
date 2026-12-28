// Photos d'une fiche off-market dans le stockage (audit du 28 dec. 2026, E36).
// Plus aucune photo n'est ajoutee depuis septembre 2026, mais d'anciennes
// fiches en citent encore : elles partent avec la fiche. Serveur seulement.
import type { SupabaseClient } from "@supabase/supabase-js";

const ESPACE = "offmarket-photos";
const COLONNES = "id,cover_image_url,gallery_urls,photo_urls";
type Citations = { cover_image_url?: string | null; gallery_urls?: unknown; photo_urls?: unknown };

/** Chemins, dans notre espace seulement, des photos citees par une fiche. */
function cheminsCites(f: Citations): string[] {
  const base = `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "")}/storage/v1/object/public/${ESPACE}/`;
  return [f.cover_image_url, f.gallery_urls, f.photo_urls]
    .flat()
    .filter((u): u is string => typeof u === "string" && u.startsWith(base) && !u.includes(".."))
    .map((u) => decodeURIComponent(u.slice(base.length).split("?")[0]))
    .filter(Boolean);
}

/**
 * Efface les photos de cette fiche, sauf celles qu'une autre fiche cite, puis
 * verifie qu'elles ne sont plus la. Faux au moindre doute : l'appelant garde
 * alors la fiche, seule trace des fichiers. `fiche` : la ligne lue par
 * l'appelant.
 */
export async function effacerPhotosOffmarket(svc: SupabaseClient, id: string, fiche: Citations): Promise<boolean> {
  const siens = new Set(cheminsCites(fiche));
  if (!siens.size) return true;
  const { data: autres, error } = await svc.from("properties_offmarket").select(COLONNES).neq("id", id).order("id").limit(1000);
  if (error || !autres || autres.length === 1000) return false;
  for (const c of (autres as Citations[]).flatMap(cheminsCites)) siens.delete(c);
  if (!siens.size) return true;
  const { error: echec } = await svc.storage.from(ESPACE).remove([...siens]);
  if (echec) return false;
  // Sans le droit d'effacer, le stockage repond « reussi » et ne fait rien.
  for (const chemin of siens) {
    const i = chemin.lastIndexOf("/");
    const nom = chemin.slice(i + 1);
    const { data, error: illisible } = await svc.storage.from(ESPACE).list(i < 0 ? "" : chemin.slice(0, i), { search: nom });
    if (illisible || !data || data.some((f) => f.name === nom)) return false;
  }
  return true;
}
