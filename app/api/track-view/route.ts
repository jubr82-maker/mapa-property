import { NextResponse } from "next/server";
import { autreSite } from "@/lib/forms/saisie";
import { rateLimit } from "@/lib/rate-limit";
import { compterVue, cookieSuiviRecu } from "@/lib/tracking/vue-bien";
import { readJsonBody } from "@/lib/validators/input";

export const runtime = "nodejs"; // node:crypto requis
export const dynamic = "force-dynamic";

/**
 * Ancienne adresse du compteur de vues : le site passe maintenant par
 * /api/track, avec la meme regle (compterVue). Sans l'accord « Statistiques »
 * (cookie de suivi), ou depuis un autre site, rien n'est compte.
 */
export async function POST(req: Request) {
  const body = (await readJsonBody<{ propertyId?: string; locale?: string }>(req, 4096)) ?? {};

  // Audit de securite (oct. 2026) : entrees bornees et limite de debit
  // (OWASP ASVS 5.1.3, 11.1.4) contre le remplissage de property_views.
  const limit = await rateLimit(req, { windowMs: 60_000, max: 60, namespace: "track-view", shared: false });
  if (!limit.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  if (
    !body.propertyId ||
    typeof body.propertyId !== "string" ||
    !/^[A-Za-z0-9_-]{1,100}$/.test(body.propertyId)
  ) {
    return NextResponse.json({ error: "missing_property_id" }, { status: 400 });
  }
  const locale = typeof body.locale === "string" && ["fr", "en", "de"].includes(body.locale) ? body.locale : null;

  if (cookieSuiviRecu(req) && !autreSite(req)) await compterVue(req, body.propertyId, locale);

  return NextResponse.json({ ok: true });
}
