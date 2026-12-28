// Demande d'acces a un bien off-market (NDAForm).
//
// Ecriture dans `leads` seulement, avec la cle de service : type
// "offmarket_request", source "nda_request:offmarket:<id>" (la nature NDA se lit
// dans la source), property_ref = id du bien. L'accord est date dans
// rgpd_consent_at et dans le message.
//
// E-mails : notification interne et accuse de reception client
// (lib/email/lead-emails.ts). Best effort, ne throw jamais. Le titre du bien est
// lu dans la base : celui envoye par le navigateur n'est montre qu'en interne
// (F4, 28 dec. 2026).
import { attributionColumns } from "@/lib/pilotage/attribution";
import { marquerReponse, withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, isUuid, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { checkHoneypot } from "@/lib/honeypot";
import { autreSite, emailSaisi, ligneAccord, lignes, ligneTelephone, lireTelephone, texteVisiteur } from "@/lib/forms/saisie";
import { insertLeadWithConsent } from "@/lib/lead-insert";
import { shouldDropTestLead } from "@/lib/test-email";
import { sendLeadEmails } from "@/lib/email/lead-emails";

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** Titre public du bien off-market (vue sans donnee confidentielle), ou null. */
async function titreDuBien(id: string): Promise<string | null> {
  try {
    const { data } = await supabaseServer().from("properties_offmarket_public").select("title").eq("id", id).maybeSingle();
    return str((data as { title?: unknown } | null)?.title) ?? null;
  } catch {
    return null;
  }
}

async function handlePost(req: Request) {
  const limit = await rateLimit(req, {
    windowMs: 60_000,
    max: 5,
    namespace: "nda-request",
  });
  if (!limit.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const body = await readJsonBody<Record<string, unknown> & { turnstile_token?: string }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });

  if (!checkHoneypot(body.honeypot)) {
    return marquerReponse(NextResponse.json({ ok: true }, { status: 200 }), "robot");
  }
  if (autreSite(req)) return marquerReponse(NextResponse.json({ error: "forbidden" }, { status: 403 }), "refuse");
  const bad = invalidField(body, { email: RULES.email, first_name: RULES.name, last_name: RULES.name, phone: RULES.phone, message: RULES.message, property_ref: RULES.ref, property_title: RULES.ref, country: RULES.code, lang: RULES.lang, turnstile_token: RULES.token });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  const email = emailSaisi(body.email);
  const firstName = str(body.first_name);
  const lastName = str(body.last_name);
  const propertyRef = texteVisiteur(body.property_ref);
  if (
    !email ||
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
  if (shouldDropTestLead(email)) {
    return marquerReponse(NextResponse.json({ ok: true }), "essai");
  }

  const turnstileOk = await verifyTurnstile(body.turnstile_token, clientIp(req));
  if (!turnstileOk) {
    return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });
  }

  const { phone, aVerifier } = lireTelephone(body.phone);
  const consentAt = new Date().toISOString();
  const project = texteVisiteur(body.message);
  const titre = await titreDuBien(propertyRef);
  const bien = titre ? `[Bien] ${titre} (${propertyRef})` : `[Bien] ${propertyRef}, titre affiché par la page : ${texteVisiteur(body.property_title) ?? "aucun"}`;

  // Pas de .select()/RETURNING, comme /api/lead.
  const ins = await insertLeadWithConsent(
    supabaseService(),
    "leads",
    {
      ...attributionColumns(body.attribution),
      ...(isUuid(body.envoi_id) ? { envoi_id: body.envoi_id } : {}),
      email,
      first_name: firstName,
      last_name: lastName,
      phone,
      message: lignes(...ligneTelephone(aVerifier), project && `${project}\n`, bien, "[NDA] accepté, [Capacité financière] confirmée", ligneAccord(consentAt)),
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
  if (ins.dejaRecu) return NextResponse.json({ ok: true });

  await sendLeadEmails({
    contactEmail: email,
    firstName,
    lastName,
    phone,
    subject: `NDA, ${titre ?? "bien off-market"}`,
    message: lignes(...ligneTelephone(aVerifier), bien, "[NDA accepté] oui", "[Capacité financière confirmée] oui", project && `\n${project}`),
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
