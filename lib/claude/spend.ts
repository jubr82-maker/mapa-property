// Depense Claude par usage et alerte de surconsommation (etape 0, dec.
// 2026). Module pur (serveur, ecran, tests). Jours civils a Luxembourg.
//   - usages : Elena, traduction (bouton de la fiche et off-market), import
//     d'une annonce, recherche intelligente ;
//   - alerte : la depense du jour depasse 3 fois la moyenne des 7 jours
//     precedents (jours sans depense comptes a zero), et au moins
//     OVERUSE_MIN_USD, pour ne pas alerter sur quelques centimes.

export const USAGE_GROUPS = ["elena", "traduction", "import", "recherche"] as const;
export type UsageGroup = (typeof USAGE_GROUPS)[number] | "autre";

export const OVERUSE_RATIO = 3;
export const OVERUSE_DAYS = 7;
/** Seuil minimal du jour (dollars) : sous ce montant, jamais d'alerte. */
export const OVERUSE_MIN_USD = 0.5;

const TZ = "Europe/Luxembourg";
export const luxDayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** "traduction_en" -> "traduction" ; inconnu -> "autre". */
export function usageGroup(usage: string | null | undefined): UsageGroup {
  const u = String(usage ?? "");
  for (const g of USAGE_GROUPS) if (u === g || u.startsWith(`${g}_`)) return g;
  return "autre";
}

export type SpendRow = { created_at: string; cost_usd: number | string | null; usage?: string | null };
export type SpendByUsage = Record<UsageGroup, number>;
const zero = (): SpendByUsage => ({ elena: 0, traduction: 0, import: 0, recherche: 0, autre: 0 });

export type SpendSummary = { today: SpendByUsage; month: SpendByUsage; todayUsd: number; monthUsd: number };

export function spendByUsage(rows: SpendRow[], now: Date): SpendSummary {
  const today = luxDayKey(now);
  const month = today.slice(0, 7);
  const t = zero();
  const m = zero();
  for (const r of rows) {
    const k = luxDayKey(new Date(r.created_at));
    const g = usageGroup(r.usage);
    const v = Number(r.cost_usd) || 0;
    if (k === today) t[g] += v;
    if (k.startsWith(month)) m[g] += v;
  }
  const sum = (x: SpendByUsage) => Object.values(x).reduce((a, b) => a + b, 0);
  return { today: t, month: m, todayUsd: sum(t), monthUsd: sum(m) };
}

export type Overuse = { day: string; todayUsd: number; averageUsd: number; alert: boolean };

/** Depense du jour comparee a la moyenne des 7 jours precedents. */
export function overuseCheck(rows: SpendRow[], now: Date): Overuse {
  const day = luxDayKey(now);
  const previous = new Set<string>();
  for (let i = 1; i <= OVERUSE_DAYS; i++) previous.add(luxDayKey(new Date(now.getTime() - i * 86_400_000)));
  let todayUsd = 0;
  let prevUsd = 0;
  for (const r of rows) {
    const k = luxDayKey(new Date(r.created_at));
    const v = Number(r.cost_usd) || 0;
    if (k === day) todayUsd += v;
    else if (previous.has(k)) prevUsd += v;
  }
  const averageUsd = prevUsd / OVERUSE_DAYS;
  const alert = todayUsd >= OVERUSE_MIN_USD && todayUsd > OVERUSE_RATIO * averageUsd;
  return { day, todayUsd, averageUsd, alert };
}
