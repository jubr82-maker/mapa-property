// Briefing du nouvel admin 2027 : regles des cartes, lecture des donnees,
// ecran, paquet de cartes, « Plus tard » et gardes. Vraies pages et vraies
// actions, fausse base, aucun reseau, donnees inventees seulement.
// Lancement : pnpm test:admin-2027-briefing
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { compteur } from "./test-helpers/compteur";

const { test, fin } = compteur();
const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
const messages = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<Langue, Record<string, Record<string, string>>>;

const db = installFakeSupabase({});
const panne = installerPanneLecture();
const journal: Record<string, unknown>[] = [];
db.rpc.security_journal_add = (a) => void journal.push(a);
const B = await import("../lib/admin2027/briefing");
const P = await import("../lib/admin2027/paquet");
const { chargerBriefing } = await import("../lib/admin2027/charger-briefing");
const { donneesExemple } = await import("../lib/admin2027/exemple");
const { plusTardAction, changerSeuilRelanceAction } = await import("../app/admin/briefing-actions");
const { Briefing } = await import("../components/admin/a27/Briefing");
const { COOKIE_ACTIF } = await import("../lib/admin2027/themes");
const { supabaseService } = await import("../lib/supabase-service");
const { preparerAvis, REGLAGES_VIDES } = await import("../lib/estimation/avis");
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");

// Mardi 5 janvier 2027, 9 h a Luxembourg.
const NOW = new Date("2027-01-05T08:00:00.000Z");
const H = 3_600_000;
const J = 24 * H;
const ilYa = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const vider = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.missing.clear();
  panne.tables.clear();
  db.calls.length = 0;
  journal.length = 0;
  session.cookies.clear();
  session.revalidated.length = 0;
  as("admin");
};
const charger = (email = "admin@mapagroup.org") => chargerBriefing({ sb: supabaseService(), session: supabaseService(), email, prenom: "Julien", maintenant: NOW });
const demande = (n: number, x: Record<string, unknown> = {}) => ({ id: ID(n), status: "new", locale: "fr", created_at: ilYa(J), contact_name: `Client Exemple ${n}`, contact_email: `exemple${n}@domaine-test.lu`, contact_phone: `+352 000 000 00${n}`, consent: true, inputs: { type: "maison", commune: "Mamer", livingSurface: 150, delaiVente: "3_mois" }, ...x });
const AVIS = preparerAvis({ type: "maison", commune: "Mamer", livingSurface: 150 }, REGLAGES_VIDES, { annee: 2027, imports: [] });
const avis = (n: number, x: Record<string, unknown> = {}) => ({ estimation_id: ID(n), avis: AVIS, langue: "fr", statut: "a_faire", recu_le: ilYa(J), echeance: ilYa(-5 * H), valide_le: null, ...x });
const partie = (role: string, x: Record<string, unknown> = {}) => ({ id: `p-${role}`, role, avec_pret: false, contact: { reference: `CT-TEST-${role}` }, kyc_dossiers: { reference: `KYC-TEST-${role}`, decision: "accepter", valide_le: ilYa(J), niveau_risque: "faible", vr_accord_gerant: null, piece_expiration: "2030-01-01", ppe_controle_fait: true, kyc_pieces: [], kyc_filtrages: ["sanctions_ue", "sanctions_onu"].map((source) => ({ source, fait_le: ilYa(J), resultat: "aucune_correspondance" })), ...x } });
const affaire = (x: Record<string, unknown> = {}) => ({ id: ID(90), property_id: null, reference: "AFF-TEST-1", type_affaire: "vente", prix: 500000, date_compromis_prevue: "2027-01-05", date_acte_prevue: null, compromis_etat: null, statut: "en_cours", cree_le: ilYa(9 * J), properties: null, crm_parties: [partie("vendeur", { piece_expiration: "2026-12-31" }), partie("acquereur")], ...x });
const rendre = (l: Langue, n: ReactNode) => {
  const manquants: string[] = [];
  const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: messages[l], timeZone: "Europe/Luxembourg", onError: (e: Error) => void manquants.push(e.message), children: n } as never));
  assert.deepEqual(manquants, [], `${l} : textes absents`);
  return html;
};
/** Texte seul, sans balises ; les espaces insecables deviennent des espaces. */
const texteDe = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/[\u00a0\u202f]/g, " ");

// ------------------------------------------------------------- regles pures
await test("ordre : limite du jour d'abord, puis la plus ancienne ; une limite de demain ne passe pas devant", () => {
  const c = (cle: string, echeance: string | null, age: number) => ({ cle, genre: "avis" as const, echeance, depuis: ilYa(age) });
  const l = [c("avis-demain", ilYa(-30 * H), J), c("avis-vieux", null, 9 * J), c("avis-soir", ilYa(-5 * H), H), c("avis-retard", ilYa(H), H)];
  const r = B.choisirCartes(l, new Set(), NOW);
  assert.deepEqual(r.choisies.map((x) => x.cle), ["avis-retard", "avis-soir", "avis-vieux", "avis-demain"]);
});
await test("au plus 7 cartes, le reste est compte ; « Plus tard » retire la carte et la compte", () => {
  const l = Array.from({ length: 10 }, (_, i) => ({ cle: `attente-${i}`, genre: "attente" as const, echeance: null, depuis: ilYa(i * J) }));
  const r = B.choisirCartes(l, new Set(["attente-9"]), NOW);
  assert.deepEqual([r.choisies.length, r.reste, r.remises], [7, 2, 1]);
  assert.ok(!r.choisies.some((x) => x.cle === "attente-9"));
  assert.deepEqual(B.choisirCartes([], new Set(["attente-9"]), NOW), { choisies: [], reste: 0, remises: 0 });
});
await test("relance : au jour N, pas avant, pas apres 90 jours, jamais apres une reponse", () => {
  assert.ok(!B.relanceDue(ilYa(6 * J - H), [], 6, NOW));
  assert.ok(B.relanceDue(ilYa(6 * J), [], 6, NOW));
  assert.ok(B.relanceDue(ilYa(90 * J), [null], 6, NOW) && !B.relanceDue(ilYa(91 * J), [], 6, NOW));
  assert.ok(!B.relanceDue(ilYa(8 * J), [ilYa(2 * J)], 6, NOW) && B.relanceDue(ilYa(8 * J), [ilYa(9 * J)], 6, NOW));
  assert.deepEqual([B.seuilRelance(10), B.seuilRelance(0), B.seuilRelance("10"), B.seuilRelance(undefined)], [10, 6, 6, 6]);
});
await test("signal : les deux chiffres sont exacts ; rien sous 3 demandes ou sous le double", () => {
  const d = (commune: string, jours: number[]) => jours.map((j) => ({ commune, le: ilYa(j * J) }));
  assert.deepEqual(B.signalDuJour([...d("Mamer", [1, 2, 3, 10, 20]), ...d("Steinfort", [1, 2])], NOW), { commune: "Mamer", semaine: 3, moyenne: 0.25 });
  assert.equal(B.signalDuJour(d("Steinfort", [1, 2]), NOW), null);
  assert.equal(B.signalDuJour(d("Mamer", [1, 2, 3, ...Array.from({ length: 16 }, (_, i) => 8 + i * 3)]), NOW), null);
});
await test("taches automatiques : seulement ce qui a tourne depuis hier, derniere execution, tache inconnue ignoree", () => {
  const l = (task: string, age: number, ok: boolean) => ({ task, created_at: ilYa(age), ok });
  assert.deepEqual(B.resumeTaches([l("psi", 2 * H, true), l("psi", 9 * H, false), l("bce_rate", 3 * H, false), l("retention", 50 * H, true), l("inconnue", H, true)], NOW), { reussies: ["psi"], echecs: ["bce_rate"] });
  // Le resume « daily » ne se dit que s'il a echoue sans qu'une tache precise soit nommee.
  assert.deepEqual(B.resumeTaches([l("daily", H, true), l("backup", H, true)], NOW), { reussies: ["backup"], echecs: [] });
  assert.deepEqual(B.resumeTaches([l("daily", H, false), l("controle_site", H, false)], NOW).echecs, ["controle_site"]);
  assert.deepEqual(B.resumeTaches([l("daily", H, false)], NOW).echecs, ["daily"]);
});
await test("taches automatiques : chaque nom note par le code des taches est connu du briefing", () => {
  const notes = [
    ...["lib/backup/nightly.ts", "lib/pilotage/daily-task.ts"].flatMap((f) => [...lire(f).matchAll(/(?:record|recordCronRun)\("(\w+)"/g)].map((m) => m[1])),
    lire("lib/backup/fichiers.ts").match(/TACHE_FICHIERS = "(\w+)"/)![1],
    lire("app/api/cron/daily/route.ts").match(/task: "(\w+)"/)![1],
    "controle_site", "controle_google",
  ];
  assert.ok(notes.includes("backup") && notes.length >= 5, notes.join());
  for (const n of notes) assert.ok((B.TACHES_AUTO as readonly string[]).includes(n), n);
});
await test("moment de la journee : heure de Luxembourg, hiver et ete", () => {
  const m = (iso: string) => B.momentDe(new Date(iso));
  assert.deepEqual(["2027-01-05T10:59:59Z", "2027-01-05T11:00:00Z", "2027-01-05T16:59:59Z", "2027-01-05T17:00:00Z", "2027-01-05T23:30:00Z"].map(m), ["matin", "apresmidi", "apresmidi", "soir", "matin"]);
  assert.deepEqual(["2027-07-05T09:59:59Z", "2027-07-05T10:00:00Z", "2027-07-05T16:00:00Z"].map(m), ["matin", "apresmidi", "soir"]);
});
await test("signature : aujourd'hui, dans 15 jours, trop loin, deja signee, date passee", () => {
  const s = (compromisPrevu: string | null, actePrevu: string | null = null, compromisFait = false) => B.prochaineSignature({ signature: "compromis", compromisPrevu, compromisFait, actePrevu }, NOW);
  assert.deepEqual(s("2027-01-05"), { signature: "compromis", date: "2027-01-05", dans: 0 });
  assert.equal(s("2027-01-20")?.dans, 15);
  for (const r of [s("2027-01-21"), s("2027-01-04"), s(null), s("2027-01-05", null, true)]) assert.equal(r, null);
  assert.deepEqual(s("2027-01-05", "2027-01-08", true), { signature: "acte", date: "2027-01-08", dans: 3 });
});

// ------------------------------------------------------------------ paquet
await test("paquet : fleches qui tournent, glisser assez long et horizontal, position gardee", () => {
  assert.deepEqual([P.allerVers(2, 3, 1), P.allerVers(0, 3, -1), P.allerVers(0, 3, 1), P.allerVers(0, 0, 1)], [0, 2, 1, 0]);
  assert.deepEqual([P.glisser(-90, 10), P.glisser(90, -10), P.glisser(-60, 0), P.glisser(-90, 120)], [1, -1, 0, 0]);
  assert.deepEqual([P.borner(5, 3), P.borner(0, 0), P.borner(1, 3)], [2, 0, 1]);
});
await test("raccourcis : Entree, E, L, fleches ; rien pendant une saisie ni avec Ctrl ; Entree garde son role sur un bouton", () => {
  const r = (key: string, foyer: "libre" | "controle" | "occupe" = "libre", x = {}) => P.raccourci({ key, ...x }, foyer);
  assert.deepEqual([r("Enter"), r("e"), r("E"), r("l"), r("ArrowRight"), r("ArrowLeft"), r("a")], ["ouvrir", "modifier", "modifier", "plus_tard", "suivante", "precedente", null]);
  for (const k of ["Enter", "e", "l", "ArrowRight"]) assert.equal(r(k, "occupe"), null, k);
  assert.deepEqual([r("Enter", "controle"), r("l", "controle")], [null, "plus_tard"]);
  for (const x of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }]) assert.equal(r("l", "libre", x), null);
});

// ------------------------------------------------------------ lecture en base
await test("base vide : aucune carte, aucun bloc, aucun nombre invente", async () => {
  vider();
  const d = await charger();
  assert.deepEqual([d.cartes, d.alertes, d.journee, d.attente.total, d.commissions, d.signal, d.reste, d.remises, d.incomplet], [[], [], [], 0, null, null, 0, 0, false]);
  const html = rendre("fr", createElement(Briefing, { donnees: d }));
  assert.match(texteDe(html), /Tout est réglé pour ce matin\./);
  assert.doesNotMatch(html, /data-bloc=/);
  assert.equal(journal.length, 0);
});
await test("les cinq sortes de cartes : bonne carte, bon ordre, bon lien, sans doublon", async () => {
  vider();
  db.tables.estimation_requests = [demande(1), demande(2, { created_at: ilYa(20 * J), status: "avis_sent" }), demande(3, { created_at: ilYa(5 * H) }), demande(4, { created_at: ilYa(H) })];
  db.tables.estimation_avis = [avis(1)];
  db.tables.estimation_envois = [{ id: 1, estimation_id: ID(2), genre: "avis", etat: "envoye", le: ilYa(8 * J) }];
  db.tables.leads = [
    { id: ID(5), type: "contact", first_name: "Client", last_name: "Exemple 5", phone: "+352 000 000 005", workflow_status: null, created_at: ilYa(3 * H) },
    { id: ID(6), type: "waitlist", first_name: "Client", last_name: "Exemple 6", phone: null, workflow_status: null, created_at: ilYa(9 * J) },
  ];
  db.tables.offmarket_requests = [{ id: ID(7), prenom: "Client", nom: "Exemple 7", telephone: null, ville_quartier: "Mamer", status: "pending", workflow_status: null, created_at: ilYa(4 * H), properties_offmarket: { reference: "OFF-TEST-1" } }];
  db.tables.crm_affaires = [affaire()];
  const d = await charger();
  assert.deepEqual(d.cartes.map((c) => c.cle), [`avis-${ID(1)}`, "piece-AFF-TEST-1", `relance-${ID(2)}`, `attente-${ID(3)}`, `offmarket-${ID(7)}`, `attente-${ID(5)}`]);
  assert.deepEqual(d.cartes.map((c) => c.href), [`/admin/estimations/${ID(1)}#avis-titre`, "/admin/conformite/dossiers/KYC-TEST-vendeur#kyc-B", `/admin/vendeurs#vendeur-${ID(2)}`, `/admin/estimations/${ID(3)}`, `/admin/offmarket/requests/${ID(7)}`, `/admin/leads/${ID(5)}`]);
  const [a, p, r] = d.cartes;
  assert.ok(a.genre === "avis" && a.brouillon?.destinataire === "exemple1@domaine-test.lu" && a.brouillon.objet && a.brouillon.texte.length > 50, JSON.stringify(a));
  assert.ok(p.genre === "piece" && p.points.length === 1 && p.points[0].cle === "piece_identite_expiree");
  assert.ok(r.genre === "relance" && r.jours === 8 && r.seuil === 6 && r.nom === "Client Exemple 2" && r.telephone === "+352 000 000 002");
  assert.deepEqual(d.alertes, [{ affaire: "AFF-TEST-1", signature: "compromis", href: "/admin/conformite/dossiers/KYC-TEST-vendeur#kyc-B", n: 1 }]);
  assert.deepEqual(d.attente.listes, [{ liste: "leads", n: 1 }, { liste: "estimations", n: 2 }, { liste: "offmarket", n: 1 }]);
  assert.deepEqual(d.attente.lignes.map((l) => l.nom), ["Client Exemple 1", "Client Exemple 3", "Client Exemple 7", "Client Exemple 5"]);
  // Journal des acces : des nombres, jamais un nom.
  assert.ok(journal.length > 0);
  assert.doesNotMatch(JSON.stringify(journal), /Exemple|domaine-test/);
  assert.equal(db.externalCalls.length, 0);
});
await test("avis : la carte promet l'envoi seulement quand l'ecran d'envoi l'accepterait", async () => {
  const cas: [string, string | null, { d?: Record<string, unknown>; a?: Record<string, unknown>; envoi?: string; le?: string; absente?: string }][] = [
    ["projet de vente", null, {}],
    ["simple valeur, gratuite : aucun paiement attendu", null, { d: { inputs: { type: "maison", commune: "Mamer", livingSurface: 150, delaiVente: "valeur_seule" } } }],
    ["sans raison", "raison", { d: { inputs: { type: "maison", commune: "Mamer", livingSurface: 150 } } }],
    ["tarifs illisibles", "tarifs", { d: { inputs: { type: "maison", commune: "Mamer", livingSurface: 150, delaiVente: "succession" } } }],
    ["sans adresse", "email", { d: { contact_email: null } }],
    ["accord refuse", "accord", { d: { consent: false } }],
    ["accord inconnu", "accord", { d: { consent: null } }],
    ["sans valeur", "valeur", { a: { avis: { ...AVIS!, prix: 0 } } }],
    ["brouillon dans Outlook", "brouillon", { envoi: "brouillon" }],
    ["brouillon d'avant le SQL 74", "brouillon", { a: { statut: "brouillon_outlook", valide_le: ilYa(H) } }],
    ["envoi non confirme", "non_confirme", { envoi: "non_confirme" }],
    // Le delai d'un envoi se compte avec l'heure reelle (envoi-unique.ts).
    ["envoi interrompu", "non_confirme", { envoi: "en_cours", le: new Date(Date.now() - H).toISOString() }],
    ["envoi en cours", "en_cours", { envoi: "en_cours", le: new Date().toISOString() }],
    ["SQL 74 absent", "indisponible", { absente: "estimation_envois" }],
  ];
  for (const [nom, manque, x] of cas) {
    vider();
    db.tables.estimation_requests = [demande(1, x.d)];
    db.tables.estimation_avis = [avis(1, x.a)];
    if (x.envoi) db.tables.estimation_envois = [{ id: 1, estimation_id: ID(1), genre: "avis", etat: x.envoi, le: x.le ?? ilYa(H), rouvert_le: null }];
    if (x.absente) db.missing.add(x.absente);
    const d = await charger();
    const c = d.cartes[0];
    assert.ok(c?.genre === "avis", nom);
    assert.deepEqual([c.manque, c.brouillon !== null], [manque, manque === null], nom);
    for (const l of LANGUES) assert.equal(rendre(l, createElement(Briefing, { donnees: d })).includes(messages[l].admin_2027.ouvrir_envoyer), manque === null, `${nom} ${l}`);
  }
});
await test("signature proche : toutes les raisons de la fiche de l'affaire sont comptees, cinq sont ecrites, le lien mene ou les lire", async () => {
  const charge = async (parties: unknown[], x: Record<string, unknown> = {}) => {
    vider();
    db.tables.crm_affaires = [affaire({ crm_parties: parties, ...x })];
    const d = await charger();
    const c = d.cartes[0];
    assert.ok(c?.genre === "piece" && d.alertes[0]?.n === c.points.length && d.alertes[0].href === c.href);
    return { d, c };
  };
  const cas: [string, Record<string, unknown>, string][] = [
    ["dossier_non_valide", { decision: null }, "H"],
    ["dossier_suspendu", { decision: "suspendre" }, "H"],
    ["accord_gerant_risque", { niveau_risque: "eleve" }, "G"],
    ["ppe_absent", { ppe_controle_fait: false }, "D"],
    ["piece_manquante", { kyc_pieces: [{ type_piece: "piece_identite", statut: "manque", bloquante: true }] }, "B"],
  ];
  for (const [cle, x, lettre] of cas) {
    const { c } = await charge([partie("vendeur", x), partie("acquereur")]);
    assert.deepEqual([c.points.map((p) => p.cle), c.href], [[cle], `/admin/conformite/dossiers/KYC-TEST-vendeur#kyc-${lettre}`], cle);
  }
  const fonds = await charge([partie("vendeur"), partie("acquereur", { kyc_pieces: [{ type_piece: "preuve_fonds_propres", statut: "manque", bloquante: true }] })]);
  assert.equal(fonds.c.href, "/admin/conformite/dossiers/KYC-TEST-acquereur#kyc-E");
  // Une piece sans ligne dans le dossier : la fiche de l'affaire, qui la montre. Deux raisons de la meme partie : droit a elle.
  const manque = (...types: string[]) => ({ kyc_pieces: types.map((type_piece) => ({ type_piece, statut: "manque", bloquante: true })) });
  for (const piece of ["extrait_rbe", "organigramme", "titre_propriete"]) assert.equal((await charge([partie("vendeur", manque(piece)), partie("acquereur")])).c.href, "/admin/affaires/AFF-TEST-1", piece);
  for (const piece of ["origine_apport", "identite_payeur_tiers"]) assert.equal((await charge([partie("vendeur"), partie("acquereur", manque(piece))])).c.href, "/admin/affaires/AFF-TEST-1", piece);
  assert.equal((await charge([partie("vendeur", manque("piece_identite", "justificatif_domicile")), partie("acquereur")])).c.href, "/admin/conformite/dossiers/KYC-TEST-vendeur#kyc-B");
  assert.equal((await charge([partie("vendeur", manque("piece_identite")), partie("acquereur", manque("piece_identite"))])).c.href, "/admin/affaires/AFF-TEST-1");
  // Acte : filtrages trop vieux, pas comptes par le bandeau de la fiche. Lien vers la partie D, et la carte le dit.
  const vieux = { kyc_filtrages: ["sanctions_ue", "sanctions_onu"].map((source) => ({ source, fait_le: ilYa(40 * J), resultat: "aucune_correspondance" })) };
  const acte = await charge([partie("vendeur", vieux), partie("acquereur")], { statut: "compromis_signe", date_acte_prevue: "2027-01-05" });
  assert.deepEqual([acte.c.points.map((p) => p.cle), acte.c.href], [["filtrage_a_refaire", "filtrage_a_refaire"], "/admin/conformite/dossiers/KYC-TEST-vendeur#kyc-D"]);
  const ajout = { fr: /Pour l'acte s'ajoute .* plus de 30 jours/, en: /For the deed, .* more than 30 days/, de: /Für die Urkunde .* mehr als 30 Tage/ };
  for (const l of LANGUES) assert.match(texteDe(rendre(l, createElement(Briefing, { donnees: acte.d }))), ajout[l]);
  const seul = await charge([partie("vendeur")]);
  assert.doesNotMatch(texteDe(rendre("fr", createElement(Briefing, { donnees: seul.d }))), /Pour l'acte s'ajoute/);
  assert.deepEqual([seul.c.points.map((p) => p.cle), seul.c.href], [["role_absent"], "/admin/affaires/AFF-TEST-1"]);
  const rien = { decision: null, ppe_controle_fait: false, kyc_filtrages: [] };
  const { d, c } = await charge([partie("vendeur", rien), partie("acquereur", rien)]);
  assert.deepEqual([c.points.length, c.href], [8, "/admin/affaires/AFF-TEST-1"]);
  for (const l of LANGUES) {
    const html = rendre(l, createElement(Briefing, { donnees: d }));
    const faire = html.slice(html.indexOf("a27-pret-nom"));
    assert.equal(faire.slice(0, faire.indexOf("</ul>")).match(/<li>/g)?.length, B.POINTS_MAX + 1, l);
  }
  assert.match(texteDe(rendre("fr", createElement(Briefing, { donnees: d }))), /8 points bloquent la signature\.[\s\S]*Et 3 autres points/);
});
await test("« Tout est réglé » seulement si rien n'attend ailleurs : remise, demande ou blocage changent le titre", () => {
  const vide = { ...donneesExemple(NOW), cartes: [], alertes: [], remises: 0, attente: { lignes: [], listes: [], total: 0 } };
  const titre = (x: object, l: Langue = "fr") => texteDe(rendre(l, createElement(Briefing, { donnees: { ...vide, ...x } })));
  assert.match(titre({}), /Tout est réglé pour ce matin\.[\s\S]*Aucune décision ne t'attend\./);
  const exemple = donneesExemple(NOW);
  for (const x of [{ remises: 1 }, { alertes: exemple.alertes }, { attente: exemple.attente }]) {
    assert.match(titre(x), /Rien d'autre à décider ce matin\./);
    for (const l of LANGUES) assert.ok(!titre(x, l).includes(texteDe(messages[l].admin_2027.decisions_vide)), l);
    assert.doesNotMatch(titre(x), /Tout est réglé/);
  }
  assert.doesNotMatch(titre({ nuit: { lisible: true, reussies: [], echecs: ["backup"] } }), /Tout est réglé/);
  assert.match(titre({ incomplet: true, remises: 1 }), /Briefing incomplet\./);
});
await test("relance : une demande plus recente de la meme personne pour la meme commune la remplace", async () => {
  const cas: [string, Record<string, unknown>, number][] = [
    ["meme personne, meme commune", { contact_email: "Exemple2@domaine-test.lu " }, 0],
    ["autre commune", { contact_email: "exemple2@domaine-test.lu", inputs: { type: "maison", commune: "Steinfort", delaiVente: "3_mois" } }, 1],
    ["autre personne", {}, 1],
    ["effacee", { contact_email: "exemple2@domaine-test.lu", status: "deleted" }, 1],
    ["sans projet connu", { contact_email: "exemple2@domaine-test.lu", inputs: { type: "maison", commune: "Mamer" } }, 1],
  ];
  for (const [nom, x, n] of cas) {
    vider();
    db.tables.estimation_requests = [demande(2, { created_at: ilYa(20 * J), status: "avis_sent" }), demande(8, { created_at: ilYa(2 * J), status: "in_progress", ...x })];
    db.tables.estimation_envois = [{ id: 1, estimation_id: ID(2), genre: "avis", etat: "envoye", le: ilYa(8 * J) }];
    assert.equal((await charger()).cartes.filter((c) => c.genre === "relance").length, n, nom);
  }
});
await test("relance : reponse notee, vendeur parti, ou demande sans projet de vente : aucune carte", async () => {
  const cas: [string, Record<string, unknown>, Record<string, unknown>[]][] = [
    ["rappele", {}, [{ estimation_id: ID(2), statut: "rappele", statut_le: ilYa(J) }]],
    ["parti ailleurs", {}, [{ estimation_id: ID(2), statut: "parti_ailleurs", statut_le: ilYa(J) }]],
    ["demande close", { status: "closed" }, []],
    ["sans projet de vente", { inputs: { type: "maison", commune: "Mamer", delaiVente: "pas_de_vente" } }, []],
  ];
  for (const [nom, x, suivi] of cas) {
    vider();
    db.tables.estimation_requests = [demande(2, { created_at: ilYa(20 * J), status: "avis_sent", ...x })];
    db.tables.estimation_envois = [{ id: 1, estimation_id: ID(2), genre: "avis", etat: "envoye", le: ilYa(8 * J) }];
    db.tables.vendeurs_suivi = suivi;
    assert.deepEqual((await charger()).cartes, [], nom);
  }
});
await test("relance : le nombre de jours regle est applique", async () => {
  for (const [valeur, n] of [[9, 0], [8, 1]] as const) {
    vider();
    db.tables.estimation_requests = [demande(2, { created_at: ilYa(20 * J), status: "avis_sent" })];
    db.tables.estimation_envois = [{ id: 1, estimation_id: ID(2), genre: "avis", etat: "envoye", le: ilYa(8 * J) }];
    db.tables.reglages_prix = [{ genre: "divers", cle: B.CLE_RELANCE, valeur }];
    assert.equal((await charger()).cartes.length, n, String(valeur));
  }
});
await test("avis deja parti ou demande servie : pas de carte ; compromis signe ou pieces en ordre : pas de carte", async () => {
  vider();
  db.tables.estimation_requests = [demande(1, { status: "avis_sent" }), demande(3, { status: "in_progress" })];
  db.tables.estimation_avis = [avis(1), avis(3)];
  db.tables.estimation_envois = [{ id: 1, estimation_id: ID(3), genre: "avis", etat: "envoye", le: ilYa(H) }];
  db.tables.crm_affaires = [affaire({ statut: "compromis_signe" }), affaire({ id: ID(91), reference: "AFF-TEST-2", crm_parties: [partie("vendeur"), partie("acquereur")] })];
  const d = await charger();
  assert.deepEqual(d.cartes, []);
  assert.deepEqual(d.alertes, []);
  assert.deepEqual(d.journee.map((r) => r.titre), ["AFF-TEST-2"]);
});
await test("lecture en panne : le briefing le dit et n'annonce pas « Tout est réglé » ; table pas encore creee : rien a dire", async () => {
  for (const t of ["leads", "estimation_requests", "estimation_avis", "crm_affaires", "offmarket_requests", "crm_contacts", "admin_taches_cochees", "publications_semaine"]) {
    vider();
    panne.tables.add(t);
    const d = await charger();
    assert.equal(d.incomplet, true, t);
    const txt = texteDe(rendre("fr", createElement(Briefing, { donnees: d })));
    assert.match(txt, /Briefing incomplet\./, t);
    assert.doesNotMatch(txt, /Tout est réglé|Aucune demande n'attend/, t);
  }
  vider();
  for (const t of ["estimation_avis", "estimation_envois", "vendeurs_suivi", "admin_taches_cochees"]) db.missing.add(t);
  assert.equal((await charger()).incomplet, false);
});
await test("commissions : ventes a venir seulement, trois montants exacts, bloc absent sans montant ou sans droit", async () => {
  vider();
  const vente = (n: number, date_acte: string, ht: number | null) => ({ id: ID(n), date_acte, agent: "agent-exemple", commission_mode: ht === null ? null : "montant_fixe", commission_taux: null, commission_ht: ht, tva_taux: ht === null ? null : 17 });
  db.tables.mapa_historical_sales = [vente(1, "2027-02-01", 10000), vente(2, "2027-01-05", 5000), vente(3, "2027-03-01", null)];
  const c = (await charger()).commissions;
  assert.deepEqual(c, { ht: 10000, tva: 1700, total: 11700, taux: 17, ventes: 2, sansMontant: 1 });
  assert.equal((await charger("exemple9@domaine-test.lu")).commissions, null);
  db.tables.mapa_historical_sales = [vente(3, "2027-03-01", null)];
  assert.equal((await charger()).commissions, null);
});
await test("journee : publication a son heure de Luxembourg, action notee sur un contact, rien d'un autre jour", async () => {
  vider();
  db.tables.crm_contacts = [
    { id: ID(1), reference: "CT-TEST-1", nom: "Exemple 1", prenom: "Client", prochaine_action: "Rappeler", prochaine_action_le: "2027-01-05T09:30:00.000Z", fusionne_dans: null },
    { id: ID(2), reference: "CT-TEST-2", nom: "Exemple 2", prenom: "Client", prochaine_action: "Rappeler", prochaine_action_le: "2027-01-06T09:30:00.000Z", fusionne_dans: null },
  ];
  const d = await charger();
  assert.deepEqual(d.journee.map((r) => [r.titre, r.nom, r.href]), [["Rappeler", "Client Exemple 1", "/admin/contacts/CT-TEST-1"]]);
  const html = rendre("fr", createElement(Briefing, { donnees: d }));
  assert.match(html, /<span class="a27-heure">10:30<\/span>/);
});

// ------------------------------------------------------------------ actions
await test("« Plus tard » : refuse sans session complete ou avec une cle inconnue ; retenu sans nom ; annule ; la carte revient demain", async () => {
  vider();
  const cle = `attente-${ID(5)}`;
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    assert.deepEqual(await plusTardAction(cle, true), { ok: false, erreur: "session" }, qui);
    assert.deepEqual(await changerSeuilRelanceAction(8), { ok: false, erreur: "session" }, qui);
  }
  as("admin");
  for (const faux of ["", "main:1", "attente-../x", "attente-Client Exemple", 3 as never, null as never]) assert.deepEqual(await plusTardAction(faux, true), { ok: false, erreur: "valeur" }, String(faux));
  assert.equal(db.tables.admin_taches_cochees?.length ?? 0, 0);
  assert.deepEqual(await plusTardAction(cle, true), { ok: true });
  assert.deepEqual(db.tables.admin_taches_cochees.map((l) => l.cle), [`plustard:${cle}`]);
  assert.ok(session.revalidated.includes("/admin"));
  // La meme ligne, notee le jour du test : la carte est partie ; notee la veille : elle est revenue.
  db.tables.leads = [{ id: ID(5), type: "contact", first_name: "Client", last_name: "Exemple 5", phone: null, workflow_status: null, created_at: ilYa(3 * H) }];
  db.tables.admin_taches_cochees[0].jour = "2027-01-05";
  const d = await charger();
  assert.deepEqual([d.cartes.length, d.remises], [0, 1]);
  db.tables.admin_taches_cochees[0].jour = "2027-01-04";
  assert.equal((await charger()).cartes.length, 1);
  db.tables.admin_taches_cochees = [];
  await plusTardAction(cle, true);
  assert.deepEqual(await plusTardAction(cle, false), { ok: true });
  assert.equal(db.tables.admin_taches_cochees.length, 0);
  db.missing.add("admin_taches_cochees");
  assert.deepEqual(await plusTardAction(cle, true), { ok: false, erreur: "sql71" });
});
await test("nombre de jours avant une relance : bornes, enregistrement, trace sans donnee personnelle", async () => {
  vider();
  for (const faux of [0, 61, 2.5, "8" as never, NaN]) assert.deepEqual(await changerSeuilRelanceAction(faux), { ok: false, erreur: "valeur" }, String(faux));
  db.tables.reglages_prix = [];
  assert.deepEqual(await changerSeuilRelanceAction(8), { ok: true });
  assert.deepEqual(db.tables.reglages_prix.map((l) => [l.genre, l.cle, Number(l.valeur)]), [["divers", B.CLE_RELANCE, 8]]);
  assert.equal(journal.length, 1);
});

// -------------------------------------------------------------------- ecran
await test("ecran d'exemple : tout est montre, dans les trois langues, sans tiret long ni moyen", () => {
  const d = donneesExemple(NOW);
  for (const l of LANGUES) {
    const html = rendre(l, createElement(Briefing, { donnees: d, essai: true }));
    const txt = texteDe(html);
    const t = messages[l].admin_2027;
    for (const k of ["decisions", "attente", "journee", "commissions", "signal", "pourquoi", "detail", "pret", "ouvrir_envoyer", "modifier", "plus_tard"]) assert.ok(txt.includes(texteDe(t[k])), `${l} ${k}`);
    assert.doesNotMatch(txt, /[\u2013\u2014]/, l);
    assert.doesNotMatch(txt, /\{\w+\}|admin_2027\.|undefined|NaN/, l);
    // Une seule carte a la fois.
    assert.equal(html.match(/<article/g)?.length, 1);
    assert.equal(html.match(/class="a27-aide-bouton"/g)?.length, 5, `${l} : un « ? » par bloc`);
  }
  const txt = texteDe(rendre("fr", createElement(Briefing, { donnees: d })));
  assert.match(txt, /Mardi 5 janvier 2027\. Bonjour Julien/);
  assert.match(txt, /5 décisions ce matin, environ 21 minutes\./);
  assert.match(txt, /1 sur 5/);
});
await test("montants : trois lignes HT, TVA 17 %, Total, jamais un seul montant", () => {
  const html = rendre("fr", createElement(Briefing, { donnees: donneesExemple(NOW) }));
  const bloc = html.slice(html.indexOf('data-bloc="commissions"'));
  const lignes = [...bloc.slice(0, bloc.indexOf("</dl>")).matchAll(/<dt>([^<]*)<\/dt><dd[^>]*><span[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]].map((x) => x.replace(/[\u00a0\u202f]/g, " ")));
  assert.equal(lignes.length, 3, bloc.slice(0, 600));
  assert.match(lignes[0][0], /HT/);
  assert.match(lignes[1][0], /TVA.*17/);
  assert.match(lignes[2][0], /Total/);
  assert.deepEqual(lignes.map((x) => x[1]), ["15 000,00 €", "2 550,00 €", "17 550,00 €"]);
});
await test("donnees d'exemple : visiblement fausses, aucune vraie adresse ni vrai numero", () => {
  const txt = JSON.stringify(donneesExemple(NOW));
  for (const m of txt.matchAll(/[\w.]+@[\w.-]+/g)) assert.match(m[0], /@domaine-test\.lu$/);
  for (const m of txt.matchAll(/\+\d[\d ]+/g)) assert.match(m[0], /^\+352 000 000 0\d\d$/);
  for (const m of txt.matchAll(/"nom":"([^"]*)"/g)) assert.match(m[1], /^Client Exemple \d+$/);
});
await test("page d'accueil : briefing seulement avec le nouvel admin ; Agenda et ancien admin gardent la page d'avant ; refusee sans session", async () => {
  vider();
  const Accueil = (await import("../app/admin/page")).default as (p: { searchParams: Promise<{ vue?: string }> }) => Promise<{ type: unknown }>;
  const ouvrir = (vue?: string) => Accueil({ searchParams: Promise.resolve({ vue }) });
  assert.notEqual((await ouvrir()).type, Briefing);
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  assert.equal((await ouvrir()).type, Briefing);
  assert.notEqual((await ouvrir("journee")).type, Briefing);
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    db.calls.length = 0;
    await assert.rejects(ouvrir(), /REDIRECT/, qui);
    assert.ok(!db.calls.some((c) => /^(leads|estimation_requests|crm_contacts|crm_affaires|offmarket_requests):/.test(c)), qui);
  }
});

// -------------------------------------------------------------- activation
await test("activation : cookie ecrit par le serveur, seulement avec une session complete ; retour a tout moment", async () => {
  const { activerA27Action } = await import("../app/admin/apparence-actions");
  vider();
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    assert.deepEqual(await activerA27Action(true), { ok: false, erreur: "session" }, qui);
  }
  as("admin");
  assert.deepEqual(await activerA27Action("1" as never), { ok: false, erreur: "valeur" });
  assert.ok(!session.cookies.has(COOKIE_ACTIF));
  await activerA27Action(true);
  const c = session.cookies.get(COOKIE_ACTIF);
  assert.equal(c?.value, "1");
  assert.deepEqual([c?.options?.httpOnly, c?.options?.secure, c?.options?.sameSite, c?.options?.path], [true, true, "lax", "/admin"]);
  await activerA27Action(false);
  assert.equal(session.cookies.get(COOKIE_ACTIF)?.value, "0");
});
await test("bandeau d'essai dans l'ancien accueil seulement ; reglages du nouvel admin seulement quand il est actif", async () => {
  vider();
  const { BandeauEssai } = await import("../components/admin/a27/BasculerA27");
  const { ReglagesA27 } = await import("../components/admin/a27/ReglagesA27");
  const { AdminNavProvider } = await import("../components/admin/AdminNavProvider");
  const { CoqueA27 } = await import("../components/admin/a27/CoqueA27");
  const Accueil = (await import("../app/admin/page")).default;
  const Reglages = (await import("../app/admin/settings/page")).default;
  const contient = (v: unknown, type: unknown, vus = new Set<unknown>()): boolean => {
    if (!v || typeof v !== "object" || vus.has(v)) return false;
    vus.add(v);
    return (v as { type?: unknown }).type === type || (Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).some((x) => contient(x, type, vus));
  };
  const accueil = (vue?: string) => Accueil({ searchParams: Promise.resolve({ vue }) });
  assert.ok(contient(await accueil(), BandeauEssai) && !contient(await Reglages(), ReglagesA27));
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  assert.ok(!contient(await accueil("journee"), BandeauEssai) && contient(await Reglages(), ReglagesA27));
  for (const l of LANGUES) {
    const t = messages[l].admin_2027;
    assert.ok(texteDe(rendre(l, createElement(BandeauEssai))).includes(t.essayer));
    assert.equal(rendre(l, createElement(ReglagesA27, { seuil: 6 })), "", "rien dans l'ancien admin");
    const html = rendre(l, createElement(AdminNavProvider, { initialDisposition: null, disponible: true, initialCounts: {}, initialSecurite: { etat: "ok", alertes: 0 } as never, compte: "Compte Exemple", masquees: [], children: createElement(CoqueA27, { theme: "chaux", repliee: false, children: createElement(ReglagesA27, { seuil: 6 }) }) }));
    assert.match(html, /id="a27-reglages"/);
    for (const k of ["theme_sapin", "theme_chaux", "theme_gris", "seuil_titre", "revenir"]) assert.ok(texteDe(html).includes(t[k]), `${l} ${k}`);
    assert.match(html, /data-a27-theme="chaux" aria-pressed="true"/);
  }
});

await test("apercu : refuse sans session complete ; mention en haut ; aucune table de donnees lue, aucune ecriture", async () => {
  vider();
  const Apercu = (await import("../app/admin/apercu-2027/page")).default;
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    await assert.rejects(Apercu(), /REDIRECT/, qui);
  }
  as("admin");
  db.calls.length = 0;
  const avant = rendre("fr", await Apercu());
  assert.match(avant, /class="a27-scene-seule" data-a27-theme="sapin"/);
  assert.ok(texteDe(avant).startsWith(`|${messages.fr.admin_2027.apercu_mention}`), texteDe(avant).slice(0, 80));
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  assert.doesNotMatch(rendre("fr", await Apercu()), /a27-scene-seule/);
  assert.deepEqual(db.calls.filter((c) => !/^(rpc:|admin_)/.test(c)), []);
  assert.deepEqual(db.calls.filter((c) => c.startsWith("admin_taches")), []);
  // Chaque lien mene a une page qui existe.
  for (const m of avant.matchAll(/href="(\/admin[^"#?]*)/g)) assert.doesNotThrow(() => lire(`app${m[1]}/page.tsx`), m[1]);
});

// ------------------------------------------------------------ rien ne part seul
await test("aucun envoi dans les fichiers du tableau de bord ; aucune IA, tous les modules importes compris", () => {
  const miens = [...["lib/admin2027", "components/admin/a27"].flatMap((d) => readdirSync(join(root, d)).map((f) => `${d}/${f}`)), "app/admin/briefing-actions.ts"];
  const chemin = (de: string, vers: string): string | null => {
    const base = vers.startsWith("@/") ? vers.slice(2) : vers.startsWith(".") ? join(de, "..", vers) : null;
    return base === null ? null : ([base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((p) => /\.tsx?$/.test(p) && existsSync(join(root, p))) ?? null);
  };
  const vus = new Set<string>();
  const suivre = (f: string, par: string) => {
    if (vus.has(f)) return;
    vus.add(f);
    // Un « import type » disparait a la compilation : il n'amene aucun code.
    for (const m of lire(f).matchAll(/^(?:import|export)\s(?!type\b)[^"';]*?from\s*"([^"]+)"|^import\s*"([^"]+)"|\bimport\(\s*"([^"]+)"/gm)) {
      const vers = m[1] ?? m[2] ?? m[3];
      // Ce qui appelle une IA : les services, leurs deux portes d'entree et ce qui s'en sert. Le masquage des numeros (lib/ia/telephones) est un calcul pur.
      assert.doesNotMatch(vers, /anthropic|mistral|groq|openai|ia\/passerelle|claude\/(client|translate)|claude-(fallback|answer)/, `${par} > ${f} importe ${vers}`);
      const suite = chemin(f, vers);
      if (suite) suivre(suite, `${par} > ${f}`);
    }
  };
  for (const f of ["lib/ia/passerelle.ts", "lib/claude/client.ts"]) assert.ok(existsSync(join(root, f)), `${f} a change de nom : controle sans valeur`);
  for (const f of miens) {
    suivre(f, "");
    assert.doesNotMatch(lire(f), /sendMail|envoyerAvis|nodemailer|email\/smtp|\bfetch\(/, f);
  }
  assert.ok(vus.size > 60 && vus.has("lib/estimation/avis-serveur.ts"), `${vus.size} fichiers lus`);
});
await test("page Vendeurs : l'adresse d'un vendeur mene a une seule ligne", () => {
  const src = lire("app/admin/vendeurs/page.tsx");
  assert.match(src, /id=\{ancre \? `vendeur-\$\{v\.id\}` : undefined\}/);
  // Trois listes : « A rappeler » et « Autres » couvrent chaque vendeur une fois, « Relances » les repete sans ancre.
  const relances = src.match(/relances\.map\(\(r\) => ligne\(r\.vendeur,[\s\S]*?\)\)\}<\/ul>/)?.[0] ?? "";
  assert.match(relances, /, false, false\)\)\}<\/ul>$/);
});

await fin();
