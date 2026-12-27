"use client";

// Champs communs du questionnaire d'estimation et de la page « immeuble de
// rapport » (27 dec. 2026) : memes choix, memes lignes de saisie, memes cases.
import type { ReactNode } from "react";

export const chosen = (active: boolean) => (active ? "bg-ink text-bg" : "bg-ink/[0.06] text-ink hover:bg-ink/10");

export function CheckLine({ checked, onChange, required = false, invalid = false, children }: { checked: boolean; onChange: (v: boolean) => void; required?: boolean; invalid?: boolean; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-start gap-3 py-2 text-[15px] leading-normal text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-required={required || undefined} aria-invalid={invalid || undefined} className="mt-0.5 size-5 shrink-0 accent-ink" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/** Liste de choix : une colonne jusqu'a 3 reponses, deux colonnes au-dela des que la largeur le permet. */
export function ChoiceList({ label, options, value, onPick, invalid = false }: { label: string; options: { key: string; label: string; sub: string }[]; value: string; onPick: (k: string) => void; invalid?: boolean }) {
  const forme = options.length > 3 ? "max-w-[760px] sm:grid-cols-2 sm:[&>:last-child:nth-child(odd)]:col-span-2" : "max-w-[560px]";
  return (
    <div role="radiogroup" aria-label={label} aria-invalid={invalid || undefined} className={`mx-auto grid w-full grid-cols-1 gap-2.5 ${forme}`}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onPick(o.key)}
          className={`flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-[18px] py-3 text-center transition-colors ${chosen(value === o.key)}`}
        >
          <span className="text-[17px] font-semibold leading-snug">{o.label}</span>
          {o.sub && <span className="text-[13.5px] leading-snug opacity-80">{o.sub}</span>}
        </button>
      ))}
    </div>
  );
}

/** Champ souligne centre (coordonnees, annee et montant d'un poste). */
export function LineInput({
  label,
  value,
  placeholder,
  onChange,
  onBlur,
  autoComplete,
  type = "text",
  text = false,
  required = false,
  invalid = false,
  error,
  maxLength,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  autoComplete?: string;
  type?: "text" | "email";
  text?: boolean;
  required?: boolean;
  invalid?: boolean;
  error?: string;
  maxLength?: number;
}) {
  return (
    <label className="mx-auto flex w-full max-w-[560px] flex-col gap-1">
      <span className="t-eyebrow text-center">{label}</span>
      <input
        type={type}
        inputMode={text ? (type === "email" ? "email" : "text") : "numeric"}
        autoComplete={autoComplete ?? "off"}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(text ? e.target.value.slice(0, maxLength ?? 120) : e.target.value.replace(/[^0-9]/g, "").slice(0, maxLength ?? 7))}
        onBlur={onBlur}
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        className={`min-h-11 w-full min-w-0 border-0 border-b bg-transparent px-0 pt-1.5 pb-2 text-center text-[19px] text-ink placeholder:text-ink/70 focus:outline-none ${
          invalid ? "border-gold-text" : "border-ink/50 focus:border-ink"
        }`}
      />
      {error && <span className="text-center text-sm font-semibold text-gold-text">{error}</span>}
    </label>
  );
}

export function ArrowIcon({ back = false }: { back?: boolean }) {
  return (
    <svg width={back ? 16 : 18} height={back ? 16 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {back ? <path d="M19 12H5M11 6l-6 6 6 6" /> : <path d="M5 12h14M13 6l6 6-6 6" />}
    </svg>
  );
}

/** Repli commun des petits ecrans : un titre de 44 px, un signe plus. */
export function Volet({ titre, className = "", children }: { titre: string; className?: string; children: ReactNode }) {
  return (
    <details className={`group w-full min-w-0 ${className}`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
        {titre}
        <span aria-hidden="true" className="text-2xl leading-none text-gold-text transition-transform group-open:rotate-45 motion-reduce:transition-none">
          +
        </span>
      </summary>
      <div className="pt-2 pb-4">{children}</div>
    </details>
  );
}
