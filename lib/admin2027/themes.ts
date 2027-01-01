// Themes du nouvel admin (janv. 2027). Module pur : noms des trois themes,
// cookies et cles de stockage de l'appareil. Les couleurs elles-memes ne sont
// ecrites qu'a un seul endroit : app/admin/admin-2027.css.
export const THEMES = ["sapin", "chaux", "gris"] as const;
export type ThemeA27 = (typeof THEMES)[number];
export const THEME_DEFAUT: ThemeA27 = "sapin";

/** Nouvel admin actif sur cet appareil (pose par une action serveur gardee). */
export const COOKIE_ACTIF = "mapa_admin_2027";
/**
 * Copie du theme et du repli de la barre, lue par le serveur : la page arrive
 * deja dans le bon theme, sans clignotement. Aucune donnee personnelle.
 */
export const COOKIE_THEME = "mapa_admin_theme";
export const COOKIE_REPLI = "mapa_admin_repli";
/** Un an. */
export const DUREE_COOKIE = 31_536_000;

export const estTheme = (v: unknown): v is ThemeA27 => typeof v === "string" && (THEMES as readonly string[]).includes(v);
export const lireTheme = (v: unknown): ThemeA27 => (estTheme(v) ? v : THEME_DEFAUT);
