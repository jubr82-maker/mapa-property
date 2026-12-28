"use client";

// Bouton « Google a refuse (quota depasse) » (etape 1C, dec. 2026), sur
// chaque page de la liste du jour. Un clic retire la marque « indexation
// demandee » de la page (si elle a ete posee dans les 24 dernieres heures)
// et met les demandes en pause 24 heures ; l'heure de reprise s'affiche en
// haut de la liste apres le rafraichissement de la page.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { markGoogleRefused } from "@/app/admin/controle-google/actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

/** `baseAbsente` : les demandes ne peuvent pas encore etre notees ; le bouton est ferme et dit pourquoi. */
export function GoogleRefusedButton({ url, baseAbsente = false }: { url: string; baseAbsente?: boolean }) {
  const t = useTranslations("admin_controle");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const onClick = () => {
    setError(null);
    start(async () => {
      const r = await markGoogleRefused(url).catch(() => null);
      if (!r) setError(t("refused_err"));
      else if (!r.ok) setError(r.error);
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-1 sm:items-end">
      <BoutonFerme ferme={baseAbsente} cle="google.base" enCours={pending} className="w-full sm:w-auto">
        <button
          type="button"
          onClick={onClick}
          disabled={baseAbsente || pending}
          data-google-refused
          className="inline-flex min-h-11 w-full items-center justify-center rounded-md border border-red-700 px-4 py-2 text-center text-sm font-semibold text-red-800 transition-colors hover:bg-red-600/10 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {pending ? t("requested_saving") : t("refused_button")}
        </button>
      </BoutonFerme>
      {error ? (
        <p role="alert" className="text-xs font-semibold text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
