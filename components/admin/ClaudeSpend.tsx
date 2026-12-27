// Depense Claude sur l'accueil de l'admin (etape 0, dec. 2026) : budget du
// mois restant, depense du jour et du mois, en grand ; detail par usage
// (Elena, traduction, import, recherche) ; bandeau d'alerte de surconsommation
// (jour > 3 fois la moyenne des 7 jours precedents). Composants serveur.
// Libelles : admin_claude_spend. Montants en dollars, puis en euros.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import type { ClaudeUsageSummary } from "@/lib/claude/usage";
import { formatCost, usdToEur } from "@/lib/claude/pricing";
import { formatUsd } from "@/lib/claude/budget";
import { OVERUSE_DAYS, OVERUSE_RATIO, USAGE_GROUPS } from "@/lib/claude/spend";
import { AdminTable } from "@/components/admin/AdminTable";
import { Alerte, Etat } from "@/components/admin/Etat";
import { Valeur } from "@/components/ui/Valeur";
import { TexteEntier } from "@/components/ui/NomPropre";

function both(usd: number, usdPerEur: number | null): string {
  const eur = usdToEur(usd, usdPerEur);
  return eur == null ? formatUsd(usd) : `${formatUsd(usd)} (${formatCost(eur, "EUR")})`;
}

export async function ClaudeOveruseBanner({ usage }: { usage: ClaudeUsageSummary }) {
  if (!usage.overuse?.alert) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude_spend" });
  return (
    <Alerte forte data-claude-overuse>
      <p className="break-words font-display text-xl font-bold md:text-2xl">
        <TexteEntier texte={t("overuse_title", { today: formatUsd(usage.overuse.todayUsd), ratio: OVERUSE_RATIO })} />
      </p>
      <p className="mt-2 break-words text-sm text-ink"><TexteEntier texte={t("overuse_text", { average: formatUsd(usage.overuse.averageUsd), days: OVERUSE_DAYS })} /></p>
    </Alerte>
  );
}

export async function ClaudeSpendPanel({ usage }: { usage: ClaudeUsageSummary }) {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude_spend" });
  if (!usage.ready || !usage.byUsage) return <p className="rounded-xl border border-dashed border-ink/20 p-4 text-sm text-ink-mid"><TexteEntier texte={t("not_ready")} /></p>;
  const remaining = usage.budget.usd - usage.byUsage.monthUsd;
  const big: { label: string; value: string; hint: string; alert: boolean }[] = [
    { label: t("remaining"), value: formatUsd(Math.max(remaining, 0)), hint: t("remaining_hint", { budget: formatUsd(usage.budget.usd) }), alert: remaining <= usage.budget.usd * 0.2 },
    { label: t("today"), value: formatUsd(usage.byUsage.todayUsd), hint: both(usage.byUsage.todayUsd, usage.usdPerEur), alert: usage.overuse?.alert === true },
    { label: t("month"), value: formatUsd(usage.byUsage.monthUsd), hint: both(usage.byUsage.monthUsd, usage.usdPerEur), alert: false },
  ];
  return (
    <div className="space-y-4" data-claude-spend>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {big.map((b) => (
          <div key={b.label} className={`min-w-0 rounded-2xl border-2 bg-bg-soft p-4 md:p-5 ${b.alert ? "border-(--km-cuivre)" : "border-ink/15"}`} data-depense-alerte={b.alert || undefined}>
            <p className="break-words text-sm font-semibold text-ink">{b.alert ? <Etat ok={false}>{b.label}</Etat> : b.label}</p>
            <p className="mt-1 break-words font-display text-4xl font-bold text-ink md:text-5xl">{b.value}</p>
            <p className="mt-1 break-words text-xs text-ink-mid">{b.hint}</p>
          </div>
        ))}
      </div>
      <AdminTable cadre="rounded-2xl border border-ink/15 bg-bg-soft" className="text-left text-sm" data-claude-spend-table>
          <thead>
            <tr className="text-ink-mid">
              <th className="px-3 py-2 font-semibold">{t("col_usage")}</th>
              <th className="k-num px-3 py-2 font-semibold">{t("col_today")}</th>
              <th className="k-num px-3 py-2 font-semibold">{t("col_month")}</th>
            </tr>
          </thead>
          <tbody>
            {USAGE_GROUPS.map((g) => (
              <tr key={g} className="border-t border-ink/10">
                <td className="px-3 py-2 text-base text-ink">{t(`usage_${g}`)}</td>
                <td className="k-num px-3 py-2 font-display text-lg font-bold text-ink"><Valeur texte={formatUsd(usage.byUsage!.today[g])} /></td>
                <td className="k-num px-3 py-2 font-display text-lg font-bold text-ink"><Valeur texte={formatUsd(usage.byUsage!.month[g])} /></td>
              </tr>
            ))}
          </tbody>
        </AdminTable>
      <p className="text-xs text-ink-mid">{t("note")}</p>
    </div>
  );
}
