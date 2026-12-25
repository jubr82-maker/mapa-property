"use server";

// Bouton "Traduire maintenant avec Claude API" (nov. 2026). Seule entree
// qui appelle l'API Claude : un clic de Julien sur ce bouton. Titre,
// description et accroche, en anglais et en allemand, depuis le francais ;
// le resultat est renvoye a l'ecran pour relecture : RIEN n'est enregistre
// dans le bien ici. Chaque appel est compte (jetons lus et ecrits, cout en
// dollars et en euros) dans public.claude_usage (SQL 40) ; sans le SQL 40,
// la traduction marche et le cout s'affiche, sans etre garde.
// Cle : ANTHROPIC_API_KEY (variable Vercel ajoutee par Julien).
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/admin/require-admin";
import { logSensitive } from "@/lib/security/journal";
import { sessionFailure, type ActionResult } from "@/lib/admin/action-result";
import { actionRateLimit } from "@/lib/admin/action-rate-limit";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { claudeCostUsd, usdToEur } from "@/lib/claude/pricing";
import { champsTraduction, translateListing, type ClaudeErrorCode, type ListingTranslation } from "@/lib/claude/translate-listing";
import { accordPour, apercuPour, lireMasques, type Apercu } from "@/lib/ia/apercu";
import { messageRefusIA } from "@/lib/ia/refus";
import { loadClaudeUsage, missingTable, recordClaudeCall, type ClaudeUsageSummary } from "@/lib/claude/usage";
import { maybeSendOveruseAlert } from "@/lib/claude/overuse-alert";
import { getUsdPerEur } from "@/lib/claude/usd-rate";
import { blockingExpiry, isIsoDay } from "@/lib/claude/deadlines";
import { loadClaudeDeadlines, saveApiKeyExpiry } from "@/lib/claude/deadlines-store";
import { formatDateOnly } from "@/lib/datetime";
import { MAX_MONTHLY_BUDGET_USD, budgetLevel } from "@/lib/claude/budget";

const LIMITS = { title: 300, description: 20000, short: 2000 };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ClaudeTranslateResult =
  | {
      ok: true;
      en: ListingTranslation;
      de: ListingTranslation;
      cost: { usd: number; eur: number | null };
      saved: boolean;
      usage: ClaudeUsageSummary;
    }
  | { ok: false; error: string; code?: ClaudeErrorCode | "empty" | "too_long" | "rate_local" | "key_expired" | "credit_expired" | "budget_confirm" | "accord"; usage?: ClaudeUsageSummary; costUsd?: number };

/**
 * Ecran « Voici exactement ce qui part vers l'IA » de la traduction : rien
 * n'est envoye ici, seul l'apercu est calcule (A1, 26 dec. 2026).
 */
export async function apercuTraduction(input: { title: string; description: string; short: string; masques?: unknown }): Promise<Apercu | { ok: false; raison: "session"; error: string }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "session", error: (await sessionFailure()).error };
  const source = { title: String(input?.title ?? "").trim(), description: String(input?.description ?? "").trim(), short: String(input?.short ?? "").trim() };
  return apercuPour("traduction", champsTraduction(source), lireMasques(input?.masques));
}

export async function translateWithClaude(input: { title: string; description: string; short: string; propertyId?: string | null; confirmOverBudget?: boolean; masques?: unknown; empreinte?: unknown }): Promise<ClaudeTranslateResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ...(await sessionFailure()) };
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude" });

  const source = {
    title: String(input?.title ?? "").trim(),
    description: String(input?.description ?? "").trim(),
    short: String(input?.short ?? "").trim(),
  };
  if (!source.title && !source.description && !source.short) return { ok: false, error: t("err_empty"), code: "empty" };
  if (source.title.length > LIMITS.title || source.description.length > LIMITS.description || source.short.length > LIMITS.short) {
    return { ok: false, error: t("err_too_long"), code: "too_long" };
  }
  // Cle absente : aucun appel, message clair.
  const apiKey = process.env.ANTHROPIC_API_KEY ?? "";
  if (!apiKey.trim()) return { ok: false, error: t("err_no_key"), code: "no_key" };

  // Cle ou credit expire (dates saisies dans le tableau de bord) : aucun
  // appel, message clair au lieu de l'erreur technique de Claude.
  const expired = blockingExpiry(await loadClaudeDeadlines(admin.supabase), new Date());
  if (expired) {
    return { ok: false, error: t(`err_${expired.kind}_expired`, { date: formatDateOnly(expired.date) }), code: `${expired.kind}_expired` };
  }

  // Budget du mois atteint (nov. 2026) : aucun appel sans confirmation de
  // Julien (le bouton la demande avant ; ce controle couvre un ecran perime).
  const before = await loadClaudeUsage(admin.supabase, null);
  if (before.ready && budgetLevel(before.monthUsd, before.budget.usd) === "over" && input?.confirmOverBudget !== true) {
    return { ok: false, error: t("budget_confirm_needed"), code: "budget_confirm" };
  }

  const limit = await actionRateLimit(`claude-translate:${admin.user.id}`, 6, 10 * 60_000);
  if (!limit.ok) return { ok: false, error: t("err_rate_local", { seconds: limit.retryInSeconds }), code: "rate_local" };

  // Accord de Julien pour CE texte : recalcule ici, cote serveur (A2).
  const masques = lireMasques(input?.masques);
  const accord = await accordPour("traduction", champsTraduction(source), masques, input?.empreinte);
  if (!accord.ok) return { ok: false, error: await messageRefusIA(accord.raison), code: "accord" };

  const propertyId = typeof input?.propertyId === "string" && UUID_RE.test(input.propertyId) ? input.propertyId : null;
  const usdPerEur = await getUsdPerEur();
  const outcomes = await translateListing(source, { apiKey, accord: accord.accord, masques });

  // Chaque appel facture est compte, meme en cas d'erreur.
  const requestId = randomUUID();
  let saved = true;
  let usd = 0;
  for (const o of outcomes) {
    const u = o.call.usage;
    if (!u.inputTokens && !u.outputTokens) continue;
    usd += claudeCostUsd(u.inputTokens, u.outputTokens);
    const ok = await recordClaudeCall(admin.supabase, { usage: `traduction_${o.lang}`, inputTokens: u.inputTokens, outputTokens: u.outputTokens, usdPerEur, propertyId, requestId, champs: ["title", "description", "short"] });
    saved = saved && ok;
  }
  const usage = await loadClaudeUsage(admin.supabase, usdPerEur);
  if (usd > 0) revalidatePath("/admin");
  // Etape 0 : alerte de surconsommation (e-mail, au plus une fois par jour).
  if (usd > 0) await maybeSendOveruseAlert();

  const failed = outcomes.find((o) => !o.call.ok || !o.translation);
  if (failed) {
    const code = failed.call.ok ? "incomplete" : failed.call.code;
    const status = failed.call.ok ? undefined : failed.call.status;
    console.error("[admin/claude] traduction", { code, status });
    if (!failed.call.ok && code === "doubt") return { ok: false, error: await messageRefusIA(failed.call.raison), code, usage, costUsd: usd };
    // Appels factures malgre l'erreur : cout affiche avec le message.
    return { ok: false, error: t(`err_${code}`, { status: status ?? 0 }), code, usage, costUsd: usd };
  }
  const en = outcomes.find((o) => o.lang === "en")?.translation as ListingTranslation;
  const de = outcomes.find((o) => o.lang === "de")?.translation as ListingTranslation;
  return { ok: true, en, de, cost: { usd, eur: usdToEur(usd, usdPerEur) }, saved, usage };
}

/** Credit charge sur la console Claude (montant en dollars et date). */
export async function saveClaudeCredit(amountUsd: number, loadedOn: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude" });
  const amount = Number(amountUsd);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000) return { ok: false, error: t("credit_err_amount") };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(loadedOn ?? "")) || Number.isNaN(Date.parse(`${loadedOn}T00:00:00Z`))) return { ok: false, error: t("credit_err_date") };
  const { error } = await admin.supabase
    .from("claude_credit")
    .upsert({ id: 1, amount_usd: Math.round(amount * 100) / 100, loaded_on: loadedOn, updated_at: new Date().toISOString() }, { onConflict: "id" });
  if (error) return { ok: false, error: missingTable(error) ? t("not_ready") : t("credit_err_save") };
  await logSensitive({ actor: admin.user.email, action: "settings", detail: "claude_credit", target: "settings" });
  revalidatePath("/admin");
  revalidatePath("/admin/sante");
  return { ok: true };
}

/** Date d'expiration de la cle API (seule la date est gardee, jamais la cle). */
export async function saveClaudeKeyExpiry(day: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude" });
  if (!isIsoDay(day)) return { ok: false, error: t("key_err_date") };
  const r = await saveApiKeyExpiry(admin.supabase, day);
  if (!r.ok) return { ok: false, error: r.reason === "not_ready" ? t("key_not_ready", { date: formatDateOnly(day) }) : t("key_err_save") };
  await logSensitive({ actor: admin.user.email, action: "settings", detail: "claude_key_expiry", target: "settings" });
  revalidatePath("/admin");
  revalidatePath("/admin/sante");
  return { ok: true };
}

/** Budget mensuel Claude en dollars (200 $ par defaut). */
export async function saveClaudeBudget(usd: number): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude" });
  const value = Number(usd);
  if (!Number.isFinite(value) || value <= 0 || value > MAX_MONTHLY_BUDGET_USD) return { ok: false, error: t("budget_err_amount") };
  const { error } = await admin.supabase
    .from("claude_budget")
    .upsert({ id: 1, monthly_usd: Math.round(value * 100) / 100, updated_at: new Date().toISOString() }, { onConflict: "id" });
  if (error) return { ok: false, error: missingTable(error) ? t("budget_not_ready") : t("budget_err_save") };
  await logSensitive({ actor: admin.user.email, action: "settings", detail: "claude_budget", target: "settings" });
  revalidatePath("/admin");
  return { ok: true };
}
