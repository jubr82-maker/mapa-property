// Endpoint d'insertion des leads (ContactForm : contact, mandats, fiche d'un
// bien, recherche en cours).
//
// Ordre INVIOLABLE des opérations (voir bug UX 2026-05-12) :
//   1. rate limit         → 429
//   2. parsing body       → 413 si trop gros ; champ piège rempli : ok, rien d'écrit
//   3. validation données → 403 (autre site), 400 (invalid_field / invalid_email /
//                           missing_type / rgpd_required / invalid_city)
//   4. verifyTurnstile    → 403 (turnstile_failed)
//   5. INSERT Supabase    → 500 (db_error) si Postgres rejette
//   6. 200 ok             → succès
//
// Tout INSERT doit se faire APRÈS le passage du captcha. Le front-end
// (components/forms/ContactForm.tsx) doit désactiver le submit tant que
// le widget Turnstile n'a pas fourni de token, sinon le serveur répond 403
// avant d'atteindre l'INSERT et l'utilisateur croit avoir échoué alors
// qu'aucune ligne n'a été créée.
//
// Audit du 28 dec. 2026 : accord exigé (F6), type, source et objet fermés (F4,
// F11), téléphone jamais effacé (F10). Une valeur inconnue n'est pas refusée,
// elle est gardée en texte : un vrai client n'est jamais perdu.
import { attributionColumns } from "@/lib/pilotage/attribution";
import { marquerReponse, withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, isUuid, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import type { LeadInsert } from "@/lib/types";
import { checkHoneypot } from "@/lib/honeypot";
import { objetContact, typeEtSource } from "@/lib/forms/listes";
import { autreSite, emailSaisi, ligneAccord, lignes, ligneTelephone, lireTelephone, texteVisiteur } from "@/lib/forms/saisie";
import { insertLeadWithConsent } from "@/lib/lead-insert";
import { shouldDropTestLead } from "@/lib/test-email";
import { sendLeadEmails } from "@/lib/email/lead-emails";
import { pushLeadToApimo } from "@/lib/apimo/push-lead";
import { checkLeadCity } from "@/lib/lead-location";
import { safeError } from "@/lib/security/safe-log";

const texteOuRien = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/**
 * Transmet la demande à Apimo si elle porte sur un bien Apimo. Rend la phrase à
 * mettre dans l'e-mail interne si la transmission a échoué (F20), sinon null :
 * bien absent d'Apimo ou Apimo non réglé. Ne throw jamais.
 */
async function transmettreApimo(lead: LeadInsert, message: string | undefined): Promise<string | null> {
  if (!lead.property_ref) return null;
  const ECHEC = "Apimo : cette demande n'a pas été transmise, à saisir à la main dans Apimo.";
  try {
    const { data, error } = await supabaseServer().from("properties").select("apimo_id").eq("slug", lead.property_ref).maybeSingle();
    if (error) return null;
    const apimoId = (data as { apimo_id?: number | null } | null)?.apimo_id;
    if (!apimoId) return null;
    const r = await pushLeadToApimo(apimoId, {
      firstname: lead.first_name,
      lastname: lead.last_name,
      email: lead.email,
      phone: lead.phone,
      message,
      reference: lead.property_ref,
      language: lead.lang,
    });
    return r.pushed || r.reason === "apimo_not_configured" ? null : ECHEC;
  } catch (e) {
    console.error("[api/lead] apimo push best-effort failed", safeError(e));
    return ECHEC;
  }
}

async function handlePost(req: Request) {
  const limit = await rateLimit(req, {
    windowMs: 60_000,
    max: 5,
    namespace: "lead",
  });
  if (!limit.ok) {
    return NextResponse.json(
      { error: "rate_limited", retry_in_ms: limit.resetIn },
      { status: 429 },
    );
  }

  const body = await readJsonBody<Record<string, unknown> & {
    turnstile_token?: string;
  }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });
  if (!checkHoneypot(body.honeypot)) return marquerReponse(NextResponse.json({ ok: true }), "robot");
  if (autreSite(req)) return marquerReponse(NextResponse.json({ error: "forbidden" }, { status: 403 }), "refuse");
  const bad = invalidField(body, {
    email: RULES.email,
    first_name: RULES.name,
    last_name: RULES.name,
    phone: RULES.phone,
    subject: RULES.subject,
    message: RULES.message,
    type: RULES.code,
    source: RULES.source,
    property_ref: RULES.ref,
    country: RULES.code,
    city: RULES.name,
    city_commune: RULES.name,
    lang: RULES.lang,
    turnstile_token: RULES.token,
  });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  const email = emailSaisi(body.email);
  if (!email) {
    return NextResponse.json({ error: "invalid_email" }, { status: 400 });
  }
  if (typeof body.type !== "string" || !body.type) {
    return NextResponse.json({ error: "missing_type" }, { status: 400 });
  }
  if (body.rgpd_consent !== true) {
    return NextResponse.json({ error: "rgpd_required" }, { status: 400 });
  }
  const { type, source } = typeEtSource(body.type, body.source);
  // Mandat au Luxembourg (oct. 2026) : localite du registre officiel seulement.
  const leadCity = checkLeadCity({ type, country: body.country, city: body.city, city_commune: body.city_commune });
  if (!leadCity.ok) {
    return NextResponse.json({ error: "invalid_city" }, { status: 400 });
  }
  // BUG T7 : en prod, emails de test E2E -> OK sans INSERT (anti-pollution).
  if (shouldDropTestLead(email)) {
    return marquerReponse(NextResponse.json({ ok: true }), "essai");
  }

  const turnstileOk = await verifyTurnstile(body.turnstile_token, clientIp(req));
  if (!turnstileOk) {
    return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });
  }

  // Consentement RGPD (BUG 7) et objet (Sprint C3) : tracés aussi dans le
  // message, durable même si leur colonne n'est pas encore migrée.
  const consentAt = new Date().toISOString();
  const subject = objetContact(body.subject);
  const objetSaisi = subject ? undefined : texteVisiteur(body.subject);
  const { phone, aVerifier } = lireTelephone(body.phone);
  const texte = lignes(objetSaisi && `Objet saisi : ${objetSaisi}`, ...ligneTelephone(aVerifier), texteVisiteur(body.message)) || undefined;
  const message = [subject && `[OBJET] ${subject}`, texte, ligneAccord(consentAt)].filter(Boolean).join("\n\n");

  const lead: LeadInsert = {
    email,
    first_name: texteOuRien(body.first_name),
    last_name: texteOuRien(body.last_name),
    phone,
    message,
    type,
    property_ref: type === "property_request" || type === "owner_search" ? texteOuRien(body.property_ref) : undefined,
    source,
    lang: texteOuRien(body.lang),
    country: texteOuRien(body.country),
    city: leadCity.city,
    subject,
  };

  const res = await insertLeadWithConsent(
    supabaseService(),
    "leads",
    { ...(lead as unknown as Record<string, unknown>), ...attributionColumns(body.attribution), ...(isUuid(body.envoi_id) ? { envoi_id: body.envoi_id } : {}) },
    consentAt,
  );
  if (!res.ok) {
    // Log permanent, sans donnée personnelle : ni "details" ni "hint" ni
    // "message", qui peuvent échoer la valeur fautive sur une violation
    // de contrainte Postgres (ex. "Key (email)=(x@y.com) already exists.").
    console.error("[api/lead] supabase insert", {
      code: res.error?.code,
    });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }
  // Même envoi recommencé après une coupure : déjà gardé, e-mails déjà partis.
  if (res.dejaRecu) return NextResponse.json({ ok: true });

  const apimo = await transmettreApimo(lead, texte);

  // Sprint C3 a C5 : emails client (accuse de reception) et interne
  // (notification Julien). AWAIT obligatoire en serverless Vercel : un
  // 'void' fire-and-forget laisse le runtime tuer le process avant que
  // l'envoi SMTP ait ete initie (cause racine bug C5). sendLeadEmails ne
  // throw jamais (Promise.allSettled interne) donc l'await est sur.
  await sendLeadEmails({
    contactEmail: email,
    firstName: lead.first_name,
    lastName: lead.last_name,
    phone,
    subject,
    message: lignes(apimo, texte) || undefined,
    type,
    source,
    propertyRef: lead.property_ref,
    locale: lead.lang,
  });

  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("lead", handlePost);
