// Ecrans de la nuit du 27 dec. 2026, rendus hors ligne avec des donnees
// FAUSSES (« Client Exemple 1 », « exemple1@domaine-test.lu »). Fausse base en
// memoire, aucun reseau, aucun admin reel, aucun .env.local.
//   node --import tsx scripts/captures-nuit/construire-1227.tsx
//   CAPTURES_DOSSIER=docs/nuit-2026-12-27/captures node scripts/captures-2b/capturer.mjs
import { as } from "../test-helpers/fake-next";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { installFakeSupabase } from "../test-helpers/fake-supabase";

const RACINE = process.cwd();
const SORTIE = path.join(RACINE, "docs/nuit-2026-12-27/captures/html");
const filtre = process.argv[2] ?? "";
const MAINTENANT = Date.now();
const dans = (heures: number) => new Date(MAINTENANT + heures * 3_600_000).toISOString();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const rien = () => {};
const ROUTEUR = { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien, hmrRefresh: rien } as never;

async function main() {
  for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "OUTLOOK_BROUILLONS_ACTIF"]) delete process.env[k];
  process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  as("admin");
  const db = installFakeSupabase();
  const { preparerAvis, REGLAGES_VIDES } = await import("@/lib/estimation/avis");
  const { encryptField } = await import("@/lib/security/field-crypto");
  const { QUIZ_EXEMPLE } = await import("@/lib/quiz/quiz");
  const { imageQuiz } = await import("@/lib/quiz/image");
  const { luxembourgIsoDate } = await import("@/lib/datetime");
  const jour = (n: number) => luxembourgIsoDate(new Date(MAINTENANT + n * 86_400_000));
  const bien = {
    type: "appartement", commune: "Steinfort", locality: "Steinfort", adresseBien: "1 Rue Fictive, Steinfort", livingSurface: 85, condition: "good", energy: "D", bedrooms: 2, bathrooms: 1, floorType: "middle",
    lift: true, terraceArea: 12, caveArea: 6, closedGarages: 1, year: 2004, prixAchat: 380000, anneeAchat: 2012, delaiVente: "3_mois", replyLang: "fr", works: [{ category: "cuisine", year: 2019 }], origine: { campagne: "lien-abc2345", lien: "abc2345" },
  };
  const avis = preparerAvis(bien, REGLAGES_VIDES, { annee: 2026 })!;
  const { contenu, bonne, source } = QUIZ_EXEMPLE;
  const publication = (n: number, x: Record<string, unknown>) => ({ id: ID(n), code: `abc234${n % 10}`, quiz_id: null, titre: "", format: "carrousel", langue: "fr", mode: "business_suite", jour: jour(0), heure: "18:00", etapes: [], publiee_le: null, resultats: null, resultats_le: null, ...x });
  const semaines = Array.from({ length: 8 }, (_, i) => ({ code: "abc2341", jour: jour(-7 * i), nombre: [12, 18, 9, 14, 6, 3, 5, 2][i] }));
  const clientAvis = (n: number, x: Record<string, unknown> = {}) => ({ estimation_id: ID(n), avis, langue: "fr", statut: "a_faire", recu_le: dans(-20), echeance: dans(3.6), valide_le: null, ...x });
  Object.assign(db.tables, {
    estimation_requests: [{ id: ID(1), status: "new", locale: "fr", consent: true, engine: "evs_5_methods", created_at: dans(-20), updated_at: dans(-20), contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", contact_phone: "+352 000 000 001", notes: null, inputs: bien, client_output: null, internal_output: null, origine: "lien-abc2341", attribution: null }],
    estimation_avis: [clientAvis(1), clientAvis(2, { avis: { ...avis, type: "maison", commune: "Mamer" }, echeance: dans(20), statut: "brouillon_outlook" }), clientAvis(3, { avis: { ...avis, commune: "Kehlen" }, statut: "envoye", valide_le: dans(0) })],
    reglages_prix: [{ genre: "commune", cle: "Steinfort", valeur: 2 }],
    reglages_prix_historique: [
      { id: 2, genre: "commune", cle: "Steinfort", ancienne: 0, nouvelle: 2, motif: "Motif fictif", change_le: dans(-30) },
      { id: 1, genre: "ponderation", cle: "ascenseur.oui", ancienne: 0, nouvelle: 3, motif: null, change_le: dans(-60) },
    ],
    prix_officiels_imports: [{ id: ID(50), genre: "appartement", periode: "Période fictive 2026", source: "Fichier fictif", fichier: "prix-fictifs.csv", nombre: 2, importe_le: dans(-48) }],
    prix_officiels_lignes: [{ import_id: ID(50), commune: "Steinfort", prix: 7777 }],
    quiz: [
      { id: ID(10), code: "exemple-fictif-abcd", statut: "valide", contenu, bonne, source, cree_le: dans(-90) },
      { id: ID(11), code: "exemple-fictif-efgh", statut: "brouillon", contenu: { ...contenu, fr: { ...contenu.fr, question: "Deuxième exemple fictif\u00a0: de quelle couleur est la porte inventée\u00a0?" } }, bonne: 0, source: "", cree_le: dans(-100) },
    ],
    publications_semaine: [
      publication(21, { titre: "Carrousel fictif", etapes: ["telecharger"] }),
      publication(22, { quiz_id: ID(10), format: "story_quiz", mode: "instagram_main", heure: "08:00", jour: jour(0), etapes: ["telecharger", "copier", "publier"], publiee_le: dans(-2) }),
      publication(23, { titre: "Reel fictif", format: "reel", jour: jour(-7), etapes: ["telecharger", "copier", "publier"], publiee_le: dans(-168) }),
      publication(24, { quiz_id: ID(10), format: "story_quiz", mode: "instagram_main", jour: jour(-8), publiee_le: dans(-190), resultats: { pcts: [20, 55, 25] } }),
    ],
    liens_clics: semaines,
    leads: Array.from({ length: 3 }, (_, i) => ({ id: ID(600 + i), type: "contact", created_at: dans(-10) })),
    crm_affaires: [{ id: ID(70), reference: "AF-2026-0001", statut: "en_cours", date_compromis_prevue: jour(3) }],
    kyc_dossiers: [{ id: ID(71), reference: "KYC-2026-0001", decision: null }],
    admin_taches: [{ id: ID(80), libelle: encryptField("Rappeler Client Exemple 1", { context: "admin_taches.libelle" }), cree_le: dans(-3), faite_le: null }],
    admin_taches_cochees: [{ cle: "kyc:KYC-2026-0001", jour: jour(0) }],
    securite_alertes: [{ id: "1", type: "leak_detected", gravite: "haute", occurrences: 2, ouverte_le: dans(-1), vu_le: null, resolu_le: null }],
    reseaux_publications: [], push_abonnements: [], properties: [], email_modeles_textes: [],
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
  const page = async (m: Promise<{ default: unknown }>, params: Record<string, string> = {}, searchParams: Record<string, string> = {}) => resoudre(await ((await m).default as Page)({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) }));

  async function css(): Promise<string> {
    const f = path.join(RACINE, "app/globals.css");
    const tw = await postcss([tailwind({ base: RACINE }) as postcss.AcceptedPlugin]).process(readFileSync(f, "utf8"), { from: f });
    const police = (x: string) => pathToFileURL(path.join(RACINE, "public/fonts", x)).href;
    const faces = `@font-face{font-family:"Big Shoulders";src:url("${police("BigShouldersDisplay-Bold.ttf")}");font-weight:500 900}@font-face{font-family:"Archivo";src:url("${police("Archivo-Regular.ttf")}");font-weight:300 500}@font-face{font-family:"Archivo";src:url("${police("Archivo-SemiBold.ttf")}");font-weight:600 900}:root{--font-display:"Big Shoulders";--font-sans:"Archivo"}`;
    const admin = ["app/admin/admin-tailwind.css", "app/admin/admin-theme.css", "app/admin/admin-mobile.css", "app/admin/admin-menu.css", "app/admin/nuit.css", "app/admin/emails/_components/emails.css", "app/admin/alertes-securite/_components/alertes-securite.css", "app/admin/reseaux/_components/reseaux.css"];
    return [faces, tw.css, ...admin.map((p) => readFileSync(path.join(RACINE, p), "utf8"))].join("\n");
  }

  const { AdminNavProvider } = await import("@/components/admin/AdminNavProvider");
  const { AdminSidebar } = await import("@/components/admin/AdminSidebar");
  const { QuizReponse } = await import("@/components/quiz/QuizReponse");
  const quizPublic = (locale: string) => page(import("@/app/[locale]/quiz/[code]/page"), { locale, code: "exemple-fictif-abcd" });
  const reglages = (partie: string) => page(import("@/app/admin/reglages-prix/page"), {}, { partie });
  const ECRANS: { nom: string; public?: "fr" | "en" | "de"; chemin?: string; rendu: () => Promise<ReactNode> }[] = [
    { nom: "aujourdhui", chemin: "/admin", rendu: () => page(import("@/app/admin/page")) },
    { nom: "avis-de-valeur", chemin: "/admin/estimations", rendu: () => page(import("@/app/admin/estimations/[id]/page"), { id: ID(1) }) },
    { nom: "reglages-communes", chemin: "/admin/reglages-prix", rendu: () => reglages("communes") },
    { nom: "reglages-criteres", chemin: "/admin/reglages-prix", rendu: () => reglages("criteres") },
    { nom: "reglages-import", chemin: "/admin/reglages-prix", rendu: () => reglages("import") },
    { nom: "reglages-historique", chemin: "/admin/reglages-prix", rendu: () => reglages("historique") },
    { nom: "signature-fr", chemin: "/admin/emails", rendu: () => page(import("@/app/admin/emails/signature/page"), {}, { langue: "fr" }) },
    { nom: "modele-outlook", chemin: "/admin/emails", rendu: () => page(import("@/app/admin/emails/modeles/[id]/[langue]/page"), { id: "suivi-demande", langue: "fr" }) },
    { nom: "quiz-liste", chemin: "/admin/reseaux", rendu: () => page(import("@/app/admin/reseaux/quiz/page")) },
    { nom: "quiz-un", chemin: "/admin/reseaux", rendu: () => page(import("@/app/admin/reseaux/quiz/[id]/page"), { id: "exemple" }) },
    { nom: "quiz-nouveau", chemin: "/admin/reseaux", rendu: () => page(import("@/app/admin/reseaux/quiz/[id]/page"), { id: "nouveau" }) },
    { nom: "semaine", chemin: "/admin/reseaux", rendu: () => page(import("@/app/admin/reseaux/semaine/page")) },
    { nom: "reseaux-et-leads", chemin: "/admin/reseaux-leads", rendu: () => page(import("@/app/admin/reseaux-leads/page")) },
    { nom: "public-quiz-fr", public: "fr", rendu: () => quizPublic("fr") },
    { nom: "public-quiz-de", public: "de", rendu: () => quizPublic("de") },
    { nom: "public-quiz-reponse", public: "fr", rendu: async () => <div className="px-6 py-10"><QuizReponse reponses={contenu.fr.reponses} bonne={bonne} explication={contenu.fr.explication} source={source} choixInitial={0} /></div> },
    { nom: "public-estimateur-fr", public: "fr", rendu: () => page(import("@/app/[locale]/services/estimer/page"), { locale: "fr" }) },
    { nom: "public-estimateur-de", public: "de", rendu: () => page(import("@/app/[locale]/services/estimer/page"), { locale: "de" }) },
  ];

  mkdirSync(SORTIE, { recursive: true });
  const feuille = await css();
  const site = pathToFileURL(path.join(RACINE, "public")).href;
  let ko = 0;
  for (const e of ECRANS.filter((x) => x.nom.includes(filtre))) {
    try {
      const l = e.public ?? "fr";
      const messages = JSON.parse(readFileSync(path.join(RACINE, `messages/${l}.json`), "utf8")) as Record<string, unknown>;
      const dedans = await e.rendu();
      const cadre = e.public ? (
        <main className="bg-bg text-ink">{dedans}</main>
      ) : (
        <AdminNavProvider initialDisposition={null} disponible initialCounts={{ leads: 3, affaires: 1 }} initialSecurite={{ etat: "alerte", alertes: 1, precedente: null }} compte="Compte Exemple" masquees={[]} initialFond="gris">
          <div data-admin-shell data-fond="gris" className="min-h-dvh bg-bg md:grid md:grid-cols-[260px_1fr]">
            <div className="hidden md:block"><AdminSidebar /></div>
            <main data-admin-main className="min-w-0 flex-1 px-4 pb-24 pt-5 md:px-8 md:py-10">{dedans}</main>
          </div>
        </AdminNavProvider>
      );
      let corps = renderToStaticMarkup(
        <NextIntlClientProvider locale={l} messages={messages as never} timeZone="Europe/Luxembourg">
          <AppRouterContext.Provider value={ROUTEUR}>
            <PathnameContext.Provider value={e.chemin ?? `/${l}`}>{cadre}</PathnameContext.Provider>
          </AppRouterContext.Provider>
        </NextIntlClientProvider>,
      );
      // Images de l'admin et du site public : prises sur le disque ou dessinees ici, jamais sur le reseau.
      for (const [url, langue, piece] of corps.matchAll(/\/admin\/reseaux\/quiz\/exemple\/image\/(\w+)\/(\w+)/g)) {
        const png = Buffer.from(await imageQuiz(QUIZ_EXEMPLE, langue as never, piece as never).arrayBuffer());
        corps = corps.replaceAll(`src="${url}"`, `src="data:image/png;base64,${png.toString("base64")}"`);
      }
      corps = corps.replace(/(src=(?:"|&quot;))https:\/\/mapaproperty\.lu\//g, `$1${site}/`).replaceAll("<details", "<details open");
      writeFileSync(path.join(SORTIE, `${e.nom}.html`), `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e.nom}</title><style>${feuille}</style></head><body${e.public ? "" : " data-admin"} class="min-h-dvh bg-bg text-ink antialiased">${corps}</body></html>`);
      console.log(`OK   ${e.nom}`);
    } catch (x) {
      ko++;
      console.log(`FAIL ${e.nom} : ${x instanceof Error ? x.message.slice(0, 300) : String(x)}`);
    }
  }
  process.exit(ko ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
