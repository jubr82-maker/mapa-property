// Espace vendeur (25 dec. 2026) : demande d'action. Ordre : limite de debit,
// anti-robots, puis e-mail de confirmation a l'adresse de la fiche du vendeur
// (jamais une adresse recue ici). Rien n'est transmis avant la confirmation.
import { NextResponse } from "next/server";
import { withFormEvents } from "@/lib/pilotage/form-events";
import { rateLimit } from "@/lib/rate-limit";
import { supabaseService } from "@/lib/supabase-service";
import { clientIp, verifyTurnstile } from "@/lib/turnstile";
import { invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { demanderAction } from "@/lib/vendeur/espace";

export const dynamic = "force-dynamic";
const STATUT = { ok: 200, invalide: 404, limite: 429, echec: 503 } as const;

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 15 * 60_000, max: 10, namespace: "espace-vendeur-api" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const body = await readJsonBody<{ jeton?: unknown; action?: unknown; turnstile_token?: string }>(req, 4096);
  if (!body) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  if (invalidField(body, { turnstile_token: RULES.token })) return NextResponse.json({ error: "invalid_field" }, { status: 400 });
  if (!(await verifyTurnstile(body.turnstile_token, clientIp(req)))) return NextResponse.json({ error: "captcha_failed" }, { status: 403 });
  const r = await demanderAction(supabaseService(), body.jeton, body.action);
  return NextResponse.json({ resultat: r }, { status: STATUT[r] });
}

export const POST = withFormEvents("espace_vendeur", handlePost);
