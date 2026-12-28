"use client";

// Boutons « Vu » et « Resolu » d'une alerte de securite (25 dec. 2026).
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { resoluAction, vuAction } from "../actions";

export function Suivi({ id, vu }: { id: string; vu: boolean }) {
  const t = useTranslations("admin_alertes_secu");
  const [note, setNote] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const faire = (fn: () => Promise<{ ok: boolean; erreur?: string }>) =>
    demarrer(async () => {
      const r = await fn().catch(() => ({ ok: false, erreur: "echec" }));
      setErreur(r.ok ? null : t(`erreur_${r.erreur ?? "echec"}`));
    });
  return (
    <div className="ks-suivi">
      {!vu ? (
        <div>
          <BoutonFerme enCours={enCours}>
            <button type="button" className="k-btn k-btn-lg k-btn-orange" disabled={enCours} onClick={() => faire(() => vuAction(id))}>{t("vu")}</button>
          </BoutonFerme>
          <p className="k-note">{t("vu_aide")}</p>
        </div>
      ) : null}
      <form
        className="ks-form"
        onSubmit={(e) => {
          e.preventDefault();
          faire(() => resoluAction(id, note));
        }}
      >
        <label className="k-field">
          <span className="k-lbl">{t("note")}</span>
          <textarea className="k-ta" rows={3} maxLength={300} required minLength={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <p className="k-note">{t("note_aide")}</p>
        <BoutonFerme ferme={note.trim().length < 3} cle="alertes.note" enCours={enCours}>
          <button type="submit" className="k-btn" disabled={enCours || note.trim().length < 3}>{t("resolu")}</button>
        </BoutonFerme>
      </form>
      {erreur ? <p className="k-error" role="alert">{erreur}</p> : null}
    </div>
  );
}
