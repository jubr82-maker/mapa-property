import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/supabase-service";
import { autreSite } from "@/lib/forms/saisie";
import { rateLimit } from "@/lib/rate-limit";
import { visitorKey } from "@/lib/security/fingerprint";
import { safeError } from "@/lib/security/safe-log";
import { donneesMesurees, origineMesuree, pageMesuree } from "@/lib/tracking/nettoyer";
import { adresseIp, compterVue, cookieSuiviRecu } from "@/lib/tracking/vue-bien";
import { boundedJson, readJsonBody } from "@/lib/validators/input";

/** Texte borne, sinon null : une mesure d'audience ne stocke rien de long. */
const text = (v: unknown, max: number): string | null => (typeof v === "string" && v ? v.replace(/\u0000/g, "").slice(0, max) : null);

/**
 * POST /api/track — endpoint d'ingestion tracking_events.
 *
 * Sécurité :
 *   - RGPD : empreinte avec sel secret seulement, jamais l'adresse IP. Sans
 *     TRACKING_IP_SALT, rien n'est mesure (bandeau rouge dans Santé).
 *   - Accord : le cookie de suivi (pose seulement apres l'accord
 *     « Statistiques ») doit accompagner l'appel et porter le meme identifiant.
 *     Sans lui, ou depuis un autre site, rien n'est enregistre.
 *   - Contenu : lib/tracking/nettoyer.ts (ni texte tape, ni revenus, ni
 *     coordonnees, ni page a jeton personnel).
 *   - Limite : 60 événements par visiteur et par minute, en mémoire (une
 *     mesure d'audience ne justifie pas un appel à la base par événement).
 *   - Validation event_type contre liste fermée (cf. CHECK constraint SQL).
 *   - Best-effort : si insert échoue, retourne 200 quand même (ne casse pas
 *     l'UX client) ; l'erreur est journalisée.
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
    if (autreSite(req) || cookieSuiviRecu(req) !== body.session_id) return NextResponse.json({ ok: true }, { status: 200 });

    const ipHash = visitorKey(adresseIp(req));
    if (!ipHash) return NextResponse.json({ ok: true }, { status: 200 });

    const limit = await rateLimit(req, { windowMs: 60_000, max: 60, namespace: "track", shared: false });
    if (!limit.ok) {
      return NextResponse.json({ ok: true, rate_limited: true }, { status: 200 });
    }

    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    const page = pageMesuree(body.page);
    // Adresse envoyee mais refusee : page a jeton personnel, rien n'est garde.
    if (body.page && !page) return NextResponse.json({ ok: true }, { status: 200 });
    const locale = body.locale === "fr" || body.locale === "en" || body.locale === "de" ? body.locale : null;

    // Etape 0 (dec. 2026, quotas Vercel) : la vue d'un bien est comptee ICI
    // (property_views), dans le meme appel que l'evenement property_view.
    // Avant, la fiche appelait aussi /api/track-view : deux fonctions par
    // vue. Doublons du jour refuses en base (index unique).
    if (body.event_type === "property_view" && !(await compterVue(req, body.event_data?.property_id, locale))) return NextResponse.json({ ok: true }, { status: 200 });

    const donnees = body.event_data ? boundedJson(body.event_data, { maxKeys: 30, maxString: 300, maxItems: 20, depth: 2 }) : null;
    const { error } = await supabaseService().from("tracking_events").insert({
      session_id: body.session_id,
      event_type: body.event_type,
      event_data: donnees !== null && typeof donnees === "object" && !Array.isArray(donnees) ? donneesMesurees(body.event_type, donnees as Record<string, unknown>) : null,
      page,
      referrer: origineMesuree(body.referrer),
      user_agent: text(req.headers.get("user-agent"), 300),
      ip_hash: ipHash,
      locale,
    });
    if (error) console.error("[api/track] evenement non enregistre", { code: error.code });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/track] error", safeError(err));
    return NextResponse.json({ ok: true }, { status: 200 }); // never fail loud
  }
}

export const dynamic = "force-dynamic";
