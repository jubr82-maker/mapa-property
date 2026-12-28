// Ancienne adresse du formulaire de contact. Plus aucune page du site ne
// l'appelle, elle reste ouverte et applique les memes regles que /api/lead
// (audit du 28 dec. 2026, F5, A14).
import { marquerReponse, withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { insertLeadWithConsent } from "@/lib/lead-insert";
import { checkHoneypot } from "@/lib/honeypot";
import { objetContact } from "@/lib/forms/listes";
import { autreSite, emailSaisi, ligneAccord, lignes, ligneTelephone, lireTelephone, texteVisiteur } from "@/lib/forms/saisie";
import { shouldDropTestLead } from "@/lib/test-email";
import { sendLeadEmails } from "@/lib/email/lead-emails";

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 60_000, max: 5, namespace: "contact" });
  if (!limit.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const body = await readJsonBody<Record<string, unknown> & { captchaToken?: string }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });

  if (!checkHoneypot(body.honeypot)) {
    return marquerReponse(NextResponse.json({ ok: true }, { status: 200 }), "robot");
  }
  if (autreSite(req)) return marquerReponse(NextResponse.json({ error: "forbidden" }, { status: 403 }), "refuse");
  const bad = invalidField(body, { email: RULES.email, name: { max: 240, pattern: RULES.name.pattern }, phone: RULES.phone, subject: RULES.subject, message: RULES.message, lang: RULES.lang, captchaToken: RULES.token });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  const email = emailSaisi(body.email);
  if (!email) {
    return NextResponse.json({ error: "invalid_email" }, { status: 400 });
  }
  if (typeof body.name !== "string" || body.name.trim().length < 2) {
    return NextResponse.json({ error: "invalid_name" }, { status: 400 });
  }
  if (body.rgpd_consent !== true) {
    return NextResponse.json({ error: "rgpd_required" }, { status: 400 });
  }
  // BUG T7 : en prod, emails de test E2E -> OK sans INSERT.
  if (shouldDropTestLead(email)) {
    return marquerReponse(NextResponse.json({ ok: true }), "essai");
  }

  const ok = await verifyTurnstile(body.captchaToken, clientIp(req));
  if (!ok) {
    return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });
  }

  const nameParts = body.name.trim().split(/\s+/);
  const firstName = nameParts[0];
  const lastName = nameParts.slice(1).join(" ") || undefined;
  const subject = objetContact(body.subject);
  const objetSaisi = subject ? undefined : texteVisiteur(body.subject);
  const { phone, aVerifier } = lireTelephone(body.phone);
  const lang = typeof body.lang === "string" && body.lang ? body.lang : undefined;
  const consentAt = new Date().toISOString();
  const texte = lignes(objetSaisi && `Objet saisi : ${objetSaisi}`, ...ligneTelephone(aVerifier), texteVisiteur(body.message)) || undefined;

  const res = await insertLeadWithConsent(
    supabaseService(),
    "leads",
    {
      name: body.name.trim(),
      first_name: firstName,
      last_name: lastName,
      email,
      phone,
      subject,
      message: [subject && `[OBJET] ${subject}`, texte, ligneAccord(consentAt)].filter(Boolean).join("\n\n"),
      type: "general_contact",
      source: "contact",
      lang,
    },
    consentAt,
  );
  if (!res.ok) {
    console.error("[api/contact] supabase insert", { code: res.error?.code });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  await sendLeadEmails({
    contactEmail: email,
    firstName,
    lastName,
    phone,
    subject,
    message: texte,
    type: "general_contact",
    source: "contact",
    locale: lang,
  });

  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("contact", handlePost);
