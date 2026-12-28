"use client";

// Chantier 2B (dec. 2026) : saisie d'une ligne de registre. Listes fermees
// en menus (codes stockes, libelles traduits), dates en champs date,
// references A- et KYC- seulement. La validation est refaite par l'action.
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { codes } from "@/lib/conformite/listes";
import { REGISTRES, type ChampRegistre, type SlugRegistre } from "@/lib/conformite/ecrans/espace";
import { ajouterLigneRegistreAction } from "../espace-actions";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";

const cleRegistre = (slug: SlugRegistre) => slug.replace(/-/g, "_");

export function RegistreForm({ slug }: { slug: SlugRegistre }) {
  const t = useTranslations("admin_conformite");
  const tl = useTranslations("admin_listes");
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  const def = REGISTRES[slug];

  const envoyer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setMessage(null);
    const form = new FormData(e.currentTarget);
    const valeurs: Record<string, unknown> = {};
    for (const c of def.champs) {
      if (c.type === "booleen") valeurs[c.nom] = form.get(c.nom) === "on";
      else {
        const v = form.get(c.nom);
        if (typeof v === "string" && v.trim() !== "") valeurs[c.nom] = v;
      }
    }
    demarrer(async () => {
      try {
        const r = await ajouterLigneRegistreAction(slug, valeurs);
        if (r.ok) {
          formRef.current?.reset();
          setMessage({ ok: true, texte: t("registres.ajoute") });
          router.refresh();
        } else {
          const base = t(`registres.erreurs.${r.raison}`);
          setMessage({ ok: false, texte: r.champ && def.champs.some((c) => c.nom === r.champ) ? `${base} (${t(`registres.champs.${r.champ}`)})` : base });
        }
      } catch {
        setMessage({ ok: false, texte: t("registres.erreurs.echec") });
      }
    });
  };

  const champ = (c: ChampRegistre) => {
    const libelle = (
      <span className="k-lbl">
        {t(`registres.champs.${c.nom}`)}
        {c.requis ? " *" : ""}
      </span>
    );
    if (c.type === "booleen")
      return (
        <label key={c.nom} className="k-r k-rbox" style={{ gridColumn: "1 / -1" }}>
          <input type="checkbox" className="k-box" name={c.nom} />
          <span>{t(`registres.champs.${c.nom}`)}</span>
          <span />
        </label>
      );
    if (c.type === "liste" && c.liste && c.cleListe)
      return (
        <label key={c.nom} className="k-field">
          {libelle}
          <select className="k-select" name={c.nom} required={c.requis} defaultValue="">
            <option value="" disabled={c.requis}>
              {t("registres.choisir")}
            </option>
            {codes(c.liste).map((code) => (
              <option key={code} value={code}>
                {tl(`${c.cleListe}.${code}`)}
              </option>
            ))}
          </select>
        </label>
      );
    if (c.type === "long")
      return (
        <label key={c.nom} className="k-field" style={{ gridColumn: "1 / -1" }}>
          {libelle}
          <textarea className="k-ta" name={c.nom} rows={3} maxLength={c.max} required={c.requis} />
        </label>
      );
    if (c.type === "date")
      return (
        <label key={c.nom} className="k-field">
          {libelle}
          <DateField name={c.nom} required={c.requis} ariaLabel={typeof libelle === "string" ? libelle : undefined} />
        </label>
      );
    const type = c.type === "nombre" || c.type === "entier" ? "number" : "text";
    return (
      <label key={c.nom} className="k-field">
        {libelle}
        <input
          className="k-input"
          name={c.nom}
          type={type}
          required={c.requis}
          maxLength={type === "text" ? (c.type === "references" ? 600 : c.type === "affaire" ? 20 : c.max) : undefined}
          min={type === "number" ? c.min : undefined}
          max={type === "number" ? c.max : undefined}
          step={c.type === "nombre" ? 0.25 : c.type === "entier" ? 1 : undefined}
          placeholder={c.type === "references" ? "A-2026-0001, KYC-2026-0001" : c.type === "affaire" ? "A-2024-0001" : undefined}
          autoComplete="off"
        />
      </label>
    );
  };

  return (
    <form ref={formRef} className="k-stack" onSubmit={envoyer}>
      <p className="k-note">{t(`registres.pages.${cleRegistre(slug)}.consigne`)}</p>
      <div className="k-grid-fields">{def.champs.map(champ)}</div>
      <div className="k-wrap">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="k-btn" disabled={enCours}>
            {enCours ? t("registres.en_cours") : t("registres.enregistrer")}
          </button>
        </BoutonFerme>
      </div>
      {message && (
        <p className={message.ok ? "k-success" : "k-error"} role={message.ok ? "status" : "alert"}>
          {message.texte}
          {message.ok ? null : <ErreurExpliquee cle="conformite.registre" suite />}
        </p>
      )}
    </form>
  );
}
