// Demande d'accord de confidentialite (ancien formulaire). Plus aucune page du
// site ne l'appelle, l'adresse reste ouverte et applique les memes regles que
// les autres formulaires (audit du 28 dec. 2026, F5, A14, I72).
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

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const strArr = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length <= 100).slice(0, 30) : undefined;

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 60_000, max: 5, namespace: "nda" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const body = await readJsonBody<Record<string, unknown> & {
    captchaToken?: string;
    turnstile_token?: string;
  }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });

  if (!checkHoneypot(body.honeypot)) {
    return marquerReponse(NextResponse.json({ ok: true }, { status: 200 }), "robot");
  }
  if (autreSite(req)) return marquerReponse(NextResponse.json({ error: "forbidden" }, { status: 403 }), "refuse");
  const bad = invalidField(body, { email: RULES.email, full_name: { max: 240, pattern: RULES.name.pattern }, name: { max: 240, pattern: RULES.name.pattern }, civility: RULES.code, phone: RULES.phone, capacity_range: RULES.subject, zones: RULES.message, timeline: RULES.subject, lang: RULES.lang, captchaToken: RULES.token, turnstile_token: RULES.token });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  // Compat : accepter `full_name` OU `name` (legacy) pour le nom complet
  const email = emailSaisi(body.email);
  const fullName = str(body.full_name) ?? str(body.name);
  if (!email || !fullName) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }
  if (body.nda_accepted !== true) return NextResponse.json({ error: "nda_required" }, { status: 400 });
  if (body.rgpd_consent !== true) return NextResponse.json({ error: "rgpd_required" }, { status: 400 });
  if (shouldDropTestLead(email)) return marquerReponse(NextResponse.json({ ok: true }), "essai");

  const ok = await verifyTurnstile(body.captchaToken ?? body.turnstile_token, clientIp(req));
  if (!ok) return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });

  const { phone, aVerifier } = lireTelephone(body.phone);
  const zones = texteVisiteur(body.zones);
  const types = strArr(body.property_types);
  const { error } = await insertScelle(supabaseService(), "nda_requests", {
    civility: str(body.civility) ?? null,
    full_name: fullName,
    email,
    phone: phone ?? null,
    capacity_range: str(body.capacity_range) ?? null,
    property_types: types ?? null,
    // Seul texte libre de cette table : il porte aussi la date de l'accord et
    // le telephone a verifier.
    zones: lignes(zones, ...ligneTelephone(aVerifier), ligneAccord(new Date().toISOString())),
    timeline: str(body.timeline) ?? null,
    nda_accepted: true,
    // Etape 1 : plus aucune adresse IP en clair dans cette table.
    source_ip: null,
    user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
    lang: str(body.lang) ?? null,
    status: "pending",
  });

  if (error) {
    console.error("[api/nda-offmarket]", { code: error.code });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  await sendLeadEmails({
    contactEmail: email,
    firstName: fullName,
    phone,
    subject: "NDA off-market",
    message: lignes(
      ...ligneTelephone(aVerifier),
      `[Capacité] ${str(body.capacity_range) ?? "non précisée"}`,
      `[Types de biens] ${types?.join(", ") || "non précisés"}`,
      `[Zones] ${zones ?? "non précisées"}`,
      `[Calendrier] ${str(body.timeline) ?? "non précisé"}`,
      "[NDA accepté] oui",
    ),
    type: "nda_offmarket",
    source: "nda-offmarket",
    locale: str(body.lang),
  });

  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("nda_offmarket", handlePost);
