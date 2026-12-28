"use client";

// « C'est traité » sur une question sans bonne reponse (etape 0).
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { markUnansweredHandledAction } from "@/app/admin/elena-questions/actions";

export function MarkHandledButton({ id }: { id: string }) {
  const t = useTranslations("admin_elena_questions");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <BoutonFerme enCours={pending}>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await markUnansweredHandledAction(id).catch(() => ({ ok: false }));
              setFailed(!r.ok);
              router.refresh();
            })
          }
          className="rounded-md border border-ink/30 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-ink hover:bg-ink/5 disabled:opacity-75"
        >
          {t("mark_handled")}
        </button>
      </BoutonFerme>
      {failed ? <span role="status" className="text-xs font-semibold text-red-700">{t("mark_failed")}<ErreurExpliquee cle="commun.enregistrement" suite /></span> : null}
    </span>
  );
}
