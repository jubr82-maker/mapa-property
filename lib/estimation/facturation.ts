// Ordre de la facturation d'une visite payante (27 dec. 2026) : a facturer,
// puis facturee (numero de facture obligatoire), puis payee. Jamais de saut,
// retour d'un seul cran. Module pur, partage par l'ecran et le serveur : l'ecran
// ne montre que les boutons permis, la base refuse tout le reste (SQL 74).

/** Demande sans projet de vente seulement ; une vente n'est jamais facturee. */
export type EtatFacturation = "a_facturer" | "facturee" | "payee";

/** `suivant` : le seul etat permis ensuite ; `retour` : le cran d'avant. */
export const PAS_FACTURATION: Record<EtatFacturation, { suivant?: EtatFacturation; retour?: EtatFacturation }> = {
  a_facturer: { suivant: "facturee" },
  facturee: { suivant: "payee", retour: "a_facturer" },
  payee: { retour: "facturee" },
};

/** Numero de la facture : meme regle que le SQL 74 (40 caracteres au plus, au moins un chiffre). null : refuse. */
export function numeroFacture(v: unknown): string | null {
  const n = typeof v === "string" ? v.trim() : "";
  return /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$/.test(n) && /[0-9]/.test(n) ? n : null;
}
