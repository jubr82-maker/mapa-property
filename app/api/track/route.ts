import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/supabase-service";
import { createHash } from "node:crypto";
import { safeError } from "@/lib/security/safe-log";
import { boundedJson, readJsonBody } from "@/lib/validators/input";

/** Texte borne, sinon null : une mesure d'audience ne stocke rien de long. */
const text = (v: unknown, max: number): string | null => (typeof v === "string" && v ? v.replace(/\u0000/g, "").slice(0, max) : null);

/**
 * POST /api/track — endpoint d'ingestion tracking_events.
 *
 * Sécurité :
 *   - RGPD : ip_hash uniquement (sha256 IP + salt env), pas d'IP brute en BDD.
 *   - Rate limit basique : 60 events/IP/minute (mémoire process — Vercel scale ~OK pour V1).
 *   - Validation event_type contre liste fermée (cf. CHECK constraint SQL).
 *   - Best-effort : si insert échoue, retourne 200 quand même (ne casse pas l'UX client).
 */

const VALID_EVENTS = new Set([
  "page_view",
  "cta_click",
  "form_step_complete",
  "form_submit",
  "contact_reveal",
  "property_view",
  "property_favorite",
  "estimation_compute",
  "emprunt_simulate",
  "rendement_simulate",
  "search_query",
  "scroll_depth_75",
  "exit_intent",
  "bounce",
  "sibling_carousel_view",
  "sibling_carousel_click",
]);

// Rate limit en mémoire (per Vercel function instance — best-effort, pas global)
const RATE_LIMIT_PER_MIN = 60;
const ipBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(ipHash: string): boolean {
  const now = Date.now();
  const bucket = ipBuckets.get(ipHash);
  if (!bucket || now > bucket.resetAt) {
    ipBuckets.set(ipHash, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_PER_MIN) return false;
  bucket.count++;
  return true;
}

function hashIp(ip: string): string {
  const salt = process.env.TRACKING_IP_SALT ?? "mapa_default_salt_change_me_2026";
  return createHash("sha256").update(ip + salt).digest("hex").slice(0, 32);
}

export async function POST(req: Request) {
  try {
    const body = await readJsonBody<{
      session_id?: string;
      event_type?: string;
      event_data?: Record<string, unknown>;
      page?: string;
      referrer?: string;
      locale?: string;
    }>(req, 16 * 1024);

    if (!body || !/^[\w:.-]{1,100}$/.test(String(body.session_id ?? "")) || !body.event_type || !VALID_EVENTS.has(body.event_type)) {
      return NextResponse.json({ ok: true }, { status: 200 }); // best-effort silent
    }

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
      req.headers.get("x-real-ip") ??
      "0.0.0.0";
    const ipHash = hashIp(ip);

    if (!rateLimit(ipHash)) {
      return NextResponse.json({ ok: true, rate_limited: true }, { status: 200 });
    }

    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }
    const supabase = supabaseService();

    // Etape 0 (dec. 2026, quotas Vercel) : la vue d'un bien est comptee ICI
    // (property_views), dans le meme appel que l'evenement property_view.
    // Avant, la fiche appelait aussi /api/track-view : deux fonctions par
    // vue. Meme empreinte du visiteur qu'avant (doublons refuses en base).
    if (body.event_type === "property_view") {
      const pid = typeof body.event_data?.property_id === "string" ? body.event_data.property_id : "";
      if (/^[A-Za-z0-9_-]{1,100}$/.test(pid)) {
        const ua = req.headers.get("user-agent") ?? "";
        const { error: viewError } = await supabase.from("property_views").insert({
          property_id: pid,
          visitor_hash: createHash("sha256").update(`${ip}|${ua}`).digest("hex").slice(0, 32),
          locale: body.locale === "fr" || body.locale === "en" || body.locale === "de" ? body.locale : null,
          referer: req.headers.get("referer")?.slice(0, 500) ?? null,
        });
        if (viewError && viewError.code !== "23505" && viewError.code !== "42P01") console.error("[api/track] vue du bien", { code: viewError.code });
      }
    }

    await supabase.from("tracking_events").insert({
      session_id: body.session_id,
      event_type: body.event_type,
      event_data: body.event_data ? boundedJson(body.event_data, { maxKeys: 30, maxString: 300, maxItems: 20, depth: 2 }) : null,
      page: text(body.page, 500),
      referrer: text(body.referrer, 500),
      user_agent: text(req.headers.get("user-agent"), 300),
      ip_hash: ipHash,
      locale: body.locale === "fr" || body.locale === "en" || body.locale === "de" ? body.locale : null,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/track] error", safeError(err));
    return NextResponse.json({ ok: true }, { status: 200 }); // never fail loud
  }
}

export const dynamic = "force-dynamic";
