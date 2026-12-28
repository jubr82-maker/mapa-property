"use client";

// « Marquer comme relu » sur un avis, ou « Tout marquer comme relu » sur la
// page des avis (etape 1D, dec. 2026). La pastille du menu est relue tout de
// suite apres.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { markAllReviewsReviewedAction, markReviewReviewedAction } from "@/app/admin/reviews/actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { useAdminNav } from "@/components/admin/AdminNavProvider";

export function MarkReviewedButton({ id, all = false }: { id?: string; all?: boolean }) {
  const t = useTranslations("admin_reviews");
  const router = useRouter();
  const { refreshCounts } = useAdminNav();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <BoutonFerme enCours={pending}>
      <button
        type="button"
        disabled={pending}
        data-mark-reviewed={all ? "all" : id}
        onClick={() =>
          start(async () => {
            const r = await (all ? markAllReviewsReviewedAction() : markReviewReviewedAction(id ?? "")).catch(() => ({ ok: false as const, error: t("reviewed_failed") }));
            setError(r.ok ? null : r.error);
            refreshCounts();
            router.refresh();
          })
        }
        className={
          all
            ? "rounded-full border border-ink/30 text-center px-5 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-ink hover:border-gold disabled:opacity-60"
            : "rounded border border-ink/20 text-center px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-ink hover:border-gold hover:text-gold disabled:opacity-60"
        }
      >
        {all ? t("mark_all_reviewed") : t("mark_reviewed")}
      </button>
      </BoutonFerme>
      {error ? (
        <span role="status" className="text-xs font-semibold text-red-700">
          {error}
          <ErreurExpliquee cle="commun.enregistrement" suite />
        </span>
      ) : null}
    </span>
  );
}
