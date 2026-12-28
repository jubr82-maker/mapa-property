"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

// Controle 3 etats de la comparabilite d'une vente (pilote comparable_override,
// la colonne que le moteur EVS lit) :
//   - Auto (comparable_override = NULL) : suit la regle des 12 mois glissants.
//   - Oui  (comparable_override = TRUE)  : forcee comparable (override manuel).
//   - Non  (comparable_override = FALSE) : forcee exclue (override manuel).
// Affiche aussi la comparabilite EFFECTIVE (compte / ignorée) + le mode
// (auto / forcé), pour que Julien voie d'un coup d'oeil l'etat reel.

type Override = boolean | null;

const CHOIX: { cle: "comparable.auto" | "comparable.yes" | "comparable.no"; valeur: Override }[] = [
  { cle: "comparable.auto", valeur: null },
  { cle: "comparable.yes", valeur: true },
  { cle: "comparable.no", valeur: false },
];

export function ComparableControl({
  id,
  override,
  autoEffective,
}: {
  id: string;
  /** Valeur brute de comparable_override en base (null = auto). */
  override: Override;
  /** Comparabilite auto (date_acte <= 12 mois), utilisee quand override = null. */
  autoEffective: boolean;
}) {
  const t = useTranslations("admin_sales");
  const router = useRouter();
  const [current, setCurrent] = useState<Override>(override);
  const [pending, setPending] = useState(false);

  const effective = current === null ? autoEffective : current;
  const mode = current === null ? t("comparable.mode_auto") : t("comparable.mode_forced");

  const setOverride = async (value: Override) => {
    if (value === current) return;
    const prev = current;
    setCurrent(value);
    setPending(true);
    try {
      const res = await fetch(`/api/admin/ventes-realisees/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comparable_override: value }),
      });
      if (!res.ok) {
        setCurrent(prev);
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        const reason =
          res.status === 401 || res.status === 403
            ? t("errors.session")
            : body?.message || t("errors.http", { status: res.status });
        window.alert(t("comparable.updateFailed", { reason }));
        return;
      }
      router.refresh();
    } catch (e) {
      setCurrent(prev);
      window.alert(t("comparable.updateFailed", { reason: t("errors.network") }));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <BoutonFerme enCours={pending}>
        <span className="inline-flex rounded border border-[#3D4F63]/30 [&>*:first-child]:rounded-l [&>*:last-child]:rounded-r">
          {CHOIX.map(({ cle, valeur }) => (
            <button
              key={cle}
              type="button"
              onClick={() => setOverride(valeur)}
              disabled={pending}
              className={`px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] transition-colors disabled:opacity-50 ${
                current === valeur ? "bg-[#3D4F63] text-white" : "bg-white text-[#3D4F63] hover:bg-[#3D4F63]/10"
              }`}
            >
              {t(cle)}
            </button>
          ))}
        </span>
      </BoutonFerme>
      <span className="font-mono text-[9px] uppercase tracking-[0.1em]">
        {effective ? (
          <span className="text-emerald-700">● {t("comparable.counts")}</span>
        ) : (
          <span className="text-[#3D4F63]/50">○ {t("comparable.ignored")}</span>
        )}
        <span className="text-[#3D4F63]/50"> · {mode}</span>
      </span>
    </div>
  );
}
