// Connexions a l'admin sous surveillance (etape 1, dec. 2026), table
// public.admin_connections (SQL 45). Chaque tentative est notee : date,
// appareil en clair (navigateur, systeme), pays approximatif, resultat. Ni
// adresse IP, ni mot de passe, ni code : empreintes avec sel seulement.
//   - un appareil est reconnu par un cookie aleatoire (httpOnly, /admin) ;
//   - 5 echecs en 15 minutes pour le meme appareil OU la meme connexion
//     internet bloquent 30 minutes (effacer le cookie ne suffit donc pas) ;
//   - la premiere connexion complete d'un appareil inconnu declenche l'alerte.
// Avant l'execution du SQL 45, le blocage continue en memoire de l'instance.
// Rien ici n'accorde un acces : ces fonctions ne peuvent que refuser.
import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseService } from "@/lib/supabase-service";
import { securityKey } from "@/lib/security/fingerprint";
import { safeError } from "@/lib/security/safe-log";
import { hitLimit } from "@/lib/rate-limit";
import { sendAdminAlert } from "@/lib/pilotage/alerts";
import { isAdminEmail } from "@/lib/admin/admin-emails";
import { ADMIN_LOCALE } from "@/lib/datetime";
import {
  countryFromHeaders,
  countryName,
  describeDevice,
  DEVICE_COOKIE,
  DEVICE_COOKIE_MAX_AGE_SECONDS,
  LOGIN_BLOCK_MS,
  LOGIN_FAILURE_WINDOW_MS,
  shouldBlock,
  type DeviceNames,
} from "@/lib/admin/device";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Device = DeviceNames & { deviceHash: string; networkHash: string; country: string | null };
export type ConnectionStep = "password" | "code" | "passkey" | "direct";
/** ok : connexion complete ; partial : mot de passe juste, code attendu. */
export type ConnectionResult = "ok" | "partial" | "refused" | "blocked";

export function deviceFrom(input: { cookie?: string | null; get: (name: string) => string | null | undefined }): Device {
  const ip = input.get("x-forwarded-for")?.split(",")[0]?.trim() || input.get("x-real-ip") || "unknown";
  const ua = input.get("user-agent") ?? "";
  const networkHash = securityKey("network", ip);
  return {
    ...describeDevice(ua),
    deviceHash: input.cookie && UUID.test(input.cookie) ? securityKey("device", input.cookie) : securityKey("device", `${ip}|${ua}`),
    networkHash,
    country: countryFromHeaders(input.get),
  };
}

/**
 * Session ouverte sur CE navigateur et CETTE connexion internet (etape 1B) :
 * une session copiee sur un autre appareil garde donc sa propre ligne.
 */
export function sessionKeyOf(sessionId: string, get: (name: string) => string | null | undefined): string {
  const ip = get("x-forwarded-for")?.split(",")[0]?.trim() || get("x-real-ip") || "unknown";
  return securityKey("session", `${sessionId}|${ip}|${get("user-agent") ?? ""}`);
}

/**
 * Repere d'un navigateur qui n'en a pas encore : calcule, jamais tire au
 * hasard. Plusieurs requetes parties en meme temps (page, prechargements)
 * recoivent ainsi le MEME repere. Avant (07/12/2026), chacune inventait le
 * sien et la meme connexion etait notee deux fois comme nouvel appareil.
 */
export function deviceIdForSession(sessionKey: string): string {
  const h = securityKey("device-id", sessionKey);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** Options du cookie d'appareil : illisible par le code du navigateur. */
export const deviceCookieOptions = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/admin", maxAge: DEVICE_COOKIE_MAX_AGE_SECONDS };

/** Appareil de l'action serveur en cours ; pose le cookie s'il manque. */
export async function currentDevice(): Promise<Device> {
  const [h, jar] = await Promise.all([headers(), cookies()]);
  let cookie = jar.get(DEVICE_COOKIE)?.value;
  if (!cookie || !UUID.test(cookie)) {
    cookie = randomUUID();
    try {
      jar.set(DEVICE_COOKIE, cookie, deviceCookieOptions);
    } catch {
      // Lecture seule (page) : le cookie sera pose par une action.
      cookie = undefined;
    }
  }
  return deviceFrom({ cookie, get: (n) => h.get(n) });
}

// ---------------------------------------------------------------- blocage
const memory = new Map<string, { failures: number[]; blockedUntil: number }>();
const keysOf = (d: Device) => [`d:${d.deviceHash}`, `n:${d.networkHash}`];

function memoryBlocked(d: Device, now: number): boolean {
  return keysOf(d).some((k) => (memory.get(k)?.blockedUntil ?? 0) > now);
}

/** Vrai si l'echec atteint la limite : l'appareil est bloque a partir de maintenant. */
function memoryFailure(d: Device, now: number): boolean {
  let block = false;
  if (memory.size > 5000) memory.clear();
  for (const k of keysOf(d)) {
    const m = memory.get(k) ?? { failures: [], blockedUntil: 0 };
    m.failures = [...m.failures.filter((t) => now - t < LOGIN_FAILURE_WINDOW_MS), now];
    if (shouldBlock(m.failures, now)) {
      m.blockedUntil = now + LOGIN_BLOCK_MS;
      m.failures = [];
      block = true;
    }
    memory.set(k, m);
  }
  return block;
}

/** Tests seulement. */
export function resetConnectionMemory(): void {
  memory.clear();
  seenSessions.clear();
}

/**
 * Refus affiches mais jamais comptes dans les 5 echecs : controle Turnstile
 * manque, tentative faite pendant un blocage (elle ne doit pas le prolonger),
 * fenetre d'empreinte ou Face ID fermee par la personne.
 */
export const UNCOUNTED_REASONS: readonly string[] = ["captcha", "device_blocked", "passkey_window"];

type SeenRow = { reason: string | null; created_at: string };

async function recent(d: Device, result: ConnectionResult, sinceMs: number): Promise<SeenRow[] | null> {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const read = (column: "device_hash" | "network_hash", value: string) =>
    supabaseService().from("admin_connections").select("reason,created_at").eq("result", result).eq(column, value).gte("created_at", since).order("created_at", { ascending: false }).limit(60);
  try {
    const [a, b] = await Promise.all([read("device_hash", d.deviceHash), read("network_hash", d.networkHash)]);
    if (a.error || b.error) return null;
    // Le plus grand des deux compteurs, sans compter deux fois la meme ligne.
    const counted = (rows: SeenRow[]) => rows.filter((r) => !UNCOUNTED_REASONS.includes(r.reason ?? ""));
    const [x, y] = [counted((a.data ?? []) as SeenRow[]), counted((b.data ?? []) as SeenRow[])];
    return x.length >= y.length ? x : y;
  } catch {
    return null;
  }
}

/** Trop de tentatives, ou appareil bloque : la connexion est refusee avant tout controle. */
export async function connectionRefused(d: Device, step: ConnectionStep | "forgot", account?: string | null): Promise<"blocked" | null> {
  // Compteur commun et atomique : des tentatives lancees en meme temps ne
  // passent pas entre deux lectures (connexion admin, point 5 de l'etape 0).
  const limit = await hitLimit(d.networkHash, { windowMs: LOGIN_FAILURE_WINDOW_MS, max: 15, namespace: `admin-${step}` });
  if (!limit.ok) return noteRefusal(d, step, account);
  // Codes seulement (le mot de passe est deja juste) : un inconnu ne peut pas
  // fermer la porte a Julien en essayant son adresse depuis ailleurs.
  if (account && !(await hitLimit(account, { windowMs: LOGIN_FAILURE_WINDOW_MS, max: 30, namespace: `admin-${step}-compte` })).ok) return noteRefusal(d, step, account);
  const blocked = memoryBlocked(d, Date.now()) || ((await recent(d, "blocked", LOGIN_BLOCK_MS))?.length ?? 0) > 0;
  return blocked ? noteRefusal(d, step, account) : null;
}

/**
 * Refus avant tout controle : affiche dans la page Connexions, jamais compte
 * comme un echec. Au plus 30 lignes par quart d'heure et par connexion internet,
 * pour qu'un robot ne remplisse pas la table.
 */
async function noteRefusal(d: Device, step: ConnectionStep | "forgot", account?: string | null): Promise<"blocked"> {
  if (step !== "forgot" && (await hitLimit(d.networkHash, { windowMs: LOGIN_FAILURE_WINDOW_MS, max: 30, namespace: "admin-refus" })).ok) {
    await insert(d, { step, result: "refused", account: accountOf(account), reason: "device_blocked", newDevice: false });
  }
  return "blocked";
}

/** "duplicate" : cette session est deja notee (index unique du SQL 46). */
async function insert(d: Device, row: { step: ConnectionStep; result: ConnectionResult; account: string | null; reason: string | null; newDevice: boolean; sessionKey?: string | null }): Promise<"ok" | "duplicate"> {
  try {
    const values = {
      step: row.step,
      result: row.result,
      account: row.account,
      reason: row.reason?.slice(0, 120) ?? null,
      browser: d.browser,
      system: d.system,
      country: d.country,
      device_hash: d.deviceHash,
      network_hash: d.networkHash,
      new_device: row.newDevice,
    };
    const write = (v: object) => supabaseService().from("admin_connections").insert(v);
    let { error } = await write(row.sessionKey ? { ...values, session_hash: row.sessionKey } : values);
    if (error?.code === "23505" && row.step === "direct") return "duplicate";
    // Colonne pas encore creee (SQL 46), ou code ressaisi dans la meme session.
    if (error && row.sessionKey && ["23505", "PGRST204", "42703"].includes(error.code)) ({ error } = await write(values));
    if (error && error.code !== "PGRST205" && error.code !== "42P01") console.warn("[admin-connexions] ecriture impossible", { code: error.code });
  } catch {
    console.warn("[admin-connexions] journal indisponible");
  }
  return "ok";
}

/** Seul un compte de la liste admin est note ; une adresse inconnue ne l'est jamais. */
const accountOf = (email: string | null | undefined) => (isAdminEmail(email) ? String(email).trim().toLowerCase() : null);

/**
 * Lecture impossible (I203, 28 dec. 2026) : dans le doute, l'alerte part. Seule
 * exception, la table absente (SQL 45 pas lance) : la page Connexions le dit,
 * et une alerte a chaque connexion ne voudrait plus rien dire.
 */
async function isNewDevice(d: Device): Promise<boolean> {
  try {
    const { data, error } = await supabaseService().from("admin_connections").select("id").eq("result", "ok").eq("device_hash", d.deviceHash).limit(1);
    if (error) return error.code !== "PGRST205" && error.code !== "42P01";
    return (data ?? []).length === 0;
  } catch {
    return true;
  }
}

/** Note une tentative ; bloque l'appareil au cinquieme echec ; alerte si l'appareil est inconnu. */
export async function recordConnection(d: Device, entry: { step: ConnectionStep; result: "ok" | "partial" | "refused"; email?: string | null; reason?: string | null; sessionKey?: string | null }): Promise<void> {
  const account = accountOf(entry.email);
  const fresh = entry.result === "ok" ? await isNewDevice(d) : false;
  const written = await insert(d, { step: entry.step, result: entry.result, account, reason: entry.reason ?? null, newDevice: fresh, sessionKey: entry.result === "ok" ? entry.sessionKey : null });
  if (written === "duplicate") return;
  if (entry.result === "refused" && !UNCOUNTED_REASONS.includes(entry.reason ?? "")) {
    const byMemory = memoryFailure(d, Date.now());
    const failures = await recent(d, "refused", LOGIN_FAILURE_WINDOW_MS);
    if (byMemory || (failures && shouldBlock(failures.map((f) => Date.parse(f.created_at)), Date.now()))) {
      for (const k of keysOf(d)) memory.set(k, { failures: [], blockedUntil: Date.now() + LOGIN_BLOCK_MS });
      await insert(d, { step: entry.step, result: "blocked", account, reason: "too_many_failures", newDevice: false });
    }
  }
  if (fresh) {
    await sendAdminAlert("new_device", {
      account,
      device: [d.browser, d.system].filter(Boolean).join(", "),
      country: countryName(d.country, ADMIN_LOCALE),
    });
  }
}

/**
 * Session complete qui n'est pas passee par la page de connexion (proxy.ts) :
 * notee une fois par session, comme une connexion, pour qu'une session ouverte
 * ou copiee ailleurs se voie dans la page Connexions.
 */
const seenSessions = new Set<string>();
export async function recordDirectSession(sessionKey: string, email: string | null | undefined, d: Device): Promise<void> {
  if (seenSessions.has(sessionKey)) return;
  if (seenSessions.size > 1000) seenSessions.clear();
  seenSessions.add(sessionKey);
  await recordConnection(d, { step: "direct", result: "ok", email, sessionKey });
}

/** Cle de la session qui vient de s'ouvrir dans une action serveur (code, Passkey). */
export async function currentSessionKey(supabase: SupabaseClient): Promise<string | null> {
  try {
    const [{ data }, h] = await Promise.all([supabase.auth.getClaims(), headers()]);
    const sid = data?.claims?.session_id;
    return typeof sid === "string" ? sessionKeyOf(sid, (n) => h.get(n)) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- lecture
export type ConnectionRow = {
  id: number;
  created_at: string;
  step: ConnectionStep;
  result: ConnectionResult;
  account: string | null;
  reason: string | null;
  browser: string | null;
  system: string | null;
  country: string | null;
  new_device: boolean;
};
const COLUMNS = "id,created_at,step,result,account,reason,browser,system,country,new_device";

export async function loadConnections(limit = 200): Promise<{ available: boolean; rows: ConnectionRow[] }> {
  try {
    const { data, error } = await supabaseService().from("admin_connections").select(COLUMNS).order("created_at", { ascending: false }).limit(limit);
    if (error) return { available: false, rows: [] };
    return { available: true, rows: (data ?? []) as ConnectionRow[] };
  } catch {
    return { available: false, rows: [] };
  }
}

/** Lignes des 7 derniers jours, pour les quatre compteurs de la page. */
export function lastWeek(rows: ConnectionRow[], now = Date.now()): ConnectionRow[] {
  return rows.filter((r) => now - Date.parse(r.created_at) < 7 * 86_400_000);
}

export const connectionAlertKey = (id: number | string) => `connexion:${id}`;

/**
 * Une meme connexion notee deux fois avant la correction de l'etape 1B :
 * meme compte, meme navigateur, meme pays, a moins de 10 secondes.
 */
const SAME_CONNECTION_MS = 10_000;
export function sameConnection(a: ConnectionRow, b: ConnectionRow): boolean {
  return (
    a.new_device && b.new_device && (a.step === "direct" || b.step === "direct") && a.result === b.result &&
    a.account === b.account && a.browser === b.browser && a.system === b.system && a.country === b.country &&
    Math.abs(Date.parse(a.created_at) - Date.parse(b.created_at)) < SAME_CONNECTION_MS
  );
}

/** Lignes a confirmer ensemble : celle choisie et ses doubles. */
export async function connectionIdsToConfirm(id: number): Promise<(number | string)[]> {
  const { rows } = await pendingAlerts();
  const chosen = rows.find((r) => String(r.id) === String(id));
  return chosen ? [...new Set([id, ...rows.filter((r) => sameConnection(r, chosen)).map((r) => r.id)].map(String))] : [id];
}

/**
 * Appareils inconnus et blocages des 30 derniers jours, pas encore confirmes par
 * Julien. `lu` faux : la liste n'a pas pu etre lue, elle n'est pas vide (I203).
 */
export async function lireAlertesConnexion(): Promise<{ lu: boolean; rows: ConnectionRow[] }> {
  const { lu, rows } = await pendingAlerts();
  return { lu, rows: rows.filter((r, i) => !rows.slice(0, i).some((x) => sameConnection(x, r))) };
}

export async function loadConnectionAlerts(): Promise<ConnectionRow[]> {
  return (await lireAlertesConnexion()).rows;
}

async function pendingAlerts(): Promise<{ lu: boolean; rows: ConnectionRow[] }> {
  try {
    const svc = supabaseService();
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const base = () => svc.from("admin_connections").select(COLUMNS).gte("created_at", since).order("created_at", { ascending: false }).limit(20);
    const [fresh, blocked] = await Promise.all([base().eq("new_device", true), base().eq("result", "blocked")]);
    const lu = !fresh.error && !blocked.error;
    if (!lu) console.error("[admin-connexions] alertes illisibles", safeError(fresh.error ?? blocked.error));
    const rows = [...((fresh.data ?? []) as ConnectionRow[]), ...((blocked.data ?? []) as ConnectionRow[])];
    if (rows.length === 0) return { lu, rows };
    // Confirmations illisibles : toutes les alertes restent affichees.
    const { data: seen } = await svc.from("admin_alerts").select("key").in("key", rows.map((r) => connectionAlertKey(r.id)));
    const done = new Set(((seen ?? []) as { key: string }[]).map((s) => s.key));
    return { lu, rows: rows.filter((r) => !done.has(connectionAlertKey(r.id))).sort((a, b) => b.created_at.localeCompare(a.created_at)) };
  } catch {
    return { lu: false, rows: [] };
  }
}
