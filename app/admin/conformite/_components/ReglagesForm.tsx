"use client";

// Chantier 2B (dec. 2026) : formulaire des reglages de la conformite
// (traductions validees, seuil de ressemblance, dates). Jamais les adresses.
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { SEUIL_MAX, SEUIL_MIN, type ReglagesConformite } from "@/lib/conformite/ecrans/espace";
import { enregistrerReglagesAction } from "../espace-actions";
import { TexteEntier } from "@/components/ui/NomPropre";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";

const DATES = ["nomination_signee_le", "goaml_acces_le", "politique_approuvee_le", "evaluation_risques_le"] as const;

export function ReglagesForm({ reglages }: { reglages: ReglagesConformite }) {
  const t = useTranslations("admin_conformite");
  const router = useRouter();
  const [en, setEn] = useState(reglages.traduction_en_validee);
  const [de, setDe] = useState(reglages.traduction_de_validee);
  const [seuil, setSeuil] = useState(String(reglages.seuil_ressemblance));
  const [version, setVersion] = useState(reglages.politique_version ?? "");
  const [dates, setDates] = useState<Record<(typeof DATES)[number], string>>({
    nomination_signee_le: reglages.nomination_signee_le ?? "",
    goaml_acces_le: reglages.goaml_acces_le ?? "",
    politique_approuvee_le: reglages.politique_approuvee_le ?? "",
    evaluation_risques_le: reglages.evaluation_risques_le ?? "",
  });
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();

  const enregistrer = (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    demarrer(async () => {
      try {
        const r = await enregistrerReglagesAction({
          traduction_en_validee: en,
          traduction_de_validee: de,
          seuil_ressemblance: seuil,
          politique_version: version,
          ...Object.fromEntries(DATES.map((d) => [d, dates[d] || null])),
        });
        if (r.ok) {
          setMessage({ ok: true, texte: t("reglages.enregistre") });
          router.refresh();
        } else setMessage({ ok: false, texte: r.champ && r.raison !== "journal" && r.raison !== "sql" && r.raison !== "echec" ? `${t(`reglages.erreurs.${r.raison}`)} (${t(`reglages.champs.${r.champ}`)})` : t(`reglages.erreurs.${r.raison}`) });
      } catch {
        setMessage({ ok: false, texte: t("reglages.erreurs.echec") });
      }
    });
  };

  return (
    <form className="k-main" style={{ flex: "none" }} onSubmit={enregistrer}>
      <section className="k-section">
        <h2 className="k-h2">{t("reglages.traductions.titre")}</h2>
        <p className="k-sub">{t("reglages.traductions.sous")}</p>
        <label className="k-r k-rbox">
          <input type="checkbox" className="k-box" checked={en} onChange={(e) => setEn(e.target.checked)} />
          <span>{t("reglages.champs.traduction_en_validee")}</span>
          <span />
        </label>
        <label className="k-r k-rbox">
          <input type="checkbox" className="k-box" checked={de} onChange={(e) => setDe(e.target.checked)} />
          <span>{t("reglages.champs.traduction_de_validee")}</span>
          <span />
        </label>
      </section>

      <section className="k-section">
        <h2 className="k-h2">{t("reglages.seuil.titre")}</h2>
        <p className="k-sub">{t("reglages.seuil.sous")}</p>
        <label className="k-field" style={{ maxWidth: 260 }}>
          <span className="k-lbl">{t("reglages.champs.seuil_ressemblance")}</span>
          <input className="k-input" type="number" min={SEUIL_MIN} max={SEUIL_MAX} step={0.01} value={seuil} onChange={(e) => setSeuil(e.target.value)} required />
        </label>
      </section>

      <section className="k-section">
        <h2 className="k-h2">{t("reglages.dates.titre")}</h2>
        <p className="k-sub"><TexteEntier texte={t("reglages.dates.sous")} /></p>
        <div className="k-grid-fields">
          {DATES.map((d) => (
            <label key={d} className="k-field">
              <span className="k-lbl">{t(`reglages.champs.${d}`)}</span>
              <DateField inputClassName="k-input" value={dates[d]} onChange={(v) => setDates((x) => ({ ...x, [d]: v }))} />
            </label>
          ))}
          <label className="k-field">
            <span className="k-lbl">{t("reglages.champs.politique_version")}</span>
            <input className="k-input" value={version} maxLength={40} onChange={(e) => setVersion(e.target.value)} />
          </label>
        </div>
      </section>

      <div className="k-wrap">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="k-btn k-btn-lg" disabled={enCours}>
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
  );
}
