"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  COUNTRIES,
  DEFAULT_COUNTRY,
  getCountry,
  phoneMinDigits,
} from "@/lib/countries";

// Champ téléphone unique réutilisable (BUG 3). Aucune dépendance
// externe (pas de libphonenumber-js). Deux champs côte à côte :
//   - gauche : <select> compact drapeau + indicatif (source COUNTRIES)
//   - droite : <input type="tel"> numéro national
// Valeur combinée émise au format "+352 621 000 000".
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
}) {
  const tc = useTranslations("common");
  const depart = decouperNumero(defaultValue, defaultCountry);
  const [code, setCode] = useState(depart.code);
  const [national, setNational] = useState(depart.national);

  const country = getCountry(code) ?? getCountry(DEFAULT_COUNTRY)!;
  const digits = national.replace(/\D/g, "");
  const combined = digits ? `${country.phone_prefix} ${national.trim()}` : "";
  const tooShort = digits.length > 0 && digits.length < phoneMinDigits(code);

  const emit = (nextCode: string, nextNational: string) => {
    const cc = getCountry(nextCode) ?? country;
    const d = nextNational.replace(/\D/g, "");
    onChange?.(d ? `${cc.phone_prefix} ${nextNational.trim()}` : "");
  };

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
        <select
          aria-label={`${label} : indicatif`}
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            emit(e.target.value, national);
            onCountryChange?.(e.target.value);
          }}
          className="w-[6.5rem] shrink-0 rounded-md border border-line bg-bg px-2 py-2.5 text-sm focus:border-gold focus:outline-none"
        >
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag} {c.phone_prefix}
            </option>
          ))}
        </select>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          required={required}
          value={national}
          placeholder={tc("phone_placeholder")}
          onChange={(e) => {
            setNational(e.target.value);
            emit(code, e.target.value);
          }}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          // Finitions (dec. 2026) : w-0 + flex-1. Sans largeur, le champ
          // gardait sa largeur naturelle (20 caracteres) dans le calcul de
          // la page : 401 px de page a 390 px (page Contact).
          className={`w-0 min-w-36 flex-1 rounded-md border bg-bg px-4 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:outline-none ${
            error
              ? "border-red-500 focus:border-red-500"
              : "border-line focus:border-gold"
          }`}
        />
      </div>
      {error ? (
        <span className="font-mono text-[10px] text-red-500">{error}</span>
      ) : tooShort ? (
        <span className="font-mono text-[10px] text-accent-warm">
          {tc("phone_too_short")}
        </span>
      ) : null}
      {name && <input type="hidden" name={name} value={combined} />}
    </label>
  );
}

/** « +352621123456 » -> indicatif du pays (le plus long qui correspond) et numero national. */
function decouperNumero(v: string | null | undefined, parDefaut: string): { code: string; national: string } {
  const brut = String(v ?? "").trim();
  if (!brut) return { code: parDefaut, national: "" };
  const compact = brut.replace(/[\s.()-]/g, "").replace(/^00/, "+");
  if (!compact.startsWith("+")) return { code: parDefaut, national: brut };
  const pays = [...COUNTRIES].sort((a, b) => b.phone_prefix.length - a.phone_prefix.length).find((c) => compact.startsWith(c.phone_prefix));
  if (!pays) return { code: parDefaut, national: brut };
  return { code: pays.code, national: compact.slice(pays.phone_prefix.length) };
}
