// Regles communes aux routes publiques des formulaires (audit du 28 dec. 2026) :
// texte du visiteur sans etiquette du site, telephone jamais efface, accord,
// page d'un autre site.
import { numeroPlausible } from "@/lib/geo/indicatifs";
import { validateEmail } from "@/lib/validators/contact";

/** E-mail saisi, sans espace autour, ou null : meme regle pour toutes les routes (I73). */
export function emailSaisi(v: unknown): string | null {
  return typeof v === "string" && validateEmail(v).valid ? v.trim() : null;
}

/**
 * Texte d'un visiteur (F11). Le site ecrit ses propres reperes entre crochets
 * dans le message ([RGPD], [AVANT_PREMIERE], [CRITERES]...) et les relit : un
 * visiteur ne doit pas pouvoir les fabriquer. Ses crochets deviennent des
 * parentheses, le texte reste lisible.
 */
export function texteVisiteur(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim().replace(/\[/g, "(").replace(/\]/g, ")");
  return t || undefined;
}

/**
 * Telephone saisi (F10). `phone` : numero au format du site. `aVerifier` : tout
 * autre texte, a garder dans la demande (ligneTelephone), jamais efface.
 * « +352 +352 621... » (indicatif ajoute deux fois par une page deja ouverte) et
 * « 00352... » sont remis au bon format.
 */
export function lireTelephone(v: unknown): { phone?: string; aVerifier?: string } {
  if (typeof v !== "string" || !/\S/.test(v)) return {};
  const s = v.trim().replace(/^\+\d{1,3}\s+(?=\+|00)/, "").replace(/^00/, "+");
  return numeroPlausible(s) ? { phone: s } : { aVerifier: v.trim() };
}

export const ligneTelephone = (aVerifier: string | undefined): string[] => (aVerifier ? [`Téléphone à vérifier : ${texteVisiteur(aVerifier)}`] : []);

/** Trace de l'accord, gardee dans le message meme si la base n'a pas de colonne pour elle. */
export const ligneAccord = (date: string): string => `[RGPD] consentement accordé le ${date}`;

/** Lignes non vides, une par ligne. */
export const lignes = (...l: (string | undefined | null | false)[]): string => l.filter(Boolean).join("\n");

/**
 * Demande envoyee par la page d'un AUTRE site (F31). Sans en-tete Origin, ou
 * avec « null » (reglage de confidentialite du navigateur), elle passe : un vrai
 * client n'est jamais refuse pour cela.
 */
export function autreSite(req: Request): boolean {
  const origine = req.headers.get("origin");
  if (!origine || origine === "null") return false;
  try {
    const nu = (h: string) => h.toLowerCase().replace(/^www\./, "");
    const hotes = [req.headers.get("x-forwarded-host"), req.headers.get("host"), new URL(req.url).host, "mapaproperty.lu"];
    return !hotes.some((h) => h && nu(h.split(",")[0].trim()) === nu(new URL(origine).host));
  } catch {
    return true;
  }
}
