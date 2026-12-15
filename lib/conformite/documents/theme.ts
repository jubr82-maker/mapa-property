// Chantier 2A (dec. 2026) : couleurs et mesures des documents client
// (PDF et Word). Source unique : aucune couleur ecrite ailleurs.
export const CUIVRE_HEX = "#B8865A";
export const ENCRE_HEX = "#1C1C1C";
export const GRIS_HEX = "#6B6B6B";
export const FOND_TETE_HEX = "#F4EEE6";

/** Couleur "#RRGGBB" en composantes 0..1 (pdf-lib). */
export function rgb01(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** Couleur "#RRGGBB" sans diese (docx). */
export function hexDocx(hex: string): string {
  return hex.replace("#", "").toUpperCase();
}

/**
 * Logo centre en haut de chaque premiere page : public/logo-mapa-property.png.
 * Le chemin est ecrit en toutes lettres dans pdf.ts et docx.ts
 * (path.join(process.cwd(), "public", "logo-mapa-property.png")) : un chemin
 * statique, limite a son dossier, ne fait pas embarquer tout le projet dans
 * le code serveur (avertissement du build, 15 dec. 2026).
 */
export const LOGO_RATIO = 247 / 1080;
