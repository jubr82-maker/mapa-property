// Demande off-market. Plus aucune page du site ne l'appelle, l'adresse reste
// ouverte et applique les memes regles que les autres formulaires (audit du
// 28 dec. 2026, F5, F26, A14).
import { marquerReponse, withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/supabase-service";
import { rateLimit } from "@/lib/rate-limit";
import { invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { insertScelle } from "@/lib/lead-insert";
import { checkHoneypot } from "@/lib/honeypot";
import { sendLeadEmails } from "@/lib/email/lead-emails";
import { formatPrice, formatSurface } from "@/lib/format/numbers";
import { autreSite, emailSaisi, ligneAccord, lignes, ligneTelephone, lireTelephone, texteVisiteur } from "@/lib/forms/saisie";
import { shouldDropTestLead } from "@/lib/test-email";

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 1_000_000_000 ? v : undefined);

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 60_000, max: 5, namespace: "offmarket-request" });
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
  const bad = invalidField(body, { email: RULES.email, prenom: RULES.name, nom: RULES.name, telephone: RULES.phone, property_id: { max: 100, pattern: /^[\w-]+$/ }, pays_recherche: RULES.subject, ville_quartier: RULES.ref, criteres_precis: RULES.message, lang: RULES.lang, captchaToken: RULES.token, turnstile_token: RULES.token });
  if (bad) return NextResponse.json({ error: "invalid_field", field: bad }, { status: 400 });

  const email = emailSaisi(body.email);
  const prenom = str(body.prenom);
  const nom = str(body.nom);
  const bien = str(body.property_id);
  if (!email || !prenom || !nom || !bien) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }
  if (body.rgpd_consent !== true) return NextResponse.json({ error: "rgpd_required" }, { status: 400 });
  if (shouldDropTestLead(email)) return marquerReponse(NextResponse.json({ ok: true }), "essai");

  const ok = await verifyTurnstile(body.captchaToken ?? body.turnstile_token, clientIp(req));
  if (!ok) return NextResponse.json({ error: "turnstile_failed" }, { status: 403 });

  const sb = supabaseService();
  const { phone, aVerifier } = lireTelephone(body.telephone);
  const criteres = texteVisiteur(body.criteres_precis);
  // L'accord date est garde dans le texte de la demande, chiffre avec lui.
  const texte = lignes(...ligneTelephone(aVerifier), criteres, ligneAccord(new Date().toISOString()));

  // Copie dans la liste des leads. En echec, la demande off-market suit quand
  // meme, et l'e-mail interne le dit (F26).
  const suivi = await insertScelle(sb, "leads", {
    first_name: prenom,
    last_name: nom,
    email,
    phone,
    message: texte,
    type: "offmarket_request",
    source: `offmarket:${bien}`,
    property_ref: bien,
    lang: str(body.lang),
  }, "id");
  if (suivi.error) console.error("[api/offmarket-request] copie dans les leads", { code: suivi.error.code });

  const { error } = await insertScelle(sb, "offmarket_requests", {
    property_id: bien,
    lead_id: (suivi.data as { id?: string } | null)?.id ?? null,
    prenom,
    nom,
    email,
    telephone: phone ?? null,
    pays_recherche: str(body.pays_recherche) ?? null,
    ville_quartier: str(body.ville_quartier) ?? null,
    budget_max_eur: num(body.budget_max_eur) ?? null,
    surface_souhaitee_m2: num(body.surface_souhaitee_m2) ?? null,
    criteres_precis: texte,
    status: "pending",
  });

  if (error) {
    console.error("[api/offmarket-request]", { code: error.code });
    // Rien nulle part : le visiteur le lit. Copie dans les leads faite : la
    // demande est gardee, l'e-mail interne dit ce qui manque.
    if (suivi.error) return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  const budget = num(body.budget_max_eur);
  const surface = num(body.surface_souhaitee_m2);
  await sendLeadEmails({
    contactEmail: email,
    firstName: prenom,
    lastName: nom,
    phone,
    subject: "Demande off-market",
    message: lignes(
      suivi.error && "ATTENTION : cette demande est absente de la liste des leads. Elle est dans les demandes off-market.",
      error && "ATTENTION : cette demande est absente des demandes off-market. Elle est dans la liste des leads.",
      ...ligneTelephone(aVerifier),
      `[Pays recherché] ${str(body.pays_recherche) ?? "non précisé"}`,
      `[Ville / quartier] ${str(body.ville_quartier) ?? "non précisé"}`,
      `[Budget max] ${budget ? formatPrice(budget, "fr") : "non précisé"}`,
      `[Surface souhaitée] ${surface ? formatSurface(surface, "fr") : "non précisée"}`,
      `[Critères] ${criteres ?? "aucun"}`,
    ),
    type: "offmarket_request",
    source: `offmarket:${bien}`,
    propertyRef: bien,
    locale: str(body.lang),
  });

  return NextResponse.json({ ok: true });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("offmarket_request", handlePost);
