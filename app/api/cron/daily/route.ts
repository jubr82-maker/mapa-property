import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/security/cron-auth";
import { runDailyTask } from "@/lib/pilotage/daily-task";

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
  const results = await runDailyTask(new Date(), debutMs);
  return NextResponse.json({ ok: results.every((r) => r.ok), results });
}
