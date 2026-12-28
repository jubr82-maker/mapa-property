// Back-office range et explique (nuit du 28 dec. 2026), rendu hors ligne avec
// des donnees FAUSSES (« Client Exemple 1 », « exemple1@domaine-test.lu »).
// Fausse base en memoire, aucun reseau, aucun admin reel, aucun .env.local.
//   node --import tsx scripts/captures-nuit/construire-1228.tsx
//   CAPTURES_DOSSIER=docs/nuit-2026-12-28/captures node scripts/captures-2b/capturer.mjs
// CAPTURES_ESSAI=oui : fabrique tout en memoire, sans ecrire aucun fichier.
import { as } from "../test-helpers/fake-next";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Socket } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { NextIntlClientProvider } from "next-intl";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { installFakeSupabase } from "../test-helpers/fake-supabase";
import { lignesTarifs } from "../test-helpers/tarifs";
import { feuilles } from "./feuille";

const RACINE = process.cwd();
/** CAPTURES_DOSSIER : meme reglage que capturer.mjs. */
const SORTIE = path.join(RACINE, process.env.CAPTURES_DOSSIER ?? "docs/nuit-2026-12-28/captures", "html");
const ESSAI = process.env.CAPTURES_ESSAI === "oui";
const dans = (heures: number) => new Date(Date.now() + heures * 3_600_000).toISOString();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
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

// Remarque de React sur les listes, propre au rendu en deux temps d'ici : sans interet pour les captures.
const erreurs = console.error;
console.error = (...a: unknown[]) => (String(a[0]).includes('unique "key" prop') ? undefined : erreurs(...a));

async function main() {
  // Aucune cle n'est gardee : toutes les variables du terminal sont retirees, sauf celles du systeme.
  const SYSTEME = /^(PATH|HOME|TMPDIR|LANG|LC_[A-Z]+|TZ|TERM|USER|SHELL|PWD|NODE_ENV|CAPTURES_[A-Z]+)$/;
  for (const k of Object.keys(process.env)) if (!SYSTEME.test(k)) delete process.env[k];
  process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  as("admin");
  const db = installFakeSupabase();
  const { preparerAvis, REGLAGES_VIDES } = await import("@/lib/estimation/avis");
  const bien = {
    type: "appartement", commune: "Steinfort", locality: "Steinfort", adresseBien: "1 Rue Fictive, Steinfort", livingSurface: 85, condition: "good", energy: "D", bedrooms: 2, bathrooms: 1, floorType: "middle",
    lift: true, terraceArea: 12, caveArea: 6, closedGarages: 1, year: 2004, prixAchat: 380000, anneeAchat: 2012, delaiVente: "3_mois", replyLang: "fr", works: [],
  };
  const avis = preparerAvis(bien, REGLAGES_VIDES, { annee: 2026 })!;
  const demande = (n: number, x: Record<string, unknown>, statut = "new") => ({ id: ID(n), status: statut, locale: "fr", consent: true, engine: "evs_5_methods", created_at: dans(-n), updated_at: dans(-n), contact_name: `Client Exemple ${n}`, contact_email: `exemple${n}@domaine-test.lu`, contact_phone: "+352 000 000 001", notes: null, inputs: { ...bien, ...x }, client_output: null, internal_output: null, origine: null, attribution: null });
  const payante = { visiteDemandee: true, visiteTarif: { ht: 350, tva: 17 }, visiteTarifTexte: "Texte fictif accepté.", visiteTarifAccepteLe: dans(-4) };
  Object.assign(db.tables, {
    estimation_requests: [demande(1, { visiteDemandee: true }), demande(4, { delaiVente: "succession", ...payante }), demande(5, { delaiVente: "separation", ...payante }), demande(7, { delaiVente: "valeur_seule", visiteDemandee: false })],
    estimation_envois: [],
    estimation_envois_journal: [],
    estimation_raisons_journal: [],
    estimation_visite_journal: [
      { id: 1, estimation_id: ID(5), evenement: "facturee", numero_facture: "2026-0001", le: dans(-3) },
      { id: 2, estimation_id: ID(5), evenement: "paye", numero_facture: null, le: dans(-1) },
    ],
    estimation_avis: [1, 4, 5, 7].map((n) => ({ estimation_id: ID(n), avis, langue: "fr", statut: n === 5 ? "envoye" : "a_faire", recu_le: dans(-20), echeance: dans(3 + n), valide_le: n === 5 ? dans(-2) : null })),
    reglages_prix: lignesTarifs(),
    reglages_prix_historique: [],
    reseaux_publications: [],
    publications_semaine: [],
    liens_clics: [],
    quiz: [],
  });

  // Composants serveur asynchrones : resolus ici, puis rendus en HTML statique.
  type Props = Record<string, unknown> & { children?: ReactNode };
  async function resoudre(n: ReactNode): Promise<ReactNode> {
    if (Array.isArray(n)) return Promise.all(n.map(resoudre)) as Promise<ReactNode>;
    if (!isValidElement(n)) return n;
    const e = n as ReactElement<Props>;
    if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction") return resoudre(await (e.type as unknown as (p: Props) => Promise<ReactNode>)(e.props));
    const c: Record<string, ReactNode> = {};
    for (const [k, v] of Object.entries(e.props)) if (isValidElement(v) || (Array.isArray(v) && v.some((x) => isValidElement(x)))) c[k] = await resoudre(v as ReactNode);
    return Object.keys(c).length ? cloneElement(e, c) : e;
  }
  type Page = (p: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string>> }) => Promise<ReactNode>;
  const page = async (m: Promise<{ default: unknown }>, params: Record<string, string> = {}) => resoudre(await ((await m).default as Page)({ params: Promise.resolve(params), searchParams: Promise.resolve({}) }));

  const { AdminNavProvider } = await import("@/components/admin/AdminNavProvider");
  const { AdminLogoutButton } = await import("@/components/admin/AdminLogoutButton");
  const { AdminMobileHeader, AdminMobileNav } = await import("@/components/admin/AdminMobileNav");
  const { AdminSidebar } = await import("@/components/admin/AdminSidebar");
  const { AdminMenu } = await import("@/components/admin/menu/AdminMenu");
  const { entreesRecherche } = await import("@/lib/admin/aide/recherche");
  const { MENU_RESPONSABLES } = await import("@/components/admin/admin-menu");
  const PUBLICATION = "prix_question-mamer";

  const ECRANS: { nom: string; chemin: string; tiroir?: true; fenetre?: true; rendu: () => Promise<ReactNode> }[] = [
    { nom: "rubrique-estimations", chemin: "/admin/rubrique/estimations-et-mandats", rendu: () => page(import("@/app/admin/rubrique/[nom]/page"), { nom: "estimations-et-mandats" }) },
    { nom: "estimations", chemin: "/admin/estimations", rendu: () => page(import("@/app/admin/estimations/page")) },
    { nom: "premiers-pas", chemin: "/admin/premiers-pas", rendu: () => page(import("@/app/admin/premiers-pas/page")) },
    { nom: "lexique", chemin: "/admin/lexique", rendu: () => page(import("@/app/admin/lexique/page")) },
    { nom: "publication", chemin: `/admin/reseaux/${PUBLICATION}`, rendu: () => page(import("@/app/admin/reseaux/[cle]/page"), { cle: PUBLICATION }) },
    { nom: "menu-telephone", chemin: "/admin/estimations", tiroir: true, rendu: async () => null },
    // Menu d'ordinateur a la taille exacte de la fenetre (1440 x 900) : la photo ne montre que ce que l'ecran montre.
    { nom: "menu-ordinateur", chemin: "/admin/estimations", fenetre: true, rendu: () => page(import("@/app/admin/estimations/page")) },
  ];
  const liste = (process.env.CAPTURES_ECRANS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const inconnus = liste.filter((n) => !ECRANS.some((e) => e.nom === n));
  if (inconnus.length) throw new Error(`Ecran inconnu : ${inconnus.join(", ")}`);

  if (!ESSAI) mkdirSync(SORTIE, { recursive: true });
  const feuille = await feuilles(RACINE);
  const site = pathToFileURL(path.join(RACINE, "public")).href;
  const messages = JSON.parse(readFileSync(path.join(RACINE, "messages/fr.json"), "utf8")) as Record<string, unknown>;
  let ko = 0;
  for (const e of ECRANS.filter((x) => !liste.length || liste.includes(x.nom))) {
    try {
      const dedans = await e.rendu();
      const cadre = e.tiroir ? (
        // Le menu du telephone tel que AdminMobileNav l'ouvre, deroule en entier pour la photo.
        <div data-admin-menu className="km-tiroir" style={{ position: "static", height: "auto", maxHeight: "none", width: "100%" }}><AdminMenu /></div>
      ) : (
        <div data-admin-shell data-fond="gris" className="min-h-dvh bg-bg md:grid md:grid-cols-[260px_1fr]" style={e.fenetre ? { height: "100dvh", overflow: "hidden" } : undefined}>
          <div className="hidden md:block"><AdminSidebar /></div>
          <div className="flex min-h-dvh min-w-0 flex-col">
            <AdminMobileHeader />
            <header className="hidden items-center justify-between border-b border-gold bg-ink px-8 py-4 text-bg md:flex">
              <span className="font-display text-xl font-bold uppercase tracking-[0.15em]">{(messages.admin_nav as { header_title: string }).header_title}</span>
              <div className="flex items-center gap-4 text-sm">
                <span className="font-mono text-xs uppercase tracking-[0.2em] text-bg/70">exemple1@domaine-test.lu</span>
                <AdminLogoutButton />
              </div>
            </header>
            <main data-admin-main className="min-w-0 flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 md:px-8 md:py-10">{dedans}</main>
            <AdminMobileNav />
          </div>
        </div>
      );
      const rates: string[] = [];
      const { prelude } = await prerender(
        <NextIntlClientProvider locale="fr" messages={messages as never} timeZone="Europe/Luxembourg">
          <AppRouterContext.Provider value={ROUTEUR}>
            <PathnameContext.Provider value={e.chemin}>
              <AdminNavProvider initialDisposition={null} disponible initialCounts={{ leads: 2, kyc_files: 2, estimations: 1 }} initialSecurite={{ etat: "ok", alertes: 0, precedente: null }} compte="Compte Exemple" masquees={MENU_RESPONSABLES} recherche={entreesRecherche(false)} initialFond="gris">
                {cadre}
              </AdminNavProvider>
            </PathnameContext.Provider>
          </AppRouterContext.Provider>
        </NextIntlClientProvider>,
        { onError: (x) => void rates.push(x instanceof Error ? x.message.slice(0, 200) : String(x)) },
      );
      if (rates.length) throw new Error(rates.join(" | "));
      let corps = await new Response(prelude).text();
      // Images des publications : dessinees ici, jamais lues sur le reseau.
      const { imagePublication } = await import("@/lib/reseaux/image");
      const { chargerPublication, contenuEffectif } = await import("@/lib/reseaux/publications");
      const { supabaseService } = await import("@/lib/supabase-service");
      for (const [url] of corps.matchAll(/\/admin\/reseaux\/image\/[^"&]+(?:&amp;[^"&]+)*/g)) {
        const m = /\/image\/([^/]+)\/(\w+)\/(\w+)\/(\d+)/.exec(url);
        if (!m) continue;
        const { p } = await chargerPublication(supabaseService(), m[1]);
        if (!p) continue;
        const png = Buffer.from(await imagePublication({ modele: p.modele, contenu: contenuEffectif(p, m[2] as never), format: m[3] as never, n: Number(m[4]), valide: false }).arrayBuffer());
        corps = corps.replaceAll(`src="${url}"`, `src="data:image/png;base64,${png.toString("base64")}"`);
      }
      corps = corps.replace(/(src=")\/((?:images|brand|logos|icons)\/|[\w-]+\.(?:png|jpg|webp|svg))/g, `$1${site}/$2`);
      const complet = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e.nom}</title><style>${feuille.admin}</style></head><body data-admin class="min-h-dvh bg-bg text-ink antialiased">${corps}</body></html>`;
      if (!ESSAI) writeFileSync(path.join(SORTIE, `${e.nom}.html`), complet);
      console.log(`OK   ${e.nom}${ESSAI ? ` (essai, rien n'est ecrit) : ${corps.length} caracteres` : ""}`);
    } catch (x) {
      ko++;
      console.log(`FAIL ${e.nom} : ${x instanceof Error ? x.message.slice(0, 400) : String(x)}`);
    }
  }
  process.exit(ko ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
