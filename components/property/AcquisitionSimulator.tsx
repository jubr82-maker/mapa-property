"use client";

import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { computeAcquisitionCost } from "@/lib/acquisition/country-rules";
import type {
  AcquisitionInput,
  AcquisitionLineItem,
  AcquisitionResult,
} from "@/lib/acquisition/types";
import { computeMortgage, computeDebtRatio, getRateForDuration } from "@/lib/finance-sim";
import { effectiveRates, formatRateMonth, rateBasis } from "@/lib/rates";
import type { InterestRates } from "@/lib/types";
import { formatDecimal, formatPercent, formatPrice, formatRateFraction } from "@/lib/format/numbers";
import { Valeur } from "@/components/ui/Valeur";
import { ContactReveal } from "@/components/contact-reveal";
import { TexteEntier } from "@/components/ui/NomPropre";
import { IconeAlerte } from "@/components/ui/IconeAlerte";
import { ENDETTEMENT_USUEL } from "@/lib/chiffres-simulateurs";

interface Props {
  price: number;
  /** Accepte n'importe quel string Apimo (ex. "Luxembourg", "LU", "Dubaï"). */
  country: string;
  /** Ville Apimo, utilisée pour déduire région / Land / département. */
  city?: string;
  variant?: "default" | "compact";
  /** Derniere ligne BCE (null : valeurs de secours datees). */
  rates?: InterestRates | null;
}

const DURATIONS = [10, 15, 20, 25, 30] as const;
const COPPER = "#e0af6e";

function mapCountry(raw: string): string {
  const c = (raw ?? "").toUpperCase().trim();
  const aliases: Record<string, string> = {
    LUXEMBOURG: "LU",
    LUXEMBURG: "LU",
    "GRAND-DUCHÉ DE LUXEMBOURG": "LU",
    "GRAND DUCHE DE LUXEMBOURG": "LU",
    LU: "LU",
    FRANCE: "FR",
    FR: "FR",
    BELGIQUE: "BE",
    BELGIUM: "BE",
    BELGIË: "BE",
    BELGIE: "BE",
    BE: "BE",
    ALLEMAGNE: "DE",
    GERMANY: "DE",
    DEUTSCHLAND: "DE",
    DE: "DE",
    MONACO: "MC",
    MC: "MC",
    SUISSE: "CH",
    SWITZERLAND: "CH",
    SCHWEIZ: "CH",
    CH: "CH",
    ITALIE: "IT",
    ITALY: "IT",
    ITALIA: "IT",
    IT: "IT",
    ESPAGNE: "ES",
    SPAIN: "ES",
    ESPAÑA: "ES",
    ES: "ES",
    PORTUGAL: "PT",
    PT: "PT",
  };
  return aliases[c] ?? c;
}

// Oct. 2026 : Luxembourg seul. Les regles des autres pays
// (lib/acquisition/countries) ne citent que des portails generaux, pas une
// source par chiffre, et le taux de credit (statistiques BCE) ne vaut que pour le
// Luxembourg : un bien a l'etranger affiche le message "pays non couvert".
const SUPPORTED_CODES = ["LU"];

/** Disclaimer minimaliste affiché sous le résultat. */
function MinimalDisclaimer() {
  const t = useTranslations("acquisition_simulator");
  return (
    <p className="mt-4 text-xs italic leading-relaxed text-ink-soft">
      {t("disclaimer")}{" "}
      <Link
        // Link next-intl : il prefixe lui-meme la langue (jamais `/${locale}`).
        href="/mentions-acquisition"
        className="underline-offset-2 hover:underline"
      >
        {t("legal_notice")}
      </Link>
    </p>
  );
}

/** Boutons de contact : aucun numéro ni nom en SSR (anti-scraping ContactReveal). */
function ContactButtonsRow() {
  const t = useTranslations("acquisition_simulator");
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <ContactReveal variant="compact" align="center" />
      <Link
        href="/contact"
        className="inline-flex items-center gap-2 rounded-full border border-line bg-bg px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-mid transition-colors hover:border-gold/40 hover:text-ink"
      >
        {t("contact")}
      </Link>
    </div>
  );
}

export function AcquisitionSimulator({
  price,
  country,
  city,
  variant = "default",
  rates: ratesRow = null,
}: Props) {
  const locale = useLocale();
  const t = useTranslations("acquisition_simulator");
  const isCompact = variant === "compact";
  const code = mapCountry(country);
  const isSupported = SUPPORTED_CODES.includes(code);

  // Migration silencieuse — purge l'ancien flag localStorage du modal supprimé.
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem("mp_disclaimer_acquisition_accepted_v1");
      } catch {
        /* noop */
      }
    }
  }, []);

  // Cas pays non normalisable : message clair, pas de calcul.
  if (!isSupported) {
    return (
      <section
        className={`rounded-2xl border border-line bg-bg-soft p-5 ${
          isCompact ? "" : "sm:p-7"
        }`}
      >
        <header className="mb-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-ink-soft">
            {t("eyebrow")}
          </p>
          <h3 className="mt-1 font-display text-lg font-bold text-ink">
            {t("country_not_covered_title")}
          </h3>
        </header>
        <p className="text-sm leading-relaxed text-ink-mid">
          <TexteEntier texte={t("country_not_covered_body")} />
        </p>
        <ContactButtonsRow />
        <MinimalDisclaimer />
      </section>
    );
  }

  return (
    <SimulatorActive
      price={price}
      country={code}
      city={city ?? ""}
      isCompact={isCompact}
      locale={locale}
      ratesRow={ratesRow}
    />
  );
}

function SimulatorActive({
  price,
  country,
  city,
  isCompact,
  locale,
  ratesRow,
}: {
  price: number;
  country: string;
  city: string;
  isCompact: boolean;
  locale: string;
  ratesRow: InterestRates | null;
}) {
  const t = useTranslations("acquisition_simulator");
  const [downPct, setDownPct] = useState(20);
  const [duration, setDuration] = useState<number>(25);
  const [isFirstTimeBuyer, setIsFirstTimeBuyer] = useState(false);
  const [isFamily, setIsFamily] = useState(false);
  const [propertyType, setPropertyType] = useState<"new" | "old">("old");
  const [usage, setUsage] = useState<AcquisitionInput["usage"]>("primary");
  const [isResident, setIsResident] = useState<boolean>(true);

  // Libellé pays localisé (fallback : code brut si clé absente).
  const countryLabel = t.has(`country.${country}`)
    ? t(`country.${country}`)
    : country;

  const input: AcquisitionInput = {
    countryCode: country,
    city,
    price,
    propertyType,
    usage,
    buyerProfile: {
      isResident,
      isFirstTimeBuyer,
      isFamily,
    },
    downPaymentPercent: downPct,
  };

  const result: AcquisitionResult = useMemo(
    () => computeAcquisitionCost(input),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      price,
      country,
      city,
      propertyType,
      usage,
      isResident,
      isFirstTimeBuyer,
      isFamily,
      downPct,
    ],
  );

  const downPayment = Math.round((price * downPct) / 100);
  // Nov. 2026 : taux BCE selon la duree (avant : 3,82 % code en dur).
  const { rates: ecbRates, month: rateMonth } = effectiveRates(ratesRow);
  const rate = getRateForDuration(duration, "fixed", { rates: ecbRates });
  const basis = rateBasis(duration, "fixed");

  // Calcul direct (React Compiler memoise ; le taux vient de la base).
  const mortgage = computeMortgage({
    price,
    downPayment,
    rateAnnual: rate,
    durationYears: duration,
  });

  const incomeRequired = mortgage.monthlyPayment / ENDETTEMENT_USUEL;
  const debtRatio = computeDebtRatio(mortgage.monthlyPayment, incomeRequired);

  // Cas notCovered (pays supporté côté UI mais non calculé — eg. Lex Koller CH)
  if (result.notCovered) {
    return (
      <section
        className={`rounded-2xl border border-line bg-bg-soft p-5 ${
          isCompact ? "" : "sm:p-7"
        }`}
      >
        <header className="mb-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-text">
            {t("eyebrow")} · {countryLabel}
          </p>
          <h3 className="mt-1 font-display text-lg font-bold text-ink">
            {t("on_demand_title")}
          </h3>
        </header>
        <p className="text-sm leading-relaxed text-ink-mid">
          <TexteEntier texte={t("country_not_covered_body")} />
        </p>
        <ContactButtonsRow />
        <MinimalDisclaimer />
      </section>
    );
  }

  // Le calcul rend un code et des nombres ; le texte vient des messages de la
  // langue de la page (texte francais du calcul seulement sans code connu).
  const texteDe = (li: AcquisitionLineItem) => {
    const cle = `postes.${li.code}`;
    if (!li.code || !t.has(`${cle}.label`)) return { label: li.label, notes: li.notes };
    const valeurs = Object.fromEntries(
      Object.entries(li.values ?? {}).map(([k, v]) => [k, typeof v === "number" ? formatPrice(v, locale) : v]),
    );
    return {
      label: t(`${cle}.label`),
      notes: t.has(`${cle}.note`) ? t(`${cle}.note`, { ...valeurs, pays: countryLabel }) : undefined,
    };
  };
  const alertes = result.warningCodes?.map((c) => t(`alertes.${c}`)) ?? result.warnings;
  const ligneNote = result.lineItems.find((li) => li.code === "note_importante");
  const noteImportante = ligneNote && texteDe(ligneNote);
  const lineItemsToDisplay = result.lineItems
    .filter((li) => li !== ligneNote)
    .map((li) => ({ ...li, ...texteDe(li) }));

  return (
    <section
      className={`rounded-2xl border border-line bg-bg-soft p-5 ${
        isCompact ? "" : "sm:p-7"
      }`}
      style={{ borderColor: `${COPPER}33` }}
    >
      <header className="mb-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-text">
          {t("eyebrow")} · {countryLabel}
          {result.region && result.region !== result.countryName ? ` · ${result.region}` : ""}
        </p>
        <h3 className="mt-1 font-display text-lg font-bold text-ink">
          {t("title")}
        </h3>
      </header>

      <div className="space-y-4">
        <label className="block">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
              {t("down_payment")}
            </span>
            <span className="font-mono text-xs font-semibold text-ink">
              <Valeur texte={formatPercent(downPct, locale)} /> · <Valeur texte={formatPrice(downPayment, locale)} />
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={50}
            step={5}
            value={downPct}
            onChange={(e) => setDownPct(Number(e.target.value))}
            className="mt-2 block w-full"
            style={{ accentColor: COPPER }}
          />
        </label>

        <label className="block">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
            {t("duration")}
          </span>
          <select
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="mt-1 block w-full rounded-md border border-line bg-bg px-3 py-2 font-mono text-sm text-ink"
          >
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {t("years", { count: d })}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="grid grid-cols-2 gap-2">
          <CheckboxField
            checked={isFirstTimeBuyer}
            onChange={setIsFirstTimeBuyer}
            label={t("first_time_buyer")}
          />
          <CheckboxField
            checked={isFamily}
            onChange={setIsFamily}
            label={t("couple_family")}
          />
          <CheckboxField
            checked={propertyType === "new"}
            onChange={(v) => setPropertyType(v ? "new" : "old")}
            label={t("new_build")}
          />
          <CheckboxField
            checked={isResident}
            onChange={setIsResident}
            label={t("tax_resident")}
          />
        </fieldset>

        <fieldset className="space-y-2 text-sm">
          <legend className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
            {t("usage_legend")}
          </legend>
          <div className="flex flex-wrap gap-4">
            <RadioField
              name="acq-usage"
              value="primary"
              current={usage}
              onChange={setUsage}
              label={t("usage_primary")}
            />
            <RadioField
              name="acq-usage"
              value="secondary"
              current={usage}
              onChange={setUsage}
              label={t("usage_secondary")}
            />
            <RadioField
              name="acq-usage"
              value="investment"
              current={usage}
              onChange={setUsage}
              label={t("usage_investment")}
            />
          </div>
        </fieldset>
      </div>

      <div className="mt-6 rounded-xl border border-line bg-bg p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
          {t("fees_detail")}
        </p>
        <ul className="mt-3 space-y-2.5">
          {lineItemsToDisplay.map((li, i) => (
            <li key={i} className="text-sm text-ink-mid">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium text-ink">{li.label}</span>
                <span className="flex items-baseline gap-2">
                  {typeof li.rate === "number" && (
                    <span className="font-mono text-[10px] text-ink-soft">
                      {formatRateFraction(li.rate, locale)}
                    </span>
                  )}
                  {li.amount !== 0 && (
                    <span
                      className={`font-mono text-xs font-semibold ${
                        li.amount < 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-ink"
                      }`}
                    >
                      {li.amount < 0 ? "−\u00a0" : ""}
                      {formatPrice(Math.abs(li.amount), locale)}
                    </span>
                  )}
                </span>
              </div>
              {li.notes && (
                <p className="mt-0.5 text-[11px] italic leading-snug text-ink-soft">
                  {li.notes}
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>

      {noteImportante?.notes && (
        <aside
          className="mt-4 rounded-xl border bg-bg-soft p-4"
          style={{ borderColor: `${COPPER}55` }}
        >
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-gold-text">
            {noteImportante.label}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-mid">
            {noteImportante.notes}
          </p>
        </aside>
      )}

      <div
        className="mt-5 rounded-xl border bg-bg p-5"
        style={{ borderColor: `${COPPER}55` }}
      >
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
            {t("total_fees")}
          </p>
          <p className="font-mono text-[10px] text-ink-soft">
            <Valeur
              texte={t("percent_of_price", {
                value: formatDecimal(result.totalCostPercent, locale, { decimals: 2 }),
              })}
            />
          </p>
        </div>
        <p className="mt-2 font-display text-3xl font-black tracking-tight text-gold-text">
          {formatPrice(result.totalCost, locale)}
        </p>
      </div>

      <dl className="mt-5 grid grid-cols-1 gap-3 text-sm">
        <Row label={t("property_price")} value={formatPrice(price, locale)} />
        <Row
          label={t("borrowed_capital")}
          value={formatPrice(mortgage.borrowedAmount, locale)}
        />
        <Row
          label={t("monthly_payment")}
          value={formatPrice(mortgage.monthlyPayment, locale)}
          hint={t("rate_hint", { rate: formatDecimal(rate, locale, { decimals: 2 }), duration })}
        />
        <Row
          label={t("total_acquisition_cost")}
          value={formatPrice(price + result.totalCost, locale)}
        />
        <Row
          label={t("income_required")}
          value={formatPrice(incomeRequired, locale)}
          hint={t("debt_ratio_hint", { ratio: formatDecimal(debtRatio, locale, { decimals: 0 }) })}
        />
      </dl>
      <p className="mt-3 text-[11px] leading-snug text-ink-soft">
        {basis === "fixed_over_10" || basis === "fixed_5_10" ? `${t(`rate_basis_${basis}`)}. ` : ""}
        {t("source_label", { month: formatRateMonth(rateMonth, locale) })}
      </p>

      {alertes.length > 0 && (
        <ul className="mt-5 space-y-2 rounded-md border border-yellow-400 bg-yellow-50 p-3 dark:bg-yellow-900/10">
          {alertes.map((w, i) => (
            <li
              key={i}
              className="flex gap-2 text-[11px] leading-relaxed text-ink-mid"
            >
              <IconeAlerte className="mt-0.5 size-3.5" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
      )}

      <MinimalDisclaimer />
    </section>
  );
}

// ─── Sous-composants ──────────────────────────────────────────────────────

function Row({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
        {label}
      </dt>
      <dd className="text-right">
        <span className="font-display text-base font-bold text-ink">{value}</span>
        {hint && (
          <span className="block text-[10px] text-ink-soft">{hint}</span>
        )}
      </dd>
    </div>
  );
}

function CheckboxField({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-md border border-line bg-bg px-2.5 py-2 text-xs text-ink-mid hover:border-gold/40">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5"
        style={{ accentColor: COPPER }}
      />
      <span>{label}</span>
    </label>
  );
}

function RadioField<T extends string>({
  name,
  value,
  current,
  onChange,
  label,
}: {
  name: string;
  value: T;
  current: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-mid">
      <input
        type="radio"
        name={name}
        value={value}
        checked={current === value}
        onChange={() => onChange(value)}
        className="h-3.5 w-3.5"
        style={{ accentColor: COPPER }}
      />
      <span>{label}</span>
    </label>
  );
}
