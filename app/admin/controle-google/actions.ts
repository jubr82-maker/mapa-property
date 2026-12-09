"use server";

// Demandes d'indexation : enregistrees par le bouton « Demander a Google »,
// corrigees par la case « Indexation demandee ».
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/admin/require-admin";
import { sessionFailure, type ActionResult } from "@/lib/admin/action-result";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { CONTROLE_PUBLIC_ORIGIN } from "@/lib/pilotage/config";
import { loadIndexRequests, setIndexPause, setIndexRequest } from "@/lib/pilotage/index-requests-store";
import { REQUEST_WINDOW_MS, requestTime } from "@/lib/pilotage/index-requests";

/** `refresh: false` garde la ligne a l'ecran (adresse a copier a la main). */
export async function markIndexRequested(url: string, requested: boolean, refresh = true): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_controle" });
  const clean = siteUrl(url);
  if (!clean) return { ok: false, error: t("requested_err") };
  const r = await setIndexRequest(admin.supabase, clean, requested === true);
  if (r === "not_ready") return { ok: false, error: t("requested_not_ready") };
  if (r === "limit") return { ok: false, error: t("requested_limit_rolling") };
  if (r === "paused") return { ok: false, error: t("refused_paused_error") };
  if (r === "error") return { ok: false, error: t("requested_err") };
  if (refresh !== false) revalidatePath("/admin/controle-google");
  return { ok: true };
}

/** Seulement les adresses du site public : rien d'autre n'a sa place dans le suivi. */
function siteUrl(url: unknown): string | null {
  const clean = String(url ?? "").trim();
  if (!/^\S+$/.test(clean) || clean.length > 2000 || (clean !== CONTROLE_PUBLIC_ORIGIN && !clean.startsWith(`${CONTROLE_PUBLIC_ORIGIN}/`))) return null;
  return clean;
}

/**
 * « Google a refuse (quota depasse) » (etape 1C) : retire la marque
 * « indexation demandee » de la page si elle a ete posee dans les dernieres
 * 24 heures, puis met les demandes en pause 24 heures (heure de reprise
 * enregistree en base et affichee).
 */
export async function markGoogleRefused(url: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_controle" });
  const clean = siteUrl(url);
  if (!clean) return { ok: false, error: t("requested_err") };
  const now = new Date();
  const memory = await loadIndexRequests(admin.supabase);
  if (!memory.ready) return { ok: false, error: t("requested_not_ready") };
  const current = memory.requests.find((r) => r.url === clean);
  if (current && requestTime(current) > now.getTime() - REQUEST_WINDOW_MS) {
    const r = await setIndexRequest(admin.supabase, clean, false, now);
    if (r !== "ok") return { ok: false, error: t("requested_err") };
  }
  const until = await setIndexPause(admin.supabase, clean, now);
  revalidatePath("/admin/controle-google");
  if (!until) return { ok: false, error: t("refused_err") };
  return { ok: true };
}
