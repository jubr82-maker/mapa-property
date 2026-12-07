// Memoire des demandes d'indexation, table public.index_requests (SQL 43,
// completee par le SQL 46 : heure, nombre de demandes, passage de Google, date
// d'indexation). Table absente : rien ne plante et l'ecran dit quoi executer.
// SQL 46 absent : les demandes restent enregistrees avec leur date seule.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingRelation } from "@/lib/pilotage/controle-core";
import { DAILY_REQUEST_LIMIT, dayOf, trackingUpdates, type GoogleFact, type IndexRequest } from "@/lib/pilotage/index-requests";

type DbRow = {
  url: string;
  requested_on: string;
  requested_at?: string | null;
  request_count?: number | null;
  previous_requested_at?: string | null;
  last_crawl_at?: string | null;
  indexed_on?: string | null;
};

const FULL_COLUMNS = "url, requested_on, requested_at, request_count, previous_requested_at, last_crawl_at, indexed_on";
/** Colonne absente : 42703 (Postgres) ou PGRST204 (cache de l'API). */
const isMissingColumn = (code: string | undefined | null) => code === "42703" || code === "PGRST204";

/** `tracking` : colonnes du SQL 46 presentes. */
export type IndexMemory = { ready: boolean; tracking: boolean; requests: IndexRequest[] };

const toRequest = (r: DbRow): IndexRequest => ({
  url: r.url,
  requestedOn: String(r.requested_on).slice(0, 10),
  requestedAt: r.requested_at ?? null,
  count: Math.max(1, Number(r.request_count ?? 1) || 1),
  previousAt: r.previous_requested_at ?? null,
  lastCrawlAt: r.last_crawl_at ?? null,
  indexedOn: r.indexed_on ? String(r.indexed_on).slice(0, 10) : null,
});

export async function loadIndexRequests(supabase: SupabaseClient): Promise<IndexMemory> {
  const none: IndexMemory = { ready: false, tracking: false, requests: [] };
  try {
    const full = await supabase.from("index_requests").select(FULL_COLUMNS).limit(2000);
    if (!full.error) return { ready: true, tracking: true, requests: ((full.data ?? []) as DbRow[]).map(toRequest) };
    if (isMissingColumn(full.error.code)) {
      const old = await supabase.from("index_requests").select("url, requested_on").limit(2000);
      if (!old.error) return { ready: true, tracking: false, requests: ((old.data ?? []) as DbRow[]).map(toRequest) };
    }
    if (!isMissingRelation(full.error.code)) console.error("[index_requests] lecture", { code: full.error.code });
    return none;
  } catch {
    return none;
  }
}

/**
 * Demande enregistree (jour, heure, numero), ou retiree en cas d'erreur : la
 * demande precedente, s'il y en a une, est alors remise en place.
 * "limit" : 10 demandes deja enregistrees aujourd'hui.
 */
export async function setIndexRequest(supabase: SupabaseClient, url: string, requested: boolean, now: Date = new Date()): Promise<"ok" | "limit" | "not_ready" | "error"> {
  const memory = await loadIndexRequests(supabase);
  if (!memory.ready) return "not_ready";
  const today = dayOf(now.toISOString()) as string;
  const current = memory.requests.find((r) => r.url === url) ?? null;
  const stamp = { updated_at: now.toISOString() };
  let res: { error: { code?: string } | null };
  if (requested) {
    if (current?.requestedOn === today) return "ok";
    if (memory.requests.filter((r) => r.requestedOn === today).length >= DAILY_REQUEST_LIMIT) return "limit";
    const tracking = memory.tracking
      ? { requested_at: now.toISOString(), request_count: (current?.count ?? 0) + 1, previous_requested_at: current ? (current.requestedAt ?? `${current.requestedOn}T12:00:00Z`) : null, last_crawl_at: null, indexed_on: null }
      : {};
    res = await supabase.from("index_requests").upsert({ url, requested_on: today, ...tracking, ...stamp }, { onConflict: "url" });
  } else if (current?.previousAt && memory.tracking) {
    res = await supabase
      .from("index_requests")
      .update({ requested_on: dayOf(current.previousAt), requested_at: current.previousAt, request_count: Math.max(1, (current.count ?? 2) - 1), previous_requested_at: null, ...stamp })
      .eq("url", url);
  } else {
    res = await supabase.from("index_requests").delete().eq("url", url);
  }
  if (!res.error) return "ok";
  if (isMissingRelation(res.error.code)) return "not_ready";
  console.error("[index_requests] ecriture", { code: res.error.code });
  return "error";
}

/** Apres le controle Google de la nuit : passages de Google et pages indexees. */
export async function syncIndexTracking(supabase: SupabaseClient, facts: Map<string, GoogleFact>): Promise<number> {
  const memory = await loadIndexRequests(supabase);
  if (!memory.tracking) return 0;
  let n = 0;
  for (const u of trackingUpdates(memory.requests, facts)) {
    const patch = { ...(u.lastCrawlAt ? { last_crawl_at: u.lastCrawlAt } : {}), ...(u.indexedOn ? { indexed_on: u.indexedOn } : {}) };
    const { error } = await supabase.from("index_requests").update(patch).eq("url", u.url);
    if (error) console.error("[index_requests] suivi", { code: error.code });
    else n++;
  }
  return n;
}
