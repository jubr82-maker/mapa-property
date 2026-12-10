"use client";

// "J'ai traite ces demandes" (etape 0, dec. 2026) : remet le compteur des
// demandes recues pendant la panne a zero. Action admin, jamais automatique.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { acknowledgeOutageRequestsAction } from "@/app/admin/email-actions";
import { TexteEntier } from "@/components/ui/NomPropre";

export function AckOutageButton() {
  const t = useTranslations("admin_email_outage");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const run = () =>
    start(async () => {
      setFailed(false);
      const r = await acknowledgeOutageRequestsAction().catch(() => ({ ok: false }));
      if (!r.ok) setFailed(true);
      router.refresh();
    });
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="rounded-md border border-ink/30 px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] text-ink hover:bg-ink/5 disabled:opacity-75"
      >
        {pending ? t("ack_running") : t("ack")}
      </button>
      {failed ? <p role="status" className="text-sm font-semibold text-red-700"><TexteEntier texte={t("ack_failed")} /></p> : null}
    </div>
  );
}
