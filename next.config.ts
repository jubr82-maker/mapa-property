import createNextIntlPlugin from "next-intl/plugin";
import { IMAGE_REMOTE_PATTERNS } from "./lib/image-hosts";
import { datesLegales } from "./lib/legal/dates-git";
import { cspHeaders } from "./lib/security/csp";
import type { NextConfig } from "next";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

// Politique qui bloque aujourd'hui. La politique stricte (liste exacte des
// sources, lib/security/csp.ts) l'accompagne en mode "rapport seulement" et la
// remplace avec CSP_STRICT=1 : docs/securite/en-tetes-et-cookies.md.
const csp = [
  "default-src 'self'",
  // GA4 (gtag.js) — chargé uniquement après consentement "Statistiques"
  // (cf. ConsentGatedAnalytics.tsx) mais nécessite ces domaines en CSP
  // pour fonctionner du tout quand il est monté, sinon le script/les
  // hits de mesure sont bloqués silencieusement par le navigateur.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://static.cloudflareinsights.com https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https: blob:",
  // media-src indispensable pour la vidéo hero Supabase (cross-origin).
  // Sans cette directive, le fallback default-src 'self' bloque toute
  // ressource <video> hors origine, ce qui causait le hero noir.
  "media-src 'self' https://*.supabase.co https: blob: data:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com https://sdw-wsrest.ecb.europa.eu https://cloudflareinsights.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com",
  "frame-src https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Audit oct. 2026 : equivalent CSP de X-Frame-Options SAMEORIGIN
  // (anti-clickjacking, OWASP ASVS 14.4.7).
  "frame-ancestors 'self'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // Aucune page du site n'utilise ces fonctions. Les Passkeys de l'admin
    // demandent publickey-credentials-* : permis pour le site lui-meme.
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), midi=(), magnetometer=(), gyroscope=(), accelerometer=(), display-capture=(), browsing-topics=(), publickey-credentials-get=(self), publickey-credentials-create=(self)",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  // Fenetres ouvertes par un autre site sans lien avec les notres.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ...cspHeaders(csp),
];

// Developpement local (pnpm dev, http://localhost) : ni passage force en
// https (upgrade-insecure-requests) ni HSTS, sinon Safari ne peut pas ouvrir
// le site local. En production (build, start, Vercel) : rien ne change.
const enTetesSecurite =
  process.env.NODE_ENV === "development"
    ? securityHeaders
        .filter((h) => h.key !== "Strict-Transport-Security")
        .map((h) =>
          h.key.startsWith("Content-Security-Policy")
            ? { ...h, value: h.value.split("; ").filter((d) => d !== "upgrade-insecure-requests").join("; ") }
            : h,
        )
    : securityHeaders;

// Perf oct. 2026 (PageSpeed : ressources mal mises en cache). Next sert
// public/ en "max-age=0" : chaque visite revalidait logos, avatars,
// favicons. Quotas Vercel (oct. 2026) : cache immuable d'un an. Un fichier
// remplace doit donc changer de nom (sinon l'ancien reste en cache).
const STATIC_ASSET_CACHE = "public, max-age=31536000, immutable";
const ROOT_STATIC_FILES = [
  "logo_mapa_jour.png",
  "logo_mapa_nuit.png",
  "logo-mapa-property.svg",
  "logo-mapa-property.png",
  "logo-mapa-property-mono.png",
  "elena-avatar.jpg",
  "offmarket_hero.png",
  "apple-touch-icon.png",
  "favicon-16.png",
  "favicon-32.png",
  "favicon-48.png",
  "pwa-192.png",
  "pwa-384.png",
  "pwa-512.png",
  "pwa-512-maskable.png",
]
  .map((f) => f.replace(/\./g, "\\."))
  .join("|");

// Dates « Mise a jour » des pages juridiques, lues dans git une seule fois :
// les processus du build heritent de la variable (lib/legal/dates-git.ts).
process.env.LEGAL_DATES ??= JSON.stringify(datesLegales(process.cwd()));

const nextConfig: NextConfig = {
  // Date de construction, affichee dans Sante du site (oct. 2026). Valeur
  // non secrete, utilisee seulement cote serveur.
  env: { BUILD_TIMESTAMP: new Date().toISOString(), LEGAL_DATES: process.env.LEGAL_DATES },
  // Etape 0 (dec. 2026, Search Console du 22/11) : metadonnees toujours
  // dans <head>, jamais envoyees en flux dans <body>. Sans ce reglage, une
  // page rendue a la demande (liste /biens filtree) recevait sa balise
  // canonique en fin de page, apres le rendu ; Google signalait un doublon
  // de canonique. Les pages statiques et ISR ne changent pas (metadonnees
  // deja calculees a la generation).
  htmlLimitedBots: /.*/,
  experimental: {
    // Vraie page 404 (27 dec. 2026) : app/global-not-found.tsx, rendue en
    // entier par le serveur avec le statut 404.
    globalNotFound: true,
    // Next.js : 1 Mo par defaut, trop bas pour une photo ou un document. 4,5 Mo
    // est la vraie limite de l'hebergeur (F39, 28 dec. 2026) : permettre plus
    // n'aidait aucun envoi, et laissait des inconnus poster 25 Mo a la page de
    // connexion d'un serveur local. Les photos sont reduites avant l'envoi
    // (lib/image-compress.ts).
    serverActions: {
      bodySizeLimit: "4.5mb",
    },
    // Quotas Vercel (oct. 2026, docs/vercel-quotas.md) : inlineCss retire.
    // Il copiait la feuille de style (110 Ko) deux fois dans chaque page HTML
    // et une fois dans chaque fichier de donnees React (pres de la moitie du
    // poids servi depuis l'origine et de chaque ecriture ISR). La feuille est
    // de nouveau un fichier /_next/static, mis en cache un an par le CDN.
  },
  images: {
    // Quotas Vercel (oct. 2026, docs/vercel-quotas.md) : chaque couple
    // largeur x format x qualite est une transformation facturee. Un seul
    // format (WebP), une seule qualite (75), 31 jours de cache.
    formats: ["image/webp"],
    qualities: [75],
    minimumCacheTTL: 2678400,
    // Largeurs reellement affichees : cartes (33 a 90 vw), galerie (100 vw
    // sur telephone, 1100 px sur ordinateur, plafond 1920), vignettes et
    // avatars (32 a 96 px, en 1x et 2x). Avant : 13 largeurs x 2 formats.
    deviceSizes: [640, 828, 1080, 1200, 1920],
    imageSizes: [64, 128, 256, 384],
    // Hotes autorises : lib/image-hosts.ts (source unique).
    remotePatterns: IMAGE_REMOTE_PATTERNS.map((p) => ({ ...p })),
  },
  // Redirections permanentes (308, oct. 2026). Les anciennes adresses sans
  // extension sont traitees par proxy.ts (lib/legacy-redirects.ts) ; ici,
  // celles que le proxy ne voit pas (fichiers .html du site v28) et les
  // pages internes devenues de simples renvois.
  async redirects() {
    return [
      { source: "/index.html", destination: "/fr", permanent: true },
      { source: "/403.html", destination: "/fr", permanent: true },
      { source: "/admin/index.html", destination: "/admin", permanent: true },
      { source: "/content/article-:n(\\d+)-:lang(fr|en|de).html", destination: "/:lang/blog", permanent: true },
      { source: "/:locale(fr|en|de)/services/mandat-recherche", destination: "/:locale/mandats/recherche", permanent: true },
      { source: "/:locale(fr|en|de)/services/mandat-exclusif", destination: "/:locale/mandats/exclusif", permanent: true },
      { source: "/:locale(fr|en|de)/journal", destination: "/:locale/blog", permanent: true },
    ];
  },
  // Fichier de cle IndexNow servi a la racine (/<cle>.txt), cf.
  // app/api/indexnow-key/[key]/route.ts.
  async rewrites() {
    return [{ source: "/:key([a-f0-9]{8,128}).txt", destination: "/api/indexnow-key/:key" }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: enTetesSecurite,
      },
      // Pages ouvertes par un jeton personnel (25 dec. 2026) : jamais
      // indexees, et leur adresse n'est jamais transmise a un autre site.
      {
        source: "/:locale(fr|en|de)/:page(espace-proprietaire|espace-vendeur|garder-contact|preferences-email)/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/:dir(fonts|images|logos|icons|brand)/:path*",
        headers: [{ key: "Cache-Control", value: STATIC_ASSET_CACHE }],
      },
      {
        source: `/:file(${ROOT_STATIC_FILES})`,
        headers: [{ key: "Cache-Control", value: STATIC_ASSET_CACHE }],
      },
    ];
  },
  productionBrowserSourceMaps: false,
};

export default withNextIntl(nextConfig);
