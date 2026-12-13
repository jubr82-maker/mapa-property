// Endpoint d'insertion des leads (formulaires publics).
//
// Ordre INVIOLABLE des opérations (voir bug UX 2026-05-12) :
//   1. rate limit         → 429
//   2. parsing body       → catch silent
//   3. validation données → 400 (invalid_email / missing_type / invalid_city)
//   4. verifyTurnstile    → 403 (turnstile_failed)
//   5. INSERT Supabase    → 500 (db_error) si Postgres rejette
//   6. 200 ok             → succès
//
// Tout INSERT doit se faire APRÈS le passage du captcha. Le front-end
// (components/forms/ContactForm.tsx) doit désactiver le submit tant que
// le widget Turnstile n'a pas fourni de token, sinon le serveur répond 403
// avant d'atteindre l'INSERT et l'utilisateur croit avoir échoué alors
// qu'aucune ligne n'a été créée.
import { attributionColumns } from "@/lib/pilotage/attribution";
import { withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import type { LeadInsert } from "@/lib/types";
import { numeroPlausible } from "@/lib/geo/indicatifs";
import { insertLeadWithConsent } from "@/lib/lead-insert";
import { shouldDropTestLead } from "@/lib/test-email";
import { sendLeadEmails } from "@/lib/email/lead-emails";
import { pushLeadToApimo } from "@/lib/apimo/push-lead";
import { checkLeadCity } from "@/lib/lead-location";
import { safeError } from "@/lib/security/safe-log";

const isEmail = (s: unknown): s is string =>
  typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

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

  if (!isEmail(body.email)) {
    return NextResponse.json({ error: "invalid_email" }, { status: 400 });
  }
  if (typeof body.type !== "string" || !body.type) {
    return NextResponse.json({ error: "missing_type" }, { status: 400 });
  }
  // Mandat au Luxembourg (oct. 2026) : localite du registre officiel seulement.
  const leadCity = checkLeadCity({ type: body.type, country: body.country, city: body.city, city_commune: body.city_commune });
  if (!leadCity.ok) {
    return NextResponse.json({ error: "invalid_city" }, { status: 400 });
  }
  // BUG T7 : en prod, emails de test E2E -> OK sans INSERT (anti-pollution).
  if (shouldDropTestLead(body.email)) {
    return NextResponse.json({ ok: true });
  }

  const turnstileOk = await verifyTurnstile(body.turnstile_token, clientIp(req));
  if (!turnstileOk) {
    return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });
  }

  // Consentement RGPD (BUG 7) : horodaté serveur si le client l'a coché.
  // Tracé aussi dans message (durable même si la colonne dédiée n'est
  // pas encore migrée — cf. insertLeadWithConsent).
  const consentAt =
    body.rgpd_consent === true ? new Date().toISOString() : undefined;
  const baseMessage =
    typeof body.message === "string" ? body.message : undefined;
  // Sprint C3 : on prepend aussi le subject dans message en clair (audit
  // durable, retrouvable meme si la colonne subject n'est pas encore
  // migree — degradation gracieuse identique au pattern RGPD).
  const subjectRaw =
    typeof body.subject === "string" ? body.subject.trim() : "";
  const messageWithSubject = subjectRaw
    ? `[OBJET] ${subjectRaw}\n\n${baseMessage ?? ""}`.trim()
    : baseMessage;
  const message = consentAt
    ? `${messageWithSubject ?? ""}\n\n[RGPD] consentement accordé le ${consentAt}`.trim()
    : messageWithSubject;

  const subject = subjectRaw || undefined;

  const lead: LeadInsert = {
    email: body.email,
    first_name:
      typeof body.first_name === "string" ? body.first_name : undefined,
    last_name:
      typeof body.last_name === "string" ? body.last_name : undefined,
    // Tolérant : on capture le lead même si le téléphone est mal formé,
    // on évite juste de stocker du bruit (validation serveur légère BUG 3).
    phone:
      typeof body.phone === "string" && numeroPlausible(body.phone)
        ? body.phone
        : undefined,
    message,
    type: body.type,
    property_ref:
      typeof body.property_ref === "string" ? body.property_ref : undefined,
    source: typeof body.source === "string" ? body.source : "website",
    lang: typeof body.lang === "string" ? body.lang : undefined,
    country: typeof body.country === "string" ? body.country : undefined,
    city: leadCity.city,
    subject,
  };

  const sbWrite = supabaseService();
  const res = await insertLeadWithConsent(
    sbWrite,
    "leads",
    { ...(lead as unknown as Record<string, unknown>), ...attributionColumns(body.attribution) },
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

  // Sprint C3 a C5 : emails client (accuse de reception) et interne
  // (notification Julien). AWAIT obligatoire en serverless Vercel : un
  // 'void' fire-and-forget laisse le runtime tuer le process avant que
  // l'envoi SMTP ait ete initie (cause racine bug C5). sendLeadEmails ne
  // throw jamais (Promise.allSettled interne) donc l'await est sur, au
  // pire quelques centaines de ms de latence supplementaires.
  await sendLeadEmails({
    contactEmail: body.email,
    firstName: lead.first_name,
    lastName: lead.last_name,
    phone: lead.phone,
    subject,
    message: baseMessage,
    type: lead.type,
    source: lead.source,
    propertyRef: lead.property_ref,
    locale: lead.lang,
  });

  // Sprint Apimo Lot D — push lead vers Apimo SI le lead porte sur un bien
  // Apimo (properties.apimo_id non-null). Best-effort total : try/catch
  // englobant, ne perturbe JAMAIS la reponse 200 au visiteur.
  // No-op silencieux si :
  //   - lead.property_ref absent (ex. estimation / mandat / contact general)
  //   - aucun bien match par slug
  //   - bien trouve mais apimo_id null (off-market interne)
  //   - APIMO_* absents (pushLeadToApimo gere son propre no-op).
  if (lead.property_ref) {
    try {
      // Lecture publique properties : reste sur le client anon (inchange).
      const { data: matched } = await supabaseServer()
        .from("properties")
        .select("apimo_id")
        .eq("slug", lead.property_ref)
        .maybeSingle();
      const apimoId = (matched as { apimo_id?: number | null } | null)?.apimo_id;
      if (apimoId) {
        await pushLeadToApimo(apimoId, {
          firstname: lead.first_name,
          lastname: lead.last_name,
          email: body.email,
          phone: lead.phone,
          message: baseMessage,
          reference: lead.property_ref,
          language: lead.lang,
        });
      }
    } catch (e) {
      // Filet ultime : meme un crash inattendu sur le lookup ne fait pas
      // basculer la reponse au visiteur en erreur.
      console.error("[api/lead] apimo push best-effort failed", safeError(e));
    }
  }

  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("lead", handlePost);
