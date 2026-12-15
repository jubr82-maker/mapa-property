import { withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { checkHoneypot } from "@/lib/honeypot";
import { sendLeadEmails } from "@/lib/email/lead-emails";
import { insertScelle } from "@/lib/lead-insert";

const isEmail = (s: unknown): s is string =>
  typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 60_000, max: 5, namespace: "arcova" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const body = await readJsonBody<Record<string, unknown> & {
    captchaToken?: string;
    honeypot?: string;
  }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });

  if (!checkHoneypot(body.honeypot as string | undefined)) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }
  const bad = invalidField(body, { email: RULES.email, first_name: RULES.name, last_name: RULES.name, phone: RULES.phone, company: RULES.subject, role: RULES.subject, message: RULES.message, country: RULES.code, lang: RULES.lang, captchaToken: RULES.token });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  const email = isEmail(body.email) ? body.email : undefined;
  const first_name = str(body.first_name);
  const last_name = str(body.last_name);

  if (!email || !first_name || !last_name) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const ok = await verifyTurnstile(body.captchaToken, clientIp(req));
  if (!ok) return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });

  const sb = supabaseService();
  const { error } = await insertScelle(sb, "arcova_waitlist", {
    email,
    first_name,
    last_name,
    phone: str(body.phone),
    company: str(body.company),
    role: str(body.role),
    message: str(body.message),
    country: str(body.country),
    source: "arcova-landing",
  });

  if (error) {
    console.error("[api/arcova-waitlist]", { code: error.code });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  const messageLines = [
    `[Société] ${str(body.company) ?? "—"}`,
    `[Fonction] ${str(body.role) ?? "—"}`,
    `[Pays] ${str(body.country) ?? "—"}`,
    `[Message] ${str(body.message) ?? "—"}`,
  ];
  await sendLeadEmails({
    contactEmail: email,
    firstName: first_name,
    lastName: last_name,
    phone: str(body.phone),
    subject: "Inscription ARCOVA",
    message: messageLines.join("\n"),
    type: "arcova_waitlist",
    source: "arcova-landing",
    locale: str(body.lang),
  });

  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("arcova", handlePost);
