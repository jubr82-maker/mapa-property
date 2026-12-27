// Bandeaux des echeances Claude (nov. 2026) : cle API et credits. Composant
// serveur, partage par le tableau de bord et Sante du site. Une ligne par
// echeance : discrete (J-60), alerte (J-15 a J0), alerte forte (passee).
// Libelles : admin_claude_reminders.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE, formatDateOnly } from "@/lib/datetime";
import type { ClaudeAlert } from "@/lib/claude/deadlines";
import { formatCost, usdToEur } from "@/lib/claude/pricing";
import { Alerte } from "@/components/admin/Etat";

export async function ClaudeAlerts({ alerts, usdPerEur, className = "" }: { alerts: ClaudeAlert[]; usdPerEur: number | null; className?: string }) {
  if (alerts.length === 0) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_claude_reminders" });
  const money = (usd: number) => {
    const eur = usdToEur(usd, usdPerEur);
    return eur == null ? formatCost(usd, "USD") : formatCost(eur, "EUR");
  };
  const lines = alerts.map((a) => {
    if (a.kind === "credit_low") return { a, text: t("credit_low", { amount: money(a.remainingUsd) }), todo: t("credit_todo") };
    const date = formatDateOnly(a.date);
    const purchased = a.kind === "credit" ? formatDateOnly(a.purchasedOn) : "";
    const state = a.level === "expired" ? "expired" : a.days === 0 ? "today" : "notice";
    return { a, text: t(`${a.kind}_${state}`, { date, days: a.days, purchased }), todo: t(`${a.kind}_todo`) };
  });
  return (
    <ul className={`space-y-2 ${className}`} data-claude-alerts>
      {lines.map(({ a, text, todo }) => (
        <li key={a.kind} data-claude-alert={`${a.kind}:${a.level}`}>
          {a.level === "notice" ? (
            <div className="border-l-4 border-ink/25 py-1.5 pl-3">
              <p className="text-sm text-ink-mid">{text}</p>
              <p className="text-xs text-ink-soft">{todo}</p>
            </div>
          ) : (
            <Alerte forte={a.level === "expired"}>
              <p className="text-sm font-semibold">{text}</p>
              <p className="text-xs">{todo}</p>
            </Alerte>
          )}
        </li>
      ))}
    </ul>
  );
}
