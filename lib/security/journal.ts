// Journal des actions sensibles de l'admin (etape 1, dec. 2026), table
// public.security_journal (SQL 45). Qui, quoi, quand, sur quel element :
// JAMAIS le contenu (ni nom, ni telephone, ni message, ni ancienne valeur).
//   - ecriture uniquement par la fonction security_journal_add, appelee ici ;
//   - personne ne peut modifier ni effacer une ligne, meme la cle de service :
//     c'est la base qui l'interdit, pas ce code ;
//   - plus de 50 fiches consultees ou exportees en une heure : alerte.
// Un journal en panne ou absent (SQL 45 pas lance) ne bloque pas le travail,
// sauf les EXPORTS et l'ouverture d'un document : aucun fichier de client ne
// sort sans trace. La page du journal dit s'il manque.
import { supabaseService } from "@/lib/supabase-service";
import { sendAdminAlert } from "@/lib/pilotage/alerts";

export const JOURNAL_ACTIONS = ["view", "list", "export", "delete", "property", "settings", "email"] as const;
export type JournalAction = (typeof JOURNAL_ACTIONS)[number];
export const JOURNAL_PERIODS = [1, 7, 30, 90, 365] as const;

/** Au-dela de ce nombre de fiches vues ou exportees en une heure : alerte. */
export const MASS_ACCESS_LIMIT = 50;
const MASS_ACCESS_WINDOW_MS = 60 * 60_000;
/** Une fiche rouverte ou rafraichie dans ce delai n'ajoute pas de ligne. */
const REPEAT_MS = 10 * 60_000;

export type JournalRow = {
  id: number;
  created_at: string;
  actor: string;
  action: JournalAction;
  detail: string | null;
  target_type: string | null;
  target_id: string | null;
  item_count: number;
};
const COLUMNS = "id,created_at,actor,action,detail,target_type,target_id,item_count";

const recent = new Map<string, number>();
/** Tests seulement. */
export function resetJournalMemory(): void {
  recent.clear();
}

/** Codes et identifiants seulement : tout autre caractere est retire. */
const code = (v: string | null | undefined, max: number) => (v ? v.replace(/[^\w.:/-]/g, "").slice(0, max) || null : null);

export type SensitiveEntry = {
  actor: string | null | undefined;
  action: JournalAction;
  /** Precision courte, jamais une donnee : "property_published"... */
  detail?: string;
  target?: string | null;
  id?: string | number | null;
  /** Nombre de fiches concernees (export, liste). */
  count?: number;
};

/** Export demande alors que le journal ne peut pas etre ecrit. */
export class JournalUnavailableError extends Error {
  constructor() {
    super("journal_unavailable");
    this.name = "JournalUnavailableError";
  }
}

/** Rend faux si la ligne n'a pas pu etre ecrite : l'appelant peut alors refuser. */
export async function logSensitive(entry: SensitiveEntry): Promise<boolean> {
  const written = await write(entry);
  if (!written && entry.action === "export") throw new JournalUnavailableError();
  // Barriere IA (15 dec. 2026) : chaque export envoie tout de suite l'alerte
  // « Export fait » (inhabituel au-dela de 50 lignes ou de 3 exports en 24 h).
  if (entry.action === "export") {
    const { alerteExport } = await import("@/lib/security/alertes-securite");
    await alerteExport({ quoi: code(entry.target, 60) ?? "inconnu", format: code(entry.detail, 60), lignes: entry.count ?? 1, qui: entry.actor ?? null });
  }
  return written;
}

/** Faux des que la ligne n'est pas ecrite, quelle qu'en soit la cause. */
async function write(entry: SensitiveEntry): Promise<boolean> {
  let written = false;
  try {
    const actor = (entry.actor ?? "systeme").trim().toLowerCase().slice(0, 200);
    const target = code(entry.target, 60);
    const id = code(entry.id === null || entry.id === undefined ? null : String(entry.id), 120);
    const count = Math.max(0, Math.min(100_000, Math.round(entry.count ?? 1)));
    const now = Date.now();
    const key = `${actor}|${entry.action}|${target}|${id}|${count}`;
    const repeats = entry.action === "view" || entry.action === "list";
    if (repeats && now - (recent.get(key) ?? 0) < REPEAT_MS) return true;
    const { error } = await supabaseService().rpc("security_journal_add", {
      p_actor: actor,
      p_action: entry.action,
      p_detail: code(entry.detail, 60),
      p_target_type: target,
      p_target_id: id,
      p_count: count,
    });
    if (error) {
      // PGRST202 : SQL 45 pas encore execute. Rien n'est ecrit : un export est
      // donc refuse comme pour toute autre erreur (audit A31).
      console.error("[journal-securite] ecriture impossible", { code: error.code });
      return false;
    }
    written = true;
    if (repeats) {
      if (recent.size > 2000) recent.clear();
      recent.set(key, now);
    }
    if (entry.action === "view" || entry.action === "export") await checkMassAccess(now);
  } catch {
    console.error("[journal-securite] journal indisponible");
  }
  return written;
}

// ------------------------------------------------- consultation massive
type AccessRow = Pick<JournalRow, "action" | "target_type" | "target_id" | "item_count">;

/**
 * Fiches differentes ouvertes, plus fiches exportees. L'affichage d'une LISTE
 * est ecrit dans le journal mais pas compte ici : la liste des leads en montre
 * deja plus de 50, l'alerte serait permanente et ne voudrait plus rien dire.
 */
export function countAccessed(rows: AccessRow[]): number {
  const seen = new Set<string>();
  let exported = 0;
  for (const r of rows) {
    if (r.action === "view") seen.add(`${r.target_type}|${r.target_id}`);
    else if (r.action === "export") exported += r.item_count;
  }
  return seen.size + exported;
}

const ALERT_PREFIX = "consultation:";
/**
 * Une alerte par heure et par palier de 50 fiches : 51, 101, 151... Une seconde
 * vague dans la meme heure, apres un « C'etait moi », alerte donc a nouveau.
 */
const massAccessStep = (total: number) => Math.floor((total - 1) / MASS_ACCESS_LIMIT);
export const massAccessKey = (now: number, step = 1) => `${ALERT_PREFIX}${new Date(now).toISOString().slice(0, 13)}${step > 1 ? `:${step}` : ""}`;
export const isMassAccessKey = (v: unknown): v is string => typeof v === "string" && /^consultation:\d{4}-\d{2}-\d{2}T\d{2}(:\d{1,9})?$/.test(v);

async function checkMassAccess(now: number): Promise<void> {
  const svc = supabaseService();
  const { data, error } = await svc
    .from("security_journal")
    .select("action,target_type,target_id,item_count")
    .in("action", ["view", "export"])
    .gte("created_at", new Date(now - MASS_ACCESS_WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) return;
  const total = countAccessed((data ?? []) as AccessRow[]);
  if (total <= MASS_ACCESS_LIMIT) return;
  const step = massAccessStep(total);
  const key = massAccessKey(now, step);
  const { data: known } = await svc.from("admin_alerts").select("key,detail").like("key", `${massAccessKey(now)}%`).limit(1000);
  if (((known ?? []) as { detail: { total?: number } | null }[]).some((k) => massAccessStep(Number(k.detail?.total ?? 0)) >= step)) return;
  // La cle est unique : deux pages ouvertes en meme temps donnent une alerte.
  const { error: failed } = await svc.from("admin_alerts").insert({ key, detail: { total } });
  if (!failed) await sendAdminAlert("mass_access", { files: total });
}

export type MassAccessAlert = { key: string; created_at: string; total: number };

/** Alertes pas encore lues par Julien (bandeau rouge de l'accueil). */
export async function loadMassAccessAlerts(): Promise<MassAccessAlert[]> {
  try {
    const { data, error } = await supabaseService()
      .from("admin_alerts")
      .select("key,created_at,detail")
      .like("key", `${ALERT_PREFIX}%`)
      .is("acknowledged_at", null)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) return [];
    return ((data ?? []) as { key: string; created_at: string; detail: { total?: number } | null }[]).map((r) => ({ key: r.key, created_at: r.created_at, total: Number(r.detail?.total ?? 0) }));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- lecture
export type JournalFilters = { action: JournalAction | null; actor: string | null; target: string | null; days: number };

/** Filtres lus dans l'adresse : listes fermees, longueurs bornees. */
export function parseJournalFilters(get: (name: string) => string | null | undefined): JournalFilters {
  const action = JOURNAL_ACTIONS.find((a) => a === get("action")) ?? null;
  const days = JOURNAL_PERIODS.find((d) => String(d) === get("days")) ?? 30;
  const actor = get("actor")?.trim().toLowerCase().slice(0, 200) || null;
  return { action, actor, target: code(get("target"), 60), days };
}

/** Nombre de lignes au plus dans un export (la page dit s'il en manque). */
export const JOURNAL_EXPORT_MAX = 5000;
const PAGE = 1000;

export async function loadSecurityJournal(filters: JournalFilters, limit: number): Promise<{ available: boolean; rows: JournalRow[]; truncated: boolean }> {
  const rows: JournalRow[] = [];
  try {
    const since = new Date(Date.now() - filters.days * 86_400_000).toISOString();
    let more = true;
    while (more && rows.length <= limit) {
      let q = supabaseService().from("security_journal").select(COLUMNS).gte("created_at", since);
      if (filters.action) q = q.eq("action", filters.action);
      if (filters.actor) q = q.eq("actor", filters.actor);
      if (filters.target) q = q.eq("target_type", filters.target);
      const { data, error } = await q.order("id", { ascending: false }).range(rows.length, rows.length + PAGE - 1);
      if (error) return { available: false, rows: [], truncated: false };
      const batch = (data ?? []) as JournalRow[];
      rows.push(...batch);
      more = batch.length === PAGE;
    }
    return { available: true, rows: rows.slice(0, limit), truncated: rows.length > limit };
  } catch {
    return { available: false, rows: [], truncated: false };
  }
}
