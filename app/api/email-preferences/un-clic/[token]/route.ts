// Desinscription en un clic (16 dec. 2026, RFC 8058) : les messageries
// envoient un POST « List-Unsubscribe=One-Click » sur cette adresse (en-tete
// List-Unsubscribe-Post des e-mails du site). Meme effet que « ne plus rien
// recevoir » sur la page de preferences, par jeton seulement, via la fonction
// serveur email_preferences_set (SQL 44). Jamais sur une simple ouverture (GET).
import { NextResponse } from "next/server";
import { withFormEvents } from "@/lib/pilotage/form-events";
import { rateLimit } from "@/lib/rate-limit";
import { supabaseServer } from "@/lib/supabase-server";
import { supabaseService } from "@/lib/supabase-service";
import { isPreferenceToken } from "@/lib/email/preferences";
import { reporterRefus } from "@/lib/email/refus";

export const dynamic = "force-dynamic";

async function handlePost(req: Request,{ params }: { params: Promise<{ token: string }> }) {
  // Une messagerie regroupe les clics de beaucoup de personnes sur une seule adresse (G35) ; le jeton ne se devine pas.
  const limit = await rateLimit(req, { windowMs: 60_000, max: 300, namespace: "email-preferences-un-clic" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const { token } = await params;
  if (!isPreferenceToken(token)) return NextResponse.json({ error: "invalid_token" }, { status: 400 });
  const { data, error } = await supabaseServer().rpc("email_preferences_set", { p_token: token, p_topics: [], p_unsubscribe_all: true });
  if (error) {
    console.error("[api/email-preferences/un-clic] enregistrement", { code: error.code });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }
  if (data !== true) return NextResponse.json({ error: "unknown_token" }, { status: 404 });
  await reporterRefus(supabaseService(), token);
  return NextResponse.json({ ok: true });
}

// Compte par resultat, sans adresse ni jeton ; un comptage en panne ne change rien (F30).
export const POST = withFormEvents("email_preferences", handlePost);
