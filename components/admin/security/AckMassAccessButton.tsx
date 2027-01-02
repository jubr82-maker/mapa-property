"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { Etat } from "@/components/admin/Etat";
import { TexteEntier } from "@/components/ui/NomPropre";
import { acknowledgeMassAccessAction } from "@/app/admin/journal-securite/actions";

export function AckMassAccessButton({ alertKey }: { alertKey: string }) {
  const t = useTranslations("admin_security_journal");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const run = () =>
    start(async () => {
      setFailed(false);
      const r = await acknowledgeMassAccessAction(alertKey).catch(() => ({ ok: false }));
      if (!r.ok) setFailed(true);
      router.refresh();
    });
  return (
    <span className="flex flex-wrap items-center gap-3">
      <BoutonFerme enCours={pending}>
        <button type="button" onClick={run} disabled={pending} className="kn-btn">
          {pending ? t("ack_running") : t("ack")}
        </button>
      </BoutonFerme>
      {failed ? <Etat ok={false} role="status" className="text-sm"><TexteEntier texte={t("ack_failed")} /></Etat> : null}
    </span>
  );
}
