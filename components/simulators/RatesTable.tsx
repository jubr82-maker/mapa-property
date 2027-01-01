// Tableau "Taux moyens au Luxembourg" (nov. 2026) : les 8 valeurs officielles
// BCE affichees sans modification (memes chiffres, deux decimales comme la
// publication), avec le mois publie et la source. Composant serveur.
// 2 janv. 2027 : vrai tableau, sans bordure ni ligne. Les rangees sont separees
// par l'espace et par un fond tres leger une rangee sur deux. Sous 760 px, une
// rangee devient un bloc de deux lignes : le type de pret, puis le taux
// (data-fiches="deux-lignes", app/globals.css). Les roles sont ecrits : sans eux,
// un tableau affiche en blocs n'est plus annonce comme un tableau par certains
// lecteurs d'ecran.
import { getTranslations } from "next-intl/server";
import type { InterestRates } from "@/lib/types";
import { NBSP } from "@/lib/format/numbers";
import { Valeur } from "@/components/ui/Valeur";
import { OFFICIAL_RATE_KEYS, effectiveRates, formatOfficialRate, formatRateMonth } from "@/lib/rates";

export async function RatesTable({ row, locale, className = "" }: { row: InterestRates | null; locale: string; className?: string }) {
  const t = await getTranslations({ locale, namespace: "simulators_page" });
  const { rates, month } = effectiveRates(row);
  const lignes = OFFICIAL_RATE_KEYS.flatMap((k) => {
    const v = rates[k];
    return typeof v === "number" ? [{ cle: k, taux: v }] : [];
  });
  return (
    // Ordinateur : titre et note a gauche, tableau a droite, toute la largeur de
    // la page. Telephone : titre, tableau, note.
    <section aria-labelledby="taux-moyens" className={`grid grid-cols-1 gap-x-16 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:grid-rows-[auto_minmax(0,1fr)] ${className}`}>
      <div>
        <h2 id="taux-moyens" className="font-display text-2xl font-bold text-ink">
          {t("rates_title")}
        </h2>
        <p id="taux-moyens-source" className="mt-1 text-sm text-ink-soft">{t("rates_source", { month: formatRateMonth(month, locale) })}</p>
      </div>
      <div className="tableau-cadre lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <table data-fiches="deux-lignes" data-taux-moyens role="table" aria-labelledby="taux-moyens" aria-describedby="taux-moyens-source" className="w-full border-separate border-spacing-0 text-left">
          <thead role="rowgroup" className="font-mono text-[11px] uppercase tracking-[0.15em] text-ink-mid">
            <tr role="row">
              <th role="columnheader" scope="col" className="px-5 pb-3 font-normal">{t("rates_col_type")}</th>
              <th role="columnheader" scope="col" className="px-5 pb-3 text-right font-normal">{t("rates_col_rate")}</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {lignes.map(({ cle, taux }, i) => {
              // Fond pose sur les cellules : le coin arrondi ne coupe pas le fond d'une rangee.
              const fond = i % 2 === 0 ? "bg-ink/[0.05]" : "";
              return (
                <tr key={cle} role="row" data-rate-key={cle}>
                  <th role="rowheader" scope="row" data-label={t("rates_col_type")} className={`rounded-l-xl px-5 py-4 text-base font-normal leading-snug text-ink ${fond}`}>
                    {t(`rates_row_${cle}`)}
                  </th>
                  <td role="cell" data-label={t("rates_col_rate")} className={`rounded-r-xl px-5 py-4 text-right font-display text-lg font-bold text-ink ${fond}`}>
                    <Valeur texte={`${formatOfficialRate(taux, locale)}${NBSP}%`} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs leading-relaxed text-ink-soft lg:col-start-1 lg:row-start-2">{t("rates_note")}</p>
    </section>
  );
}
