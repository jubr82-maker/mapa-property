"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { ActionResult } from "@/lib/admin/action-result";
import { updateWorkflowStatus as updateLeadWorkflowStatus } from "@/app/admin/leads/actions";
import {
  WORKFLOW_STATUSES,
  WORKFLOW_LABEL_KEYS,
  WorkflowBadge,
  type WorkflowStatus,
} from "@/components/admin/WorkflowBadge";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { TexteEntier } from "@/components/ui/NomPropre";

// Signature des Server Actions de suivi (alignee sur leads/actions.ts)
type UpdateWorkflowAction = (
  id: string,
  newStatus: string,
  reason?: string,
) => Promise<ActionResult>;

export function WorkflowSelect({
  leadId,
  initialStatus,
  action,
}: {
  leadId: string;
  initialStatus: string | null | undefined;
  /**
   * Server Action a appeler. Si omise, on cible /admin/leads (compatibilite
   * ascendante). Pour reutiliser sur mandats, arcova_waitlist ou
   * offmarket_requests, passer l'action depuis le module concerne.
   */
  action?: UpdateWorkflowAction;
}) {
  const t = useTranslations("admin_workflow");
  const tn = useTranslations("admin_notices");
  const updateWorkflowStatus = action ?? updateLeadWorkflowStatus;
  const [status, setStatus] = useState<WorkflowStatus>(
    (initialStatus && WORKFLOW_STATUSES.includes(initialStatus as WorkflowStatus)
      ? (initialStatus as WorkflowStatus)
      : "new"),
  );
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  const handleChange = (next: WorkflowStatus) => {
    if (next === status) return;
    setError(null);
    const prev = status;
    setStatus(next);
    startTransition(async () => {
      try {
        const r = await updateWorkflowStatus(leadId, next, reason || undefined);
        if (!r.ok) {
          setStatus(prev);
          return setError(r.error);
        }
        setReason("");
      } catch {
        setStatus(prev);
        setError(tn("err_network"));
      }
    });
  };

  return (
    <div className="space-y-3 rounded-xl border border-[#3D4F63]/15 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#3D4F63]/60">
          <TexteEntier texte={t("select_title")} />
        </p>
        <StatutExplique statut={`suivi.${status}`}><WorkflowBadge status={status} size="md" /></StatutExplique>
      </div>
      <BoutonFerme ferme cle="suivi.actuel" enCours={busy} className="ka-ferme-large">
      <div className="flex flex-wrap gap-2">
        {WORKFLOW_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            disabled={busy || s === status}
            onClick={() => handleChange(s)}
            className={`rounded-full px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] transition-colors disabled:opacity-50 ${
              s === status
                ? "bg-[#3D4F63] text-[#F5EFE1]"
                : "border border-[#3D4F63]/20 text-[#3D4F63] hover:border-[#e0af6e] hover:text-[#e0af6e]"
            }`}
          >
            {t(WORKFLOW_LABEL_KEYS[s])}
          </button>
        ))}
      </div>
      </BoutonFerme>
      <div>
        <label htmlFor={`motif-${leadId}`} className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/60">
          {t("reason_label")}
        </label>
        <input
          id={`motif-${leadId}`}
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t("reason_placeholder")}
          className="mt-1 block w-full rounded-md border border-[#3D4F63]/20 bg-white px-3 py-2 font-sans text-sm focus:border-[#e0af6e] focus:outline-none"
        />
      </div>
      {error && (
        <div role="alert" className="rounded-md bg-red-50 px-3 py-2 font-mono text-[11px] text-red-700 ring-1 ring-inset ring-red-200">
          {error}
          <ErreurExpliquee cle="commun.enregistrement" suite />
        </div>
      )}
    </div>
  );
}
