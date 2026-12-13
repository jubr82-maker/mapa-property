"use client";

// Champ de date unique de l'admin (13 dec. 2026) : trois cases JJ, MM,
// AAAA qui avancent seules, et un bouton qui ouvre le calendrier du
// navigateur. Valeur emise au format AAAA-MM-JJ, comme un <input
// type="date"> : vide tant que la date est incomplete ou impossible.
//   - 2 chiffres du jour : passage au mois ; 2 du mois : passage a l'annee ;
//   - 4 a 9 en premier chiffre du jour (2 a 9 pour le mois) : case suivante ;
//   - effacer dans une case vide : retour a la case precedente ;
//   - coller « 12/03/1980 », « 12.03.1980 » ou « 1980-03-12 » : trois cases ;
//   - calendrier : champ date cache (showPicker), qui porte aussi `name`,
//     `required`, `min` et `max` pour les formulaires envoyes tels quels.
// Pure logique dans lib/forms/date-field.ts (testee sans navigateur).
import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { avancer, controleDate, depuisIso, lireCollage, ouvrirSelecteur, toucheCase, versIso, type PartiesDate } from "@/lib/forms/date-field";

type Props = {
  /** Valeur controlee (AAAA-MM-JJ ou vide). */
  value?: string | null;
  /** Valeur de depart (formulaire non controle). */
  defaultValue?: string | null;
  onChange?: (iso: string) => void;
  /** Nom du champ envoye avec le formulaire (valeur AAAA-MM-JJ). */
  name?: string;
  required?: boolean;
  min?: string;
  max?: string;
  disabled?: boolean;
  id?: string;
  /** Nom du champ lu par les lecteurs d'ecran (« Date de naissance »). */
  ariaLabel?: string;
  /** Classe des trois cases (k-input dans l'admin, sinon celle du formulaire). */
  inputClassName?: string;
};

const LARGEUR = { j: "3.6rem", m: "3.6rem", a: "5.2rem" } as const;

export function DateField({ value, defaultValue, onChange, name, required, min, max, disabled, id, ariaLabel, inputClassName = "k-input" }: Props) {
  const t = useTranslations("common");
  const controle = value !== undefined;
  const [p, setP] = useState<PartiesDate>(() => depuisIso(controle ? value : defaultValue));
  const [touche, setTouche] = useState(false);
  const emis = useRef<string>(versIso(depuisIso(controle ? value : defaultValue)));
  const jour = useRef<HTMLInputElement>(null);
  const mois = useRef<HTMLInputElement>(null);
  const annee = useRef<HTMLInputElement>(null);
  const cache = useRef<HTMLInputElement>(null);
  const idMessage = useId();

  // Valeur changee par le parent (remise a zero, autre fiche) : cases mises a jour.
  useEffect(() => {
    if (!controle) return;
    const v = value ?? "";
    if (v !== emis.current) {
      emis.current = v;
      setP(depuisIso(v));
    }
  }, [controle, value]);

  // Formulaire remis a zero (form.reset()) : les trois cases reviennent a la valeur de depart.
  useEffect(() => {
    const form = cache.current?.form;
    if (!form || controle) return;
    const f = () => {
      const depart = depuisIso(defaultValue);
      emis.current = versIso(depart);
      setP(depart);
      setTouche(false);
    };
    form.addEventListener("reset", f);
    return () => form.removeEventListener("reset", f);
  }, [controle, defaultValue]);

  const iso = versIso(p);
  const etat = controleDate(p, { min, max });

  const poser = (n: PartiesDate) => {
    setP(n);
    const v = versIso(n);
    if (v !== emis.current) {
      emis.current = v;
      onChange?.(v);
    }
  };

  const cases = [jour, mois, annee];
  const vers = (i: number) => {
    const el = cases[i]?.current;
    if (!el) return;
    el.focus();
    const fin = el.value.length;
    el.setSelectionRange?.(fin, fin);
  };

  const saisir = (cle: keyof PartiesDate, i: number, brut: string) => {
    const r = avancer(cle, brut);
    poser({ ...p, [cle]: r.valeur });
    if (r.suivante) vers(i + 1);
  };

  const touche_ = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    const cible = toucheCase(i, e.key, e.currentTarget.value, e.currentTarget.selectionStart);
    if (cible === null) return;
    e.preventDefault();
    vers(cible);
  };

  const coller = (e: ClipboardEvent<HTMLInputElement>) => {
    const lu = lireCollage(e.clipboardData.getData("text"));
    if (!lu) return;
    e.preventDefault();
    poser(lu);
    setTouche(true);
    vers(2);
  };

  const ouvrirCalendrier = () => {
    if (cache.current && !disabled) ouvrirSelecteur(cache.current);
  };

  const message =
    touche && etat === "impossible" ? t("date_impossible")
    : touche && etat === "incomplete" ? t("date_incomplete")
    : etat === "avant_min" ? t("date_avant_min", { date: affiche(min) })
    : etat === "apres_max" ? t("date_apres_max", { date: affiche(max) })
    : null;

  const commun = (cle: keyof PartiesDate, i: number, ref: typeof jour, lib: string, place: string, maxLen: number) => (
    <input
      ref={ref}
      id={i === 0 ? id : undefined}
      className={inputClassName}
      style={{ width: LARGEUR[cle], minWidth: LARGEUR[cle], minHeight: 44, textAlign: "center", fontSize: 16, paddingLeft: 4, paddingRight: 4, fontVariantNumeric: "tabular-nums" }}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      maxLength={maxLen}
      placeholder={place}
      aria-label={ariaLabel ? `${ariaLabel} : ${lib}` : lib}
      aria-invalid={message ? true : undefined}
      aria-describedby={message ? idMessage : undefined}
      disabled={disabled}
      value={p[cle]}
      onChange={(e) => saisir(cle, i, e.target.value)}
      onKeyDown={touche_(i)}
      onPaste={coller}
      onBlur={() => setTouche(true)}
    />
  );

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4, maxWidth: "100%" }}>
      <span role="group" aria-label={ariaLabel} style={{ position: "relative", display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        {commun("j", 0, jour, t("date_jour"), t("date_jj"), 2)}
        <span aria-hidden="true">/</span>
        {commun("m", 1, mois, t("date_mois"), t("date_mm"), 2)}
        <span aria-hidden="true">/</span>
        {commun("a", 2, annee, t("date_annee"), t("date_aaaa"), 4)}
        <button
          type="button"
          onClick={ouvrirCalendrier}
          disabled={disabled}
          aria-label={ariaLabel ? `${t("date_calendrier")} : ${ariaLabel}` : t("date_calendrier")}
          title={t("date_calendrier")}
          style={{ minWidth: 44, minHeight: 44, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid currentColor", borderRadius: 6, background: "transparent", color: "inherit", opacity: 0.85, cursor: disabled ? "default" : "pointer" }}
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4.5" width="18" height="16" rx="2" />
            <path d="M3 9.5h18M8 3v3M16 3v3" />
          </svg>
        </button>
        {/* Seul champ date du composant : calendrier du navigateur, et valeur envoyee avec le formulaire. */}
        <input
          ref={cache}
          type="date"
          name={name}
          required={required}
          min={min}
          max={max}
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          value={iso}
          onChange={(e) => {
            poser(depuisIso(e.target.value));
            setTouche(true);
          }}
          style={{ position: "absolute", left: 0, bottom: 0, width: 1, height: 1, opacity: 0, pointerEvents: "none", border: 0, padding: 0 }}
        />
      </span>
      {message ? (
        <span id={idMessage} role="alert" className="k-note" style={{ margin: 0, color: "var(--color-accent-warm, inherit)", overflowWrap: "anywhere" }}>
          {message}
        </span>
      ) : null}
    </span>
  );
}

function affiche(iso: string | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso ?? "";
  const [a, m, j] = iso.split("-");
  return `${j}/${m}/${a}`;
}
