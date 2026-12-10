// Chantier 2B (dec. 2026) : couleurs de l'admin choisies par chaque
// administrateur (onglet « Mes couleurs », app/admin/couleurs). Module pur,
// partage par le serveur et la page. Memes codes, dans le meme ordre, que la
// liste FONDS_ECRAN de lib/conformite/listes.ts et le domaine SQL
// admin_fond_ecran (SQL 50, « creme » ajoute par le SQL 51).
// Les codes couleur sont dans app/admin/admin-theme.css (variables
// --k-theme-<code>-fond, -menu, -puce, -texte), jamais ici.
export const FONDS = ["creme", "gris", "blanc", "perle", "brume", "sauge", "rose"] as const;
export type Fond = (typeof FONDS)[number];
export const FOND_PAR_DEFAUT: Fond = "gris";

export function estFond(v: unknown): v is Fond {
  return typeof v === "string" && (FONDS as readonly string[]).includes(v);
}
