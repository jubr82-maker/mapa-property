// Espace vendeur (25 dec. 2026) : confirmation d'une demande par le jeton
// recu par e-mail (43 caracteres, 24 h, une seule fois). Aucune donnee recue,
// aucun e-mail : la demande apparait dans l'admin et sur le telephone.
import { NextResponse } from "next/server";
import { withFormEvents } from "@/lib/pilotage/form-events";
import { rateLimit } from "@/lib/rate-limit";
import { supabaseService } from "@/lib/supabase-service";
import { readJsonBody } from "@/lib/validators/input";
import { confirmerDemande } from "@/lib/vendeur/espace";

export const dynamic = "force-dynamic";

async function handlePost(req: Request) {
  const limit = await rateLimit(req, { windowMs: 15 * 60_000, max: 10, namespace: "espace-vendeur-confirmer" });
  if (!limit.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const body = await readJsonBody<{ jeton?: unknown }>(req, 1024);
  const action = body ? await confirmerDemande(supabaseService(), body.jeton) : null;
  // Base illisible : le lien n'est pas refuse, la page propose de reessayer.
  if (action === "panne") return NextResponse.json({ error: "unavailable" }, { status: 503 });
  return action ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not_found" }, { status: 404 });
}

// Compte par resultat, comme la demande elle-meme (F30).
export const POST = withFormEvents("espace_vendeur", handlePost);
