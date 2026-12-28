// Lecture de la panne des e-mails pour l'admin (etape 0, dec. 2026).
// Sources : email_log (journal des envois, SQL 06), demandes recues
// (leads, estimation_requests, offmarket_requests, arcova_waitlist) et
// admin_alerts (SQL 44 : "j'ai traite ces demandes"). Lecture seule,
// cle de service, apres requireAdminPage(). Ne throw jamais : une table
// absente donne simplement une liste vide.
import type { SupabaseClient } from "@supabase/supabase-js";
import { toutesPages } from "@/lib/crm/pages";
import { supabaseService } from "@/lib/supabase-service";
import {
  detectEmailOutage,
  inOutage,
  outageWindows,
  lastBackupSuccess,
  OUTAGE_REQUEST_MARGIN_MS,
  type EmailLogEntry,
  type EmailOutage,
  type OutageWindow,
} from "@/lib/email/outage";

/** Fenetre de recherche des demandes recues pendant une panne. */
export const OUTAGE_LOOKBACK_DAYS = 30;
export const EMAIL_OUTAGE_ACK_KEY = "email_outage";

export type OutageRequestKind = "lead" | "waitlist" | "estimation" | "offmarket" | "arcova";
export type OutageRequest = { kind: OutageRequestKind; id: string; created_at: string; href: string };

export type EmailOutageState = {
  available: boolean;
  outage: EmailOutage;
  windows: OutageWindow[];
  requests: OutageRequest[];
  ackedAt: string | null;
};

const HREF: Record<OutageRequestKind, (id: string) => string> = {
  lead: (id) => `/admin/leads/${id}`,
  waitlist: (id) => `/admin/liste-attente/${id}`,
  estimation: (id) => `/admin/estimations/${id}`,
  offmarket: (id) => `/admin/offmarket/requests/${id}`,
  arcova: (id) => `/admin/arcova/${id}`,
};

type Row = { id: string | number; created_at: string; type?: string | null };

async function rowsSince(db: SupabaseClient, table: string, since: string, columns = "id,created_at"): Promise<Row[]> {
  try {
    const { data, error } = await db.from(table).select(columns).gte("created_at", since).order("created_at", { ascending: false }).limit(500);
    if (error) {
      console.warn("[panne e-mails] demandes illisibles", { table, code: error.code });
      return [];
    }
    return (data ?? []) as unknown as Row[];
  } catch {
    console.warn("[panne e-mails] demandes illisibles", { table });
    return [];
  }
}

/** Demandes recues pendant les pannes, apres le dernier "c'est traite". */
export function requestsDuringOutage(
  sources: { lead: Row[]; estimation: Row[]; offmarket: Row[]; arcova: Row[] },
  windows: OutageWindow[],
  ackedAt: string | null,
): OutageRequest[] {
  const out: OutageRequest[] = [];
  const keep = (r: Row) => inOutage(r.created_at, windows) && (!ackedAt || r.created_at > ackedAt);
  const push = (kind: OutageRequestKind, r: Row) => out.push({ kind, id: String(r.id), created_at: r.created_at, href: HREF[kind](String(r.id)) });
  for (const r of sources.lead.filter(keep)) push(r.type === "waitlist" ? "waitlist" : "lead", r);
  for (const r of sources.estimation.filter(keep)) push("estimation", r);
  for (const r of sources.offmarket.filter(keep)) push("offmarket", r);
  for (const r of sources.arcova.filter(keep)) push("arcova", r);
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function loadEmailOutage(now: Date = new Date(), db: SupabaseClient = supabaseService()): Promise<EmailOutageState> {
  const since = new Date(now.getTime() - OUTAGE_LOOKBACK_DAYS * 86_400_000).toISOString();
  let log: EmailLogEntry[] = [];
  try {
    // Page par page (I190) : la base rend 1 000 lignes au plus par lecture.
    const read = (columns: string) => toutesPages((de, a) => db.from("email_log").select(columns).gte("created_at", since).order("created_at", { ascending: false }).order("id", { ascending: false }).range(de, a));
    // Colonne "source" ajoutee par le SQL 46 : lecture sans elle si elle manque.
    let { data, error } = await read("created_at,success,failure_reason,kind,source");
    if (error) ({ data, error } = await read("created_at,success,failure_reason,kind"));
    if (error) return { available: false, outage: detectEmailOutage([], now), windows: [], requests: [], ackedAt: null };
    log = (data ?? []) as unknown as EmailLogEntry[];
  } catch {
    return { available: false, outage: detectEmailOutage([], now), windows: [], requests: [], ackedAt: null };
  }
  const outage = detectEmailOutage(log, now);
  const windows = outageWindows(log, now);
  let ackedAt: string | null = null;
  try {
    const { data } = await db.from("admin_alerts").select("acknowledged_at").eq("key", EMAIL_OUTAGE_ACK_KEY).maybeSingle();
    ackedAt = (data as { acknowledged_at?: string } | null)?.acknowledged_at ?? null;
  } catch {
    ackedAt = null;
  }
  if (windows.length === 0) return { available: true, outage, windows, requests: [], ackedAt };
  const from = new Date(new Date(windows[0].from).getTime() - OUTAGE_REQUEST_MARGIN_MS).toISOString();
  const [lead, estimation, offmarket, arcova] = await Promise.all([
    rowsSince(db, "leads", from, "id,created_at,type"),
    rowsSince(db, "estimation_requests", from),
    rowsSince(db, "offmarket_requests", from),
    rowsSince(db, "arcova_waitlist", from),
  ]);
  return { available: true, outage, windows, requests: requestsDuringOutage({ lead, estimation, offmarket, arcova }, windows, ackedAt), ackedAt };
}

/** Derniere sauvegarde de la nuit reussie, lue dans cron_runs (tache "backup", hors lancements manuels). */
export async function loadLastBackupSuccess(db: SupabaseClient = supabaseService()): Promise<{ available: boolean; lastOk: string | null }> {
  try {
    const { data, error } = await db
      .from("cron_runs")
      .select("created_at,ok,detail")
      .eq("task", "backup")
      .eq("ok", true)
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) return { available: false, lastOk: null };
    return { available: true, lastOk: lastBackupSuccess((data ?? []) as { created_at: string; ok: boolean; detail: string | null }[]) };
  } catch {
    return { available: false, lastOk: null };
  }
}
