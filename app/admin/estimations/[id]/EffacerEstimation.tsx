"use client";

// Estimation deja supprimee (audit du 28 dec. 2026, A35) : la corbeille garde
// les donnees de la personne. Les effacer pour de bon demande un second geste,
// et le serveur verifie l'identifiant, le statut et le journal.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export function EffacerEstimation({ id }: { id: string }) {
  const t = useTranslations("admin_complements");
  const router = useRouter();
  const [confirmer, setConfirmer] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [echec, setEchec] = useState(false);

  async function effacer() {
    setEnCours(true);
    setEchec(false);
    const res = await fetch(`/api/admin/estimations/${id}?definitif=${id}`, { method: "DELETE" }).catch(() => null);
    setEnCours(false);
    setConfirmer(false);
    if (!res?.ok) return setEchec(true);
    router.push("/admin/estimations?corbeille=1");
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-lg border border-ink/15 bg-white p-5" data-estimation-supprimee>
      <h2 className="font-display text-lg font-bold text-ink">{t("corbeille_titre")}</h2>
      <p className="text-sm text-ink">{t(confirmer ? "effacer_question" : "corbeille_aide")}</p>
      <div className="flex flex-wrap items-start gap-3">
        {confirmer ? (
          <>
            <BoutonFerme enCours={enCours}>
              <button type="button" className="k-btn k-btn-alerte" disabled={enCours} onClick={effacer}>{t(enCours ? "effacer_en_cours" : "effacer_oui")}</button>
            </BoutonFerme>
            <button type="button" className="k-btn k-btn-ghost" onClick={() => setConfirmer(false)}>{t("annuler")}</button>
          </>
        ) : (
          <button type="button" className="k-btn k-btn-ghost" onClick={() => setConfirmer(true)}>{t("effacer_definitif")}</button>
        )}
      </div>
      {echec ? <p role="alert" className="text-sm text-ink">{t("effacer_echec")}</p> : null}
    </section>
  );
}
