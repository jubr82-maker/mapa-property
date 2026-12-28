"use client";

import { useEffect, useState, useTransition, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { sortedCountries } from "@/lib/geo/countries";
import { mettreVille } from "@/lib/ui/ville-adresse";
import { TypeFilterMultiSelect } from "@/components/property/TypeFilterMultiSelect";
import { track } from "@/lib/tracking/track";

// "offmarket" retiré (piège UX) : properties.transaction n'accepte que
// sale/rent (CHECK constraint), l'off-market vit dans une table séparée
// properties_offmarket sans colonne transaction — ce filtre donnait
// toujours 0 résultat.
const transactions = ["sale", "rent"] as const;

// Sprint C13-ter — URL param 'types' (comma-separated). Helpers de
// parse / stringify pour la rétro-compat avec l'ancien 'type' single.
function parseTypesParam(
  paramTypes: string | null,
  paramTypeLegacy: string | null,
): string[] {
  const src = paramTypes ?? paramTypeLegacy ?? "";
  return src
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function FilterBar() {
  const t = useTranslations("property_list");
  const tSearch = useTranslations("search");
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const [, startTransition] = useTransition();

  // Sprint UI-MAI : pays OPTIONNEL. Etat initial = ce qui est dans l'URL,
  // ou vide (= "Tous les pays"). L'utilisateur peut effacer le pays pour
  // voir tous les biens (option vide ajoutee en tete du select).
  const [country, setCountry] = useState(params.get("country") ?? "");
  const [city, setCity] = useState(params.get("city") ?? "");
  // Sprint C13-ter : multi-select (array). Lit ?types= (nouveau) ou
  // ?type= (legacy single, rétro-compat). Aucune case cochée par défaut.
  const [types, setTypes] = useState<string[]>(
    parseTypesParam(params.get("types"), params.get("type")),
  );
  const [transaction, setTransaction] = useState(params.get("transaction") ?? "");
  const [budget, setBudget] = useState(params.get("budget_max") ?? "");
  const [bedrooms, setBedrooms] = useState(params.get("min_bedrooms") ?? "");

  const countries = useMemo(() => sortedCountries(locale), [locale]);

  // Sync state when URL changes externally (e.g. user clicks suggested filter elsewhere)
  /* eslint-disable react-hooks/set-state-in-effect -- intentional: external URL → form state sync */
  useEffect(() => {
    setCountry(params.get("country") ?? "");
    setCity(params.get("city") ?? "");
    setTypes(parseTypesParam(params.get("types"), params.get("type")));
    setTransaction(params.get("transaction") ?? "");
    setBudget(params.get("budget_max") ?? "");
    setBedrooms(params.get("min_bedrooms") ?? "");
  }, [params]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const apply = () => {
    // Filtres de la recherche non geres ici (pres de, zone, equipements,
    // surface, budget minimum, pays) : conserves (nov. 2026).
    const sp = new URLSearchParams();
    for (const k of ["near", "zone", "equip", "min_surface", "budget_min", "pays"]) {
      const v = params.get(k);
      if (v) sp.set(k, v);
    }
    // Sprint UI-MAI : country optionnel (vide -> pas de filtre pays).
    if (country) sp.set("country", country);
    const ville = mettreVille(sp, city);
    // Sprint C13-ter : url types= seulement si au moins 1 case cochée.
    if (types.length > 0) sp.set("types", types.join(","));
    if (transaction) sp.set("transaction", transaction);
    if (budget) sp.set("budget_max", budget);
    if (bedrooms) sp.set("min_bedrooms", bedrooms);
    // Un seul event par recherche appliquée (submit du formulaire) —
    // jamais à la frappe, jamais sur reset(). Gate consentement "stats"
    // déjà géré dans track() lui-même.
    track("search_query", {
      country: country || undefined,
      city: ville,
      types: types.length > 0 ? types : undefined,
      transaction: transaction || undefined,
      budget_max: budget ? Number(budget) : undefined,
      min_bedrooms: bedrooms ? Number(bedrooms) : undefined,
    });
    startTransition(() => {
      router.replace(`/biens?${sp.toString()}`);
    });
  };

  const reset = () => {
    // Sprint UI-MAI : reset = vide partout, redirige vers /biens sans filtre
    // (= tous les pays + tous les biens). L'utilisateur recommence a zero.
    setCountry("");
    setCity("");
    setTypes([]);
    setTransaction("");
    setBudget("");
    setBedrooms("");
    startTransition(() => router.replace("/biens"));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="rounded-xl border border-line bg-bg p-5"
    >
      {/* Finitions (dec. 2026) : les filtres passent a la ligne. Les 8
          colonnes fixes faisaient 1302 px de page a 1024 et 1280 px. */}
      <div className="flex flex-wrap items-end gap-3">
        <Field label={tSearch("country")}>
          {/* Sprint UI-MAI : pays OPTIONNEL. Premiere option vide =
              "Tous les pays" (pas de filtre). Liste ISO 3166-1 complete
              (195 pays) via Intl.DisplayNames pour les labels localises. */}
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="w-full rounded-md border border-line bg-bg px-3 py-2 text-sm focus:border-gold focus:outline-none"
          >
            <option value="">{tSearch("all_countries")}</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tSearch("city")} large>
          <input
            type="text"
            maxLength={120}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder={tSearch("city_ph")}
            className="w-full rounded-md border border-line bg-bg px-3 py-2 text-sm focus:border-gold focus:outline-none"
          />
        </Field>
        <Field label={t("transaction")}>
          <select
            value={transaction}
            onChange={(e) => setTransaction(e.target.value)}
            className="w-full rounded-md border border-line bg-bg px-3 py-2 text-sm focus:border-gold focus:outline-none"
          >
            <option value="">{tSearch("any")}</option>
            {transactions.map((tr) => (
              <option key={tr} value={tr}>
                {t(`tx_${tr}`)}
              </option>
            ))}
          </select>
        </Field>
        {/* Sprint C13-ter + ELENA-NAV C1 : multi-select 2 niveaux Radix.
            Label externe via le pattern Field standard pour alignement
            vertical strict avec les autres inputs (px-3 py-2 text-sm). */}
        <Field label={tSearch("type")}>
          <TypeFilterMultiSelect value={types} onChange={setTypes} />
        </Field>
        <Field label={tSearch("budget_max")}>
          <input
            type="number"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder="€"
            min="0"
            className="w-full rounded-md border border-line bg-bg px-3 py-2 text-sm focus:border-gold focus:outline-none"
          />
        </Field>
        <Field label={tSearch("min_bedrooms")}>
          <select
            value={bedrooms}
            onChange={(e) => setBedrooms(e.target.value)}
            className="w-full rounded-md border border-line bg-bg px-3 py-2 text-sm focus:border-gold focus:outline-none"
          >
            <option value="">{tSearch("any")}</option>
            {["1", "2", "3", "4", "5"].map((n) => (
              <option key={n} value={n}>
                {n}+
              </option>
            ))}
          </select>
        </Field>
        <button
          type="submit"
          className="shrink-0 whitespace-nowrap rounded-full bg-ink px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-bg transition-opacity hover:opacity-85"
        >
          {tSearch("search")}
        </button>
        <button
          type="button"
          onClick={reset}
          className="shrink-0 whitespace-nowrap rounded-full border border-line px-5 py-2.5 font-mono text-xs font-medium uppercase tracking-[0.18em] text-ink-mid transition-colors hover:border-gold hover:text-gold-text"
        >
          {t("reset")}
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  large = false,
  children,
}: {
  label: string;
  /** Champ plus large (ville). */
  large?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex min-w-0 flex-1 flex-col gap-1 ${large ? "basis-[200px]" : "basis-[150px]"}`}>
      <span className="font-mono text-xs uppercase tracking-[0.15em] text-ink-soft">
        {label}
      </span>
      {children}
    </label>
  );
}
