// Revelation des coordonnees (etape 1, dec. 2026) : Turnstile OBLIGATOIRE.
// Avant, les numeros et adresses etaient en morceaux dans le code envoye au
// navigateur, donc lisibles par un robot sans aucune verification. Ils ne
// quittent plus le serveur que par cette route (lib/contact/reveal-lines.ts),
// apres un jeton Turnstile valide.
import { NextResponse } from "next/server";
import { marquerReponse, withFormEvents } from "@/lib/pilotage/form-events";
import { rateLimit } from "@/lib/rate-limit";
import { verifyTurnstile, clientIp } from "@/lib/turnstile";
import { invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { revealLines } from "@/lib/contact/reveal-lines";

// Outils en ligne de commande et bibliotheques de collecte.
const SUSPECT_UA =
  /curl|wget|python-requests|Go-http-client|HTTPie|Apache-HttpClient|libwww|scrapy|httpclient|axios\/|node-fetch|Java\//i;

const NO_STORE = { "Cache-Control": "no-store" };
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

async function handlePost(req: Request) {
  const ua = req.headers.get("user-agent") ?? "";
  if (!ua || SUSPECT_UA.test(ua)) {
    // Etape 0 : ni adresse IP ni navigateur dans la console (donnees personnelles).
    console.log("[contact-reveal] robot suspect bloque");
    return marquerReponse(refuse("forbidden", 403), "refuse");
  }

  const limit = await rateLimit(req, { windowMs: 15 * 60_000, max: 10, namespace: "contact-reveal" });
  if (!limit.ok) return refuse("rate_limit", 429);

  const body = await readJsonBody<{ token?: string }>(req, 8192);
  if (!body || invalidField(body as Record<string, unknown>, { token: RULES.token })) return refuse("invalid_input", 400);

  const ok = await verifyTurnstile(body.token, clientIp(req));
  if (!ok) return refuse("captcha_failed", 403);

  return NextResponse.json({ lines: revealLines() }, { headers: NO_STORE });
}

export const dynamic = "force-dynamic";

// Chaque demande est comptee par resultat, sans donnee personnelle (F30).
export const POST = withFormEvents("contact_reveal", handlePost);
