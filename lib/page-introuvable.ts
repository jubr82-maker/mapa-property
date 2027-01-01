// Adresse inconnue sous une langue : statut 404 ET page introuvable du site
// en HTML complet (serie 6, 26 dec. 2026). Utilise par proxy.ts seulement.
//
// Pourquoi pas notFound() seul : une page qui appelle notFound() pendant le
// rendu repond 404, mais Next.js 16 envoie alors une coquille HTML vide
// (<html id="__next_error__">) ; la page introuvable n'apparait qu'apres le
// chargement du JavaScript, car le rendu serveur de React n'execute pas les
// limites d'erreur. Le proxy sert donc la page introuvable preparee a
// l'avance (app/[locale]/page-introuvable), lue sur le site lui-meme, avec le
// statut 404. Lecture impossible : on revient a l'ancien chemin (reecriture
// vers la page attrape-tout, qui appelle notFound(), statut 404 garde).
import { NextResponse, type NextRequest } from "next/server";
import { getCitySlugs } from "@/lib/cities";
import { ALL_MANDATE_SLUGS } from "@/lib/mandates";

/** Page preparee, sans la langue ; exclue du matcher de proxy.ts. */
export const CHEMIN_PAGE_INTROUVABLE = "/page-introuvable";

/**
 * Toutes les pages de app/[locale], sans la langue. « * » : un segment
 * quelconque, que la page ou le proxy verifie ensuite (bien, article,
 * off-market, jeton...). Liste comparee aux dossiers par test-serie6 : une
 * page ajoutee sans etre inscrite ici ferait echouer le test.
 */
export const PAGES_CONNUES: readonly string[] = [
  "",
  "/agence-immobiliere-luxembourg",
  "/auteur/julien-brebion",
  "/biens",
  "/biens/*",
  "/blog",
  "/blog/*",
  "/contact",
  "/espace-proprietaire/*",
  "/espace-vendeur/*",
  "/espace-vendeur/confirmer/*",
  "/faq",
  "/garder-contact/*",
  "/journal",
  "/legal/cgu",
  "/legal/cgv",
  "/legal/honoraires",
  "/legal/intelligence-artificielle",
  "/legal/mentions-legales",
  "/legal/rgpd",
  "/liste-attente",
  "/mandats/*",
  "/mentions-acquisition",
  "/off-market",
  "/off-market/arcova",
  "/off-market/marche-off-market",
  "/off-market/off-market-immobilien",
  "/off-market/off-market-property",
  "/off-market/*",
  "/page-introuvable",
  "/preferences-email/*",
  "/qui-sommes-nous",
  "/recherches",
  "/recherches/*",
  "/services",
  "/services/acheter",
  "/services/broker-international",
  "/services/capacite-emprunt",
  "/services/estimer",
  "/services/estimer/immeuble-de-rapport",
  "/services/louer",
  "/services/mandat-exclusif",
  "/services/mandat-recherche",
  "/services/marches-actifs",
  "/services/rendement-locatif",
  "/services/simulateurs",
  "/services/simulateurs/financement",
  "/services/vendre",
  "/test-bandeaux",
  "/test-scroll",
  "/villes/*",
];

/**
 * Segments fermes : seules ces valeurs existent (dynamicParams = false dans
 * la page). Une autre valeur recevait la page 404 par defaut de Next.js.
 */
let villes: Set<string> | null = null;
const FERMES: Record<string, (segment: string) => boolean> = {
  "/villes/*": (s) => (villes ??= new Set(getCitySlugs())).has(s),
  "/mandats/*": (s) => (ALL_MANDATE_SLUGS as readonly string[]).includes(s),
};

const decoder = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** Adresse sous /fr, /en ou /de qui ne correspond a aucune page : true. Hors langue : false. */
export function estAdresseInconnue(pathname: string): boolean {
  const m = /^\/(fr|en|de)(\/.*)?$/.exec(pathname);
  if (!m) return false;
  const reste = (m[2] ?? "").replace(/\/+$/, "");
  const segs = reste ? reste.slice(1).split("/").map(decoder) : [];
  if (segs.some((s) => !s)) return true;
  for (const motif of PAGES_CONNUES) {
    const ms = motif ? motif.slice(1).split("/") : [];
    if (ms.length !== segs.length) continue;
    if (!ms.every((x, i) => x === "*" || x === segs[i])) continue;
    const ferme = FERMES[motif];
    return ferme ? !ferme(segs[segs.length - 1]) : false;
  }
  return true;
}

const ENTETES_404 = {
  "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate",
  "x-robots-tag": "noindex",
};

/**
 * Reponse 404 avec la page introuvable de la langue (HTML complet : menu,
 * h1, recherche de biens, liens vers les biens et le contact). La page est
 * lue sur le site (statique, servie par le CDN) ; trois secondes au plus.
 */
export async function reponseIntrouvable(request: NextRequest, locale: string, lire: typeof fetch = fetch): Promise<NextResponse> {
  const langue = locale === "en" || locale === "de" ? locale : "fr";
  // Controle neutre (serie 6) : un repli silencieux passerait inapercu
  // (Cloudflare qui defie la lecture, apercu protege...). Le journal dit
  // pourquoi, sans l'adresse demandee par le visiteur.
  let motif: string;
  try {
    const r = await lire(new URL(`/${langue}${CHEMIN_PAGE_INTROUVABLE}`, request.nextUrl.origin), {
      headers: { accept: "text/html" },
      redirect: "manual",
      signal: AbortSignal.timeout(1500),
    });
    const type = r.headers.get("content-type") ?? "";
    if (r.status === 200 && type.includes("text/html")) {
      const html = await r.text();
      if (html.includes(`action="/${langue}/biens"`)) return new NextResponse(html, { status: 404, headers: { "content-type": type, ...ENTETES_404 } });
      motif = "contenu inattendu";
    } else {
      motif = `statut ${r.status}`;
    }
  } catch (e) {
    motif = e instanceof Error ? e.name : "erreur";
  }
  console.warn(`[page-introuvable] page preparee illisible (${motif}) : repli sur l'ancienne page 404`);
  return NextResponse.rewrite(new URL(`/${langue}/adresse-introuvable`, request.url));
}
