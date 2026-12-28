"use client";

// Chantier 2B (dec. 2026) : bouton « Exporter en Excel pour l'AED », branche
// sur l'export protege existant (triple verification) :
//   1. nouvelle saisie du code a 6 chiffres (reverifierCodeAction) ;
//   2. POST /api/admin/conformite/export-aed (session, code recent, Passkey
//      controles par la route) ;
//   3. fichier telecharge, ou refus traduit.
import { useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { reverifierCodeAction } from "../actions";

const REFUS_CONNUS = ["session", "code_absent", "code_ancien", "passkey_absente", "journal", "lecture"] as const;
const ERREURS_CODE = ["interdit", "code", "aucun_code", "echec"] as const;

function nomDuFichier(disposition: string | null): string {
  const m = disposition?.match(/filename="([^"]+)"/);
  return m && /^[A-Za-z0-9._-]+\.xlsx$/.test(m[1]) ? m[1] : "MAPA-Registres-AED.xlsx";
}

export function ExportAed() {
  const t = useTranslations("admin_conformite");
  const [ouvert, setOuvert] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<{ type: "erreur" | "ok"; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();

  const exporter = (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    demarrer(async () => {
      try {
        const r = await reverifierCodeAction(code);
        if (!r.ok) {
          const cle = (ERREURS_CODE as readonly string[]).includes(r.raison) ? r.raison : "echec";
          setMessage({ type: "erreur", texte: t(`export.code_erreurs.${cle}`) });
          return;
        }
        const res = await fetch("/api/admin/conformite/export-aed", { method: "POST", credentials: "same-origin", cache: "no-store" });
        if (res.ok && (res.headers.get("Content-Type") ?? "").includes("spreadsheetml")) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = nomDuFichier(res.headers.get("Content-Disposition"));
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
          setCode("");
          setOuvert(false);
          setMessage({ type: "ok", texte: t("export.fait") });
          return;
        }
        let refus = "inconnu";
        try {
          const corps = (await res.json()) as { refus?: string; error?: string };
          if (corps.refus && (REFUS_CONNUS as readonly string[]).includes(corps.refus)) refus = corps.refus;
          else if (corps.error === "forbidden") refus = "session";
        } catch {
          refus = res.status === 403 ? "session" : "inconnu";
        }
        setMessage({ type: "erreur", texte: t(`export.refus.${refus}`) });
      } catch {
        setMessage({ type: "erreur", texte: t("export.refus.inconnu") });
      }
    });
  };

  return (
    <div className="k-stack">
      {!ouvert && (
        <button type="button" className="k-btn" onClick={() => setOuvert(true)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          {t("export.bouton")}
        </button>
      )}
      {ouvert && (
        <form className="k-stack" onSubmit={exporter}>
          <label className="k-field">
            <span className="k-lbl">{t("export.code_label")}</span>
            <input
              className="k-input"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
            />
          </label>
          <p className="k-note">{t("export.code_note")}</p>
          <div className="k-wrap">
            <BoutonFerme ferme={code.length !== 6} enCours={enCours} cle="conformite.export_code">
              <button type="submit" className="k-btn" disabled={enCours || code.length !== 6}>
                {enCours ? t("export.en_cours") : t("export.valider")}
              </button>
            </BoutonFerme>
            <button type="button" className="k-btn k-btn-ghost" onClick={() => { setOuvert(false); setCode(""); setMessage(null); }}>
              {t("export.annuler")}
            </button>
          </div>
        </form>
      )}
      {message && (
        <p className={message.type === "ok" ? "k-success" : "k-error"} role={message.type === "ok" ? "status" : "alert"}>
          {message.texte}
        </p>
      )}
    </div>
  );
}
