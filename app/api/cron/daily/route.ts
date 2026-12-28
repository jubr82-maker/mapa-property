import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/security/cron-auth";
import { runDailyTask } from "@/lib/pilotage/daily-task";
import { recordCronRun } from "@/lib/pilotage/health";
import { reprendreRefus } from "@/lib/email/refus";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";
// Listes de sanctions comprises (UE puis ONU, dans un budget de 270 s,
// lib/conformite/sanctions/planification.ts) : 300 s, la limite du plan.
export const maxDuration = 300;

// Tache planifiee quotidienne unique (vercel.json). CRON_SECRET obligatoire
// (Vercel Cron envoie "Authorization: Bearer <CRON_SECRET>").
export async function GET(req: Request) {
  const debutMs = Date.now();
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Refus d'e-mails pas encore reportes sur les fiches contact (F7) : refaits
  // chaque matin, sans attendre l'ouverture de la page E-mails. Des nombres seulement.
  const n = await reprendreRefus(supabaseService());
  const refus = { task: "reprise_refus", ok: n !== null, detail: n === null ? "lecture_ou_ecriture_impossible" : `fiches ${n}` };
  await recordCronRun(refus.task, refus.ok, refus.detail);
  const results = [refus, ...(await runDailyTask(new Date(), debutMs))];
  return NextResponse.json({ ok: results.every((r) => r.ok), results });
}
