"use client";

// Chantier 2B (dec. 2026) : bouton « Exporter (mot de passe, code, empreinte) ».
// 1. code a 6 chiffres saisi de nouveau (reverifierCodeAction) ;
// 2. POST vers la route protegee, qui controle aussi la Passkey de la session ;
// 3. telechargement du fichier Excel. Refus traduits.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { reverifierCodeAction } from "@/app/admin/conformite/actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { TexteEntier } from "@/components/ui/NomPropre";

export function ExportContacts() {
  const t = useTranslations("admin_contacts");
  const [ouvert, setOuvert] = useState(false);
  const [code, setCode] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  const texteRefus = (groupe: "refus" | "code", raison: string) => {
    const cle = `${groupe}.${raison}`;
    return t.has(cle) ? t(cle) : t("erreurs.inconnue");
  };

  async function exporter(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setMessage(null);
    try {
      const r = await reverifierCodeAction(code);
      if (!r.ok) {
        setMessage({ ok: false, texte: texteRefus("code", r.raison) });
        return;
      }
      const rep = await fetch("/api/admin/exports/contacts", { method: "POST" });
      if (!rep.ok) {
        const corps = (await rep.json().catch(() => null)) as { refus?: string } | null;
        setMessage({ ok: false, texte: texteRefus("refus", corps?.refus ?? (rep.status === 403 ? "session" : "inconnu")) });
        return;
      }
      const blob = await rep.blob();
      const nom = /filename="([^"]+)"/.exec(rep.headers.get("content-disposition") ?? "")?.[1] ?? "mapa-contacts.xlsx";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nom;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage({ ok: true, texte: t("export_pret") });
      setCode("");
      setOuvert(false);
    } catch {
      setMessage({ ok: false, texte: t("erreurs.inconnue") });
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="k-stack" style={{ gap: 10 }}>
      <button type="button" className="k-btn k-btn-ghost" aria-expanded={ouvert} onClick={() => setOuvert((v) => !v)}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
        {t("exporter")}
      </button>
      {ouvert ? (
        <form onSubmit={exporter} className="k-wrap" aria-label={t("export_titre")}>
          <label className="k-field">
            <span className="k-lbl">{t("export_code")}</span>
            <input
              className="k-input kc-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <BoutonFerme enCours={enCours} className="kc-ferme-bas">
          <button type="submit" className="k-btn" disabled={enCours}>
            {enCours ? t("export_en_cours") : t("export_lancer")}
          </button>
          </BoutonFerme>
        </form>
      ) : null}
      {ouvert ? <p className="k-note"><TexteEntier texte={t("export_aide")} /></p> : null}
      {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}{message.ok ? null : <ErreurExpliquee cle="contacts.export" />}</p> : null}
    </div>
  );
}
