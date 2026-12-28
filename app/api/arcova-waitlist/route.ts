// Inscription ARCOVA. Plus aucune page du site ne l'appelle, l'adresse reste
// ouverte et applique les memes regles que les autres formulaires (audit du
// 28 dec. 2026, F5, A14).
import { marquerReponse, withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { checkHoneypot } from "@/lib/honeypot";
import { sendLeadEmails } from "@/lib/email/lead-emails";
import { insertScelle } from "@/lib/lead-insert";
import { autreSite, emailSaisi, ligneAccord, lignes, ligneTelephone, lireTelephone, texteVisiteur } from "@/lib/forms/saisie";
import { shouldDropTestLead } from "@/lib/test-email";

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 60_000, max: 5, namespace: "arcova" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const body = await readJsonBody<Record<string, unknown> & { captchaToken?: string }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });

  if (!checkHoneypot(body.honeypot)) {
    return marquerReponse(NextResponse.json({ ok: true }, { status: 200 }), "robot");
  }
  if (autreSite(req)) return marquerReponse(NextResponse.json({ error: "forbidden" }, { status: 403 }), "refuse");
  const bad = invalidField(body, { email: RULES.email, first_name: RULES.name, last_name: RULES.name, phone: RULES.phone, company: RULES.subject, role: RULES.subject, message: RULES.message, country: RULES.code, lang: RULES.lang, captchaToken: RULES.token });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  const email = emailSaisi(body.email);
  const first_name = str(body.first_name);
  const last_name = str(body.last_name);

  if (!email || !first_name || !last_name) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }
  if (body.rgpd_consent !== true) return NextResponse.json({ error: "rgpd_required" }, { status: 400 });
  if (shouldDropTestLead(email)) return marquerReponse(NextResponse.json({ ok: true }), "essai");

  const ok = await verifyTurnstile(body.captchaToken, clientIp(req));
  if (!ok) return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });

  const { phone, aVerifier } = lireTelephone(body.phone);
  const message = texteVisiteur(body.message);
  const { error } = await insertScelle(supabaseService(), "arcova_waitlist", {
    email,
    first_name,
    last_name,
    phone,
    company: str(body.company),
    role: str(body.role),
    // L'accord date est garde dans le message, chiffre avec lui.
    message: lignes(...ligneTelephone(aVerifier), message, ligneAccord(new Date().toISOString())),
    country: str(body.country),
    source: "arcova-landing",
  });

  if (error) {
    console.error("[api/arcova-waitlist]", { code: error.code });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  await sendLeadEmails({
    contactEmail: email,
    firstName: first_name,
    lastName: last_name,
    phone,
    subject: "Inscription ARCOVA",
    message: lignes(
      ...ligneTelephone(aVerifier),
      `[Société] ${str(body.company) ?? "non précisée"}`,
      `[Fonction] ${str(body.role) ?? "non précisée"}`,
      `[Pays] ${str(body.country) ?? "non précisé"}`,
      `[Message] ${message ?? "aucun"}`,
    ),
    type: "arcova_waitlist",
    source: "arcova-landing",
    locale: str(body.lang),
  });

  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("arcova", handlePost);
