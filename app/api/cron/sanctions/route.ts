import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/security/cron-auth";
import { supabaseService } from "@/lib/supabase-service";
import { mettreAJourLesListes } from "@/lib/conformite/sanctions/planification";

// Chantier 2A (dec. 2026) : mise a jour quotidienne de la copie locale des
// listes de sanctions (Union europeenne et Nations unies).
// Protegee par le secret des taches planifiees (CRON_SECRET), verifie avant
// toute operation : en-tete « Authorization: Bearer <CRON_SECRET> ».
// Espace conformite (dec. 2026) : la mise a jour quotidienne passe par la
// tache du matin (/api/cron/daily, lib/pilotage/daily-task.ts). Cette route
// reste disponible pour un appel manuel protege par le meme secret.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const debutMs = Date.now();
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const svc = supabaseService();
  const bilans = await mettreAJourLesListes(svc, debutMs);
  const ok = bilans.every((b) => b.etat === "a_jour" || b.etat === "mise_a_jour");
  return NextResponse.json({ ok, listes: bilans }, { status: ok ? 200 : 502 });
}
