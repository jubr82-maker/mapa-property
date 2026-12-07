// Appareil d'une connexion a l'admin (etape 1, dec. 2026). Module pur, sans
// acces a la base : navigateur et systeme en clair, pays, regle de blocage.

export const DEVICE_COOKIE = "mapa_admin_device";
/** Reconnaitre l'appareil pendant 400 jours (maximum accepte par les navigateurs). */
export const DEVICE_COOKIE_MAX_AGE_SECONDS = 400 * 86_400;

/** 5 echecs en 15 minutes : 30 minutes de blocage pour l'appareil. */
export const LOGIN_FAILURES_BEFORE_BLOCK = 5;
export const LOGIN_FAILURE_WINDOW_MS = 15 * 60_000;
export const LOGIN_BLOCK_MS = 30 * 60_000;

export type DeviceNames = { browser: string | null; system: string | null };

const BROWSERS: [string, RegExp][] = [
  ["Edge", /\bEdgA?\/|\bEdgiOS\//],
  ["Opera", /\bOPR\/|\bOPiOS\//],
  ["Samsung Internet", /\bSamsungBrowser\//],
  ["Firefox", /\bFirefox\/|\bFxiOS\//],
  ["Chrome", /\bChrome\/|\bCriOS\//],
  ["Safari", /\bVersion\/[\d.]+.*\bSafari\//],
];
// L'iPad se presente comme un Mac : "Mac" reste exact pour un ordinateur,
// un iPad recent s'affiche "Mac" (limite du navigateur, pas une erreur).
const SYSTEMS: [string, RegExp][] = [
  ["iPhone", /\biPhone\b/],
  ["iPad", /\biPad\b/],
  ["Android", /\bAndroid\b/],
  ["Windows", /\bWindows NT\b/],
  ["Mac", /\bMacintosh\b|\bMac OS X\b/],
  ["Linux", /\bLinux\b|\bX11\b/],
];

export function describeDevice(userAgent: string | null | undefined): DeviceNames {
  const ua = (userAgent ?? "").slice(0, 500);
  return { browser: BROWSERS.find(([, re]) => re.test(ua))?.[0] ?? null, system: SYSTEMS.find(([, re]) => re.test(ua))?.[0] ?? null };
}

/**
 * Pays calcule par Vercel (en-tete), sans appel reseau. L'en-tete de Cloudflare
 * n'est pas lu : le site ne passe pas par son proxy, un visiteur pourrait donc
 * l'inventer.
 */
export function countryFromHeaders(get: (name: string) => string | null | undefined): string | null {
  const v = (get("x-vercel-ip-country") ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(v) && v !== "XX" ? v : null;
}

export function countryName(code: string | null, locale: string): string | null {
  if (!code || !/^[A-Z]{2}$/.test(code)) return null;
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Nombre d'echecs recents suffisant pour bloquer l'appareil. */
export function shouldBlock(failureTimes: number[], now: number): boolean {
  return failureTimes.filter((t) => now - t < LOGIN_FAILURE_WINDOW_MS).length >= LOGIN_FAILURES_BEFORE_BLOCK;
}
