// Compteur de consommation Claude (nov. 2026), serveur seulement, avec la
// session admin (RLS : public.is_mapa_admin(), SQL 40). Tant que le SQL 40
// n'est pas execute, rien ne plante : ready = false ("base pas encore
// prete") et la traduction continue de fonctionner.
import type { SupabaseClient } from "@supabase/supabase-js";
import { CLAUDE_MODEL, claudeCostUsd, remainingCreditUsd, usdToEur, type ClaudeModel } from "@/lib/claude/pricing";
import { DEFAULT_MONTHLY_BUDGET_USD, averageTranslation } from "@/lib/claude/budget";
import { overuseCheck, spendByUsage, OVERUSE_DAYS, type Overuse, type SpendSummary } from "@/lib/claude/spend";
import { luxembourgIsoDate } from "@/lib/datetime";

export type ClaudeUsageSummary = {
  ready: boolean;
  usdPerEur: number | null;
  last: { usd: number; at: string } | null;
  todayUsd: number;
  monthUsd: number;
  monthCount: number;
  credit: { amountUsd: number; loadedOn: string } | null;
  remainingUsd: number | null;
  /** Budget mensuel (SQL 43) ; 200 $ tant qu'il n'est pas enregistre. */
  budget: { usd: number; ready: boolean };
  /** Cout moyen d'une traduction (toutes les traductions enregistrees). */
  avgTranslationUsd: number | null;
  translationCount: number;
  /** Etape 0 : depense du jour et du mois par usage (Elena, traduction, import, recherche). */
  byUsage: SpendSummary | null;
  /** Etape 0 : depense du jour comparee a la moyenne des 7 jours precedents. */
  overuse: Overuse | null;
};

const DEFAULT_BUDGET = { usd: DEFAULT_MONTHLY_BUDGET_USD, ready: false };

export function missingTable(error: { code?: string } | null | undefined): boolean {
  return !!error && (error.code === "42P01" || error.code === "PGRST205");
}

type Row = { created_at: string; cost_usd: number | string | null; request_id: string | null; usage?: string | null };

const PAGE = 1000;
const MAX_LIGNES = 300_000;

/**
 * Toutes les lignes d'appel demandees (audit I94, I95), par pages : Supabase
 * n'en rend que 1 000 a la fois. Tri par date puis numero : une ligne ajoutee
 * pendant la lecture ne decale rien. Jamais un total partiel : une page en
 * echec rend l'erreur.
 */
export async function lireLignesUsage(supabase: SupabaseClient, f: { depuis?: Date; usages?: readonly string[]; prefixe?: string } = {}): Promise<{ lignes: Row[]; error: { code?: string } | null }> {
  const lignes: Row[] = [];
  while (lignes.length < MAX_LIGNES) {
    let q = supabase.from("claude_usage").select("created_at, cost_usd, request_id, usage");
    if (f.depuis) q = q.gte("created_at", f.depuis.toISOString());
    if (f.usages) q = q.in("usage", [...f.usages]);
    if (f.prefixe) q = q.like("usage", `${f.prefixe}%`);
    const { data, error } = await q.order("created_at", { ascending: true }).order("id", { ascending: true }).range(lignes.length, lignes.length + PAGE - 1);
    if (error) return { lignes: [], error };
    lignes.push(...((data ?? []) as Row[]));
    if ((data ?? []).length < PAGE) return { lignes, error: null };
  }
  return { lignes: [], error: { code: "trop_de_lignes" } };
}

/** Totaux a partir des lignes d'appel (pur, teste). */
export function summarize(rows: Row[], credit: { amountUsd: number; loadedOn: string } | null, now: Date, usdPerEur: number | null): ClaudeUsageSummary {
  const today = luxembourgIsoDate(now);
  const month = today.slice(0, 7);
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const usd = (r: Row) => Number(r.cost_usd) || 0;
  let todayUsd = 0;
  let monthUsd = 0;
  let sinceCredit = 0;
  const monthRequests = new Set<string>();
  for (const r of sorted) {
    const k = luxembourgIsoDate(r.created_at);
    const id = r.request_id ?? r.created_at;
    if (k === today) todayUsd += usd(r);
    if (k.startsWith(month)) {
      monthUsd += usd(r);
      monthRequests.add(id);
    }
    if (credit && k >= credit.loadedOn) sinceCredit += usd(r);
  }
  // Derniere traduction : tous les appels du meme clic.
  const lastId = sorted[0] ? (sorted[0].request_id ?? sorted[0].created_at) : null;
  const last = lastId ? { usd: sorted.filter((r) => (r.request_id ?? r.created_at) === lastId).reduce((n, r) => n + usd(r), 0), at: sorted[0].created_at } : null;
  return {
    ready: true,
    usdPerEur,
    last,
    todayUsd,
    monthUsd,
    monthCount: monthRequests.size,
    credit,
    remainingUsd: credit ? remainingCreditUsd(credit.amountUsd, sinceCredit) : null,
    budget: DEFAULT_BUDGET,
    avgTranslationUsd: null,
    translationCount: 0,
    byUsage: spendByUsage(rows, now),
    overuse: overuseCheck(rows, now),
  };
}

export const EMPTY_SUMMARY = (usdPerEur: number | null): ClaudeUsageSummary => ({
  ready: false,
  usdPerEur,
  last: null,
  todayUsd: 0,
  monthUsd: 0,
  monthCount: 0,
  credit: null,
  remainingUsd: null,
  budget: DEFAULT_BUDGET,
  avgTranslationUsd: null,
  translationCount: 0,
  byUsage: null,
  overuse: null,
});

/** Budget mensuel enregistre (SQL 43) ; table absente : 200 $ par defaut. */
export async function loadClaudeBudget(supabase: SupabaseClient): Promise<{ usd: number; ready: boolean }> {
  try {
    const { data, error } = await supabase.from("claude_budget").select("monthly_usd").eq("id", 1).maybeSingle();
    if (error) {
      if (!missingTable(error)) console.error("[claude/usage] budget", { code: error.code });
      return DEFAULT_BUDGET;
    }
    const v = Number((data as { monthly_usd?: number | string } | null)?.monthly_usd);
    return { usd: Number.isFinite(v) && v > 0 ? v : DEFAULT_MONTHLY_BUDGET_USD, ready: true };
  } catch {
    return DEFAULT_BUDGET;
  }
}

export async function loadClaudeUsage(supabase: SupabaseClient, usdPerEur: number | null, now = new Date()): Promise<ClaudeUsageSummary> {
  try {
    const creditRes = await supabase.from("claude_credit").select("amount_usd, loaded_on").eq("id", 1).maybeSingle();
    if (missingTable(creditRes.error)) return EMPTY_SUMMARY(usdPerEur);
    if (creditRes.error) {
      // Credit illisible n'est pas « aucun credit » : rien d'affiche comme sur.
      console.error("[claude/usage] credit", { code: creditRes.error.code });
      return EMPTY_SUMMARY(usdPerEur);
    }
    const c = creditRes.data as { amount_usd: number | string; loaded_on: string } | null;
    const credit = c ? { amountUsd: Number(c.amount_usd) || 0, loadedOn: String(c.loaded_on).slice(0, 10) } : null;
    // Depuis le debut du mois (marge d'un jour pour le fuseau) ou depuis le
    // chargement du credit, le plus ancien des deux.
    // Etape 0 : au moins les 8 derniers jours (alerte de surconsommation).
    const monthStart = new Date(Math.min(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 86_400_000, now.getTime() - (OVERUSE_DAYS + 1) * 86_400_000));
    const from = credit && new Date(`${credit.loadedOn}T00:00:00Z`).getTime() - 86_400_000 < monthStart.getTime() ? new Date(new Date(`${credit.loadedOn}T00:00:00Z`).getTime() - 86_400_000) : monthStart;
    const recentes = await lireLignesUsage(supabase, { depuis: from });
    if (recentes.error) {
      if (!missingTable(recentes.error)) console.error("[claude/usage] lecture", { code: recentes.error.code });
      return EMPTY_SUMMARY(usdPerEur);
    }
    const summary = summarize(recentes.lignes, credit, now, usdPerEur);
    // Cout moyen sur toutes les traductions deja faites (pas seulement le mois).
    const toutes = await lireLignesUsage(supabase, { prefixe: "traduction" });
    if (toutes.error) console.error("[claude/usage] cout moyen", { code: toutes.error.code });
    const avg = averageTranslation(toutes.lignes);
    return { ...summary, budget: await loadClaudeBudget(supabase), avgTranslationUsd: avg.avgUsd, translationCount: avg.count };
  } catch {
    return EMPTY_SUMMARY(usdPerEur);
  }
}

/** Enregistrement d'un appel ; false si la base n'est pas prete. */
export async function recordClaudeCall(
  supabase: SupabaseClient,
  row: { usage: string; inputTokens: number; outputTokens: number; usdPerEur: number | null; propertyId: string | null; requestId: string; model?: ClaudeModel; champs?: readonly string[] },
): Promise<boolean> {
  // Jamais le contenu du message : usage, modele, jetons et cout seulement.
  const model = row.model ?? CLAUDE_MODEL;
  const costUsd = claudeCostUsd(row.inputTokens, row.outputTokens, model);
  const costEur = usdToEur(costUsd, row.usdPerEur);
  const ligne: Record<string, unknown> = {
    usage: row.usage,
    model,
    input_tokens: row.inputTokens,
    output_tokens: row.outputTokens,
    cost_usd: Math.round(costUsd * 1e6) / 1e6,
    cost_eur: costEur == null ? null : Math.round(costEur * 1e6) / 1e6,
    usd_per_eur: row.usdPerEur,
    property_id: row.propertyId,
    request_id: row.requestId,
  };
  // SQL 62 : liste des champs envoyes (noms seulement). Colonne absente : meme ligne sans elle.
  const champs = (row.champs ?? []).filter((c) => /^[a-z_]{1,40}$/.test(c)).slice(0, 20);
  let { error } = await supabase.from("claude_usage").insert(champs.length ? { ...ligne, champs } : ligne);
  if (error && champs.length && (error.code === "PGRST204" || error.code === "42703")) ({ error } = await supabase.from("claude_usage").insert(ligne));
  if (error && !missingTable(error)) console.error("[claude/usage] enregistrement", { code: error.code });
  return !error;
}
