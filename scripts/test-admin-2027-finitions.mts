// Nouvel admin 2027, finitions du 2 janvier 2027 : un controle par point.
// Vraies pages et vraies fonctions, fausse base, aucun reseau, donnees inventees.
// Lancement : pnpm test:admin-2027-finitions
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { compteur } from "./test-helpers/compteur";

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const { test, fin } = compteur();
const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
const messages = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<Langue, Record<string, Record<string, string>>>;

const db = installFakeSupabase({});
db.rpc.security_journal_add = () => null;
const { chargerBriefing } = await import("../lib/admin2027/charger-briefing");
const { donneesExemple } = await import("../lib/admin2027/exemple");
const { chargerEcranDossier } = await import("../lib/conformite/ecrans/dossier");
const { blocageAffaire, chargerAffaire } = await import("../lib/conformite/donnees");
const { chargerFicheAffaire, chargerListeAffaires } = await import("../lib/crm/affaires");
const { supabaseService } = await import("../lib/supabase-service");
const { Briefing } = await import("../components/admin/a27/Briefing");
const { CoqueA27 } = await import("../components/admin/a27/CoqueA27");
const { AdminNavProvider } = await import("../components/admin/AdminNavProvider");
const { choixRetenu } = await import("../lib/admin2027/choix-retenu");
const { ficheEnPremier, ressembleAReference } = await import("../lib/admin2027/recherche");
const M = await import("../lib/admin2027/menu");
const { COOKIE_ACTIF } = await import("../lib/admin2027/themes");
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");

const J = 86_400_000;
const NOW = new Date();
const jour = (n: number) => new Date(NOW.getTime() + n * J).toISOString();
const date = (n: number) => jour(n).slice(0, 10);
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const rendre = (l: Langue, n: ReactNode) => {
  const manquants: string[] = [];
  const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: messages[l], timeZone: "Europe/Luxembourg", onError: (e: Error) => void manquants.push(e.message), children: n } as never));
  assert.deepEqual(manquants, [], `${l} : textes absents`);
  return html;
};

// ------------------------------------------------------------- 1. conformite
/** Une vente ou une location, deux parties ; la piece du premier expire dans `piece` jours. */
function affaire(o: { type: "vente" | "location_10000_plus"; statut: string; signature: number | null; acte: number | null; piece: number; filtrage?: number }) {
  const roles = o.type === "vente" ? ["vendeur", "acquereur"] : ["bailleur", "locataire"];
  const parties = roles.map((role, i) => ({
    id: `p${i + 1}`, role, avec_pret: false, affaire_id: ID(1), contact_id: ID(11 + i), societe_representee_id: null, societe: null,
    contact: { id: ID(11 + i), reference: `C-2027-000${i + 1}`, type_contact: "personne_physique", nom: `Exemple ${i + 1}`, prenom: "Client", langue: "fr" },
    kyc_dossiers: {
      id: ID(21 + i), reference: `KYC-2027-000${i + 1}`, partie_id: `p${i + 1}`, decision: "accepter", valide_le: jour(-2), niveau_risque: "faible", vr_accord_gerant: false,
      piece_expiration: date(i === 0 ? o.piece : 900), ppe_controle_fait: true, etat_e_origine_fonds: i === 0 ? "sans_objet" : "fait", piece_vue_original_le: null,
      kyc_pieces: [], kyc_filtrages: ["sanctions_ue", "sanctions_onu"].map((source) => ({ source, fait_le: jour(-(o.filtrage ?? 1)), resultat: "aucune_correspondance" })),
    },
  }));
  const ligne = { id: ID(1), property_id: null, reference: "A-2027-0001", type_affaire: o.type, prix: o.type === "vente" ? 500000 : 12000, date_compromis_prevue: o.signature === null ? null : date(o.signature), date_acte_prevue: o.acte === null ? null : date(o.acte), compromis_etat: null, statut: o.statut, cree_le: jour(-9), date_acte: null, properties: null, crm_parties: parties };
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.tables.crm_affaires = [ligne];
  db.tables.crm_parties = parties;
  db.tables.crm_contacts = parties.map((p) => ({ ...p.contact, consentement_offres: null, fusionne_dans: null }));
  db.tables.kyc_dossiers = parties.map((p) => ({ ...p.kyc_dossiers }));
}
type Raison = { cle: string; contact?: string };
const cles = (l: readonly Raison[]) => l.filter((r) => r.contact === "C-2027-0001").map((r) => r.cle).sort();
async function vues() {
  const sb = supabaseService();
  const b = await chargerBriefing({ sb, session: sb, email: null, prenom: "Julien", maintenant: NOW });
  const carte = b.cartes.find((c) => c.genre === "piece");
  const d = await chargerEcranDossier(sb, "admin@mapagroup.org", "KYC-2027-0001", NOW);
  assert.ok(d.ok, JSON.stringify(d));
  const f = await chargerFicheAffaire(sb, "admin@mapagroup.org", "A-2027-0001");
  assert.ok(f.ok, JSON.stringify(f));
  const l = await chargerListeAffaires(sb, "admin@mapagroup.org");
  assert.ok(l.ok);
  return { carte: carte?.genre === "piece" ? carte : null, dossier: d.vue, fiche: f.fiche, liste: l.lignes[0] };
}
await test("conformite : acte dans 10 jours, piece qui expire dans 5 : la carte, le dossier, la fiche et la liste disent la meme chose", async () => {
  affaire({ type: "vente", statut: "compromis_signe", signature: -30, acte: 10, piece: 5 });
  const v = await vues();
  assert.ok(v.carte);
  assert.deepEqual(cles(v.carte.points), ["piece_identite_expiree"]);
  assert.deepEqual(cles(v.dossier.raisons), cles(v.carte.points));
  assert.deepEqual([v.dossier.signature, v.carte.signature, v.fiche.signature], ["acte", "acte", "acte"]);
  assert.deepEqual([v.fiche.raisons.length, v.liste.points], [v.carte.points.length, v.carte.points.length]);
});
await test("conformite : meme regle pour un compromis et pour un bail, et pour un filtrage trop vieux le jour de l'acte", async () => {
  for (const [type, signature] of [["vente", "compromis"], ["location_10000_plus", "bail"]] as const) {
    affaire({ type, statut: "en_cours", signature: 10, acte: null, piece: 5 });
    const v = await vues();
    assert.ok(v.carte, type);
    assert.deepEqual([v.dossier.signature, v.carte.signature], [signature, signature]);
    assert.ok(cles(v.carte.points).includes("piece_identite_expiree"), type);
    assert.deepEqual(cles(v.dossier.raisons), cles(v.carte.points), type);
    // Marquer la signature comme faite est refuse pour la meme raison.
    const a = await chargerAffaire(supabaseService(), ID(1));
    assert.ok(a.ok && blocageAffaire(a.valeur, signature, { maintenant: NOW }).some((x) => x.includes("expirée")), type);
  }
  // Filtrage de 25 jours : bon aujourd'hui, trop vieux (35 jours) a l'acte dans 10 jours.
  affaire({ type: "vente", statut: "compromis_signe", signature: -30, acte: 10, piece: 900, filtrage: 25 });
  const v = await vues();
  assert.deepEqual(cles(v.carte!.points), ["filtrage_a_refaire", "filtrage_a_refaire"]);
  assert.deepEqual(cles(v.dossier.raisons), cles(v.carte!.points));
  assert.ok(v.dossier.refiltrage.length === 2 && v.dossier.refiltrage.every((r) => r.jours >= 34), JSON.stringify(v.dossier.refiltrage));
});
await test("conformite : piece valable apres la signature : rien ne bloque ; date passee : la regle compte a aujourd'hui", async () => {
  affaire({ type: "vente", statut: "compromis_signe", signature: -30, acte: 10, piece: 20 });
  const bon = await vues();
  assert.deepEqual([bon.carte, bon.dossier.raisons], [null, []]);
  affaire({ type: "vente", statut: "en_cours", signature: -3, acte: null, piece: -1 });
  assert.deepEqual(cles((await vues()).dossier.raisons), ["piece_identite_expiree"]);
});

// ----------------------------------------------------------------- 2. signal
await test("signal du jour : le lien ouvre les estimations de la commune, et seulement elles ; le tri garde la commune", async () => {
  const d = donneesExemple(NOW);
  assert.ok(d.signal);
  const html = rendre("fr", createElement(Briefing, { donnees: { ...d, signal: { ...d.signal, commune: "Esch-sur-Alzette & Cie" } } }));
  assert.ok(html.includes('href="/admin/estimations?commune=Esch-sur-Alzette%20%26%20Cie"'));
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  const demande = (n: number, commune: string) => ({ id: ID(n), status: "new", inputs: { type: "maison", commune }, client_output: null, contact_email: `exemple${n}@domaine-test.lu`, contact_phone: null, engine: null, created_at: jour(-1), updated_at: null });
  db.tables.estimation_requests = [demande(31, "Mamer"), demande(32, "Steinfort"), demande(33, "Mamer")];
  as("admin");
  const Page = (await import("../app/admin/estimations/page")).default;
  const { EstimationsTableau } = await import("../app/admin/estimations/EstimationsTableau");
  const { DateSortToggle } = await import("../components/admin/DateSortToggle");
  // La page contient des composants serveur asynchrones : on lit ses elements, sans les dessiner.
  type El = { type?: unknown; props?: Record<string, unknown> };
  const elements = (v: unknown): El[] => !v || typeof v !== "object" ? [] : Array.isArray(v) ? v.flatMap(elements) : "props" in v ? [v as El, ...elements((v as El).props?.children)] : [];
  const vue = async (sp: { commune?: string }) => {
    const l = elements(await Page({ searchParams: Promise.resolve(sp) }));
    return {
      ids: (l.find((e) => e.type === EstimationsTableau)?.props?.rows as { id: string }[]).map((r) => r.id).sort(),
      commune: l.find((e) => e.props?.["data-commune"])?.props?.["data-commune"],
      tris: l.filter((e) => e.type === DateSortToggle).map((e) => (e.props?.params as { commune?: string }).commune),
    };
  };
  assert.deepEqual(await vue({ commune: "Mamer" }), { ids: [ID(31), ID(33)], commune: "Mamer", tris: ["Mamer", "Mamer"] });
  assert.deepEqual(await vue({}), { ids: [ID(31), ID(32), ID(33)], commune: undefined, tris: [undefined, undefined] });
});

// ------------------------------------------------------------------ 3. refus
await test("theme ou menu refuse par le serveur : l'ancien choix revient, le motif est dit ; un choix plus recent n'est pas ecrase", async () => {
  const vus: string[] = [];
  const dits: (string | null)[] = [];
  let reponse: () => Promise<{ ok: true } | { ok: false; erreur: string }> = async () => ({ ok: true });
  const c = choixRetenu("sapin", { appliquer: (v) => void vus.push(v), envoyer: () => reponse(), dire: (r) => void dits.push(r) });
  await c.choisir("chaux");
  assert.deepEqual([vus, dits], [["chaux"], [null]]);
  reponse = async () => ({ ok: false, erreur: "session" });
  await c.choisir("gris");
  assert.deepEqual([vus.at(-1), dits.at(-1)], ["chaux", "session"]);
  reponse = async () => { throw new Error("reseau"); };
  await c.choisir("gris");
  assert.deepEqual([vus.at(-1), dits.at(-1)], ["chaux", "echec"]);
  // Premier choix refuse en retard, second accepte : le second reste.
  let refuser = (): void => undefined;
  reponse = () => new Promise((r) => { refuser = () => r({ ok: false, erreur: "session" }); });
  const lent = c.choisir("gris");
  reponse = async () => ({ ok: true });
  await c.choisir("sapin");
  refuser();
  await lent;
  assert.deepEqual([vus.at(-1), dits.at(-1)], ["sapin", null]);
  const coque = lire("components/admin/a27/CoqueA27.tsx");
  for (const a of ["retenirThemeAction", "retenirRepliAction"]) assert.match(coque, new RegExp(`choixRetenu\\(.*envoyer: ${a}, dire: setRefus`));
  assert.match(coque, /className="a27-refus" role="status"/);
  for (const l of LANGUES) for (const k of ["choix_session", "choix_refuse"]) assert.ok(messages[l].admin_2027[k].length < 130, `${l} ${k} : court`);
});

// -------------------------------------------------------------- 4. recherche
await test("recherche : fiche en premier pour une reference ou un nom de contact, page sinon", () => {
  const contact = { genre: "contact" as const, reference: "C-2027-0001", nom: "Client Agendé-Exemple" };
  const bien = { genre: "bien" as const, reference: "B-2026-031", nom: "Maison Exemple à Mamer" };
  const noms = ["Agenda", "Biens", "Mandats"];
  for (const q of ["C-2027-0001", "b-2026", "KYC-2026-0002", "B 2026 031"]) assert.ok(ressembleAReference(q), q);
  for (const q of ["Mamer", "2027", "estimation 3", "a"]) assert.ok(!ressembleAReference(q), q);
  const f = (q: string, l = [contact, bien]) => ficheEnPremier(q, l, noms);
  assert.deepEqual(["C-2027-0001", "client ex", "EXEMPLE cli", "agende"].map((q) => f(q)), [true, true, true, true]);
  // Titre d'un bien, nom exact d'une page, aucune fiche trouvee : la page devant.
  assert.deepEqual([f("maison"), f("agenda"), f("C-2027-0001", []), f("")], [false, false, false, false]);
  const src = lire("components/admin/a27/Recherche.tsx");
  assert.match(src, /devant \? \[sectionFiches, \.\.\.autres\] : \[\.\.\.autres, sectionFiches\]/);
});

// --------------------------------------------------------------- 5. couleurs
await test("« Mes couleurs » : dans le nouvel admin, une phrase et le lien vers le choix du theme ; l'ancien admin garde sa page", async () => {
  as("admin");
  session.cookies.clear();
  const Page = (await import("../app/admin/couleurs/page")).default;
  const { CouleursView } = await import("../app/admin/couleurs/_components/CouleursView");
  const contient = (v: unknown, type: unknown): boolean => !!v && typeof v === "object" && ((v as { type?: unknown }).type === type || (Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).some((x) => contient(x, type)));
  assert.ok(contient(await Page(), CouleursView));
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  const page = await Page();
  assert.ok(!contient(page, CouleursView));
  const html = rendre("fr", page);
  assert.ok(html.includes('href="/admin/settings#a27-reglages"') && html.includes(messages.fr.admin_couleurs.nouvel_admin));
  assert.match(lire("components/admin/a27/ReglagesA27.tsx"), /id="a27-reglages"/);
  session.cookies.clear();
});

// -------------------------------------------------------------- 6. rangement
await test("menu : un groupe vide par le rangement reste visible avec « vide », et une entree peut y revenir", () => {
  let r = M.rangementOrigine();
  for (const id of r.aujourdhui) r = M.deplacerEntree(r, id, "biens");
  for (const id of [...r.bas]) r = M.deplacerEntree(r, id, "biens");
  assert.deepEqual([r.aujourdhui, r.bas], [[], []]);
  assert.deepEqual(M.lireRangement(JSON.stringify(r)), r, "le groupe reste vide a la relecture");
  const avant = { window: (globalThis as { window?: unknown }).window };
  for (const l of LANGUES) {
    const html = rendre(l, createElement(AdminNavProvider, { initialDisposition: null, disponible: true, initialCounts: {}, initialSecurite: { etat: "ok", alertes: 0 } as never, compte: "Compte Exemple", masquees: [], children: createElement(CoqueA27, { theme: "sapin", repliee: false, children: null }) }));
    assert.doesNotMatch(html, /a27-groupe-vide/, "aucun groupe vide au depart");
    for (const g of M.GROUPES) assert.ok(messages[l].admin_2027[`groupe_${g}`], `${l} ${g}`);
  }
  assert.deepEqual(avant.window, (globalThis as { window?: unknown }).window);
  const src = lire("components/admin/a27/MenuA27.tsx");
  assert.match(src, /!rangement\[g\]\.length \? \([\s\S]{0,200}a27-groupe-nom[\s\S]{0,80}<GroupeVide g=\{g\} \/>/);
  const retour = M.deplacerEntree(r, "agenda", M.cibleGroupe("aujourdhui"));
  assert.deepEqual(retour.aujourdhui, ["agenda"]);
  assert.ok(!retour.affaires.includes("agenda"));
  assert.equal(M.groupeDeCible("groupe:inconnu"), null);
});

await fin();
