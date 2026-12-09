// Page admin "Controle Google" (nov. 2026) : lecture seule des resultats
// enregistres par les passages (aucun appel a Google a l'ouverture).
import { CATEGORIES, isFilteredListOfMain, pathOf, type Category, type CheckKey } from "@/lib/pilotage/controle-core";
import { controleDbReady, googleQuotaUsed, loadResults, loadRuns, lockHeld, type ResultRow, type RunRow } from "@/lib/pilotage/controle-store";
import { googleConfigured, googleQuotaDay, type GoogleAnalytics } from "@/lib/pilotage/controle-google";
import { loadDailyPositions, type DailyPositions } from "@/lib/pilotage/seo";
import { luxDay } from "@/lib/pilotage/health";
import type { SupabaseClient } from "@supabase/supabase-js";
import { googleFactsOf } from "@/lib/pilotage/google-facts";
import { planIndexRequests, type IndexPlan } from "@/lib/pilotage/index-requests";
import { loadIndexPause, loadIndexRequests } from "@/lib/pilotage/index-requests-store";

export type Group = { key: CheckKey; count: number; items: { url: string; explanation: string }[] };
export type ControleView =
  | { ready: false; keyConfigured: boolean }
  | {
      ready: true;
      keyConfigured: boolean;
      running: boolean;
      lastSite: RunRow | null;
      lastGoogle: RunRow | null;
      openRuns: RunRow[];
      lastCheckAt: string | null;
      zones: Record<Category, Group[]>;
      counts: Record<Category, number>;
      /** Demandes d'indexation : liste du jour, suivi, compteur. */
      requests: IndexPlan;
      /** Table des demandes (SQL 43) presente. */
      requestsReady: boolean;
      /** Colonnes du suivi (SQL 46) presentes. */
      trackingReady: boolean;
      /** Google a refuse une demande : demandes en pause jusqu'a cette heure (ISO). */
      pausedUntil: string | null;
      indexHistory: { date: string; value: number }[];
      clicksHistory: { date: string; value: number }[];
      impressionsHistory: { date: string; value: number }[];
      analytics: GoogleAnalytics | null;
      positions: DailyPositions;
      quotaUsed: number;
    };

/** Attente de Google qui justifie une demande d'indexation. */
const SUBMIT_KEYS = new Set<CheckKey>(["g_pending_discovered", "g_pending_crawled", "g_pending_unknown", "g_pending_other"]);
const MAX_ITEMS = 40;

/**
 * Etape 1C : un ancien resultat « Google choisit une autre adresse » pour une
 * liste filtree (/en/biens?transaction=sale, Google retient /en/biens) est
 * lu comme « Liste filtree » (Normal, rien a faire), sans attendre le
 * prochain controle de la nuit. `explain` donne la phrase du constat.
 */
export function reclassifyFilteredLists(rows: ResultRow[], explain: (googleCanonical: string) => string): ResultRow[] {
  return rows.map((r) => {
    if (r.check_key !== "g_canonical_other") return r;
    const gc = typeof r.details?.googleCanonical === "string" ? r.details.googleCanonical : undefined;
    if (!isFilteredListOfMain(r.url, gc)) return r;
    return { ...r, check_key: "g_filtered_list", category: "normal", explanation: explain(pathOf(gc as string) ?? (gc as string)) };
  });
}

export function groupResults(rows: ResultRow[]): { zones: Record<Category, Group[]>; counts: Record<Category, number> } {
  const zones = Object.fromEntries(CATEGORIES.map((c) => [c, [] as Group[]])) as Record<Category, Group[]>;
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  const by = new Map<string, Group & { category: Category }>();
  for (const r of rows) {
    const category = r.category as Category;
    if (!CATEGORIES.includes(category)) continue;
    counts[category]++;
    const g = by.get(r.check_key) ?? { key: r.check_key, category, count: 0, items: [] };
    g.count++;
    if (g.items.length < MAX_ITEMS) g.items.push({ url: r.url, explanation: r.explanation });
    by.set(r.check_key, g);
  }
  for (const g of by.values()) zones[g.category].push({ key: g.key, count: g.count, items: g.items });
  for (const c of CATEGORIES) zones[c].sort((a, b) => b.count - a.count);
  return { zones, counts };
}

export async function loadControleView(supabase?: SupabaseClient, explainFiltered: (googleCanonical: string) => string = () => ""): Promise<ControleView> {
  const keyConfigured = googleConfigured();
  if (!(await controleDbReady())) return { ready: false, keyConfigured };
  const [siteRuns, googleRuns, running, positions, quotaUsed] = await Promise.all([
    loadRuns("site", 90),
    loadRuns("google", 90),
    lockHeld(),
    loadDailyPositions(30),
    googleQuotaUsed(googleQuotaDay()),
  ]);
  const lastSite = siteRuns.find((r) => r.state === "done") ?? null;
  const lastGoogle = googleRuns.find((r) => r.state === "done") ?? null;
  const openRuns = [...siteRuns, ...googleRuns].filter((r) => r.state === "running" || r.state === "paused" || r.state === "quota");
  const rows = reclassifyFilteredLists([...(lastSite ? await loadResults(lastSite.id) : []), ...(lastGoogle ? await loadResults(lastGoogle.id) : [])], explainFiltered);
  const { zones, counts } = groupResults(rows);
  // Dernier etat connu de chaque adresse : le controle termine, puis les
  // adresses deja revues par un controle Google en cours (plus recentes).
  const openGoogle = openRuns.find((r) => r.kind === "google" && r.id > (lastGoogle?.id ?? 0));
  const facts = googleFactsOf([...(lastGoogle ? rows.filter((r) => r.run_id === lastGoogle.id) : []), ...(openGoogle ? await loadResults(openGoogle.id) : [])]);
  const pending = [...facts].filter(([, f]) => SUBMIT_KEYS.has(f.key)).map(([url, f]) => ({ url, key: f.key }));
  const memo = supabase ? await loadIndexRequests(supabase) : { ready: false, tracking: false, requests: [] };
  const now = new Date();
  const requests = planIndexRequests(pending, facts, memo.requests, luxDay(now), now);
  const pausedUntil = supabase ? await loadIndexPause(supabase, now) : null;
  const doneGoogle = googleRuns.filter((r) => r.state === "done").reverse();
  const perDay = <T,>(runs: RunRow[], pick: (r: RunRow) => T | null) => {
    const m = new Map<string, T>();
    for (const r of runs) {
      const v = pick(r);
      if (v !== null) m.set(luxDay(r.started_at), v);
    }
    return [...m].map(([date, value]) => ({ date, value }));
  };
  const analyticsOf = (r: RunRow) => (r.summary?.analytics as GoogleAnalytics | null | undefined) ?? null;
  const lastCheckAt = [lastSite?.finished_at, lastGoogle?.finished_at].filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;
  return {
    ready: true,
    keyConfigured,
    running,
    lastSite,
    lastGoogle,
    openRuns,
    lastCheckAt,
    zones,
    counts,
    requests,
    requestsReady: memo.ready,
    pausedUntil,
    trackingReady: memo.tracking,
    indexHistory: perDay(doneGoogle, (r) => (typeof r.summary?.indexed === "number" ? (r.summary.indexed as number) : null)),
    clicksHistory: perDay(doneGoogle, (r) => analyticsOf(r)?.totals.clicks ?? null),
    impressionsHistory: perDay(doneGoogle, (r) => analyticsOf(r)?.totals.impressions ?? null),
    analytics: lastGoogle ? analyticsOf(lastGoogle) : null,
    positions,
    quotaUsed,
  };
}
