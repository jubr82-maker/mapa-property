// Limites de debit (etape 1, dec. 2026). Avant, chaque instance du site
// comptait seule, en memoire : un robot reparti sur plusieurs instances
// passait a travers. Le compteur est maintenant commun, dans Supabase
// (public.rate_limits, fonction rate_limit_hit, SQL 45) :
//   1. la memoire de l'instance refuse tout de suite une rafale (sans appel) ;
//   2. sinon la base compte, pour toutes les instances a la fois ;
//   3. si la base ne repond pas (SQL 45 pas encore execute, panne), la limite
//      en memoire continue seule : un formulaire n'est jamais bloque.
// Aucune adresse IP n'est gardee : la cle est une empreinte.
import { supabaseService } from "@/lib/supabase-service";
import { securityKey } from "@/lib/security/fingerprint";

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  namespace: string;
  /** false : memoire de l'instance seulement (mesure d'audience, sans enjeu). */
  shared?: boolean;
}

export type RateLimitResult = { ok: boolean; remaining: number; resetIn: number };

const buckets = new Map<string, { count: number; resetAt: number }>();

function memoryHit(key: string, max: number, windowMs: number, now = Date.now()): RateLimitResult {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: max - 1, resetIn: windowMs };
  }
  if (b.count >= max) return { ok: false, remaining: 0, resetIn: b.resetAt - now };
  b.count += 1;
  return { ok: true, remaining: max - b.count, resetIn: b.resetAt - now };
}

const DB_TIMEOUT_MS = 1500;
/** Fonction absente : nouvel essai apres 5 minutes ; panne : apres 30 secondes. */
const RETRY_MISSING_MS = 5 * 60_000;
const RETRY_ERROR_MS = 30_000;
let sharedOffUntil = 0;

async function sharedHit(key: string, max: number, windowMs: number): Promise<RateLimitResult | null> {
  if (Date.now() < sharedOffUntil) return null;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const { data, error } = await supabaseService()
      .rpc("rate_limit_hit", { p_key: key, p_max: max, p_window_seconds: Math.ceil(windowMs / 1000) })
      .abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS));
    const row = (Array.isArray(data) ? data[0] : data) as { allowed?: boolean; remaining?: number; reset_in_ms?: number } | null;
    if (error || typeof row?.allowed !== "boolean") {
      const missing = error?.code === "PGRST202" || error?.code === "42883";
      sharedOffUntil = Date.now() + (missing ? RETRY_MISSING_MS : RETRY_ERROR_MS);
      if (!missing) console.error("[rate-limit] compteur commun indisponible", { code: error?.code ?? "reponse" });
      return null;
    }
    return { ok: row.allowed, remaining: Number(row.remaining ?? 0), resetIn: Number(row.reset_in_ms ?? windowMs) };
  } catch {
    sharedOffUntil = Date.now() + RETRY_ERROR_MS;
    console.error("[rate-limit] compteur commun injoignable");
    return null;
  }
}

/** Limite pour une valeur quelconque (compte admin, adresse IP d'une action serveur). */
export async function hitLimit(value: string, { windowMs, max, namespace, shared = true }: RateLimitOptions): Promise<RateLimitResult> {
  const key = `${namespace}:${securityKey("limit", value)}`;
  const local = memoryHit(key, max, windowMs);
  if (!local.ok || !shared) return local;
  return (await sharedHit(key, max, windowMs)) ?? local;
}

/** Limite par visiteur d'une route API. */
export async function rateLimit(req: Request, options: RateLimitOptions): Promise<RateLimitResult> {
  // Sans x-forwarded-for : x-real-ip, pour ne pas compter tout le monde ensemble (I194).
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "unknown";
  return hitLimit(ip, options);
}

/** Tests seulement : oublie les compteurs en memoire et l'etat de la base. */
export function resetRateLimitMemory(): void {
  buckets.clear();
  sharedOffUntil = 0;
}

// Menage des compteurs expires, toutes les minutes.
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, b] of buckets.entries()) if (b.resetAt < now) buckets.delete(key);
  }, 60_000).unref?.();
}
