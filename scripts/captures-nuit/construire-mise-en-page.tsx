// Pages publiques apres la nouvelle mise en page (27 dec. 2026), rendues hors
// ligne avec des donnees FAUSSES : menu, page, bandeau et pied de page. Fausse
// base en memoire, aucun reseau, aucun .env.local.
//   node --import tsx scripts/captures-nuit/construire-mise-en-page.tsx
//   CAPTURES_DOSSIER=docs/ergonomie-estimer/captures CAPTURES_LARGEURS=1440,1920,390 node scripts/captures-2b/capturer.mjs
import { as } from "../test-helpers/fake-next";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Socket } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { installFakeSupabase } from "../test-helpers/fake-supabase";
import { lignesTarifs } from "../test-helpers/tarifs";
import { feuilles } from "./feuille";

const RACINE = process.cwd();
/** CAPTURES_DOSSIER : meme reglage que capturer.mjs (autre dossier, 28 dec. 2026). */
const SORTIE = path.join(RACINE, process.env.CAPTURES_DOSSIER ?? "docs/ergonomie-estimer/captures", "html");
const ESSAI = process.env.CAPTURES_ESSAI === "oui";
const filtre = process.argv[2] ?? "";
const rien = () => {};
const ROUTEUR = { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien, hmrRefresh: rien } as never;

// Toute connexion a un serveur est refusee par ce programme ; seul reste le
// canal local (fichier) de l'outil qui le lance.
const connecter = Socket.prototype.connect;
Socket.prototype.connect = function (this: Socket, ...a: unknown[]) {
  const o = (Array.isArray(a[0]) ? a[0][0] : a[0]) as { path?: string } | undefined;
  if (typeof o === "object" && o?.path) return (connecter as (...x: unknown[]) => Socket).apply(this, a);
  throw new Error("Reseau interdit dans les captures");
} as typeof connecter;

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PHOTO = "/offmarket_hero.png";

// Remarque de React sur les listes, propre au rendu en deux temps d'ici : sans interet pour les captures.
const erreursConsole = console.error;
console.error = (...a: unknown[]) => (String(a[0]).includes('unique "key" prop') ? undefined : erreursConsole(...a));
const LOREM = "Texte fictif de démonstration : il montre la largeur des lignes, la taille des lettres et l'espace entre les paragraphes. Aucune information réelle ne s'y trouve, ni sur un bien, ni sur une personne.";

async function main() {
  const SYSTEME = /^(PATH|HOME|TMPDIR|LANG|LC_[A-Z]+|TZ|TERM|USER|SHELL|PWD|NODE_ENV|CAPTURES_[A-Z]+)$/;
  for (const k of Object.keys(process.env)) if (!SYSTEME.test(k)) delete process.env[k];
  process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  as("anonymous");
  const db = installFakeSupabase();
  const bien = (n: number, x: Record<string, unknown> = {}) => ({
    id: ID(n), slug: `bien-fictif-${n}`, transaction: "sale", transaction_detail: null, country: "LU", city: "Steinfort", title_fr: `Appartement fictif ${n}`, title_en: `Fictional flat ${n}`, title_de: `Fiktive Wohnung ${n}`,
    description_fr: `<p>${LOREM}</p><p>${LOREM}</p>`, description_en: LOREM, description_de: LOREM, price: 600000 + n * 1000, surface: 85, living_surface: 85, land_surface: null, terrace_surface: 12, bedrooms: 2, bathrooms: 1,
    badge: null, badge_size: null, badge_position: null, parking: 1, year: 2004, energy: "D", thermal: "D", is_featured: true, featured_order: n, is_published: true, property_type: "Appartement", created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...x,
  });
  const article = (n: number) => ({
    id: ID(100 + n), slug: `article-fictif-${n}`, title_fr: `Article fictif ${n} : bien préparer sa vente`, title_en: `Fictional article ${n}`, title_de: `Fiktiver Artikel ${n}`, excerpt_fr: LOREM, excerpt_en: LOREM, excerpt_de: LOREM,
    content_fr: Array.from({ length: 4 }, (_, i) => `<h2>Partie fictive ${i + 1}</h2><p>${LOREM}</p><p>${LOREM} ${LOREM}</p>`).join(""), content_en: `<p>${LOREM}</p>`, content_de: `<p>${LOREM}</p>`,
    cover_image: PHOTO, published_at: `2026-12-0${n}T10:00:00Z`, is_published: true, author: "Julien Brebion", primary_tag: "vente", tags: ["vente"], faq_fr: null, faq_en: null, faq_de: null, meta_title: null, meta_description: null, commune: null, show_standard_ending: false,
  });
  Object.assign(db.tables, {
    // Deux etiquettes et un bandeau, visibles sur l'accueil et sous la fiche (biens similaires).
    properties: [bien(1), bien(2, { badge: "Exclusivité" }), bien(3, { badge: "Nouveau prix" }), bien(4, { status_banner: "under_compromise", banner_position: "straight", banner_color: "sapin" })],
    property_images: [1, 2, 3, 4].flatMap((n) => [1, 2, 3, 4, 5].map((s) => ({ id: ID(n * 10 + s), property_id: ID(n), url: PHOTO, sort: s }))),
    blog_posts: [1, 2, 3, 4].map(article),
    reglages_prix: lignesTarifs(),
  });

  const react = createRequire(import.meta.url)("react") as { useState: (x: unknown) => unknown };
  const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
  const Q = await import("@/components/forms/estimate-questionnaire-logic");
  const { typographie } = await import("@/lib/format/typographie");
  const { Header } = await import("@/components/layout/Header");
  const { Footer } = await import("@/components/layout/Footer");
  const { CtaBand } = await import("@/components/layout/CtaBand");

  // Question ouverte au milieu du parcours : seules les valeurs de depart changent.
  const appartement = { type: "appartement", locality: "Steinfort", commune: "Steinfort", livingSurface: "85", floorType: "middle", totalFloors: "4", lift: true, vefa: false, atypicalType: "standard", bedrooms: "2", bathrooms: "1", year: "1998", delaiVente: "succession" };
  let depart: { etape: string } | null = null;
  let rang = -1;
  const etatDeReact = react.useState;
  react.useState = (x) => {
    rang = x === Q.INITIAL_STATE ? 0 : rang < 0 || rang > 4 ? -1 : rang + 1;
    if (!depart) return etatDeReact(x);
    return etatDeReact(rang === 0 ? { ...Q.INITIAL_STATE, ...appartement } : rang === 1 ? depart.etape : x);
  };

  type Props = Record<string, unknown> & { children?: ReactNode };
  async function resoudre(n: ReactNode): Promise<ReactNode> {
    if (Array.isArray(n)) return Promise.all(n.map(resoudre)) as Promise<ReactNode>;
    if (!isValidElement(n)) return n;
    const e = n as ReactElement<Props>;
    if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction") return resoudre(await (e.type as unknown as (p: Props) => Promise<ReactNode>)(e.props));
    // Fournisseur de textes d'une page (withPageMessages) : limite aux composants du navigateur. Ici tout est
    // rendu d'un coup, les composants serveur aussi : le fournisseur general, complet, suffit.
    if (e.props.messages && e.props.locale && e.props.children !== undefined) return resoudre(e.props.children);
    const c: Record<string, ReactNode> = {};
    for (const [k, v] of Object.entries(e.props)) if (isValidElement(v) || (Array.isArray(v) && v.some((x) => isValidElement(x)))) c[k] = await resoudre(v as ReactNode);
    return Object.keys(c).length ? cloneElement(e, c) : e;
  }
  type Page = (p: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string>> }) => Promise<ReactNode>;
  const page = (m: () => Promise<{ default: unknown }>, params: Record<string, string> = {}) => async () => resoudre(await ((await m()).default as Page)({ params: Promise.resolve({ locale: "fr", ...params }), searchParams: Promise.resolve({}) }));
  const estimer = page(() => import("@/app/[locale]/services/estimer/page"));

  const ECRANS: { nom: string; chemin: string; etape?: string; rendu: () => Promise<ReactNode> }[] = [
    { nom: "01-accueil", chemin: "/fr", rendu: page(() => import("@/app/[locale]/page")) },
    { nom: "02-estimer-choix-du-bien", chemin: "/fr/services/estimer", rendu: estimer },
    { nom: "03-estimer-question", chemin: "/fr/services/estimer", etape: "etat", rendu: estimer },
    { nom: "04-immeuble-de-rapport", chemin: "/fr/services/estimer/immeuble-de-rapport", rendu: page(() => import("@/app/[locale]/services/estimer/immeuble-de-rapport/page")) },
    { nom: "05-honoraires", chemin: "/fr/legal/honoraires", rendu: page(() => import("@/app/[locale]/legal/honoraires/page")) },
    { nom: "06-mentions-legales", chemin: "/fr/legal/mentions-legales", rendu: page(() => import("@/app/[locale]/legal/mentions-legales/page")) },
    { nom: "07-service-vendre", chemin: "/fr/services/vendre", rendu: page(() => import("@/app/[locale]/services/vendre/page")) },
    { nom: "08-ville-steinfort", chemin: "/fr/villes/steinfort", rendu: page(() => import("@/app/[locale]/villes/[ville]/page"), { ville: "steinfort" }) },
    { nom: "09-fiche-de-bien", chemin: "/fr/biens/bien-fictif-1", rendu: page(() => import("@/app/[locale]/biens/[slug]/page"), { slug: "bien-fictif-1" }) },
    { nom: "10-article-de-blog", chemin: "/fr/blog/article-fictif-1", rendu: page(() => import("@/app/[locale]/blog/[slug]/page"), { slug: "article-fictif-1" }) },
    { nom: "11-contact", chemin: "/fr/contact", rendu: page(() => import("@/app/[locale]/contact/page")) },
    { nom: "12-marches-actifs", chemin: "/fr/services/marches-actifs", rendu: page(() => import("@/app/[locale]/services/marches-actifs/page")) },
    { nom: "13-mandat-exclusif", chemin: "/fr/mandats/exclusif", rendu: page(() => import("@/app/[locale]/mandats/[type]/page"), { type: "exclusif" }) },
    { nom: "14-mandat-recherche", chemin: "/fr/mandats/recherche", rendu: page(() => import("@/app/[locale]/mandats/[type]/page"), { type: "recherche" }) },
    { nom: "15-page-404", chemin: "/fr/cette-page-n-existe-pas", rendu: async () => resoudre(await (await import("@/components/not-found/PageIntrouvable")).ContenuIntrouvable({ locale: "fr" })) },
  ];
  // CAPTURES_ECRANS : noms exacts separes par une virgule (meme reglage que capturer.mjs).
  const liste = (process.env.CAPTURES_ECRANS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const inconnus = liste.filter((n) => !ECRANS.some((e) => e.nom === n));
  if (inconnus.length) throw new Error(`Ecran inconnu : ${inconnus.join(", ")}`);

  if (!ESSAI) mkdirSync(SORTIE, { recursive: true });
  const feuille = await feuilles(RACINE);
  const site = pathToFileURL(path.join(RACINE, "public")).href;
  const messages = JSON.parse(readFileSync(path.join(RACINE, "messages/fr.json"), "utf8")) as Record<string, unknown>;
  let ko = 0;
  for (const e of ECRANS.filter((x) => (liste.length ? liste.includes(x.nom) : x.nom.includes(filtre)))) {
    try {
      process.env.CHEMIN_TEST = e.chemin;
      const dedans = await e.rendu();
      const bandeau = await resoudre(<CtaBand />);
      const pied = await resoudre(<Footer />);
      depart = e.etape ? { etape: e.etape } : null;
      rang = -1;
      const erreurs: string[] = [];
      const { prelude } = await prerender(
        <NextIntlClientProvider locale="fr" messages={messages as never} timeZone="Europe/Luxembourg">
          <AppRouterContext.Provider value={ROUTEUR}>
            <PathnameContext.Provider value={e.chemin}>
              <Header />
              <div className="flex min-h-dvh flex-col" style={{ position: "relative", zIndex: 1 }}>
                <main className="flex-1">{dedans}</main>
                {bandeau}
                {pied}
              </div>
            </PathnameContext.Provider>
          </AppRouterContext.Provider>
        </NextIntlClientProvider>,
        { onError: (x) => void erreurs.push(x instanceof Error ? x.message.slice(0, 200) : String(x)) },
      );
      depart = null;
      if (erreurs.length) throw new Error(erreurs.join(" | "));
      // Meme regle que le site (i18n/request.ts), que la doublure des textes n'applique pas.
      let corps = typographie(await new Response(prelude).text());
      // Images : prises sur le disque, jamais sur le reseau ; textes alternatifs et tailles inchanges.
      corps = corps
        .replace(/\s(?:srcSet|srcset|imageSrcSet|imagesrcset)="[^"]*"/g, "")
        .replace(/\/_next\/image\?url=([^&"]+)[^"]*/g, (_, u: string) => decodeURIComponent(u))
        .replace(/(["(])https:\/\/mapaproperty\.lu\/((?:images|brand|logos|icons)\/|[\w-]+\.(?:png|jpg|webp|svg))/g, `$1${site}/$2`)
        .replace(/((?:src|href)=")\/((?:images|brand|logos|icons)\/|[\w-]+\.(?:png|jpg|webp|svg))/g, `$1${site}/$2`)
        .replaceAll(' loading="lazy"', "");
      // Premier visiteur : theme sombre (reglage du site). Theme clair en plus pour l'accueil (logo sapin), l'estimation et les honoraires.
      for (const jour of [false, ...(/^0[1-5]/.test(e.nom) ? [true] : [])]) {
        const nom = `${e.nom}${jour ? "-jour" : ""}`;
        const complet = `<!doctype html><html lang="fr" class="${jour ? "" : "dark"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${nom}</title><style>${feuille.publique}</style></head><body class="min-h-dvh bg-bg text-ink antialiased" style="background-color:var(--ambient-bg)">${corps}</body></html>`;
        if (!ESSAI) writeFileSync(path.join(SORTIE, `${nom}.html`), complet);
        console.log(`OK   ${nom}${ESSAI ? ` (essai, rien n'est ecrit) : ${corps.length} caracteres, bandeau de fin ${corps.includes("data-bandeau-fin") ? "present" : "absent"}` : ""}`);
      }
    } catch (x) {
      ko++;
      depart = null;
      console.log(`FAIL ${e.nom} : ${x instanceof Error ? x.message.slice(0, 500) : String(x)}`);
    }
  }
  process.exit(ko ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
