// Tableau "Taux moyens au Luxembourg" (nov. 2026) : les 8 valeurs officielles
// BCE affichees sans modification (memes chiffres, deux decimales comme la
// publication), avec le mois publie et la source. Composant serveur.
import { getTranslations } from "next-intl/server";
import type { InterestRates } from "@/lib/types";
import { NBSP } from "@/lib/format/numbers";
import { Valeur } from "@/components/ui/Valeur";
import { OFFICIAL_RATE_KEYS, effectiveRates, formatOfficialRate, formatRateMonth } from "@/lib/rates";

export async function RatesTable({ row, locale, className = "" }: { row: InterestRates | null; locale: string; className?: string }) {
  const t = await getTranslations({ locale, namespace: "simulators_page" });
  const { rates, month } = effectiveRates(row);
  return (
    <section aria-labelledby="taux-moyens" className={className}>
      <h2 id="taux-moyens" className="font-display text-2xl font-bold text-ink">
        {t("rates_title")}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">{t("rates_source", { month: formatRateMonth(month, locale) })}</p>
      {/* 30 dec. 2026 : aucune bordure. Libelle a gauche, taux a droite, meme
          alignement sur telephone et sur ordinateur ; un libelle long passe a la
          ligne, le taux reste entier. Largeur limitee : l'oeil relie les deux. */}
      <div className="mt-6 max-w-2xl">
        <div className="flex justify-between gap-6 pb-2 font-mono text-[11px] uppercase tracking-[0.15em] text-ink-mid" aria-hidden="true">
          <span className="min-w-0">{t("rates_col_type")}</span>
          <span className="shrink-0 text-right">{t("rates_col_rate")}</span>
        </div>
        <dl data-taux-moyens>
          {OFFICIAL_RATE_KEYS.map((k) => {
            const v = rates[k];
            if (typeof v !== "number") return null;
            return (
              <div key={k} className="flex items-baseline justify-between gap-6 py-3" data-rate-key={k}>
                <dt className="min-w-0 text-base leading-snug text-ink">{t(`rates_row_${k}`)}</dt>
                <dd className="shrink-0 text-right font-display text-lg font-bold text-ink">
                  <Valeur texte={`${formatOfficialRate(v, locale)}${NBSP}%`} />
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
      <p className="mt-4 max-w-2xl text-xs leading-relaxed text-ink-soft">{t("rates_note")}</p>
    </section>
  );
}
