import { withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { sealLead } from "@/lib/security/lead-crypto";
import { checkHoneypot } from "@/lib/honeypot";
import { sendLeadEmails } from "@/lib/email/lead-emails";
import { formatPrice, formatSurface } from "@/lib/format/numbers";

const isEmail = (s: unknown): s is string =>
  typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const num = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 1_000_000_000 ? v : undefined);

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 60_000, max: 5, namespace: "offmarket-request" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const body = await readJsonBody<Record<string, unknown> & {
    captchaToken?: string;
    turnstile_token?: string;
    honeypot?: string;
  }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });

  if (!checkHoneypot(body.honeypot as string | undefined)) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }
  const bad = invalidField(body, { email: RULES.email, prenom: RULES.name, nom: RULES.name, telephone: RULES.phone, property_id: { max: 100, pattern: /^[\w-]+$/ }, pays_recherche: RULES.subject, ville_quartier: RULES.ref, criteres_precis: RULES.message, lang: RULES.lang, captchaToken: RULES.token, turnstile_token: RULES.token });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  if (
    !isEmail(body.email) ||
    typeof body.prenom !== "string" ||
    typeof body.nom !== "string" ||
    typeof body.property_id !== "string"
  ) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const captchaToken = (body.captchaToken ?? body.turnstile_token) as string | undefined;
  const ok = await verifyTurnstile(captchaToken, clientIp(req));
  if (!ok) return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });

  const sb = supabaseService();

  let leadId: string | null = null;
  const { data: lead } = await sb
    .from("leads")
    .insert(sealLead({
      first_name: body.prenom,
      last_name: body.nom,
      email: body.email,
      phone: str(body.telephone),
      message: str(body.criteres_precis),
      type: "offmarket_request",
      source: `offmarket:${body.property_id}`,
      property_ref: body.property_id,
      lang: str(body.lang),
    }) as never)
    .select("id")
    .single();
  if (lead && (lead as { id?: string }).id) {
    leadId = (lead as { id: string }).id;
  }

  const { data, error } = await sb
    .from("offmarket_requests")
    .insert({
      property_id: body.property_id,
      lead_id: leadId,
      prenom: body.prenom,
      nom: body.nom,
      email: body.email,
      telephone: str(body.telephone) ?? null,
      pays_recherche: str(body.pays_recherche) ?? null,
      ville_quartier: str(body.ville_quartier) ?? null,
      budget_max_eur: num(body.budget_max_eur) ?? null,
      surface_souhaitee_m2: num(body.surface_souhaitee_m2) ?? null,
      criteres_precis: str(body.criteres_precis) ?? null,
      status: "pending",
    } as never)
    .select("id")
    .single();

  if (error) {
    console.error("[api/offmarket-request]", { code: error.code });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  const messageLines = [
    `[Pays recherché] ${str(body.pays_recherche) ?? "—"}`,
    `[Ville / quartier] ${str(body.ville_quartier) ?? "—"}`,
    `[Budget max] ${num(body.budget_max_eur) ? formatPrice(num(body.budget_max_eur)!, "fr") : "—"}`,
    `[Surface souhaitée] ${num(body.surface_souhaitee_m2) ? formatSurface(num(body.surface_souhaitee_m2)!, "fr") : "—"}`,
    `[Critères] ${str(body.criteres_precis) ?? "—"}`,
  ];
  await sendLeadEmails({
    contactEmail: body.email,
    firstName: body.prenom,
    lastName: body.nom,
    phone: str(body.telephone),
    subject: "Demande off-market",
    message: messageLines.join("\n"),
    type: "offmarket_request",
    source: `offmarket:${body.property_id}`,
    propertyRef: body.property_id,
    locale: str(body.lang),
  });

  return NextResponse.json({
    ok: true,
    request_id: (data as { id?: string } | null)?.id,
    lead_id: leadId,
  });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("offmarket_request", handlePost);
