// Controles de la nuit (etape 1, dec. 2026, quotas Vercel) : lances par la
// tache de 01:00 (/api/cron/backup), APRES la sauvegarde, dans le temps qui
// reste. Deux taches planifiees au lieu de quatre (docs/vercel-quotas.md).
// Un controle arrete par le temps reprend la nuit suivante (controle-run.ts).
import { CONTROLE_SITE_EVERY_DAYS, CONTROLE_TIME_BUDGET_MS } from "@/lib/pilotage/config";
import { recordCronRun } from "@/lib/pilotage/health";
import { runControle, type ControleOutcome } from "@/lib/pilotage/controle-run";
import { loadRuns, type Kind, type RunRow } from "@/lib/pilotage/controle-store";
import { codeErreur } from "@/lib/security/safe-log";

/** Sous ce reste de temps, un controle n'est pas commence (il ne ferait rien d'utile). */
export const MIN_CONTROL_MS = 30_000;

/**
 * Faut-il relire le site cette nuit ? Oui s'il reste un passage a finir, ou si
 * le dernier passage (nuit ou bouton) a commence il y a une semaine. Un
 * passage abandonne ne compte pas. Marge de 12 heures : la tache ne part pas
 * toujours a la meme minute.
 */
export function siteControlDue(runs: Pick<RunRow, "state" | "started_at">[], now: Date): boolean {
  if (runs.some((r) => r.state === "running" || r.state === "paused" || r.state === "quota")) return true;
  const last = Math.max(0, ...runs.filter((r) => r.state !== "failed").map((r) => new Date(r.started_at).getTime() || 0));
  return now.getTime() - last >= CONTROLE_SITE_EVERY_DAYS * 86400_000 - 12 * 3600_000;
}

/**
 * Ordre de la nuit : le site d'abord quand il est a relire (Google a toutes
 * les autres nuits), sinon Google seul.
 */
export async function nightOrder(now: Date, load: () => Promise<Pick<RunRow, "state" | "started_at">[]> = () => loadRuns("site", 20)): Promise<Kind[]> {
  const runs = await load().catch(() => []);
  return siteControlDue(runs, now) ? ["site", "google"] : ["google"];
}

type Deps = {
  now: () => number;
  run: (kind: Kind, budgetMs: number) => Promise<ControleOutcome>;
  record: typeof recordCronRun;
};

/** `startedAt` : debut de la fonction, pour rester sous la limite de 300 s avec la sauvegarde. */
export async function runNightControls(
  startedAt: number,
  order: Kind[],
  deps: Deps = { now: Date.now, run: (kind, budgetMs) => runControle(kind, { trigger: "cron", budgetMs }), record: recordCronRun },
): Promise<{ kind: Kind; ok: boolean; detail: string }[]> {
  const out: { kind: Kind; ok: boolean; detail: string }[] = [];
  for (const kind of order) {
    const left = startedAt + CONTROLE_TIME_BUDGET_MS - deps.now();
    if (left < MIN_CONTROL_MS) {
      // Pas un echec : la nuit suivante prend le relais.
      out.push({ kind, ok: true, detail: "reporte" });
      continue;
    }
    let r: { ok: boolean; detail: string };
    try {
      const o = await deps.run(kind, left);
      r = { ok: o.ok, detail: `${o.detail}${o.progress ? ` ${o.progress.done}/${o.progress.total}` : ""}` };
    } catch (e) {
      r = { ok: false, detail: codeErreur(e) };
    }
    await deps.record(`controle_${kind}`, r.ok, r.detail);
    out.push({ kind, ...r });
  }
  return out;
}
