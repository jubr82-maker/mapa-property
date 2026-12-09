import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/security/cron-auth";
import { supabaseService } from "@/lib/supabase-service";
import { mettreAJourListe } from "@/lib/conformite/sanctions/mise-a-jour";

// Chantier 2A (dec. 2026) : mise a jour quotidienne de la copie locale des
// listes de sanctions (Union europeenne et Nations unies).
// Protegee par le secret des taches planifiees (CRON_SECRET), verifie avant
// toute operation : en-tete « Authorization: Bearer <CRON_SECRET> ».
// AUCUNE planification n'est configuree (l'hebergeur va changer) : la tache
// planifiee du nouvel hebergeur appelle GET /api/cron/sanctions une fois par
// jour (voir docs/chantier2a/bilan.md).
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const svc = supabaseService();
  const bilans = [];
  for (const liste of ["ue", "onu"] as const) bilans.push(await mettreAJourListe(svc, liste));
  const ok = bilans.every((b) => b.etat !== "erreur");
  return NextResponse.json({ ok, listes: bilans }, { status: ok ? 200 : 502 });
}
