"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { Etat } from "@/components/admin/Etat";
import { acknowledgeConnectionAction } from "@/app/admin/connexions/actions";

export function AckConnectionButton({ id, blocked }: { id: number; blocked: boolean }) {
  const t = useTranslations("admin_connections");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const run = () =>
    start(async () => {
      setFailed(false);
      const r = await acknowledgeConnectionAction(id).catch(() => ({ ok: false }));
      if (!r.ok) setFailed(true);
      router.refresh();
    });
  return (
    <span className="flex flex-wrap items-center gap-3">
      <BoutonFerme enCours={pending}>
        <button type="button" onClick={run} disabled={pending} className="kn-btn">
          {pending ? t("ack_running") : blocked ? t("ack_block") : t("ack_device")}
        </button>
      </BoutonFerme>
      {failed ? <Etat ok={false} role="status" className="text-sm">{t("ack_failed")}</Etat> : null}
    </span>
  );
}
