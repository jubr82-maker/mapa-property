// Ecrans de la nuit du 27 dec. 2026, rendus hors ligne avec des donnees
// FAUSSES (« Client Exemple 1 », « exemple1@domaine-test.lu »). Fausse base en
// memoire, aucun reseau, aucun admin reel, aucun .env.local.
//   node --import tsx scripts/captures-nuit/construire-1227.tsx
//   CAPTURES_DOSSIER=docs/nuit-2026-12-27/captures node scripts/captures-2b/capturer.mjs
import { as } from "../test-helpers/fake-next";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Socket } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { feuilles } from "./feuille";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { installFakeSupabase } from "../test-helpers/fake-supabase";
import { lignesTarifs, TARIFS } from "../test-helpers/tarifs";

const RACINE = process.cwd();
const SORTIE = path.join(RACINE, "docs/nuit-2026-12-27/captures/html");
const filtre = process.argv[2] ?? "";
/** CAPTURES_ECRANS : noms exacts, separes par une virgule. Vide : tous, ou le filtre donne en argument. */
const LISTE = (process.env.CAPTURES_ECRANS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
/** CAPTURES_ESSAI=oui : fabrique tout en memoire, sans ecrire aucun fichier. */
const ESSAI = process.env.CAPTURES_ESSAI === "oui";
const MAINTENANT = Date.now();
const dans = (heures: number) => new Date(MAINTENANT + heures * 3_600_000).toISOString();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const rien = () => {};
const ROUTEUR = { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien, hmrRefresh: rien } as never;

// Toute connexion a un serveur (adresse et port) est refusee par ce programme ;
// seul reste permis le canal local (fichier) de l'outil qui le lance.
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
  // Aucune cle n'est gardee : TOUTES les variables du terminal sont retirees, sauf
  // celles du systeme. Celles de Supabase recoivent ensuite des valeurs fausses (fake-supabase.ts).
  const SYSTEME = /^(PATH|HOME|TMPDIR|LANG|LC_[A-Z]+|TZ|TERM|USER|SHELL|PWD|NODE_ENV|CAPTURES_[A-Z]+)$/;
  for (const k of Object.keys(process.env)) if (!SYSTEME.test(k)) delete process.env[k];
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
  // Les deux parcours dans l'admin : vente (visite gratuite), convenance non payee, convenance payee, sur devis.
  const demande = (n: number, x: Record<string, unknown>) => ({ id: ID(n), status: "new", locale: "fr", consent: true, engine: "evs_5_methods", created_at: dans(-n), updated_at: dans(-n), contact_name: `Client Exemple ${n}`, contact_email: `exemple${n}@domaine-test.lu`, contact_phone: "+352 000 000 001", notes: null, inputs: { ...bien, origine: undefined, ...x }, client_output: null, internal_output: null, origine: null, attribution: null });
  const payante = { visiteDemandee: true, visiteTarif: { ht: 350, tva: 17 }, visiteTarifTexte: "J'accepte le tarif de 350 € HT + TVA 17 % pour la visite et le rapport écrit. Une facture vous sera adressée.", visiteTarifAccepteLe: dans(-4) };
  const { contenu, bonne, source } = QUIZ_EXEMPLE;
  const publication = (n: number, x: Record<string, unknown>) => ({ id: ID(n), code: `abc234${n % 10}`, quiz_id: null, titre: "", format: "carrousel", langue: "fr", mode: "business_suite", jour: jour(0), heure: "18:00", etapes: [], publiee_le: null, resultats: null, resultats_le: null, ...x });
  const semaines = Array.from({ length: 8 }, (_, i) => ({ code: "abc2341", jour: jour(-7 * i), nombre: [12, 18, 9, 14, 6, 3, 5, 2][i] }));
  const clientAvis = (n: number, x: Record<string, unknown> = {}) => ({ estimation_id: ID(n), avis, langue: "fr", statut: "a_faire", recu_le: dans(-20), echeance: dans(3.6), valide_le: null, ...x });
  Object.assign(db.tables, {
    estimation_requests: [{ id: ID(1), status: "new", locale: "fr", consent: true, engine: "evs_5_methods", created_at: dans(-20), updated_at: dans(-20), contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", contact_phone: "+352 000 000 001", notes: null, inputs: { ...bien, visiteDemandee: true }, client_output: null, internal_output: null, origine: "lien-abc2341", attribution: null },
      demande(4, { delaiVente: "succession", ...payante }), demande(5, { delaiVente: "separation", ...payante }), demande(6, { delaiVente: "banque", type: "terrain", landSurface: 600, visiteDemandee: true, visiteSurDevis: true }), demande(7, { delaiVente: "valeur_seule", visiteDemandee: false }), demande(8, { delaiVente: undefined }), demande(9, { delaiVente: "banque", ...payante })],
    estimation_envois: [{ estimation_id: ID(5), genre: "rapport", etat: "envoye", le: dans(-1) }, { estimation_id: ID(2), genre: "avis", etat: "brouillon", le: dans(-2) }, { estimation_id: ID(4), genre: "avis", etat: "non_confirme", le: dans(-1) }],
    // Corrections n° 5 : jamais de saut. 5 : facturee puis payee ; 9 : facturee, pas encore payee.
    estimation_visite_journal: [
      { id: 1, estimation_id: ID(5), evenement: "facturee", numero_facture: "2026-0001", le: dans(-3) },
      { id: 2, estimation_id: ID(5), evenement: "paye", numero_facture: null, le: dans(-1) },
      { id: 3, estimation_id: ID(9), evenement: "facturee", numero_facture: "2026-0002", le: dans(-2) },
    ],
    estimation_avis: [clientAvis(4, { echeance: dans(6) }), clientAvis(1), clientAvis(2, { avis: { ...avis, type: "maison", commune: "Mamer" }, echeance: dans(20), statut: "brouillon_outlook" }), clientAvis(3, { avis: { ...avis, commune: "Kehlen" }, statut: "envoye", valide_le: dans(0) })],
    // Corrections n° 3 : envoi non confirme, raison changee, tarifs lus dans la base (aucun tarif de secours).
    estimation_envois_journal: [],
    estimation_raisons_journal: [{ id: 1, estimation_id: ID(4), ancienne: "valeur_seule", nouvelle: "succession", le: dans(-3) }],
    reglages_prix: [{ genre: "commune", cle: "Steinfort", valeur: 2 }, ...lignesTarifs()],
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

  const { AdminNavProvider } = await import("@/components/admin/AdminNavProvider");
  const { AdminLogoutButton } = await import("@/components/admin/AdminLogoutButton");
  const { AdminMobileHeader, AdminMobileNav } = await import("@/components/admin/AdminMobileNav");
  const { AdminSidebar } = await import("@/components/admin/AdminSidebar");
  const { QuizReponse } = await import("@/components/quiz/QuizReponse");
  const quizPublic = (locale: string) => page(import("@/app/[locale]/quiz/[code]/page"), { locale, code: "exemple-fictif-abcd" });
  const reglages = (partie: string) => page(import("@/app/admin/reglages-prix/page"), {}, { partie });

  // Questionnaire d'estimation, chaque question avec des reponses fictives. Le
  // composant du site n'est pas modifie : ce programme donne seulement les
  // valeurs de depart de ses etats (reponses, ecran, confirmation).
  const Q = await import("@/components/forms/estimate-questionnaire-logic");
  const { EstimateQuestionnaire } = await import("@/components/forms/EstimateQuestionnaire");
  const { textesEstimation } = await import("@/lib/estimation/avis-textes");
  const LIEUX = (await import("@/lib/estimation/coverage")).getLuxembourgPlaces();
  type Depart = { etat: Partial<import("@/components/forms/estimate-questionnaire-logic").QState>; etape: import("@/components/forms/estimate-questionnaire-logic").StepId; envoye?: { delaiHeures: 24 | 48 } };
  let depart: Depart | null = null;
  let rang = -1;
  const react = createRequire(import.meta.url)("react") as { useState: (x: unknown) => unknown };
  const etatDeReact = react.useState;
  react.useState = (x) => {
    rang = x === Q.INITIAL_STATE ? 0 : rang < 0 || rang > 4 ? -1 : rang + 1;
    if (!depart) return etatDeReact(x);
    return etatDeReact(rang === 0 ? { ...Q.INITIAL_STATE, ...depart.etat } : rang === 1 ? depart.etape : rang === 4 ? depart.envoye ?? null : x);
  };
  const lieu = { locality: "Steinfort", commune: "Steinfort" };
  const logement = { ...lieu, bedrooms: "3", bathrooms: "2", year: "1998", condition: "good" as const, worksDone: "oui" as const, works: { cuisine: { year: "2019", amount: "" } }, worksFuture: "oui" as const, futureCats: ["toiture" as const], futureAmount: "20000", energy: "D" as const, outdoorPick: "terrasse,jardin", terrace: "20", garden: "150", parkingPick: "interieur", prixAchat: "380000", anneeAchat: "2012" };
  const maison = { ...logement, type: "maison" as const, livingSurface: "165", houseKind: "jumelee" as const, landAres: "4,5", basementKind: "amenage" as const, basement: "40" };
  const appartement = { ...logement, type: "appartement" as const, livingSurface: "85", floorType: "middle" as const, totalFloors: "4", lift: true, vefa: false, atypicalType: "standard" as const };
  const terrain = { ...lieu, type: "terrain" as const, landAres: "6", constructible: "oui" as const, viabilise: "oui" as const, pap: "nsp" as const };
  const immeuble = { ...lieu, type: "immeuble" as const, livingSurface: "400", units: "5", rents: "60000", occupancy: "100", year: "1970" };
  const contact = { firstName: "Client", lastName: "Exemple 1", email: "exemple1@domaine-test.lu", phone: "000 000 001", adresse: "1 Rue Fictive" };
  const question = (nom: string, etape: Depart["etape"], etat: Depart["etat"], l: "fr" | "en" | "de" = "fr", envoye?: Depart["envoye"], tarifs: typeof TARIFS | null = TARIFS) => ({
    nom: `questionnaire-${nom}`, public: l, depart: { etat, etape, envoye }, rendu: async () => <div className="px-4 py-12 md:px-8"><EstimateQuestionnaire places={LIEUX} tarifs={tarifs} mention={textesEstimation(l).formulaire.mention} /></div>,
  });
  const VENTE = { delaiVente: "6_mois" as const };
  const CONVENANCE = { delaiVente: "succession" as const };
  const QUESTIONS = [
    ...Q.stepsFor("maison").filter((e) => !["vente", "visite", "coordonnees", "resultat"].includes(e)).map((e, i) => question(`${String(i + 1).padStart(2, "0")}-maison-${e}`, e, maison)),
    ...(["etage", "logement"] as const).map((e) => question(`20-appartement-${e}`, e, appartement)),
    question("21-terrain-parcelle", "parcelle", terrain),
    ...(["immeuble", "loyers"] as const).map((e) => question(`22-immeuble-${e}`, e, immeuble)),
    question("30-raison", "vente", appartement),
    question("31-vente-visite-gratuite", "visite", { ...appartement, ...VENTE, visite: "oui" }),
    question("32-vente-coordonnees", "coordonnees", { ...appartement, ...VENTE, visite: "oui", ...contact }),
    question("33-vente-confirmation", "resultat", { ...appartement, ...VENTE, visite: "oui", ...contact }, "fr", { delaiHeures: 24 }),
    question("40-convenance-tarif-appartement", "visite", { ...appartement, ...CONVENANCE, visite: "oui" }),
    question("41-convenance-tarif-maison", "visite", { ...maison, ...CONVENANCE, visite: "oui" }),
    question("42-convenance-tarif-grand-bien", "visite", { ...maison, livingSurface: "420", ...CONVENANCE, visite: "oui", tarifAccepte: { ht: 650, tva: 17, texte: "" } }),
    question("43-convenance-sur-devis", "visite", { ...terrain, ...CONVENANCE, visite: "oui" }),
    question("44-convenance-coordonnees", "coordonnees", { ...appartement, ...CONVENANCE, visite: "oui", tarifAccepte: { ht: 350, tva: 17, texte: "" }, ...contact }),
    question("45-convenance-confirmation", "resultat", { ...appartement, ...CONVENANCE, visite: "oui", tarifAccepte: { ht: 350, tva: 17, texte: "" }, ...contact }, "fr", { delaiHeures: 48 }),
    question("46-convenance-tarif-en", "visite", { ...appartement, ...CONVENANCE, visite: "oui" }, "en"),
    question("47-convenance-tarif-de", "visite", { ...appartement, ...CONVENANCE, visite: "oui" }, "de"),
    ...(["fr", "en", "de"] as const).map((l) => question(`48-convenance-sans-tarif-${l}`, "visite", { ...appartement, ...CONVENANCE, visite: "oui" }, l, undefined, null)),
  ];
  const estimation = (nom: string, n: number) => ({ nom, chemin: "/admin/estimations", rendu: () => page(import("@/app/admin/estimations/[id]/page"), { id: ID(n) }) });
  const ECRANS: { nom: string; public?: "fr" | "en" | "de"; chemin?: string; depart?: Depart; rendu: () => Promise<ReactNode> }[] = [
    ...QUESTIONS,
    { nom: "estimations-liste", chemin: "/admin/estimations", rendu: async () => {
      const { getTranslations } = await import("next-intl/server");
      const { EstimationsTableau } = await import("@/app/admin/estimations/EstimationsTableau");
      const t = await getTranslations({ locale: "fr", namespace: "admin_estimations" });
      const tDate = await (await import("@/lib/admin/datetime-labels")).getAdminDateTimeT();
      return <EstimationsTableau rows={db.tables.estimation_requests as never} t={t as never} tDate={tDate as never} unknown={t("notProvided")} dateCell={() => "27 déc. 2026"} />;
    } },
    estimation("estimation-convenance-non-paye", 4),
    estimation("estimation-convenance-facturee", 9),
    estimation("estimation-convenance-paye", 5),
    estimation("estimation-convenance-devis", 6),
    { nom: "reglages-visite", chemin: "/admin/reglages-prix", rendu: () => reglages("visite") },
    { nom: "public-honoraires-fr", public: "fr", rendu: () => page(import("@/app/[locale]/legal/honoraires/page"), { locale: "fr" }) },
    { nom: "aujourdhui", chemin: "/admin", rendu: () => page(import("@/app/admin/page")) },
    { nom: "aujourdhui-tarifs-illisibles", chemin: "/admin", rendu: async () => {
      const lignes = db.tables.reglages_prix;
      db.tables.reglages_prix = [];
      try {
        return await page(import("@/app/admin/page"));
      } finally {
        db.tables.reglages_prix = lignes;
      }
    } },
    { nom: "avis-de-valeur", chemin: "/admin/estimations", rendu: () => page(import("@/app/admin/estimations/[id]/page"), { id: ID(1) }) },
    { nom: "reglages-communes", chemin: "/admin/reglages-prix", rendu: () => reglages("communes") },
    { nom: "reglages-criteres", chemin: "/admin/reglages-prix", rendu: () => reglages("criteres") },
    { nom: "reglages-import", chemin: "/admin/reglages-prix", rendu: () => reglages("import") },
    { nom: "reglages-historique", chemin: "/admin/reglages-prix", rendu: () => reglages("historique") },
    ...["fr", "en", "de", "lb"].map((langue) => ({ nom: `signature-${langue}`, chemin: "/admin/emails", rendu: () => page(import("@/app/admin/emails/signature/page"), {}, { langue }) })),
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

  const inconnus = LISTE.filter((n) => !ECRANS.some((x) => x.nom === n));
  if (inconnus.length) throw new Error(`Écran inconnu : ${inconnus.join(", ")}`);
  if (!ESSAI) mkdirSync(SORTIE, { recursive: true });
  const feuille = await feuilles(RACINE);
  const site = pathToFileURL(path.join(RACINE, "public")).href;
  let ko = 0;
  for (const e of ECRANS.filter((x) => (LISTE.length ? LISTE.includes(x.nom) : x.nom.includes(filtre)))) {
    try {
      const l = e.public ?? "fr";
      const messages = JSON.parse(readFileSync(path.join(RACINE, `messages/${l}.json`), "utf8")) as Record<string, unknown>;
      const dedans = await e.rendu();
      depart = e.depart ?? null;
      rang = -1;
      const cadre = e.public ? (
        <main className="bg-bg text-ink">{dedans}</main>
      ) : (
        <AdminNavProvider initialDisposition={null} disponible initialCounts={{ leads: 3, affaires: 1 }} initialSecurite={{ etat: "alerte", alertes: 1, precedente: null }} compte="Compte Exemple" masquees={[]} initialFond="gris">
          <div data-admin-shell data-fond="gris" className="min-h-dvh bg-bg md:grid md:grid-cols-[260px_1fr]">
            <div className="hidden md:block"><AdminSidebar /></div>
            {/* Meme cadre que app/admin/layout.tsx : en-tete, page, barre du telephone. */}
            <div className="flex min-h-dvh min-w-0 flex-col">
              <AdminMobileHeader />
              <header className="hidden items-center justify-between border-b border-gold bg-ink px-8 py-4 text-bg md:flex">
                <span className="font-display text-xl font-bold uppercase tracking-[0.15em]">{(messages.admin_nav as { header_title: string }).header_title}</span>
                <div className="flex items-center gap-4 text-sm">
                  <span className="font-mono text-xs uppercase tracking-[0.2em] text-bg/70">compte@domaine-test.lu</span>
                  <AdminLogoutButton />
                </div>
              </header>
              <main data-admin-main className="min-w-0 flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 md:px-8 md:py-10">{dedans}</main>
              <AdminMobileNav />
            </div>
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
      // Apercus d'e-mail (iframe srcdoc) : ecrits chacun dans un fichier, ouvert
      // comme la page. Le contenu est le meme ; l'outil de capture bloquait
      // l'adresse interne « about:srcdoc » et les apercus restaient vides.
      const apercus: string[] = [];
      corps = corps.replace(/<iframe\b[^>]*?\ssrcDoc="([^"]*)"[^>]*>/gi, (balise, contenuHtml: string) => {
        apercus.push(contenuHtml.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
        return balise.replace(/\ssrcDoc="[^"]*"/i, ` src="apercus/${e.nom}-${apercus.length}.html"`).replace(/\ssandbox="[^"]*"/i, "");
      });
      const complet = `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e.nom}</title><style>${e.public ? feuille.publique : feuille.admin}</style></head><body${e.public ? "" : " data-admin"} class="min-h-dvh bg-bg text-ink antialiased">${corps}</body></html>`;
      if (ESSAI) {
        console.log(`OK   ${e.nom} (essai, rien n'est ecrit) : ${complet.length} caracteres, apercus ${apercus.map((a) => a.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ").trim().length).join(", ") || "aucun"}`);
        continue;
      }
      if (apercus.length) mkdirSync(path.join(SORTIE, "apercus"), { recursive: true });
      apercus.forEach((a, i) => writeFileSync(path.join(SORTIE, "apercus", `${e.nom}-${i + 1}.html`), a));
      writeFileSync(path.join(SORTIE, `${e.nom}.html`), complet);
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
