"use server";

// Demandes d'indexation : enregistrees par le bouton « Demander a Google »,
// corrigees par la case « Indexation demandee ».
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/admin/require-admin";
import { sessionFailure, type ActionResult } from "@/lib/admin/action-result";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { CONTROLE_PUBLIC_ORIGIN } from "@/lib/pilotage/config";
import { setIndexRequest } from "@/lib/pilotage/index-requests-store";

/** `refresh: false` garde la ligne a l'ecran (adresse a copier a la main). */
export async function markIndexRequested(url: string, requested: boolean, refresh = true): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_controle" });
  const clean = String(url ?? "").trim();
  // Seulement les adresses du site public : rien d'autre n'a sa place dans le suivi.
  if (!/^\S+$/.test(clean) || clean.length > 2000 || (clean !== CONTROLE_PUBLIC_ORIGIN && !clean.startsWith(`${CONTROLE_PUBLIC_ORIGIN}/`))) return { ok: false, error: t("requested_err") };
  const r = await setIndexRequest(admin.supabase, clean, requested === true);
  if (r === "not_ready") return { ok: false, error: t("requested_not_ready") };
  if (r === "limit") return { ok: false, error: t("requested_limit") };
  if (r === "error") return { ok: false, error: t("requested_err") };
  if (refresh !== false) revalidatePath("/admin/controle-google");
  return { ok: true };
}
