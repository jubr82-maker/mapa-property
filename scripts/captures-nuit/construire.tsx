// Ecrans de la nuit du 25 dec. 2026, rendus hors ligne avec des donnees
// FAUSSES (« Client Exemple 1 », « exemple1@domaine-test.lu »). Fausse base
// en memoire, aucun reseau, aucun admin reel.
//   node --import tsx scripts/captures-nuit/construire.tsx
//   CAPTURES_DOSSIER=scripts/output/nuit-2026-12-25 node scripts/captures-2b/capturer.mjs
import { as } from "../test-helpers/fake-next";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Socket } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { installFakeSupabase } from "../test-helpers/fake-supabase";

const RACINE = process.cwd();
const SORTIE = path.join(RACINE, "scripts/output/nuit-2026-12-25/html");
const MAINTENANT = Date.now();
const jour = (n: number) => new Date(MAINTENANT + n * 86_400_000).toISOString();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// Toute connexion a un serveur est refusee par ce programme ; seul reste le
// canal local (fichier) de l'outil qui le lance.
const connecter = Socket.prototype.connect;
Socket.prototype.connect = function (this: Socket, ...a: unknown[]) {
  const o = (Array.isArray(a[0]) ? a[0][0] : a[0]) as { path?: string } | undefined;
  if (typeof o === "object" && o?.path) return (connecter as (...x: unknown[]) => Socket).apply(this, a);
  throw new Error("Reseau interdit dans les captures");
} as typeof connecter;

async function main() {
// Aucune cle n'est gardee : toutes les variables du terminal sont retirees, sauf celles du systeme.
const SYSTEME = /^(PATH|HOME|TMPDIR|LANG|LC_[A-Z]+|TZ|TERM|USER|SHELL|PWD|NODE_ENV|CAPTURES_[A-Z]+)$/;
for (const k of Object.keys(process.env)) if (!SYSTEME.test(k)) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
as("admin");
const db = installFakeSupabase();
const { empreinteJeton } = await import("@/lib/email/jetons");
const JETON = "J".repeat(43);
const est = (n: number, delai: string, cree: string) => ({
  id: ID(n), status: "new", locale: "fr", created_at: cree, contact_name: `Client Exemple ${n}`, contact_email: `exemple${n}@domaine-test.lu`, contact_phone: "+352 000 000 001",
  inputs: { commune: "Mamer", type: "maison", bedrooms: 3, delaiVente: delai, relanceAccord: true, relanceAccordLe: cree }, client_output: { price_mid: 890000 },
});
Object.assign(db.tables, {
  properties: [{ id: ID(101), reference: "B-2026-001", slug: "bien-exemple", title_fr: "Maison exemple avec jardin", title_en: "Example house with garden", title_de: "Beispielhaus mit Garten", city: "Mamer", city_commune: "Mamer", country: "LU", price: 890000, bedrooms: 3, property_type: "maison", transaction: "sale", is_published: true, mandate_type: "exclusive" }],
  property_views: Array.from({ length: 64 }, (_, i) => ({ property_id: ID(101), viewed_at: jour(-i) })),
  leads: Array.from({ length: 4 }, (_, i) => ({ id: ID(600 + i), property_ref: "bien-exemple", type: "contact" })),
  crm_contacts: [{ id: ID(201), reference: "C-2026-0001" }],
  vendeur_acces: [{ id: ID(401), property_id: ID(101), contact_id: ID(201), empreinte: empreinteJeton(JETON), cree_le: jour(-10), expire_le: jour(170), revoque_le: null, dernier_acces_le: jour(-1) }],
  vendeur_etapes: [{ property_id: ID(101), texte: "Deux secondes visites sont prévues, puis nous faisons le point ensemble sur le prix.", prevue_le: jour(9).slice(0, 10) }],
  vendeur_visites: [
    { id: ID(301), property_id: ID(101), visite_le: jour(4), statut: "prevue", avis: null, avis_montre_le: null },
    { id: ID(302), property_id: ID(101), visite_le: jour(-6), statut: "faite", avis: "Très belle lumière dans le séjour. La cuisine serait à moderniser.", avis_montre_le: jour(-5) },
    { id: ID(303), property_id: ID(101), visite_le: jour(-8), statut: "faite", avis: "Jardin apprécié, chambres jugées un peu petites.", avis_montre_le: null },
  ],
  vendeur_vues_immotop: [{ property_id: ID(101), vues: 412, releve_le: jour(-9).slice(0, 10) }],
  vendeur_demandes: [{ id: ID(501), acces_id: ID(401), action: "prix", confirmee_le: jour(-0.1), traitee_le: null }],
  estimation_requests: [est(1, "3_mois", jour(-1)), est(2, "annee", jour(-120)), est(3, "valeur_seule", jour(-3))],
  vendeurs_suivi: [], vendeurs_relances: [],
  securite_alertes: [{ id: "1", type: "leak_detected", gravite: "haute", occurrences: 2, ouverte_le: jour(-0.02), vu_le: null, resolu_le: null }],
  push_abonnements: [], reseaux_publications: [],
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

async function css(): Promise<string> {
  const f = path.join(RACINE, "app/globals.css");
  const tw = await postcss([tailwind({ base: RACINE }) as postcss.AcceptedPlugin]).process(readFileSync(f, "utf8"), { from: f });
  const police = (x: string) => pathToFileURL(path.join(RACINE, "public/fonts", x)).href;
  const faces = `@font-face{font-family:"Big Shoulders";src:url("${police("BigShouldersDisplay-Bold.ttf")}");font-weight:500 900}@font-face{font-family:"Archivo";src:url("${police("Archivo-Regular.ttf")}");font-weight:300 500}@font-face{font-family:"Archivo";src:url("${police("Archivo-SemiBold.ttf")}");font-weight:600 900}:root{--font-display:"Big Shoulders";--font-sans:"Archivo"}`;
  const admin = ["app/admin/admin-theme.css", "app/admin/admin-mobile.css", "app/admin/alertes-securite/_components/alertes-securite.css", "app/admin/reseaux/_components/reseaux.css"];
  return [faces, tw.css, ...admin.map((p) => readFileSync(path.join(RACINE, p), "utf8"))].join("\n");
}

type Page = (p: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string>> }) => Promise<ReactNode>;
const page = async (m: Promise<{ default: unknown }>, params: Record<string, string> = {}, searchParams: Record<string, string> = {}) => resoudre(await ((await m).default as Page)({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) }));
const { adminLuPlaces } = await import("@/lib/admin/property-location");
const { WaitlistForm } = await import("@/components/forms/WaitlistForm");
const { ConfirmerAction } = await import("@/components/vendeur/ConfirmerAction");
const espace = import("@/app/[locale]/espace-vendeur/[jeton]/page");

const ECRANS: { nom: string; public?: "fr" | "en" | "de"; rendu: () => Promise<ReactNode> }[] = [
  { nom: "espace-vendeur-fr", public: "fr", rendu: () => page(espace, { locale: "fr", jeton: JETON }) },
  { nom: "espace-vendeur-de", public: "de", rendu: () => page(espace, { locale: "de", jeton: JETON }) },
  { nom: "espace-vendeur-lien-invalide", public: "fr", rendu: () => page(espace, { locale: "fr", jeton: "x" }) },
  { nom: "espace-vendeur-confirmer", public: "fr", rendu: async () => <ConfirmerAction jeton={JETON} /> },
  { nom: "avant-premiere-formulaire-fr", public: "fr", rendu: async () => <WaitlistForm places={adminLuPlaces()} /> },
  { nom: "avant-premiere-formulaire-de", public: "de", rendu: async () => <WaitlistForm places={adminLuPlaces()} /> },
  { nom: "admin-espace-vendeur", rendu: () => page(import("@/app/admin/properties/[id]/espace-vendeur/page"), { id: ID(101) }) },
  { nom: "admin-vendeurs", rendu: () => page(import("@/app/admin/vendeurs/page")) },
  { nom: "admin-rendez-vous-vendeur", rendu: () => page(import("@/app/admin/rendez-vous-vendeur/page"), {}, { bien: ID(101) }) },
  { nom: "admin-parcours-estimation", rendu: () => page(import("@/app/admin/estimations/parcours/page")) },
  { nom: "admin-prix-annonces", rendu: () => page(import("@/app/admin/estimations/prix-annonces/page")) },
  { nom: "admin-alertes-securite", rendu: () => page(import("@/app/admin/alertes-securite/page")) },
  { nom: "admin-en-cas-de-fuite", rendu: () => page(import("@/app/admin/alertes-securite/fuite/page")) },
  { nom: "admin-reseaux", rendu: () => page(import("@/app/admin/reseaux/page")) },
  { nom: "admin-reseaux-publication", rendu: () => page(import("@/app/admin/reseaux/[cle]/page"), { cle: "carrousel_vendeurs-mamer" }) },
];

mkdirSync(SORTIE, { recursive: true });
const feuille = await css();
let ko = 0;
for (const e of ECRANS) {
  try {
    const l = e.public ?? "fr";
    const messages = JSON.parse(readFileSync(path.join(RACINE, `messages/${l}.json`), "utf8")) as Record<string, unknown>;
    const contenu = await e.rendu();
    const corps = renderToStaticMarkup(
      <NextIntlClientProvider locale={l} messages={messages as never} timeZone="Europe/Luxembourg">
        {e.public ? <main className="mx-auto max-w-[1100px] bg-bg text-ink">{contenu}</main> : <div data-admin-shell data-fond="gris" className="min-h-dvh bg-bg"><main data-admin-main className="mx-auto min-w-0 max-w-[1100px] px-4 pb-24 pt-5 md:px-8 md:py-10">{contenu}</main></div>}
      </NextIntlClientProvider>,
    );
    writeFileSync(path.join(SORTIE, `${e.nom}.html`), `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e.nom}</title><style>${feuille}</style></head><body${e.public ? "" : " data-admin"} class="min-h-dvh bg-bg text-ink antialiased">${corps}</body></html>`);
    console.log(`OK   ${e.nom}`);
  } catch (x) {
    ko++;
    console.log(`FAIL ${e.nom} : ${x instanceof Error ? x.message.slice(0, 300) : String(x)}`);
  }
}
process.exit(ko ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
