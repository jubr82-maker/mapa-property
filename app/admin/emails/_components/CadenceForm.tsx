"use client";

// E-mails clients (16 dec. 2026) : cadence des envois (e-mails par minute).
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { cadenceAction } from "../actions";

const CHOIX = [5, 10, 20, 30, 40, 60];

export function CadenceForm({ initiale, desactive }: { initiale: number; desactive: boolean }) {
  const t = useTranslations("admin_emails");
  const [n, setN] = useState(initiale);
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const options = CHOIX.includes(initiale) ? CHOIX : [...CHOIX, initiale].sort((a, b) => a - b);
  return (
    <div className="ke-actions">
      <label className="k-field">
        <span className="k-lbl">{t("cadence")}</span>
        <select className="k-input" value={n} disabled={desactive || enCours} onChange={(e) => setN(Number(e.target.value))}>
          {options.map((x) => (
            <option key={x} value={x}>{t("cadence_option", { n: x })}</option>
          ))}
        </select>
      </label>
      <BoutonFerme ferme={desactive || n === initiale} cle={desactive ? "emails.base" : "emails.cadence_actuelle"} enCours={enCours}>
      <button
        type="button"
        className="k-btn"
        disabled={desactive || enCours || n === initiale}
        onClick={() =>
          demarrer(async () => {
            const r = await cadenceAction(n).catch(() => ({ ok: false as const, erreur: "inconnue" }));
            setMessage(r.ok ? { ok: true, texte: t("cadence_enregistree") } : { ok: false, texte: t(`erreur.${r.erreur}`) });
          })
        }
      >
        {t("enregistrer")}
      </button>
      </BoutonFerme>
      {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}{message.ok ? null : <ErreurExpliquee cle="commun.enregistrement" suite />}</p> : null}
    </div>
  );
}
