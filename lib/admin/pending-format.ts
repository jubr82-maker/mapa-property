// Affichage des pastilles « en attente » (etape 1C, dec. 2026). Module pur,
// utilise par le menu (client) et les tests.

/** Texte d'une pastille : rien a 0, « 99+ » au-dela de 99. */
export function badgeText(n: number | undefined): string | null {
  if (!n || n <= 0) return null;
  return n > 99 ? "99+" : String(n);
}

/** Total des points en attente. */
export function pendingTotal(counts: Record<string, number>): number {
  return Object.values(counts).reduce((a, n) => a + (n > 0 ? n : 0), 0);
}

/** Titre de l'onglet : « (5) Titre » quand au moins un point est en attente. */
export function titleWithCount(title: string, total: number): string {
  const base = title.replace(/^\(\d+\)\s/, "");
  return total > 0 ? `(${total}) ${base}` : base;
}
