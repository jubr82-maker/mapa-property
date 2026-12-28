"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { randomUUID } from "node:crypto";
import { checkInput } from "@/lib/admin/input-guard";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { detectFileType } from "@/lib/security/file-type";

const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { assertAdminAction, requireAdmin } from "@/lib/admin/require-admin";
import { ActionFailure, dbFailure, runAction, sessionFailure, type ActionResult } from "@/lib/admin/action-result";
import { logAdminAction } from "@/lib/pilotage/audit";
import { logSensitive } from "@/lib/security/journal";
import { removeDocumentFile } from "@/lib/documents/remove-document-file";

async function uploadDocumentImpl(formData: FormData) {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_documents" });
  const supabase = await createSupabaseServerClient();
  const entry = formData.get("file");
  const file = entry instanceof File ? entry : null;
  const title = String(formData.get("title") ?? "").trim();
  const category = String(formData.get("category") ?? "autre").trim();
  const isPublic = formData.get("is_public") === "on";

  if (!file || file.size === 0) throw new ActionFailure(t("err_file_required"));
  if (!title) throw new ActionFailure(t("err_title_required"));
  // Audit de securite (oct. 2026), OWASP ASVS 12.1.1 et 12.2.1 : taille
  // bornee, type determine par la signature du contenu (PDF, images,
  // Word / Excel / PowerPoint), extension et type MIME DERIVES du contenu,
  // jamais repris du nom ou de la declaration du navigateur.
  if (file.size > MAX_DOCUMENT_BYTES) throw new ActionFailure(t("err_file_too_large"));
  if (title.length > 200 || category.length > 50) throw new ActionFailure(t("err_field_too_long"));
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const detected = detectFileType(head, file.name);
  if (!detected || detected.kind === "mp4" || detected.kind === "webm") {
    throw new ActionFailure(t("err_file_type"));
  }

  const path = `${randomUUID()}.${detected.ext}`;
  const { error: upErr } = await supabase.storage
    .from("documents")
    .upload(path, file, { contentType: detected.mime, upsert: false });
  if (upErr) throw await dbFailure(upErr, "documents");

  const { data: publicUrl } = supabase.storage.from("documents").getPublicUrl(path);

  const { error } = await supabase.from("documents").insert({
    title,
    category,
    file_url: publicUrl.publicUrl,
    is_public: isPublic,
  });
  if (error) throw await dbFailure(error, "documents");
  await logAdminAction({
    actorEmail: user.email,
    action: "document_added",
    targetTable: "documents",
    targetId: path,
    diff: { title, category, is_public: isPublic },
  });

  revalidatePath("/admin/documents");
}

async function toggleDocumentPublicImpl(id: string, isPublic: boolean) {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("documents")
    .update({ is_public: isPublic })
    .eq("id", id);
  if (error) throw await dbFailure(error, "documents");
  await logSensitive({ actor: user.email, action: "settings", detail: isPublic ? "document_public" : "document_private", target: "documents", id });
  revalidatePath("/admin/documents");
}

async function deleteDocumentImpl(id: string) {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const { data: doc, error: readErr } = await supabase.from("documents").select("title, file_url").eq("id", id).maybeSingle();
  if (readErr) throw await dbFailure(readErr, "documents");
  // Le fichier d'abord (28 dec. 2026) : s'il ne peut pas etre efface, la ligne
  // reste dans la liste et un message le dit. Jamais de fichier oublie.
  if (doc && (await removeDocumentFile(id, (doc as { file_url?: string | null }).file_url)) === "echec") {
    throw new ActionFailure((await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_documents" }))("err_file_delete"));
  }
  const { error } = await supabase.from("documents").delete().eq("id", id);
  if (error) throw await dbFailure(error, "documents");
  await logAdminAction({
    actorEmail: user.email,
    action: "document_deleted",
    targetTable: "documents",
    targetId: id,
    diff: { title: (doc as { title?: string } | null)?.title ?? null },
  });
  revalidatePath("/admin/documents");
}

// Actions exportees : resultat { ok, error } avec le motif reel, jamais une
// exception (dont Next.js masque le texte en production).
export async function uploadDocument(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(() => uploadDocumentImpl(formData));
}

export async function toggleDocumentPublic(id: string, isPublic: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id });
    await toggleDocumentPublicImpl(id, isPublic === true);
  });
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id });
    await deleteDocumentImpl(id);
  });
}
