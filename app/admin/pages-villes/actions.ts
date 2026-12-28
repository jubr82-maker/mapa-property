"use server";

// Admin « Pages villes » (etape 1B, dec. 2026) : experience ecrite par Julien
// (un texte par langue) et photos de la commune. Admin de la liste en aal2 ;
// ecriture RLS is_mapa_admin (SQL 46). Retirer une photo la masque seulement :
// la ligne et le fichier restent (aucune suppression de donnee). Apres chaque
// ecriture : les trois pages de CETTE commune sont rafraichies, rien d'autre.
import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { getTranslations } from "next-intl/server";
import { ActionFailure, dbFailure, sessionFailure } from "@/lib/admin/action-result";
import { checkInput } from "@/lib/admin/input-guard";
import { requireAdmin } from "@/lib/admin/require-admin";
import { getCityBySlug } from "@/lib/cities";
import { CITY_ALT_MAX, CITY_PHOTOS_MAX, CITY_TEXT_MAX, cityExperienceTag } from "@/lib/city-experience";
import { CITY_LANGS, type CityLang } from "@/lib/city-page-text";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { MAX_PHOTO_BYTES, MAX_PHOTO_MB } from "@/lib/images/limits";
import { processUploadedImage } from "@/lib/images/process-upload";
import { logAdminAction } from "@/lib/pilotage/audit";
import { codeErreur, safeError } from "@/lib/security/safe-log";

export type CityPageResult = { ok: true } | { ok: false; error: string };

const BUCKET = "property-images";
const DASHES = /[–—]/;
const tv = () => getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_city_pages" });
const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim() : "");

function refresh(slug: string) {
  revalidateTag(cityExperienceTag(slug), { expire: 0 });
  for (const l of CITY_LANGS) revalidatePath(`/${l}/villes/${slug}`);
  revalidatePath("/admin/pages-villes");
  revalidatePath(`/admin/pages-villes/${slug}`);
}

async function failure(e: unknown): Promise<{ ok: false; error: string }> {
  if (e instanceof ActionFailure) return { ok: false, error: e.message };
  const tn = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_notices" });
  console.error("[admin/pages-villes] action en echec", safeError(e));
  return { ok: false, error: tn("err_unexpected", { detail: codeErreur(e) }) };
}

/** Texte d'une langue, ou le motif du refus (jamais coupe en silence). */
async function checkText(value: unknown, lang: CityLang, max: number): Promise<{ text: string | null } | { error: string }> {
  const text = clean(value);
  const t = await tv();
  if (text.length > max) return { error: t("err_too_long", { lang: t(`lang_${lang}`), max }) };
  if (DASHES.test(text)) return { error: t("err_dash", { lang: t(`lang_${lang}`) }) };
  return { text: text || null };
}

export async function saveCityExperience(slug: string, texts: Record<CityLang, string>): Promise<CityPageResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const { supabase, user } = admin;
  try {
    const city = typeof slug === "string" ? getCityBySlug(slug) : undefined;
    if (!city) return { ok: false, error: (await tv())("err_city") };
    const row: Record<string, string | null> = { city_slug: city.slug, updated_at: new Date().toISOString() };
    for (const l of CITY_LANGS) {
      const r = await checkText(texts?.[l], l, CITY_TEXT_MAX);
      if ("error" in r) return { ok: false, error: r.error };
      row[`text_${l}`] = r.text;
    }
    const { error } = await supabase.from("city_experiences").upsert(row, { onConflict: "city_slug" });
    if (error) throw await dbFailure(error, "saveCityExperience");
    await logAdminAction({ actorEmail: user.email, action: "city_experience_saved", targetTable: "city_experiences", targetId: city.slug, diff: { langs: CITY_LANGS.filter((l) => row[`text_${l}`]) } });
    refresh(city.slug);
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

export async function uploadCityPhoto(slug: string, formData: FormData): Promise<CityPageResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const { supabase, user } = admin;
  const t = await tv();
  try {
    const city = typeof slug === "string" ? getCityBySlug(slug) : undefined;
    if (!city) return { ok: false, error: t("err_city") };
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: t("err_no_file") };
    if (file.size > MAX_PHOTO_BYTES) return { ok: false, error: t("err_file_too_large", { max: MAX_PHOTO_MB }) };
    // Nombre de photos verifie AVANT l'envoi du fichier (table absente : motif clair).
    const { data: last, count, error: readErr } = await supabase.from("city_photos").select("position", { count: "exact" }).eq("city_slug", city.slug).eq("hidden", false).order("position", { ascending: false }).limit(1);
    if (readErr) throw await dbFailure(readErr, "uploadCityPhoto:read");
    if ((count ?? 0) >= CITY_PHOTOS_MAX) return { ok: false, error: t("err_too_many", { max: CITY_PHOTOS_MAX }) };
    let image;
    try {
      image = await processUploadedImage(Buffer.from(await file.arrayBuffer()));
    } catch {
      return { ok: false, error: t("err_convert") };
    }
    const path = `villes/${city.slug}/${randomUUID()}.${image.extension}`;
    const up = await supabase.storage.from(BUCKET).upload(path, image.buffer, { cacheControl: "31536000", upsert: false, contentType: image.contentType });
    if (up.error) throw await dbFailure(up.error, "uploadCityPhoto:storage");
    const { error } = await supabase.from("city_photos").insert({
      city_slug: city.slug,
      path,
      url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
      width: image.width,
      height: image.height,
      position: ((last as { position: number }[] | null)?.[0]?.position ?? 0) + 1,
    });
    if (error) {
      // Photo non enregistree : son fichier ne reste pas en ligne sans page (E26).
      const { error: reste } = await supabase.storage.from(BUCKET).remove([path]);
      if (reste) console.error("[admin/pages-villes] fichier non retire", safeError(reste));
      throw await dbFailure(error, "uploadCityPhoto:insert");
    }
    await logAdminAction({ actorEmail: user.email, action: "city_photo_added", targetTable: "city_photos", targetId: city.slug });
    refresh(city.slug);
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

/** Description d'une photo dans les trois langues (texte lu par Google et les lecteurs d'ecran). */
export async function saveCityPhotoAlt(id: string, alts: Record<CityLang, string>): Promise<CityPageResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return updatePhoto(admin, id, "city_photo_alt", async () => {
    const patch: Record<string, string | null> = {};
    for (const l of CITY_LANGS) {
      const r = await checkText(alts?.[l], l, CITY_ALT_MAX);
      if ("error" in r) throw new ActionFailure(r.error);
      patch[`alt_${l}`] = r.text;
    }
    return patch;
  });
}

/** Retire une photo du site, ou la remet : la photo n'est jamais effacee. */
export async function setCityPhotoHidden(id: string, hidden: boolean): Promise<CityPageResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return updatePhoto(admin, id, hidden === true ? "city_photo_hidden" : "city_photo_shown", async () => {
    if (hidden === true) return { hidden: true };
    // Remettre une photo : meme limite qu'a l'envoi, sinon la page ne la montrerait pas.
    const photo = await admin.supabase.from("city_photos").select("city_slug").eq("id", id).maybeSingle();
    if (photo.error) throw await dbFailure(photo.error, "city_photo_shown:read");
    const slug = (photo.data as { city_slug: string } | null)?.city_slug;
    if (slug) {
      const { count, error } = await admin.supabase.from("city_photos").select("id", { count: "exact" }).eq("city_slug", slug).eq("hidden", false).neq("id", id).limit(1);
      if (error) throw await dbFailure(error, "city_photo_shown:count");
      if ((count ?? 0) >= CITY_PHOTOS_MAX) throw new ActionFailure((await tv())("err_too_many", { max: CITY_PHOTOS_MAX }));
    }
    return { hidden: false };
  });
}

type Admin = Extract<Awaited<ReturnType<typeof requireAdmin>>, { ok: true }>;

async function updatePhoto({ supabase, user }: Admin, id: string, action: "city_photo_alt" | "city_photo_hidden" | "city_photo_shown", patchOf: () => Promise<Record<string, unknown>>): Promise<CityPageResult> {
  try {
    await checkInput({ id });
    const { data, error } = await supabase.from("city_photos").update(await patchOf()).eq("id", id).select("city_slug").maybeSingle();
    if (error) throw await dbFailure(error, action);
    if (!data) return { ok: false, error: (await tv())("err_not_found") };
    await logAdminAction({ actorEmail: user.email, action, targetTable: "city_photos", targetId: id });
    refresh((data as { city_slug: string }).city_slug);
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}
