"use client";

// Chantier 2B (dec. 2026) : saisie des deux dates de l'organisation
// (nomination signee par le gerant, acces goAML actif depuis le).
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { enregistrerReglagesAction } from "../espace-actions";
import { TexteEntier } from "@/components/ui/NomPropre";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";

export function OrganisationForm({ nominationLe, goamlLe }: { nominationLe: string | null; goamlLe: string | null }) {
  const t = useTranslations("admin_conformite");
  const router = useRouter();
  const [nomination, setNomination] = useState(nominationLe ?? "");
  const [goaml, setGoaml] = useState(goamlLe ?? "");
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();

  const enregistrer = (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    demarrer(async () => {
      try {
        const r = await enregistrerReglagesAction({ nomination_signee_le: nomination || null, goaml_acces_le: goaml || null });
        if (r.ok) {
          setMessage({ ok: true, texte: t("reglages.enregistre") });
          router.refresh();
        } else setMessage({ ok: false, texte: t(`reglages.erreurs.${r.raison}`) });
      } catch {
        setMessage({ ok: false, texte: t("reglages.erreurs.echec") });
      }
    });
  };

  return (
    <div className="k-r k-r2">
      <details style={{ gridColumn: "1 / -1" }}>
      <summary className="k-a" style={{ cursor: "pointer" }}>{t("org.renseigner")}</summary>
      <form className="k-stack" onSubmit={enregistrer} style={{ marginTop: 14 }}>
        <div className="k-grid-fields">
          <label className="k-field">
            <span className="k-lbl">{t("reglages.champs.nomination_signee_le")}</span>
            <DateField inputClassName="k-input" value={nomination} onChange={(v) => setNomination(v)} />
          </label>
          <label className="k-field">
            <span className="k-lbl"><TexteEntier texte={t("reglages.champs.goaml_acces_le")} /></span>
            <DateField inputClassName="k-input" value={goaml} onChange={(v) => setGoaml(v)} />
          </label>
        </div>
        <div className="k-wrap">
          <BoutonFerme enCours={enCours}>
            <button type="submit" className="k-btn" disabled={enCours}>
              {enCours ? t("reglages.en_cours") : t("reglages.enregistrer")}
            </button>
          </BoutonFerme>
        </div>
        {message && (
          <p className={message.ok ? "k-success" : "k-error"} role={message.ok ? "status" : "alert"}>
            {message.texte}
            {message.ok ? null : <ErreurExpliquee cle="conformite.reglages" suite />}
          </p>
        )}
      </form>
      </details>
    </div>
  );
}
