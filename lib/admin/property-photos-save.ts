// Enregistrement des photos d'un bien (nov. 2026), serveur seulement.
// Ordre des ecritures choisi pour qu'une interruption ne vide jamais la
// galerie : 1. ajout des nouvelles photos, 2. ordre, 3. retrait des seules
// photos supprimees par Julien (lib/admin/photo-save-plan.ts). Textes
// alternatifs et pieces : jamais touches (seules url et sort sont ecrites).
// Renvoie les photos que voit le visiteur apres l'enregistrement (meme
// regle que la fiche publique, lib/property-images.ts) : l'ecran de
// l'admin s'aligne dessus.
import type { SupabaseClient } from "@supabase/supabase-js";
import { planPhotoSave, type DbPhotoRow } from "@/lib/admin/photo-save-plan";
import { enhancedPathOf, isEnhancedPath, isPropertyPhotoPath, originalPathOf, swapPathInUrl } from "@/lib/images/enhance-paths";
import { selectPublicImages } from "@/lib/property-images";
import { dansUnDossier, dossiersDejaUtilises, effacerFichiersDuBien, estPhotoDuBien } from "@/lib/admin/property-media";
import { logSensitive } from "@/lib/security/journal";

export type SavedPhoto = { url: string; path: string };
export type PhotoSaveOutcome =
  | { ok: true; photos: SavedPhoto[]; hiddenCount: number; changed: boolean; removed: string[] }
  | { ok: false; step: "read" | "insert" | "update" | "delete"; error: { code?: string; message?: string } };

/** Chemin dans le stockage du site, vide pour une image hebergee ailleurs (Apimo). */
export function storagePathOf(url: string): string {
  return url.match(/\/property-images\/(.+)$/)?.[1] ?? "";
}

/** Adresse de l'autre version (amelioree ou d'origine) d'une photo du stockage, ou null. */
export function companionUrl(url: string): string | null {
  const m = url.match(/\/property-images\/([^?#]+)/);
  if (!m) return null;
  const path = decodeURIComponent(m[1]);
  const other = isEnhancedPath(path) ? originalPathOf(path) : enhancedPathOf(path);
  return other === path ? null : swapPathInUrl(url, m[1], other);
}

/** Photos visibles (fiche publique) et nombre de lignes masquees. */
export function visiblePhotos(rows: DbPhotoRow[]): { photos: SavedPhoto[]; hiddenCount: number } {
  const visible = selectPublicImages(rows);
  return { photos: visible.map((r) => ({ url: r.url, path: storagePathOf(r.url) })), hiddenCount: rows.length - visible.length };
}

export async function savePhotoRows(supabase: SupabaseClient, propertyId: string, desired: string[], removed: string[]): Promise<PhotoSaveOutcome> {
  const read = await supabase.from("property_images").select("url, sort").eq("property_id", propertyId).order("sort", { ascending: true });
  if (read.error) return { ok: false, step: "read", error: read.error };
  const lignes = (read.data ?? []) as DbPhotoRow[];
  const plan = planPhotoSave(lignes, desired, removed);
  // Nouvelle ligne : seulement un fichier du dossier de CE bien, sur le
  // stockage du site ou sur celui de ses photos deja enregistrees, jamais une
  // adresse quelconque (E30).
  const connus = dossiersDejaUtilises(propertyId, lignes.map((l) => l.url));
  const foreign = plan.insert.find((p) => !estPhotoDuBien(propertyId, p.url) && !dansUnDossier(connus, p.url));
  if (foreign) return { ok: false, step: "insert", error: { code: "foreign_url", message: "foreign_url" } };

  if (plan.insert.length) {
    const ins = await supabase.from("property_images").insert(plan.insert.map((p) => ({ property_id: propertyId, url: p.url, sort: p.sort })));
    if (ins.error) return { ok: false, step: "insert", error: ins.error };
  }
  if (plan.update.length) {
    const res = await Promise.all(plan.update.map((p) => supabase.from("property_images").update({ sort: p.sort }).eq("property_id", propertyId).eq("url", p.url)));
    const failed = res.find((r) => r.error);
    if (failed?.error) return { ok: false, step: "update", error: failed.error };
  }
  if (plan.remove.length) {
    const del = await supabase.from("property_images").delete().eq("property_id", propertyId).in("url", plan.remove);
    if (del.error) return { ok: false, step: "delete", error: del.error };
  }
  const changed = plan.insert.length + plan.update.length + plan.remove.length > 0;
  return { ok: true, changed, removed: plan.remove, ...visiblePhotos(plan.after) };
}

/**
 * E13 : fichiers des photos retirees (l'original et la version amelioree),
 * effaces par le serveur juste apres l'enregistrement. Avant, le navigateur
 * s'en chargeait ensuite et l'echec ne se voyait pas. Une version encore
 * montree sur le bien n'est jamais effacee. Rend faux si un fichier reste.
 */
async function effacerRetirees(supabase: SupabaseClient, propertyId: string, removed: string[], restantes: string[]): Promise<boolean> {
  const gardes = new Set(restantes.map((u) => decodeURIComponent(storagePathOf(u))));
  const chemins = [...new Set(removed.filter((u) => estPhotoDuBien(propertyId, u)).flatMap((u) => {
    const path = decodeURIComponent(storagePathOf(u).split(/[?#]/)[0]);
    return isPropertyPhotoPath(propertyId, path) ? [originalPathOf(path), enhancedPathOf(originalPathOf(path))] : [path];
  }))].filter((c) => !gardes.has(c));
  // Photo du bien rangee sous une autre adresse de stockage : le site ne peut
  // pas effacer son fichier, l'ecran doit le dire.
  const ailleurs = dossiersDejaUtilises(propertyId, removed.filter((u) => !estPhotoDuBien(propertyId, u))).length > 0;
  if (!chemins.length) return !ailleurs;
  const reste = await effacerFichiersDuBien(supabase, propertyId, chemins).catch(() => null);
  if (reste !== 0) {
    console.error("[admin/properties/photos] fichiers retires encore en ligne", { reste });
    return false;
  }
  const { data } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
  await logSensitive({ actor: data.user?.email, action: "delete", detail: "property_photo", target: "properties", id: propertyId, count: removed.length });
  return !ailleurs;
}

/**
 * Enregistre puis met a jour les pages publiques du bien (fiche fr, en, de,
 * liste, cartes, biens similaires). Appele par la route
 * /api/admin/properties/[id]/photos (ecran des photos : pas de nouveau
 * calcul de toute la page de l'admin a chaque changement) et par l'action
 * savePropertyPhotos (import d'une annonce).
 */
export async function persistPropertyPhotos(
  supabase: SupabaseClient,
  propertyId: string,
  desired: string[],
  removed: string[],
): Promise<{ ok: true; photos: SavedPhoto[]; hiddenCount: number; /** Enregistre, mais un fichier retire est encore en ligne. */ avertissement?: string } | { ok: false; error: string }> {
  const [{ getTranslations }, { ADMIN_LOCALE }, { dbFailure }, { readPropertyRevalRow, revalidatePropertyChange }] = await Promise.all([
    import("next-intl/server"),
    import("@/lib/datetime"),
    import("@/lib/admin/action-result"),
    import("@/lib/revalidate-property"),
  ]);
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_properties" });
  try {
    const r = await savePhotoRows(supabase, propertyId, desired, removed);
    if (!r.ok) {
      console.error("[admin/properties/photos] enregistrement echoue", { step: r.step, code: r.error.code ?? null });
      const reason = (await dbFailure(r.error, "photos")).message;
      return { ok: false, error: t(r.step === "delete" ? "err_save_delete" : r.step === "insert" ? "err_save_insert" : "err_save_unexpected", { reason }) };
    }
    // Pages du bien seulement (quotas Vercel) : fiche, ville, liste,
    // sitemap, et biens similaires (la photo principale y figure).
    // Toujours, meme sans ligne modifiee ici : « Ameliorer » et « Revenir a
    // l'original » changent l'adresse en base juste avant cet enregistrement.
    await revalidatePropertyChange([await readPropertyRevalRow(supabase, propertyId)], { cards: true });
    // Apres la mise a jour des pages : la fiche ne pointe jamais vers un fichier absent.
    const efface = r.removed.length === 0 || (await effacerRetirees(supabase, propertyId, r.removed, r.photos.map((p) => p.url)));
    return {
      ok: true,
      photos: r.photos,
      hiddenCount: r.hiddenCount,
      ...(efface ? {} : { avertissement: (await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_complements" }))("photo_fichier_reste") }),
    };
  } catch (e) {
    console.error("[admin/properties/photos] enregistrement exception", { message: e instanceof Error ? e.name : "unknown" });
    // D32 : jamais le message technique a l'ecran.
    const notices = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_notices" });
    return { ok: false, error: t("err_save_unexpected", { reason: notices("err_network") }) };
  }
}
