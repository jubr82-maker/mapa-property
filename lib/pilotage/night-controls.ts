// Controles de la nuit (etape 1, dec. 2026, quotas Vercel) : lances par la
// tache de 01:00 (/api/cron/backup), APRES la sauvegarde, dans le temps qui
// reste. Deux taches planifiees au lieu de quatre (docs/vercel-quotas.md).
// Un controle arrete par le temps reprend la nuit suivante (controle-run.ts).
import { CONTROLE_TIME_BUDGET_MS } from "@/lib/pilotage/config";
import { recordCronRun } from "@/lib/pilotage/health";
import { runControle, type ControleOutcome } from "@/lib/pilotage/controle-run";
import type { Kind } from "@/lib/pilotage/controle-store";

/** Sous ce reste de temps, un controle n'est pas commence (il ne ferait rien d'utile). */
export const MIN_CONTROL_MS = 30_000;

/**
 * Ordre de la nuit. Les deux controles ne tiennent pas toujours ensemble :
 * chacun passe en premier une nuit sur deux.
 */
export function nightOrder(now: Date): Kind[] {
  return Math.floor(now.getTime() / 86400_000) % 2 === 0 ? ["site", "google"] : ["google", "site"];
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
      r = { ok: false, detail: e instanceof Error ? e.message.slice(0, 120) : "erreur" };
    }
    await deps.record(`controle_${kind}`, r.ok, r.detail);
    out.push({ kind, ...r });
  }
  return out;
}
