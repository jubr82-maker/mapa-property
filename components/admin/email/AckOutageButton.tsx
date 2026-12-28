"use client";

// "J'ai traite ces demandes" (etape 0, dec. 2026) : remet le compteur des
// demandes recues pendant la panne a zero. Action admin, jamais automatique.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { acknowledgeOutageRequestsAction } from "@/app/admin/email-actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { Etat } from "@/components/admin/Etat";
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
      <BoutonFerme enCours={pending}>
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="kn-btn kn-btn-2"
        >
          {pending ? t("ack_running") : t("ack")}
        </button>
      </BoutonFerme>
      {failed ? <Etat ok={false} role="status" className="text-sm"><TexteEntier texte={t("ack_failed")} /></Etat> : null}
    </div>
  );
}
