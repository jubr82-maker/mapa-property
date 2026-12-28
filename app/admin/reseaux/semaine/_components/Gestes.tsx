"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { TexteEntier } from "@/components/ui/NomPropre";
import { retirerPublicationAction } from "../actions";

/** Lien suivi court, a copier dans Instagram ou Business Suite. */
export function LienCourt({ adresse }: { adresse: string }) {
  const t = useTranslations("admin_semaine");
  const [etat, setEtat] = useState<"" | "copie" | "copie_impossible">("");
  return (
    <div className="kn-rang">
      <span><TexteEntier texte={adresse} /></span>
      <button
        type="button"
        className="kn-btn kn-btn-2"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(adresse);
            setEtat("copie");
          } catch {
            setEtat("copie_impossible");
          }
        }}
      >
        {t("copier_lien")}
      </button>
      {etat ? <span role="status">{t(etat)}</span> : null}
    </div>
  );
}

/** Deux gestes pour retirer : jamais par un appui de trop. */
export function Retirer({ id, titre }: { id: string; titre: string }) {
  const t = useTranslations("admin_semaine");
  const router = useRouter();
  const [sur, setSur] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  if (!sur) return <button type="button" className="kn-btn kn-btn-2" aria-label={t("retirer_quoi", { titre })} onClick={() => setSur(true)}>{t("retirer")}</button>;
  return (
    <span className="kn-rang">
      <BoutonFerme enCours={enCours}>
      <button
        type="button"
        className="kn-btn kn-btn-3"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const r = await retirerPublicationAction(id).catch(() => ({ ok: false as const, erreur: "enregistrement" as const }));
            if (r.ok) router.refresh();
            else setErreur(r.erreur);
          })
        }
      >
        {t("retirer_oui")}
      </button>
      </BoutonFerme>
      <button type="button" className="kn-btn kn-btn-2" onClick={() => setSur(false)}>{t("retirer_non")}</button>
      {erreur ? <span role="alert">{t(`erreur_${erreur}`)}</span> : null}
    </span>
  );
}
