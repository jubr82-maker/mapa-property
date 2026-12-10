// Chantier 2B (dec. 2026) : fonds de l'ecran de l'admin (module pur,
// partage par le serveur et le selecteur du menu). Memes codes que la liste
// FONDS_ECRAN de lib/conformite/listes.ts et le domaine SQL admin_fond_ecran.
export const FONDS = ["gris", "blanc", "perle", "brume", "sauge", "rose"] as const;
export type Fond = (typeof FONDS)[number];
export const FOND_PAR_DEFAUT: Fond = "gris";

export function estFond(v: unknown): v is Fond {
  return typeof v === "string" && (FONDS as readonly string[]).includes(v);
}
