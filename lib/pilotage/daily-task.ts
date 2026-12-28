// Tache planifiee quotidienne unique (oct. 2026), pour respecter les
// limites du plan Vercel Hobby. Chaque traitement est isole : l'echec de
// l'un n'empeche pas les autres. Chaque execution est journalisee dans
// public.cron_runs.
//   tous les jours   : compte rendu de la sauvegarde de la nuit (e-mail),
//                      mesures PageSpeed, releve des positions Google
//                      (idempotent : une fois par semaine de reference)
//   le lundi         : resume hebdomadaire (une seule fois par semaine)
//   tous les jours   : taux BCE (requete legere, ecriture seulement si un
//                      nouveau mois est publie, cf. lib/pilotage/bce.ts)
//   tous les jours   : rappels Claude par e-mail (cle API, credits)
//   tous les jours   : purge des journaux et statistiques au-dela des
//                      durees de conservation (RETENTION_RULES)
//   tous les jours   : listes de sanctions (Union europeenne puis Nations
//                      unies), EN PARALLELE du reste et dans un budget de
//                      temps (lib/conformite/sanctions/planification.ts) :
//                      leur echec ou leur lenteur ne bloque pas le reste,
//                      et inversement. Deux lignes au journal des taches :
//                      sanctions_ue et sanctions_onu.
//   tous les jours   : barriere IA (15 dec. 2026) : controle de fuite
//                      (lib/security/controle-fuite.ts), puis, en dernier,
//                      le rapport du jour (lib/security/rapport-quotidien.ts,
//                      e-mail « Rapport du jour, MAPA Property », une fois
//                      par jour), qui reprend les resultats des etapes.
import { runPsiMeasurements } from "@/lib/pilotage/psi";
import { purgeExpiredRows } from "@/lib/pilotage/retention";
import { snapshotWeeklyPositions } from "@/lib/pilotage/seo";
import { sendWeeklySummary } from "@/lib/pilotage/weekly-summary";
import { refreshBceRate } from "@/lib/pilotage/bce";
import { sendClaudeReminders } from "@/lib/claude/deadlines-store";
import { loadCronRuns, recordCronRun } from "@/lib/pilotage/health";
import { WEEKLY_SUMMARY_WEEKDAY } from "@/lib/pilotage/config";
import { sendBackupReport } from "@/lib/backup/report-step";
import { supabaseService } from "@/lib/supabase-service";
import { detailTache, mettreAJourDansLeBudget, LISTES_ORDRE } from "@/lib/conformite/sanctions/planification";
import { lancerControleFuite } from "@/lib/security/controle-fuite";
import { codeErreur } from "@/lib/security/safe-log";
import { annoncerPublicationsDuJour } from "@/lib/reseaux/publications";
import { envoyerRapportDuJour } from "@/lib/security/rapport-quotidien";

/** Temps laisse a l'analyse des pages publiques dans la tache du matin. */
const BUDGET_PAGES_FUITE_MS = 45_000;

type StepResult = { task: string; ok: boolean; detail: string };

async function step(task: string, fn: () => Promise<{ ok: boolean; detail: string }>): Promise<StepResult> {
  try {
    const r = await fn();
    await recordCronRun(task, r.ok, r.detail);
    return { task, ...r };
  } catch (e) {
    const detail = codeErreur(e);
    await recordCronRun(task, false, detail);
    return { task, ok: false, detail };
  }
}

/** Jour de la semaine a Luxembourg (1 = lundi), pour le resume du lundi matin. */
function luxWeekday(now: Date): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Luxembourg", weekday: "short" }).format(now);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);
}

/** Listes de sanctions, l'une apres l'autre, chacune dans sa propre etape. */
async function sanctionsSteps(debutMs: number): Promise<StepResult[]> {
  const out: StepResult[] = [];
  for (const liste of LISTES_ORDRE) {
    out.push(await step(`sanctions_${liste}`, async () => detailTache(await mettreAJourDansLeBudget(supabaseService(), liste, debutMs))));
  }
  return out;
}

export async function runDailyTask(now = new Date(), debutMs = Date.now()): Promise<StepResult[]> {
  // Lancees tout de suite, attendues a la fin : aucune attente mutuelle.
  const sanctions = sanctionsSteps(debutMs).catch((): StepResult[] => [{ task: "sanctions", ok: false, detail: "erreur_inattendue" }]);
  const results: StepResult[] = [];
  // Compte rendu de la sauvegarde de la nuit (e-mail de controle du matin).
  results.push(await step("backup_report", () => sendBackupReport(now)));
  results.push(await step("psi", () => runPsiMeasurements("cron")));
  results.push(await step("seo_positions", () => snapshotWeeklyPositions()));

  if (luxWeekday(now) === WEEKLY_SUMMARY_WEEKDAY) {
    const { rows } = await loadCronRuns(100);
    const alreadySent = rows.some(
      (r) => r.task === "weekly_summary" && r.ok && now.getTime() - new Date(r.created_at).getTime() < 6 * 86400_000,
    );
    if (!alreadySent) results.push(await step("weekly_summary", () => sendWeeklySummary()));
  }
  results.push(await step("bce_rate", () => refreshBceRate()));
  // Rappels Claude (nov. 2026) : e-mail a J-60, J-15 et le jour de
  // l'echeance (cle API, credits), un seul par palier (claude_reminders).
  results.push(await step("claude_reminders", () => sendClaudeReminders(now)));
  // Publications reseaux sociaux du jour (25 dec. 2026) : notification « Publication prete ».
  results.push(await step("publications_jour", () => annoncerPublicationsDuJour(supabaseService(), now)));
  results.push(await step("retention", () => purgeExpiredRows(now)));
  results.push(
    await step("controle_fuite", async () => {
      const r = await lancerControleFuite({ declencheur: "cron", budgetPagesMs: BUDGET_PAGES_FUITE_MS });
      const rouges = r.filter((x) => x.etat === "rouge").map((x) => x.controle);
      return { ok: rouges.length === 0, detail: rouges.length ? `rouge: ${rouges.join(",")}` : `ok ${r.length}` };
    }),
  );
  results.push(...(await sanctions));
  // En dernier : le rapport reprend les resultats de toutes les etapes.
  results.push(await step("rapport_du_jour", () => envoyerRapportDuJour(now)));

  const failed = results.filter((r) => !r.ok).map((r) => r.task);
  await recordCronRun("daily", failed.length === 0, failed.length ? `echecs: ${failed.join(",")}` : "ok");
  return results;
}
