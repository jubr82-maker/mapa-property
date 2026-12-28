// Endpoint inscription Liste d'attente (avant-premiere 24h).
//
// Calque /api/lead. Ordre invariant : rateLimit -> parse -> validate ->
// honeypot -> Turnstile -> INSERT -> email -> 200.
//
// Stockage : table `leads` (type='waitlist', source='waitlist-home').
// Budget/budget valide/recherche serialises dans `message` via la
// convention [CHAMP] (parsable cote admin).
//
// Emails : destinataires internes = configuration partagee de
// lib/email/smtp.ts (MAPA_NOTIFICATION_EMAILS), pas de liste propre a ce
// flux. No-op silencieux si la configuration SMTP est absente.
import { attributionColumns } from "@/lib/pilotage/attribution";
import { marquerReponse, withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { adminLuPlaces } from "@/lib/admin/property-location";
import { ligneCriteres, lireRecherche, type RechercheAcquereur } from "@/lib/crm/recherche-acquereur";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { formatPrice } from "@/lib/format/numbers";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, isUuid, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { checkHoneypot } from "@/lib/honeypot";
import { autreSite, emailSaisi, texteVisiteur } from "@/lib/forms/saisie";
import { insertLeadWithConsent } from "@/lib/lead-insert";
import { shouldDropTestLead } from "@/lib/test-email";
import { sendLeadEmails } from "@/lib/email/lead-emails";

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;

/** Phrase lisible dans l'admin et l'e-mail interne (en francais, langue de l'agence). */
async function phraseRecherche(r: RechercheAcquereur): Promise<string> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "waitlist_page" });
  return [
    `${t(`projet_${r.projet}`)}, ${r.types.map((x) => t(`type_${x}`)).join(", ")}`,
    r.lieux.map((l) => l.name).join(", "),
    r.chambres ? t("chambres_n", { n: r.chambres }) : t("chambres_0"),
    t(`delai_${r.delai}`),
  ].join("\n");
}

const SUBJECT = "Liste d'attente, nouvelle inscription";

async function handlePost(req: Request) {
  const limit = await rateLimit(req, {
    windowMs: 60_000,
    max: 5,
    namespace: "waitlist",
  });
  if (!limit.ok) {
    return NextResponse.json(
      { error: "rate_limited", retry_in_ms: limit.resetIn },
      { status: 429 },
    );
  }

  const body = await readJsonBody<Record<string, unknown> & { turnstile_token?: string }>(req);
  if (!body) return NextResponse.json({ error: "too_large" }, { status: 413 });

  if (!checkHoneypot(body.honeypot)) {
    return marquerReponse(NextResponse.json({ ok: true }, { status: 200 }), "robot");
  }
  if (autreSite(req)) return marquerReponse(NextResponse.json({ error: "forbidden" }, { status: 403 }), "refuse");
  const bad = invalidField(body, { email: RULES.email, first_name: RULES.name, last_name: RULES.name, budget: RULES.subject, search: RULES.message, lang: RULES.lang, turnstile_token: RULES.token });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  const email = emailSaisi(body.email);
  const firstName = str(body.first_name);
  const lastName = str(body.last_name);
  // 25 dec. 2026 : recherche a choix ferme ; l'ancien formulaire en texte
  // libre reste accepte (pages deja ouvertes chez les visiteurs).
  const recherche = body.recherche === undefined ? null : lireRecherche(body.recherche, adminLuPlaces());
  if (body.recherche !== undefined && !recherche) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const lang0 = str(body.lang) ?? "fr";
  // Texte libre (ancien formulaire) : aucune etiquette du site ne peut y etre
  // fabriquee, donc aucun faux accord (F11).
  const budget = recherche ? formatPrice(recherche.budget, lang0) : texteVisiteur(body.budget);
  const search = recherche ? await phraseRecherche(recherche) : texteVisiteur(body.search);
  const budgetValidatedRaw = body.budget_validated;
  const budgetValidated =
    budgetValidatedRaw === true ||
    budgetValidatedRaw === "yes" ||
    budgetValidatedRaw === "oui"
      ? "oui"
      : "non";

  if (!email || !firstName || !lastName || !budget || !search) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }
  if (body.rgpd_consent !== true) {
    return NextResponse.json({ error: "rgpd_required" }, { status: 400 });
  }

  if (shouldDropTestLead(email)) {
    return marquerReponse(NextResponse.json({ ok: true }), "essai");
  }

  const turnstileOk = await verifyTurnstile(
    body.turnstile_token,
    clientIp(req),
  );
  if (!turnstileOk) {
    return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });
  }

  const consentAt = new Date().toISOString();
  const lang = str(body.lang) ?? "fr";

  const composedMessage =
    `[BUDGET] ${budget}\n` +
    (recherche ? "\n" : `[BUDGET_VALIDE] ${budgetValidated}\n\n`) +
    `[RECHERCHE]\n${search}\n\n` +
    (recherche ? `${ligneCriteres(recherche)}\n[AVANT_PREMIERE] accord donné le ${consentAt}\n` : "") +
    `[OBJET] ${SUBJECT}\n` +
    `[RGPD] consentement accordé le ${consentAt}`;

  const sb = supabaseService();
  const res = await insertLeadWithConsent(
    sb,
    "leads",
    {
      ...attributionColumns(body.attribution),
      ...(isUuid(body.envoi_id) ? { envoi_id: body.envoi_id } : {}),
      email,
      first_name: firstName,
      last_name: lastName,
      message: composedMessage,
      type: "waitlist",
      source: "waitlist-home",
      lang,
      subject: SUBJECT,
    },
    consentAt,
  );
  if (!res.ok) {
    // Pas de "details"/"hint"/"message" : peuvent échoer la valeur fautive
    // sur une violation de contrainte Postgres (cf. api/lead/route.ts).
    console.error("[api/liste-attente] supabase insert", {
      code: res.error?.code,
    });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }
  if (res.dejaRecu) return NextResponse.json({ ok: true });

  // Emails best-effort : destinataires internes configures (cf.
  // lib/email/smtp.ts, MAPA_NOTIFICATION_EMAILS) + confirmation client.
  // AWAIT obligatoire en serverless Vercel (cf. /api/lead). No-op
  // silencieux si la configuration SMTP est absente.
  await sendLeadEmails({
    contactEmail: email,
    firstName,
    lastName,
    subject: SUBJECT,
    message:
      `Budget : ${budget}\n` +
      (recherche ? "\n" : `Budget validé : ${budgetValidated}\n\n`) +
      `Recherche :\n${search}`,
    type: "waitlist",
    source: "waitlist-home",
    locale: lang,
  });

  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("waitlist", handlePost);
