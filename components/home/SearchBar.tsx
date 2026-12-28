"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { formatPriceCompact } from "@/lib/format/numbers";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { sortedCountries } from "@/lib/geo/countries";
import { mettreVille } from "@/lib/ui/ville-adresse";
import { TypeFilterMultiSelect } from "@/components/property/TypeFilterMultiSelect";

/** Texte libre : meme longueur que /api/search-ia, qui refuse au-dela. */
const RECHERCHE_MAX = 500;
const VILLE_MAX = 120;

const budgetSteps = [
  500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000,
] as const;

export function SearchBar() {
  const t = useTranslations("search");
  const locale = useLocale();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [mode, setMode] = useState<"manual" | "ai">("manual");
  const [aiQuery, setAiQuery] = useState("");
  const [aiPending, setAiPending] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Sprint UI-MAI : pays OPTIONNEL. Etat initial vide -> "Tous les pays".
  // L'utilisateur peut selectionner un pays specifique ou laisser vide
  // pour ne pas filtrer. Liste ISO complete via Intl.DisplayNames pour
  // les labels localises (cf. sortedCountries).
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  // Sprint C13-ter : multi-select types (array de valeurs de match).
  const [types, setTypes] = useState<string[]>([]);
  const [budget, setBudget] = useState("");
  const [bedrooms, setBedrooms] = useState("");

  const countries = useMemo(() => sortedCountries(locale), [locale]);

  // Pick default mode based on viewport on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: client-only viewport detection after hydration
    setMode(window.innerWidth >= 1024 ? "manual" : "ai");
  }, []);

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    // Sprint UI-MAI : country optionnel (vide -> tous pays).
    if (country) params.set("country", country);
    mettreVille(params, city);
    // Sprint C13-ter : multi-select types (comma-separated dans l'URL).
    if (types.length > 0) params.set("types", types.join(","));
    if (budget) params.set("budget_max", budget);
    if (bedrooms) params.set("min_bedrooms", bedrooms);
    startTransition(() => {
      router.push(`/biens?${params.toString()}`);
    });
  };

  const submitAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuery.trim()) return;
    setAiPending(true);
    setAiError(null);
    try {
      const res = await fetch("/api/search-ia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: aiQuery }),
      });
      if (!res.ok) throw new Error("ai-failed");
      // Nov. 2026 : le serveur analyse le texte (referentiel officiel) et
      // renvoie l'adresse de la liste des biens a ouvrir (sans la langue).
      const { url } = (await res.json()) as { url?: string };
      if (!url || !url.startsWith("/")) throw new Error("ai-failed");
      router.push(url);
    } catch {
      setAiError(t("ai_error"));
    } finally {
      setAiPending(false);
    }
  };

  return (
    <section
      id="search"
      className="relative -mt-14 page-marges lg:-mt-20"
    >
      <div className="page-large">
        <div className="overflow-hidden rounded-2xl border border-line bg-bg shadow-xl shadow-ink/5">
          {/* Tabs */}
          <div className="flex items-center justify-between border-b border-line bg-bg-soft px-4 py-2 sm:px-6">
            <div className="flex gap-1">
              <ModeButton
                active={mode === "manual"}
                onClick={() => setMode("manual")}
              >
                {t("mode_manual")}
              </ModeButton>
              <ModeButton active={mode === "ai"} onClick={() => setMode("ai")}>
                {t("mode_ai")}
              </ModeButton>
            </div>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.3em] text-ink-soft sm:block">
              {mode === "manual" ? t("hint_manual") : t("hint_ai")}
            </span>
          </div>

          {/* Body */}
          <div className="px-4 py-4 sm:px-6 sm:py-5">
            {mode === "manual" ? (
              /* Finitions (dec. 2026) : les champs passent a la ligne. Les
                 colonnes fixes et la liste des pays (largeur du plus long
                 nom) faisaient deborder le formulaire a 1024 px. */
              <form
                onSubmit={submitManual}
                className="flex flex-wrap items-end gap-3"
              >
                <Select
                  label={t("country")}
                  value={country}
                  onChange={setCountry}
                  options={[
                    // Sprint UI-MAI : option "Tous les pays" en tete = vide.
                    { value: "", label: t("all_countries") },
                    ...countries.map((c) => ({
                      value: c.code,
                      label: c.label,
                    })),
                  ]}
                />
                <Input
                  label={t("city")}
                  value={city}
                  onChange={setCity}
                  placeholder={t("city_ph")}
                  large
                />
                {/* Sprint C13-ter + ELENA-NAV C1 : multi-select 2 niveaux
                    Radix. Label externe pour alignement strict sur les
                    autres Select custom du form. */}
                <label className="flex min-w-0 flex-1 basis-[180px] flex-col gap-1">
                  <span className="font-mono text-[9px] uppercase tracking-[0.25em] text-ink-soft">
                    {t("type")}
                  </span>
                  <TypeFilterMultiSelect value={types} onChange={setTypes} />
                </label>
                <Select
                  label={t("budget_max")}
                  value={budget}
                  onChange={setBudget}
                  options={[
                    { value: "", label: t("any") },
                    ...budgetSteps.map((b) => ({
                      value: String(b),
                      label: formatPriceCompact(b, locale),
                    })),
                  ]}
                />
                <Select
                  label={t("min_bedrooms")}
                  value={bedrooms}
                  onChange={setBedrooms}
                  options={[
                    { value: "", label: t("any") },
                    ...["1", "2", "3", "4", "5"].map((n) => ({
                      value: n,
                      label: `${n}+`,
                    })),
                  ]}
                />
                <button
                  type="submit"
                  className="gold-shine-bg inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-3 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-bg-contrast transition-transform hover:scale-[1.02]"
                >
                  {t("search")}
                  <span aria-hidden>→</span>
                </button>
              </form>
            ) : (
              <form onSubmit={submitAi} className="flex flex-col gap-3 lg:flex-row">
                <label className="sr-only" htmlFor="ai-query">
                  {t("ai_label")}
                </label>
                <input
                  id="ai-query"
                  type="text"
                  maxLength={RECHERCHE_MAX}
                  value={aiQuery}
                  onChange={(e) => setAiQuery(e.target.value)}
                  placeholder={t("ai_placeholder")}
                  className="flex-1 rounded-full border border-line-strong bg-bg px-5 py-3 font-sans text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={aiPending}
                  className="gold-shine-bg inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-bg-contrast transition-transform hover:scale-[1.02] disabled:scale-100 disabled:opacity-80"
                >
                  {aiPending ? t("ai_thinking") : t("ai_search")}
                  <span aria-hidden>→</span>
                </button>
              </form>
            )}
            {aiError && mode === "ai" && (
              <p role="alert" className="mt-3 font-mono text-xs text-erreur">{aiError}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function ModeButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full px-4 py-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.2em] transition-colors ${
        active ? "bg-ink text-bg" : "text-ink-mid hover:text-gold-text"
      }`}
    >
      {children}
    </button>
  );
}

function Input({
  label,
  value,
  onChange,
  placeholder,
  large = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** Champ plus large (ville). */
  large?: boolean;
}) {
  return (
    <label className={`flex min-w-0 flex-1 flex-col gap-1 ${large ? "basis-[200px]" : "basis-[150px]"}`}>
      <span className="font-mono text-[9px] uppercase tracking-[0.25em] text-ink-soft">
        {label}
      </span>
      <input
        type="text"
        maxLength={VILLE_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-w-0 rounded-md border border-line-strong bg-bg px-3 py-2 text-sm text-ink placeholder:text-ink-soft focus:border-gold focus:outline-none"
      />
    </label>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex min-w-0 flex-1 basis-[150px] flex-col gap-1">
      <span className="font-mono text-[9px] uppercase tracking-[0.25em] text-ink-soft">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-w-0 rounded-md border border-line-strong bg-bg px-3 py-2 text-sm text-ink focus:border-gold focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
