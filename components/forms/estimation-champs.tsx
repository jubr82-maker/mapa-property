"use client";

// Champs communs du questionnaire d'estimation et de la page « immeuble de
// rapport » (27 dec. 2026) : memes choix, memes lignes de saisie, memes cases.
import type { KeyboardEvent, ReactNode } from "react";
import { suggestionEmail } from "@/lib/validators/contact";

const PAS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
/** J59 : dans un groupe de choix, les fleches passent au choix voisin, comme de vrais boutons radio. */
export function flechesRadio(e: KeyboardEvent<HTMLElement>) {
  const pas = PAS[e.key];
  if (!pas) return;
  const choix = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
  const i = choix.indexOf(e.target as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const voisin = choix[(i + pas + choix.length) % choix.length];
  voisin.focus();
  voisin.click();
}

/** F12 : adresse probablement voulue (« gmial.com »), proposee sous le champ. L'envoi reste toujours possible. */
export function SuggestionEmail({ email, texte, onPick }: { email: string; texte: string; onPick: (v: string) => void }) {
  const voulue = suggestionEmail(email);
  if (!voulue) return null;
  return (
    <p role="status" className="text-sm text-ink-mid">
      {texte}{" "}
      <button type="button" onClick={() => onPick(voulue)} className="inline-flex min-h-11 items-center break-all font-semibold text-ink underline underline-offset-4">
        {voulue}
      </button>
    </p>
  );
}

export const chosen = (active: boolean) => (active ? "bg-ink text-bg" : "bg-ink/[0.06] text-ink hover:bg-ink/10");

export function CheckLine({ checked, onChange, required = false, invalid = false, children }: { checked: boolean; onChange: (v: boolean) => void; required?: boolean; invalid?: boolean; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-start gap-3 py-2 text-[15px] leading-normal text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-required={required || undefined} aria-invalid={invalid || undefined} className="mt-0.5 size-5 shrink-0 accent-ink" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/**
 * Liste de choix : une colonne jusqu'a 3 reponses, deux colonnes au-dela des que
 * la largeur le permet. Centree sur telephone, calee a gauche a partir de
 * 1024 px ; `pleine` : toute la largeur et a gauche partout (page immeuble).
 */
export function ChoiceList({ label, options, value, onPick, invalid = false, pleine = false }: { label: string; options: { key: string; label: string; sub: string }[]; value: string; onPick: (k: string) => void; invalid?: boolean; pleine?: boolean }) {
  const colonnes = options.length > 3 ? "sm:grid-cols-2 sm:[&>:last-child:nth-child(odd)]:col-span-2" : "";
  const largeur = pleine ? "" : `mx-auto lg:mx-0 ${options.length > 3 ? "max-w-[760px]" : "max-w-[560px]"}`;
  const cote = pleine ? "items-start text-left" : "items-center text-center lg:items-start lg:text-left";
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={flechesRadio} aria-invalid={invalid || undefined} className={`grid w-full grid-cols-1 gap-2.5 ${colonnes} ${largeur}`}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onPick(o.key)}
          className={`flex min-h-[64px] min-w-0 flex-col justify-center gap-1 rounded-2xl px-[18px] py-3 transition-colors ${cote} ${chosen(value === o.key)}`}
        >
          <span className="text-[17px] font-semibold leading-snug">{o.label}</span>
          {o.sub && <span className="text-[13.5px] leading-snug opacity-80">{o.sub}</span>}
        </button>
      ))}
    </div>
  );
}

/** Libelle et case de saisie des formulaires du site (ContactForm) : un seul style de champ. */
const CADRE = {
  boite: "w-full min-w-0 gap-1.5 text-left",
  libelle: "font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft",
  saisie: "rounded-md border bg-bg px-4 py-2.5 text-sm placeholder:text-ink-soft",
  repos: "border-line focus:border-gold",
  erreur: "",
};
const LIGNE = {
  boite: "mx-auto w-full max-w-[560px] gap-1 lg:mx-0",
  libelle: "t-eyebrow text-center lg:text-left",
  saisie: "border-0 border-b bg-transparent px-0 pt-1.5 pb-2 text-center text-[19px] placeholder:text-ink/70 lg:text-left",
  repos: "border-ink/50 focus:border-ink",
  erreur: "text-center lg:text-left",
};

/**
 * Champ souligne du questionnaire (coordonnees, annee et montant d'un poste) :
 * centre sur telephone, a gauche a partir de 1024 px. `cadre` : champ encadre,
 * a gauche et sur toute la largeur, comme les autres formulaires du site.
 */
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
  cadre = false,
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
  cadre?: boolean;
}) {
  const c = cadre ? CADRE : LIGNE;
  return (
    <label className={`flex flex-col ${c.boite}`}>
      <span className={c.libelle}>{label}</span>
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
        className={`min-h-11 w-full min-w-0 text-ink focus:outline-none ${c.saisie} ${invalid ? "border-gold-text" : c.repos}`}
      />
      {error && <span className={`text-sm font-semibold text-gold-text ${c.erreur}`}>{error}</span>}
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
