// Enregistrement des preferences e-mail (etape 0, dec. 2026), par jeton
// seulement, via la fonction serveur email_preferences_set (SQL 44) : la
// cle publique ne peut rien lire ni ecrire d'autre. Une desinscription
// totale est enregistree avec sa date. Limite de debit par visiteur.
import { NextResponse } from "next/server";
import { withFormEvents } from "@/lib/pilotage/form-events";
import { rateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/validators/input";
import { supabaseServer } from "@/lib/supabase-server";
import { supabaseService } from "@/lib/supabase-service";
import { cleanTopics, isPreferenceToken } from "@/lib/email/preferences";
import { reporterRefus } from "@/lib/email/refus";

export const dynamic = "force-dynamic";

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 60_000, max: 10, namespace: "email-preferences" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const body = (await readJsonBody<{ token?: unknown; topics?: unknown; unsubscribeAll?: unknown }>(req, 8192)) ?? {};
  if (!isPreferenceToken(body.token)) return NextResponse.json({ error: "invalid_token" }, { status: 400 });
  // Plus aucun sujet coche : la personne ne veut plus rien recevoir (G4).
  const chosen = cleanTopics(body.topics);
  const unsubscribeAll = body.unsubscribeAll === true || chosen.length === 0;
  const topics = unsubscribeAll ? [] : chosen;
  const { data, error } = await supabaseServer().rpc("email_preferences_set", { p_token: body.token, p_topics: topics, p_unsubscribe_all: unsubscribeAll });
  if (error) {
    console.error("[api/email-preferences] enregistrement", { code: error.code });
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }
  if (data !== true) return NextResponse.json({ error: "unknown_token" }, { status: 404 });
  if (unsubscribeAll) await reporterRefus(supabaseService(), body.token);
  return NextResponse.json({ ok: true });
}

// Compte par resultat, sans adresse ni jeton ; un comptage en panne ne change rien (F30).
export const POST = withFormEvents("email_preferences", handlePost);
