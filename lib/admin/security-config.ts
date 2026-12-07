// Parametres de securite de l'admin (oct. 2026), source unique. Aucun
// import serveur : utilisable par le proxy, les pages et les composants.

/** Longueur minimale des mots de passe admin (changement et reinitialisation). */
export const ADMIN_PASSWORD_MIN_LENGTH = 14;

/**
 * Deconnexion automatique apres 30 minutes sans activite dans l'admin
 * (etape 1, 7 dec. 2026 ; 4 heures auparavant). Ecrire un long texte compte
 * comme une activite : AdminIdleWatcher le signale au serveur. Garanties
 * inchangees : delai mesure sur la session EN COURS uniquement
 * (lib/admin/idle.ts), double authentification exigee a chaque nouvelle
 * connexion, aal2 toujours lu dans le jeton Supabase, jamais fabrique.
 * Le cookie d'activite (12 h) dure plus longtemps que ce delai.
 */
export const ADMIN_IDLE_TIMEOUT_MINUTES = 30;

/** Pendant une saisie, le navigateur signale l'activite au serveur au plus une fois par 5 minutes. */
export const ADMIN_PRESENCE_INTERVAL_MINUTES = 5;

/**
 * Cookie d'activite : "<session_id>:<horodatage ms>" de la derniere requete
 * admin de la session en cours (lib/admin/idle.ts). Pose sur tout le site
 * (etape 1, dec. 2026) : les routes /api/admin, exports compris, doivent le
 * recevoir pour refuser une session abandonnee. Nom nouveau : l'ancien cookie,
 * limite a /admin, expire seul et n'est plus lu.
 */
export const ADMIN_ACTIVITY_COOKIE = "mapa_admin_presence";
export const ADMIN_ACTIVITY_COOKIE_PATH = "/";
/**
 * Duree de vie du cookie d'activite (12 h). Son expiration ne prolonge
 * jamais une session : sans trace d'activite, la reference devient
 * l'heure d'ouverture de la session.
 */
export const ADMIN_ACTIVITY_COOKIE_MAX_AGE_SECONDS = 12 * 60 * 60;

/** Page d'inscription ou de verification du second facteur. */
export const ADMIN_MFA_PATH = "/admin/mfa";

/** Longueur maximale du nom d'une Passkey (Supabase accepte 120). */
export const PASSKEY_NAME_MAX_LENGTH = 60;

/** Identifiant de Passkey Supabase (UUID). */
export const PASSKEY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pages admin accessibles sans session admin complete. */
export const ADMIN_PUBLIC_PATHS: ReadonlySet<string> = new Set([
  "/admin/login",
  "/admin/auth/callback",
  "/admin/forgot-password",
  "/admin/reset-password",
]);

/**
 * Destination interne sure apres connexion : uniquement un chemin /admin
 * relatif (empeche toute redirection ouverte vers un site externe).
 */
export function safeAdminRedirect(target: string | null | undefined, fallback = "/admin"): string {
  if (!target || target.length > 500) return fallback;
  // "/admin", "/admin/...", "/admin?...", "/admin#..." : jamais "/admin.autre-site"
  // ni "/administration" ; ni barre inverse, ni caractere de controle.
  if (!/^\/admin(?:[/?#]|$)/.test(target) || /[\\\u0000-\u001f]/.test(target)) return fallback;
  // Remontee de dossier ("/admin/../") ou double barre : adresse recomposee
  // par le navigateur, refusee si elle sort de l'admin.
  try {
    const u = new URL(target, "https://interne.invalid");
    if (u.origin !== "https://interne.invalid" || !/^\/admin(?:\/|$)/.test(u.pathname)) return fallback;
  } catch {
    return fallback;
  }
  return target;
}

/**
 * Connexion par Passkey (oct. 2026) : cookie httpOnly d'une tentative
 * ouverte par la verification Turnstile, condition pour journaliser les
 * etapes rapportees par le navigateur.
 */
export const PASSKEY_ATTEMPT_COOKIE = "mapa_passkey_attempt";
export const PASSKEY_ATTEMPT_MAX_AGE_SECONDS = 300;

/** Delais maximaux du parcours (ms) avant message d'erreur. */
export const PASSKEY_SERVER_STEP_TIMEOUT_MS = 20_000;
export const PASSKEY_CEREMONY_TIMEOUT_MS = 90_000;
export const PASSKEY_REPORT_TIMEOUT_MS = 5_000;

/** Etapes que le navigateur peut rapporter au journal. */
export const PASSKEY_CLIENT_STEPS = [
  "ceremony:start",
  "ceremony:ok",
  "ceremony_error",
  "ceremony_timeout",
  "turnstile_error",
  "turnstile_timeout",
  "complete_error",
  "complete_timeout",
] as const;
export type PasskeyClientStep = (typeof PASSKEY_CLIENT_STEPS)[number];
