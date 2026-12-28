// E-mails clients (16 dec. 2026) : desinscription en un clic (RFC 8058) des
// e-mails clients. Meme effet que « Non » sur la page du lien : refus,
// plus aucun envoi, ligne au journal (fonction email_choix_enregistrer,
// SQL 60). Seulement en POST (jamais sur une simple ouverture).
import { NextResponse } from "next/server";
import { withFormEvents } from "@/lib/pilotage/form-events";
import { rateLimit } from "@/lib/rate-limit";
import { supabaseServer } from "@/lib/supabase-server";
import { supabaseService } from "@/lib/supabase-service";
import { estJeton } from "@/lib/email/jetons";
import { reporterNon } from "@/lib/email/refus";

export const dynamic = "force-dynamic";

async function handlePost(req: Request,{ params }: { params: Promise<{ jeton: string }> }) {
  // Une messagerie regroupe les clics de beaucoup de personnes sur une seule adresse (G35) ; le jeton ne se devine pas.
  const limit = await rateLimit(req, { windowMs: 60_000, max: 300, namespace: "garder-contact-un-clic" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const { jeton } = await params;
  if (!estJeton(jeton)) return NextResponse.json({ error: "invalid_token" }, { status: 400 });
  const { data, error } = await supabaseServer().rpc("email_choix_enregistrer", { p_jeton: jeton, p_choix: "non" });
  if (error) {
    console.error("[api/garder-contact/un-clic] enregistrement", { code: error.code });
    return NextResponse.json({ error: "db_error" }, { status: 503 });
  }
  if (data === "non" || data === "refus") {
    // Meme adresse ailleurs : autres fiches et page de preferences (G3).
    await reporterNon(supabaseService(), jeton);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: data === "expire" ? "expired_token" : "unknown_token" }, { status: 404 });
}

// Compte par resultat, sans adresse ni jeton ; un comptage en panne ne change rien (F30).
export const POST = withFormEvents("garder_contact", handlePost);
