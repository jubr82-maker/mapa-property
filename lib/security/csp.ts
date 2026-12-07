// Politique de securite du contenu stricte (etape 1, dec. 2026) : la liste
// exacte des sources que le navigateur a le droit de charger. Envoyee d'abord
// en mode "rapport seulement" : rien n'est bloque, chaque ecart est note dans
// l'admin (page Securite). Apres une semaine sans ecart, la variable
// CSP_STRICT=1 (Vercel) et un nouveau deploiement la rendent bloquante.
// Marche a suivre : docs/securite/en-tetes-et-cookies.md. Lu par
// next.config.ts : aucun import serveur ici, chemins relatifs seulement.
import { IMAGE_REMOTE_PATTERNS } from "../image-hosts";

export const CSP_REPORT_PATH = "/api/csp-report";

const originOf = (v: string | undefined): string | null => {
  try {
    return v ? new URL(v).origin : null;
  } catch {
    return null;
  }
};

type Env = Record<string, string | undefined>;

/** Sources par usage, avec la raison de chacune. */
export function cspSources(env: Env = process.env) {
  const supabase = [...IMAGE_REMOTE_PATTERNS.filter((p) => p.hostname.endsWith(".supabase.co")).map((p) => `https://${p.hostname}`), originOf(env.NEXT_PUBLIC_SUPABASE_URL)];
  const r2 = [...IMAGE_REMOTE_PATTERNS.filter((p) => p.hostname.endsWith(".r2.dev")).map((p) => `https://${p.hostname}`), originOf(env.NEXT_PUBLIC_R2_PUBLIC_URL), originOf(env.R2_PUBLIC_URL)];
  const images = IMAGE_REMOTE_PATTERNS.map((p) => `https://${p.hostname}`);
  const turnstile = "https://challenges.cloudflare.com";
  // Statistiques : charges seulement apres accord du visiteur.
  const googleHits = ["https://www.google-analytics.com", "https://*.google-analytics.com", "https://*.analytics.google.com", "https://www.googletagmanager.com"];
  return {
    script: [turnstile, "https://static.cloudflareinsights.com", "https://www.googletagmanager.com"],
    // Fonds de carte des fiches de biens (FicheLocationMap.tsx).
    img: [...images, "https://tile.openstreetmap.org", ...supabase, ...r2, ...googleHits.slice(0, 2), "https://www.googletagmanager.com"],
    media: [...r2, ...supabase],
    connect: [turnstile, "https://cloudflareinsights.com", ...googleHits],
    frame: [turnstile],
  };
}

const line = (name: string, ...values: (string | null)[]) => [name, ...new Set(values.filter(Boolean))].join(" ");

export function strictCsp(env: Env = process.env): string {
  const s = cspSources(env);
  return [
    "default-src 'self'",
    // 'unsafe-inline' reste necessaire : Next.js ecrit des scripts dans les
    // pages gardees en cache, et un code a usage unique (nonce) obligerait a
    // calculer chaque page a chaque visite. 'unsafe-eval' est retire.
    line("script-src", "'self'", "'unsafe-inline'", ...s.script),
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    line("img-src", "'self'", "data:", "blob:", ...s.img),
    line("media-src", "'self'", "blob:", ...s.media),
    "font-src 'self' data:",
    line("connect-src", "'self'", ...s.connect),
    line("frame-src", "'self'", ...s.frame),
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    `report-uri ${CSP_REPORT_PATH}`,
  ].join("; ");
}

export const cspStrictEnabled = (env: Env = process.env): boolean => env.CSP_STRICT === "1";

/**
 * En-tetes CSP a envoyer. Par defaut : la politique actuelle continue de
 * bloquer et la stricte observe. Avec CSP_STRICT=1 : la stricte bloque.
 */
export function cspHeaders(current: string, env: Env = process.env): { key: string; value: string }[] {
  const strict = strictCsp(env);
  if (cspStrictEnabled(env)) return [{ key: "Content-Security-Policy", value: `${strict}; upgrade-insecure-requests` }];
  // Le developpement local (React utilise eval) remplirait la liste pour rien.
  if (env.NODE_ENV === "development") return [{ key: "Content-Security-Policy", value: current }];
  return [{ key: "Content-Security-Policy", value: current }, { key: "Content-Security-Policy-Report-Only", value: strict }];
}

// ---------------------------------------------------------------- rapports

const DIRECTIVES = new Set(["default-src", "script-src", "script-src-elem", "script-src-attr", "style-src", "style-src-elem", "style-src-attr", "img-src", "media-src", "font-src", "connect-src", "frame-src", "child-src", "worker-src", "manifest-src", "object-src", "base-uri", "form-action", "frame-ancestors"]);
const KEYWORDS = new Set(["inline", "eval", "wasm-eval", "data", "blob", "self"]);

/**
 * Ce qu'on garde d'un rapport du navigateur : la regle et l'adresse du site
 * bloque (sans chemin ni parametres), jamais la page visitee ni l'extrait de
 * code. null : rapport illisible, ou cause par une extension du navigateur.
 */
export function readCspReport(body: unknown): { directive: string; source: string } | null {
  const r = (body as { "csp-report"?: Record<string, unknown> } | null)?.["csp-report"];
  if (!r || typeof r !== "object") return null;
  const directive = String(r["effective-directive"] ?? r["violated-directive"] ?? "").trim().split(" ")[0];
  if (!DIRECTIVES.has(directive)) return null;
  const blocked = String(r["blocked-uri"] ?? "").trim().slice(0, 2000);
  const file = String(r["source-file"] ?? "");
  if (/^[a-z-]*extension/i.test(blocked) || /^[a-z-]*extension/i.test(file)) return null;
  if (KEYWORDS.has(blocked)) return { directive, source: blocked };
  try {
    const u = new URL(blocked);
    if (u.protocol !== "https:" && u.protocol !== "http:" && u.protocol !== "wss:") return null;
    const source = `${u.protocol}//${u.host}`;
    return source.length <= 200 ? { directive, source } : null;
  } catch {
    return null;
  }
}
