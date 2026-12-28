"use client";

// E-mails clients (16 dec. 2026) : case « Saluer par le prenom » de la fiche
// (salutation des e-mails, inseree par le code). Jamais pour une societe.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { saluerPrenomAction } from "../actions";

export function SaluerPrenom({ reference, initial, desactive }: { reference: string; initial: boolean; desactive: boolean }) {
  const t = useTranslations("admin_emails");
  const [coche, setCoche] = useState(initial);
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState(false);
  return (
    <div>
      <label className="kc-case">
        <input
          type="checkbox"
          checked={coche}
          disabled={desactive || enCours}
          onChange={(e) => {
            const v = e.target.checked;
            demarrer(async () => {
              setErreur(false);
              const r = await saluerPrenomAction(reference, v).catch(() => ({ ok: false as const }));
              if (r.ok) setCoche(v);
              else setErreur(true);
            });
          }}
        />
        <span>{t("saluer_prenom")}</span>
      </label>
      {erreur ? <p className="k-error" role="status">{t("erreur.ecriture")}<ErreurExpliquee cle="commun.enregistrement" suite /></p> : null}
    </div>
  );
}
