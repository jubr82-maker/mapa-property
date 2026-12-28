"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { DEFAULT_COUNTRY } from "@/lib/countries";
import { lireSaisie } from "@/lib/format/telephone-saisi";
import { combinerNumero, decouperNumero, filtrerPays, INDICATIFS, paysIndicatifs } from "@/lib/geo/indicatifs";

// Champ téléphone unique réutilisable (BUG 3). Aucune dépendance
// externe (pas de libphonenumber-js). Deux champs côte à côte :
//   - gauche : liste de TOUS les indicatifs (lib/geo/indicatifs.ts, 13 dec.
//     2026) : Luxembourg, France, Belgique, Allemagne, puis les autres par
//     ordre alphabetique dans la langue de l'ecran, avec une recherche par
//     nom ou par indicatif ; drapeau, nom et indicatif visibles en entier ;
//   - droite : <input type="tel"> numéro national
// Valeur combinée émise au format "+352 621 000 000" (inchange).
// Indicatif partage (+1, +7, +44...) : le pays choisi est remonte par
// onCountryChange pour etre enregistre avec le numero ; `pays` le rend a la
// reouverture. Sans pays enregistre : pays principal (+1 Etats-Unis).
//
// Modes :
//   - non controlé : passer `name` → un <input type="hidden" name>
//     porte la valeur combinée (forms FormData type ContactForm).
//   - controlé : passer `onChange` (reçoit la chaîne combinée).
//
// Validation cliente légère : longueur min de chiffres par pays
// (phoneMinDigits). La validation serveur reste faite côté API.

export function PhoneInput({
  label,
  name,
  required = false,
  defaultCountry = DEFAULT_COUNTRY,
  onChange,
  onCountryChange,
  onBlur,
  error,
  id,
  defaultValue,
  pays,
}: {
  label: string;
  name?: string;
  required?: boolean;
  defaultCountry?: string;
  onChange?: (combined: string) => void;
  // Sprint C9 : expose le code ISO selectionne au parent (utile pour
  // validatePhone(phone, iso) cote EstimateForm).
  onCountryChange?: (iso: string) => void;
  onBlur?: () => void;
  error?: string;
  id?: string;
  // Contact complet (dec. 2026, admin) : numero deja enregistre (format
  // international « +352621... »), reparti entre l'indicatif et le numero.
  defaultValue?: string | null;
  /** Pays enregistre avec le numero (indicatif partage : +1, +7, +44...). */
  pays?: string | null;
}) {
  const tc = useTranslations("common");
  const locale = useLocale();
  const langue = locale === "en" || locale === "de" ? locale : "fr";
  const depart = decouperNumero(defaultValue, pays, INDICATIFS[defaultCountry] ? defaultCountry : DEFAULT_COUNTRY);
  const [code, setCode] = useState(depart.code);
  const [national, setNational] = useState(depart.national);
  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [actif, setActif] = useState(0);
  const boite = useRef<HTMLDivElement>(null);
  const champRecherche = useRef<HTMLInputElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const idListe = useId();

  const tous = useMemo(() => paysIndicatifs(langue), [langue]);
  const visibles = useMemo(() => filtrerPays(tous, recherche), [tous, recherche]);
  // Numero complet tape (« +33... », « 0033... ») : son pays est affiche.
  const saisie = lireSaisie(code, national);
  const choisi = tous.find((p) => p.code === saisie.code) ?? tous[0];
  const combined = combinerNumero(choisi.code, national);
  const tooShort = saisie.tropCourt;

  const emit = (nextCode: string, nextNational: string) => {
    onChange?.(combinerNumero(nextCode, nextNational));
  };

  const choisir = (c: string) => {
    setCode(c);
    // L'indicatif tape a la main est remplace par celui du pays choisi.
    setNational(saisie.national);
    emit(c, saisie.national);
    onCountryChange?.(c);
    setOuvert(false);
    setRecherche("");
    bouton.current?.focus();
  };

  // Fermeture au clic en dehors.
  useEffect(() => {
    if (!ouvert) return;
    const f = (e: MouseEvent) => {
      if (boite.current && !boite.current.contains(e.target as Node)) setOuvert(false);
    };
    document.addEventListener("mousedown", f);
    champRecherche.current?.focus();
    return () => document.removeEventListener("mousedown", f);
  }, [ouvert]);

  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
        {label}
        {required && <span className="ml-1 text-gold-deep">*</span>}
      </span>
      {/* Lancement (dec. 2026) : indicatif plus etroit (104 px au lieu de
          120) et passage a la ligne du numero quand la place manque (moins
          de 104 + 8 + 144 px, petits telephones) : le champ ne fait jamais
          deborder son formulaire, de 320 a 390 px, dans les 3 langues. */}
      <div className="flex flex-wrap gap-2">
        <div ref={boite} className="relative shrink-0">
          <button
            ref={bouton}
            type="button"
            aria-haspopup="listbox"
            aria-expanded={ouvert}
            aria-label={tc("phone_code_aria", { label, pays: choisi.nom, indicatif: choisi.indicatif })}
            onClick={() => {
              setOuvert((o) => !o);
              setActif(Math.max(0, visibles.findIndex((p) => p.code === choisi.code)));
            }}
            className="flex min-h-[2.75rem] items-center gap-1.5 whitespace-nowrap rounded-md border border-line-strong bg-bg px-2.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
          >
            <span aria-hidden="true">{choisi.drapeau}</span>
            <span>{choisi.indicatif}</span>
            <span aria-hidden="true" className="text-ink-soft">▾</span>
          </button>
          {ouvert ? (
            <div className="absolute left-0 top-full z-30 mt-1 w-[min(22rem,calc(100vw-2rem))] rounded-md border border-line bg-bg p-2 shadow-lg">
              <input
                ref={champRecherche}
                type="search"
                role="combobox"
                aria-expanded="true"
                aria-controls={idListe}
                aria-autocomplete="list"
                aria-activedescendant={visibles[actif] ? `${idListe}-${visibles[actif].code}` : undefined}
                aria-label={tc("phone_country_search")}
                placeholder={tc("phone_country_search")}
                value={recherche}
                onChange={(e) => {
                  setRecherche(e.target.value);
                  setActif(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActif((i) => Math.min(i + 1, visibles.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActif((i) => Math.max(i - 1, 0));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    if (visibles[actif]) choisir(visibles[actif].code);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setOuvert(false);
                    bouton.current?.focus();
                  }
                }}
                className="mb-2 w-full rounded-md border border-line-strong bg-bg px-3 py-2 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
              />
              <ul id={idListe} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto">
                {visibles.length === 0 ? <li className="px-2 py-2 text-sm text-ink-soft">{tc("phone_country_none")}</li> : null}
                {visibles.map((p, i) => (
                  <li
                    key={p.code}
                    id={`${idListe}-${p.code}`}
                    role="option"
                    aria-selected={p.code === choisi.code}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choisir(p.code)}
                    onMouseEnter={() => setActif(i)}
                    className={`flex cursor-pointer items-start gap-2 rounded px-2 py-2 text-sm text-ink ${i === actif ? "bg-line" : ""} ${p.code === choisi.code ? "font-semibold" : ""}`}
                  >
                    <span aria-hidden="true" className="shrink-0">{p.drapeau}</span>
                    <span className="min-w-0 flex-1 break-words">{p.nom}</span>
                    <span className="shrink-0 tabular-nums text-ink-soft">{p.indicatif}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          required={required}
          value={national}
          placeholder={tc("phone_placeholder")}
          onChange={(e) => {
            const pays = lireSaisie(code, e.target.value).code;
            setNational(e.target.value);
            emit(code, e.target.value);
            if (pays !== saisie.code) onCountryChange?.(pays);
          }}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          // Finitions (dec. 2026) : w-0 + flex-1. Sans largeur, le champ
          // gardait sa largeur naturelle (20 caracteres) dans le calcul de
          // la page : 401 px de page a 390 px (page Contact).
          className={`w-0 min-w-36 flex-1 rounded-md border bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:outline-none ${
            error
              ? "border-erreur focus:border-erreur"
              : "border-line-strong focus:border-gold"
          }`}
        />
      </div>
      {error ? (
        <span className="font-mono text-xs text-erreur">{error}</span>
      ) : tooShort ? (
        <span className="font-mono text-xs text-gold-text">
          {tc("phone_too_short")}
        </span>
      ) : null}
      {name && <input type="hidden" name={name} value={combined} />}
    </label>
  );
}
