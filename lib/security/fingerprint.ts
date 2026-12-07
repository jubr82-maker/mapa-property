// Empreintes des visiteurs (etape 1, dec. 2026), source unique. L'adresse IP
// n'est jamais gardee en clair. TRACKING_IP_SALT n'est lu qu'ici, et AUCUN sel
// de secours n'est ecrit dans le code : sans la variable, le suivi des visites
// s'arrete (visitorKey et viewFingerprint rendent null) et la page Sante de
// l'admin affiche un bandeau rouge.
// Serveur seulement.
import { createHash, createHmac, randomBytes } from "node:crypto";

function salt(): string | null {
  const s = process.env.TRACKING_IP_SALT;
  return s && s.trim() ? s : null;
}

/** Faux : aucune empreinte de visite calculee (bandeau rouge dans Sante). */
export function isTrackingSaltConfigured(): boolean {
  return salt() !== null;
}

/**
 * Empreinte d'une adresse IP pour les statistiques (tracking_events,
 * estimation_requests, chatbot_logs). Meme calcul qu'avant quand la variable
 * etait definie : les statistiques existantes restent continues.
 */
export function visitorKey(ip: string): string | null {
  const s = salt();
  return s ? createHash("sha256").update(ip + s).digest("hex").slice(0, 32) : null;
}

/**
 * Empreinte d'une vue de bien (property_views), adresse et navigateur, avec
 * le sel secret. Avant le 07/12/2026 elle etait calculee sans sel : avec la
 * liste des adresses IP possibles, on pouvait la recalculer. "v2" distingue
 * les nouvelles empreintes des anciennes (SQL 45, views_rehash).
 */
export function viewFingerprint(ip: string, userAgent: string): string | null {
  const s = salt();
  return s ? `v2${createHmac("sha256", s).update(`${ip}|${userAgent}`).digest("hex").slice(0, 30)}` : null;
}

// Protection du site (limites de debit, connexions de l'admin) : elle ne doit
// jamais s'arreter parce qu'une variable manque. Cle prise dans un secret deja
// present sur le serveur, sinon tiree au hasard au demarrage de l'instance.
const processSecret = randomBytes(32).toString("hex");

/** Empreinte de securite (jamais nulle, jamais reversible) ; `purpose` isole les usages. */
export function securityKey(purpose: string, value: string): string {
  const secret = salt() ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? processSecret;
  return createHmac("sha256", secret).update(`${purpose}|${value}`).digest("hex").slice(0, 32);
}
