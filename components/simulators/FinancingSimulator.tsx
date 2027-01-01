"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  computeMortgage,
  computeDebtRatio,
  getRateForDuration,
} from "@/lib/finance-sim";
import { effectiveRates, formatRateMonth, rateBasis } from "@/lib/rates";
import type { InterestRates } from "@/lib/types";
import { formatPercent, formatPrice } from "@/lib/format/numbers";
import { Valeur } from "@/components/ui/Valeur";
import { ENDETTEMENT_USUEL } from "@/lib/chiffres-simulateurs";
import {
  LEGAL_FEES,
  computeAcquisitionCosts,
  computeMaxAidsDeduction,
  type CountryCode,
} from "@/lib/legal-fees";

interface Props {
  initial: {
    price: number;
    country: CountryCode;
    down: number;
    duration: number;
  };
  /** Derniere ligne BCE (null : valeurs de secours datees). */
  rates?: InterestRates | null;
}

export function FinancingSimulator({ initial, rates: row = null }: Props) {
  const t = useTranslations("financing_simulator");
  const locale = useLocale();
  const { rates, month } = effectiveRates(row);
  const [price, setPrice] = useState(initial.price);
  const [country, setCountry] = useState<CountryCode>(initial.country);
  const [downPayment, setDownPayment] = useState(initial.down);
  const [duration, setDuration] = useState(initial.duration);
  const [income, setIncome] = useState(8000);
  const [persons, setPersons] = useState(1);

  const fees = LEGAL_FEES[country] ?? LEGAL_FEES.LU;
  // Luxembourg seul : taux BCE selon la duree (lib/finance-sim.ts).
  const rate = getRateForDuration(duration, "fixed", { rates });
  const basis = rateBasis(duration, "fixed");

  // Calcul direct (React Compiler memoise ; le taux vient de la base).
  const mortgage = computeMortgage({ price, downPayment, rateAnnual: rate, durationYears: duration });
  const acquisition = useMemo(() => computeAcquisitionCosts(price, country), [price, country]);
  const totalCash = downPayment + acquisition.total;
  const aidsTotal = computeMaxAidsDeduction(country, persons);
  const debtRatio = computeDebtRatio(mortgage.monthlyPayment, income);
  // Montants au format de la langue de la page (module commun, insecable).
  const eur = (n: number) => formatPrice(Math.round(n), locale);
  const lang = locale === "en" || locale === "de" ? locale : "fr";

  return (
    // 2 janv. 2027 : aucune bordure ni ligne ; les zones se separent par
    // l'espace et un fond leger. Seuls les champs a remplir gardent leur contour.
    <div className="grid grid-cols-1 gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Form */}
      <section className="min-w-0 lg:pt-8">
        <h2 className="font-display text-xl font-bold text-ink">{t("params_title")}</h2>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("field_country")}>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value as CountryCode)}
              className={inputCls}
            >
              {(Object.keys(LEGAL_FEES) as CountryCode[]).map((c) => (
                <option key={c} value={c}>
                  {LEGAL_FEES[c]?.name ?? c}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("field_price")}>
            <input
              type="number"
              min="0"
              step="10000"
              value={price}
              onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))}
              className={inputCls}
            />
          </Field>
          <Field label={t("field_down")}>
            <input
              type="number"
              min="0"
              step="10000"
              value={downPayment}
              onChange={(e) => setDownPayment(Math.max(0, Number(e.target.value) || 0))}
              className={inputCls}
            />
          </Field>
          <Field label={t("field_duration")}>
            <select
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className={inputCls}
            >
              {[10, 15, 20, 25, 30].map((d) => (
                <option key={d} value={d}>
                  {t("duration_option", { count: d })}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("field_income")}>
            <input
              type="number"
              min="0"
              step="500"
              value={income}
              onChange={(e) => setIncome(Math.max(0, Number(e.target.value) || 0))}
              className={inputCls}
            />
          </Field>
          <Field label={t("field_persons")}>
            <input
              type="number"
              min="1"
              max="4"
              value={persons}
              onChange={(e) => setPersons(Math.max(1, Number(e.target.value) || 1))}
              className={inputCls}
            />
          </Field>
        </div>
      </section>

      {/* Results */}
      <section className="min-w-0 rounded-2xl bg-ink/[0.05] p-6 sm:p-8">
        <h2 className="font-display text-xl font-bold text-ink">{t("results_title")}</h2>

        <dl className="mt-5 space-y-4">
          <Big label={t("monthly")} value={eur(mortgage.monthlyPayment)} />
          <Row label={t("rate_indicative", { country: fees.name })} value={formatPercent(rate, locale, { decimals: 2 })} />
          <p className="text-[11px] leading-snug text-ink-soft">
            {basis === "fixed_over_10" || basis === "fixed_5_10" ? `${t(`rate_basis_${basis}`)}. ` : ""}
            {t("source_label", { month: formatRateMonth(month, locale) })}
          </p>
          <Row label={t("borrowed")} value={eur(mortgage.borrowedAmount)} />
          <Row label={t("total_interest")} value={eur(mortgage.totalInterest)} />
          <Row
            label={t("debt_ratio")}
            value={formatPercent(debtRatio, locale, { decimals: 1 })}
            warn={debtRatio > ENDETTEMENT_USUEL * 100}
          />
          <Row label={t("registration")} value={eur(acquisition.registration)} groupe />
          <Row label={t("notary")} value={eur(acquisition.notary)} />
          <Row label={t("mortgage_fees")} value={eur(acquisition.mortgage)} />
          <Row label={t("total_cost")} value={eur(totalCash)} bold />
          {aidsTotal > 0 && (
            <Row
              label={t("aids_applicable", { count: persons })}
              value={`−${eur(aidsTotal)}`}
              accent
            />
          )}
        </dl>

        {fees.notes && (
          <p className="mt-6 text-xs leading-relaxed text-ink-mid">
            {fees.notes}
          </p>
        )}
      </section>

      {/* Aides */}
      <section className="min-w-0 lg:col-span-2">
        <h2 className="font-display text-xl font-bold text-ink">
          {t("aids_title", { country: fees.name })}
        </h2>
        <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {fees.aids.map((aid) => (
            <li
              key={aid.name}
              className="rounded-xl bg-ink/[0.05] p-5"
            >
              <p className="font-display text-base font-bold text-ink">{aid.name_i18n?.[lang] ?? aid.name}</p>
              {(aid.amount_per_person || aid.amount || aid.max_amount) && (
                <p className="mt-1 font-mono text-xs text-gold-deep">
                  {aid.amount_per_person
                    ? t("aid_per_person", { amount: eur(aid.amount_per_person) })
                    : aid.amount
                      ? eur(aid.amount)
                      : aid.max_amount
                        ? t("aid_up_to", { amount: eur(aid.max_amount) })
                        : ""}
                </p>
              )}
              {aid.conditions && (
                <p className="mt-2 text-xs leading-relaxed text-ink-mid">
                  {aid.conditions_i18n?.[lang] ?? aid.conditions}
                </p>
              )}
              {aid.legal_ref && (
                <p className="mt-1 text-[10px] text-ink-soft">{aid.legal_ref}</p>
              )}
              {aid.source_url && (
                <a
                  href={aid.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block font-mono text-[10px] uppercase tracking-[0.2em] text-gold-deep hover:underline"
                >
                  {t("official_source")} <span aria-hidden>↗</span>
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* Amortissement */}
      {mortgage.schedule.length > 0 && (
        <section className="min-w-0 lg:col-span-2">
          <h2 className="font-display text-xl font-bold text-ink">
            {t("schedule_title")}
          </h2>
          {/* Tableau public : fiches sous 760 px, defilement dans le cadre au-dessus (app/globals.css). */}
          <div className="tableau-cadre mt-5">
            <table data-fiches className="w-full text-sm">
              <thead className="whitespace-nowrap text-left font-mono text-[10px] uppercase tracking-[0.2em] text-ink-mid">
                <tr>
                  <th className="px-3 py-2">{t("col_month")}</th>
                  <th className="px-3 py-2 text-right">{t("col_principal")}</th>
                  <th className="px-3 py-2 text-right">{t("col_interest")}</th>
                  <th className="px-3 py-2 text-right">{t("col_remaining")}</th>
                </tr>
              </thead>
              <tbody>
                {mortgage.schedule.map((line) => (
                  <tr key={line.month} className="odd:bg-ink/[0.05]">
                    <td data-label={t("col_month")} className="px-3 py-2 font-mono">{line.month}</td>
                    <td data-label={t("col_principal")} className="px-3 py-2 text-right font-mono">{eur(line.principal)}</td>
                    <td data-label={t("col_interest")} className="px-3 py-2 text-right font-mono text-ink-soft">
                      {eur(line.interest)}
                    </td>
                    <td data-label={t("col_remaining")} className="px-3 py-2 text-right font-mono">{eur(line.remaining)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="lg:col-span-2 text-[11px] leading-relaxed text-ink-soft">
        {t("disclaimer")}
      </p>
    </div>
  );
}

const inputCls =
  "block w-full rounded-md border border-line-strong bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-gold focus:outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
        {label}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Row({
  label,
  value,
  bold,
  warn,
  accent,
  groupe,
}: {
  label: string;
  value: string;
  bold?: boolean;
  warn?: boolean;
  accent?: boolean;
  /** Premiere ligne d'un nouveau groupe : un espace au-dessus, jamais un trait. */
  groupe?: boolean;
}) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${groupe ? "pt-6" : ""}`}>
      <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
        {label}
      </dt>
      <dd
        className={`font-mono text-sm ${
          accent
            ? "text-gold-deep font-bold"
            : warn
              ? "text-erreur font-bold"
              : bold
                ? "text-ink font-bold"
                : "text-ink"
        }`}
      >
        <Valeur texte={value} />
      </dd>
    </div>
  );
}

function Big({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
        {label}
      </p>
      <p className="mt-1 font-display text-4xl font-black gold-text sm:text-5xl">
        {value}
      </p>
    </div>
  );
}
