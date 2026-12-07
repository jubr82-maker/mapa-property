"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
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
      <button type="button" onClick={run} disabled={pending} className="min-h-11 rounded-md border border-red-700 px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-600/10 disabled:opacity-75">
        {pending ? t("ack_running") : t("ack")}
      </button>
      {failed ? <span role="status" className="text-sm font-semibold text-red-700">{t("ack_failed")}</span> : null}
    </span>
  );
}
