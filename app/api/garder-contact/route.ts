// E-mails clients (16 dec. 2026) : choix « garder le contact » (B4). Le
// choix n'est enregistre que par ce POST, lance par la page du lien
// (bouton), jamais par la simple ouverture du lien. Par jeton seulement,
// via la fonction serveur email_choix_enregistrer (SQL 60) : jeton valide
// (12 mois), oui = accord donne avec sa date, non = refus definitif, une
// ligne au journal par clic. Journaux techniques : codes seulement.
import { NextResponse } from "next/server";
import { withFormEvents } from "@/lib/pilotage/form-events";
import { rateLimit } from "@/lib/rate-limit";
import { supabaseServer } from "@/lib/supabase-server";
import { supabaseService } from "@/lib/supabase-service";
import { estJeton } from "@/lib/email/jetons";
import { reporterNon } from "@/lib/email/refus";
import { readJsonBody } from "@/lib/validators/input";

export const dynamic = "force-dynamic";

const RESULTATS = new Set(["oui", "non", "refus", "expire", "inconnu"]);

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 60_000, max: 10, namespace: "garder-contact" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const body = await readJsonBody<{ jeton?: unknown; choix?: unknown }>(req, 4096);
  if (!body) return NextResponse.json({ error: "body_too_large" }, { status: 413 });
  if (!estJeton(body.jeton) || (body.choix !== "oui" && body.choix !== "non")) return NextResponse.json({ resultat: "inconnu" }, { status: 400 });
  const { data, error } = await supabaseServer().rpc("email_choix_enregistrer", { p_jeton: body.jeton, p_choix: body.choix });
  if (error) {
    console.error("[api/garder-contact] enregistrement", { code: error.code });
    return NextResponse.json({ error: "db_error" }, { status: 503 });
  }
  const resultat = typeof data === "string" && RESULTATS.has(data) ? data : "inconnu";
  // Meme adresse ailleurs : autres fiches et page de preferences (G3).
  if (resultat === "non") await reporterNon(supabaseService(), body.jeton);
  return NextResponse.json({ resultat }, { status: resultat === "inconnu" ? 404 : 200 });
}

// Compte par resultat, sans adresse ni jeton ; un comptage en panne ne change rien (F30).
export const POST = withFormEvents("garder_contact", handlePost);
