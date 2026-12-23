// Cookie de suivi mp_sess (22 dec. 2026) : SEUL endroit du code du site qui
// lit, ecrit ou efface un cookie dans le navigateur. Aucune verification de
// consentement ici (module sans dependance, importe aussi par
// lib/consent/store.ts) : les appelants la font avec hasStatsConsent()
// (lib/tracking/track.ts). Liste des cookies de suivi poses par le site :
// COOKIES_SUIVI. Effaces au refus ou au retrait de l'accord statistiques, et
// a chaque page chargee sans accord, avec les cookies Google Analytics
// (_ga, _ga_*, 23 dec. 2026).
import { SESSION_COOKIE_NAME } from "./types";

export const COOKIES_SUIVI = [SESSION_COOKIE_NAME] as const;
const DUREE_JOURS = 90;

export function lireCookieSuivi(): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE_NAME}=([^;]+)`));
  return m ? m[1] : null;
}

export function poserCookieSuivi(valeur: string): void {
  if (typeof document === "undefined") return;
  const expire = new Date(Date.now() + DUREE_JOURS * 86400 * 1000).toUTCString();
  document.cookie = `${SESSION_COOKIE_NAME}=${valeur}; expires=${expire}; path=/; SameSite=Lax`;
}

/** Cookies Google Analytics (gtag.js) : _ga et chaque _ga_<flux>. */
const COOKIE_GA = /^_ga(?:_[A-Za-z0-9]+)?$/;
const DOMAINE_SITE = "mapaproperty.lu";
const EFFACE = "expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/; SameSite=Lax";

/** Variantes de domaine sous lesquelles un cookie a pu etre pose : sans
 *  domaine (hote seul), mapaproperty.lu, .mapaproperty.lu, et l'hote courant
 *  avec et sans point (www., beta.). Le navigateur ignore celles qui ne
 *  correspondent pas a la page. */
function variantesDomaine(): (string | null)[] {
  const hote = typeof location !== "undefined" ? location.hostname : "";
  const liste: (string | null)[] = [null, DOMAINE_SITE, `.${DOMAINE_SITE}`];
  if (hote && hote !== DOMAINE_SITE && hote.includes(".")) liste.push(hote, `.${hote}`);
  return liste;
}

/** Efface chaque cookie de suivi present : mp_sess (pose par le site, sans
 *  domaine) et les cookies Google Analytics _ga, _ga_* (poses par gtag.js,
 *  souvent sur le domaine parent). Date passee, chemin /, toutes les
 *  variantes de domaine. */
export function effacerCookiesSuivi(): void {
  if (typeof document === "undefined") return;
  const presents = document.cookie
    .split(";")
    .map((c) => c.trim().split("=")[0])
    .filter((nom) => (COOKIES_SUIVI as readonly string[]).includes(nom) || COOKIE_GA.test(nom));
  for (const nom of new Set(presents)) {
    for (const domaine of variantesDomaine()) {
      document.cookie = `${nom}=; ${EFFACE}${domaine ? `; domain=${domaine}` : ""}`;
    }
  }
}
