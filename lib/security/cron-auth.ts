// Authentification des taches planifiees (audit de securite, oct. 2026).
// Avant : comparaison a `Bearer ${process.env.CRON_SECRET}`, qui acceptait
// l'en-tete "Bearer undefined" quand la variable n'etait pas definie.
// OWASP ASVS 4.1.1 (controle d'acces impose cote serveur) et 2.10.4
// (secrets de service jamais par defaut).
import { createHash, timingSafeEqual } from "node:crypto";

/** Egalite de deux secrets a temps constant ; secret attendu vide : refus. */
export function sameSecret(given: string | null | undefined, expected: string | null | undefined): boolean {
  if (!expected || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export function isAuthorizedCron(req: Request): boolean {
  // Valeur brute, comme l'envoie Vercel Cron (pas de trim).
  const secret = process.env.CRON_SECRET;
  // Aucune longueur minimale imposee ici (un secret court deja en place ne
  // doit pas couper les taches) ; recommandation : 32 caracteres aleatoires.
  if (!secret) return false;
  // Empreintes de meme longueur : la duree ne revele pas non plus la
  // longueur du secret (etape 1, dec. 2026).
  return sameSecret(req.headers.get("authorization"), `Bearer ${secret}`);
}

/** Longueur minimale du secret des rappels d'alertes (32 caracteres aleatoires). */
export const ALERTES_SECRET_MIN = 32;

/**
 * Rappels des alertes (app/api/cron/alertes, appeles par Supabase, SQL 64).
 * Secret SEPARE : ALERTES_CRON_SECRET, jamais CRON_SECRET (la base ne doit pas
 * pouvoir lancer la sauvegarde). Absent, vide, trop court ou faux : refus.
 * Comparaison a temps constant ; le secret n'est jamais journalise.
 */
export function isAuthorizedAlertesCron(req: Request): boolean {
  const secret = process.env.ALERTES_CRON_SECRET;
  if (!secret || secret.length < ALERTES_SECRET_MIN) return false;
  return sameSecret(req.headers.get("authorization"), `Bearer ${secret}`);
}
