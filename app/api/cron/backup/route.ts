import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/security/cron-auth";
import { runBackupNow, runFilesBackup } from "@/lib/backup/run";
import { nightOrder, runNightControls } from "@/lib/pilotage/night-controls";

export const dynamic = "force-dynamic";
// Duree maximale d'une fonction (formule Hobby, Fluid Compute : 300 s).
// L'export s'arrete de lui-meme a 240 s (lib/backup/run.ts).
export const maxDuration = 300;

// Tache de nuit (vercel.json, 01:00 UTC : 03:00 a Luxembourg en heure d'ete,
// 02:00 en heure d'hiver). D'abord la sauvegarde chiffree, qui ecrit elle-meme
// son resultat ; puis la copie chiffree des photos et documents, reprise la nuit
// suivante si le temps manque ; ensuite, dans le temps qui reste, le controle du site et de
// Google (quotas Vercel : deux taches planifiees au plus). CRON_SECRET
// obligatoire. Lancement manuel : Sante du site (action admin).
export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const startedAt = Date.now();
  const result = await runBackupNow("nuit");
  const fichiers = await runFilesBackup(startedAt);
  const controles =await runNightControls(startedAt, await nightOrder(new Date(startedAt)));
  // Jamais le contenu ni la cle dans la reponse : resultat et taille.
  return NextResponse.json({ ok: result.ok, detail: result.detail, fichiers: { ok: fichiers.ok, detail: fichiers.detail }, controles });
}
