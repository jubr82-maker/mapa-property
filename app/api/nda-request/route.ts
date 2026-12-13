// Endpoint demande de NDA off-market (BUG 5).
//
// Écriture Supabase : table `leads` UNIQUEMENT (règle inviolable
// CLAUDE.md — pas de nouvelle table créée ici). type="nda_request",
// property_ref = id du bien off-market. La consigne RGPD est tracée
// dans `message` (jamais perdue) + tentative best-effort sur la colonne
// `rgpd_consent_at` (no-op tant que la migration BUG 7 n'est pas
// appliquée — n'échoue jamais l'enregistrement).
//
// Email : notification interne + accusé de réception client, via la
// couche SMTP partagée (lib/email/lead-emails.ts). Best effort, ne
// throw jamais.
import { attributionColumns } from "@/lib/pilotage/attribution";
import { withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { checkHoneypot } from "@/lib/honeypot";
import { numeroPlausible } from "@/lib/geo/indicatifs";
import { insertLeadWithConsent } from "@/lib/lead-insert";
import { shouldDropTestLead } from "@/lib/test-email";
import { sendLeadEmails } from "@/lib/email/lead-emails";

const isEmail = (s: unknown): s is string =>
  typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

async function handlePost(req: Request) {
  const limit = await rateLimit(req, {
    windowMs: 60_000,
    max: 5,
    namespace: "nda-request",
  });
  if (!limit.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const body = await readJsonBody<Record<string, unknown> & {
    turnstile_token?: string;
    honeypot?: string;
  }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });

  if (!checkHoneypot(body.honeypot as string | undefined)) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }
  const bad = invalidField(body, { email: RULES.email, first_name: RULES.name, last_name: RULES.name, phone: RULES.phone, message: RULES.message, property_ref: RULES.ref, property_title: RULES.ref, country: RULES.code, lang: RULES.lang, turnstile_token: RULES.token });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  const firstName = str(body.first_name);
  const lastName = str(body.last_name);
  const propertyRef = str(body.property_ref);
  if (
    !isEmail(body.email) ||
    !firstName ||
    !lastName ||
    !propertyRef ||
    body.nda_accepted !== true ||
    body.proof_of_funds !== true ||
    body.rgpd_consent !== true
  ) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }
  // BUG T7 : en prod, emails de test E2E -> OK sans INSERT.
  if (shouldDropTestLead(body.email)) {
    return NextResponse.json({ ok: true });
  }

  const turnstileOk = await verifyTurnstile(
    body.turnstile_token,
    clientIp(req),
  );
  if (!turnstileOk) {
    return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });
  }

  const phone =
    typeof body.phone === "string" && numeroPlausible(body.phone)
      ? body.phone
      : undefined;
  const consentAt = new Date().toISOString();
  const project = str(body.message) ?? "";
  const propertyTitle = str(body.property_title) ?? propertyRef;
  const message =
    `${project}\n\n` +
    `[Bien] ${propertyTitle} (${propertyRef})\n` +
    `[NDA] accepté · [Capacité financière] confirmée\n` +
    `[RGPD] consentement accordé le ${consentAt}`;

  // IMPORTANT : pas de .select()/RETURNING. `leads` est privée — l'anon
  // a une policy INSERT mais PAS de policy SELECT, donc INSERT…RETURNING
  // est rejeté (« violates row-level security policy »). On insère sans
  // retour, comme /api/lead (chemin prouvé). Le type "offmarket_request"
  // est RLS-safe ; la nature NDA est portée par `source` (filtrable
  // admin) et l'audit consentement reste dans `message`.
  const sb = supabaseService();
  const ins = await insertLeadWithConsent(
    sb,
    "leads",
    {
      ...attributionColumns(body.attribution),
      email: body.email,
      first_name: firstName,
      last_name: lastName,
      phone,
      message,
      type: "offmarket_request",
      property_ref: propertyRef,
      source: `nda_request:offmarket:${propertyRef}`,
      country: str(body.country),
      lang: str(body.lang),
    },
    consentAt,
  );

  if (!ins.ok) {
    // Pas de "details"/"hint" : peuvent échoer la valeur fautive sur une
    // violation de contrainte Postgres (cf. api/lead/route.ts).
    console.error("[api/nda-request] supabase insert", {
      code: ins.error?.code,
    });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  await sendLeadEmails({
    contactEmail: body.email,
    firstName,
    lastName,
    phone,
    subject: `NDA, ${propertyTitle}`,
    message:
      `[Bien] ${propertyTitle} (${propertyRef})\n` +
      `[NDA accepté] oui\n` +
      `[Capacité financière confirmée] oui\n\n` +
      (project || ""),
    type: "offmarket_request",
    source: `nda_request:offmarket:${propertyRef}`,
    propertyRef,
    locale: str(body.lang),
  });

  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("nda_request", handlePost);
