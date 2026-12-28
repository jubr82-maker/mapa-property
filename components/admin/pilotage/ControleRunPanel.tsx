"use client";

// Etat du controle et bouton « Lancer le controle » (etape 1C, dec. 2026).
// Avant, la page montrait en meme temps trois moments differents :
// « Controle Google en pause ... 185 sur 258 » et « Inspections Google
// aujourd'hui : 0 sur 2 000 » (photo prise a l'ouverture de la page, jamais
// rafraichie pendant le controle), et « CONTROLE EN COURS Google : 220 sur
// 258 » (progression en direct du bouton). Maintenant, une seule source :
// pendant un controle lance ici, seule la progression en direct s'affiche,
// avec le compteur d'inspections mis a jour a chaque etape ; sinon, l'etat
// enregistre, avec « en cours » pour un passage qui tourne (tache de la nuit)
// et « en pause » seulement pour un passage vraiment en pause.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { runControleStepAction, type ControleActionResult } from "@/app/admin/pilotage-actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { TexteEntier } from "@/components/ui/NomPropre";

const MAX_CALLS = 60;

export type OpenRunSummary = { id: number; kind: "site" | "google"; state: string; done: number; total: number };

export function ControleRunPanel({
  openRuns,
  quotaUsed,
  keyConfigured,
  lockRunning,
}: {
  openRuns: OpenRunSummary[];
  quotaUsed: number;
  keyConfigured: boolean;
  lockRunning: boolean;
}) {
  const t = useTranslations("admin_controle");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [live, setLive] = useState<{ kind: "site" | "google"; done: number; total: number } | null>(null);
  const [liveQuota, setLiveQuota] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [coupe, setCoupe] = useState(false);
  const tn = useTranslations("admin_notices");

  const run = () =>
    start(async () => {
      setMsg(null);
      setCoupe(false);
      let last: ControleActionResult = { ok: false, detail: "failed" };
      for (const kind of ["site", "google"] as const) {
        for (let n = 0; n < MAX_CALLS; n++) {
          // Un passage en pause (tache de la nuit ou clic precedent) est
          // repris, jamais recommence ; sinon un nouveau passage demarre.
          last = await runControleStepAction(kind, n === 0).catch(() => ({ ok: false, detail: "reseau" }));
          if (last.progress) setLive({ kind, done: last.progress.done, total: last.progress.total });
          if (typeof last.quotaUsed === "number") setLiveQuota(last.quotaUsed);
          if (last.detail !== "paused") break;
        }
        if (last.detail !== "done") break;
      }
      setLive(null);
      setLiveQuota(null);
      if (last.detail === "reseau") return setCoupe(true);
      setMsg(t(`result_${["done", "busy", "db_not_ready", "no_key", "quota"].includes(last.detail) ? last.detail : "failed"}`));
      router.refresh();
    });

  // Un seul etat : pendant le controle, la progression en direct ; une fois
  // fini, l'etat enregistre (rafraichi par revalidatePath et router.refresh),
  // jamais « en cours » a cote de « termine ».
  const showLive = pending && live !== null;
  const quota = (pending ? liveQuota : null) ?? quotaUsed;

  return (
    <div className="space-y-4" data-controle-state>
      {showLive ? (
        <p className="break-words text-sm font-semibold text-ink" data-controle-live>
          {t("live_run", { kind: t(`kind_${live.kind}`), done: live.done, total: live.total })}
        </p>
      ) : (
        openRuns.map((r) => (
          <p key={r.id} className="break-words text-sm text-ink-mid" data-controle-open-run={r.state}>
            {r.state === "quota"
              ? t("open_run_quota", { done: r.done, total: r.total })
              : r.state === "running"
                ? t("open_run_active", { kind: t(`kind_${r.kind}`), done: r.done, total: r.total })
                : t("open_run", { kind: t(`kind_${r.kind}`), done: r.done, total: r.total })}
          </p>
        ))
      )}
      {!keyConfigured ? <p className="text-sm text-ink-mid"><TexteEntier texte={t("no_key")} /></p> : <p className="text-xs text-ink-soft" data-controle-quota><TexteEntier texte={t("quota_used", { used: quota })} /></p>}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <BoutonFerme enCours={pending}>
          <button
            type="button"
            onClick={run}
            disabled={pending}
            className="min-h-11 rounded-md bg-ink px-5 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-bg transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {pending ? t("running") : t("run_button")}
          </button>
        </BoutonFerme>
        <p role="status" aria-live="polite" className="text-sm text-ink-mid empty:hidden">
          {pending ? null : msg}
        </p>
      </div>
      {coupe && !pending ? <p role="alert" className="text-sm text-ink">{tn("err_network")}</p> : null}
      {lockRunning && !pending ? <p className="text-sm text-ink-mid">{t("result_busy")}</p> : null}
    </div>
  );
}
