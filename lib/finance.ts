// Calcul mensualité d'un prêt amortissable classique
// principal: capital emprunté, annualRate: taux annuel en % (ex: 3.5), years: durée
export const monthlyPayment = (
  principal: number,
  annualRate: number,
  years: number,
): number => {
  if (principal <= 0 || years <= 0) return 0;
  const r = annualRate / 100 / 12;
  const n = years * 12;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
};

// formatEuro retire (dec. 2026) : les montants passent tous par
// formatPrice(valeur, locale de la page) de lib/format/numbers.ts.
