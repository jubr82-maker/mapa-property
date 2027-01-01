// Briefing du nouvel admin 2027 : regles des cartes, lecture des donnees,
// ecran, paquet de cartes, « Plus tard » et gardes. Vraies pages et vraies
// actions, fausse base, aucun reseau, donnees inventees seulement.
// Lancement : pnpm test:admin-2027-briefing
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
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
const demande = (n: number, x: Record<string, unknown> = {}) => ({ id: ID(n), status: "new", locale: "fr", created_at: ilYa(J), contact_name: `Client Exemple ${n}`, contact_email: `exemple${n}@domaine-test.lu`, contact_phone: `+352 000 000 00${n}`, inputs: { type: "maison", commune: "Mamer", delaiVente: "3_mois" }, ...x });
const avis = (n: number, x: Record<string, unknown> = {}) => ({ estimation_id: ID(n), avis: { type: "maison", commune: "Mamer" }, langue: "fr", statut: "a_faire", recu_le: ilYa(J), echeance: ilYa(-5 * H), valide_le: null, ...x });
const partie = (role: string, x: Record<string, unknown> = {}) => ({ id: `p-${role}`, role, avec_pret: false, contact: { reference: `CT-TEST-${role}` }, kyc_dossiers: { reference: `KYC-TEST-${role}`, decision: "accepter", valide_le: ilYa(J), niveau_risque: "faible", vr_accord_gerant: null, piece_expiration: "2030-01-01", ppe_controle_fait: true, kyc_pieces: [], kyc_filtrages: [], ...x } });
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
  for (const t of ["leads", "estimation_requests", "estimation_avis", "crm_affaires", "offmarket_requests", "crm_contacts", "admin_taches_cochees"]) {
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
await test("aucune IA et aucun envoi dans le code du tableau de bord, imports compris", () => {
  const vus = new Set<string>();
  const suivre = (f: string) => {
    if (vus.has(f)) return;
    vus.add(f);
    const src = lire(f);
    for (const m of src.matchAll(/(?:from|import\()\s*"([^"]+)"/g)) {
      assert.doesNotMatch(m[1], /anthropic|mistral|groq|openai|nodemailer|(^|\/)lib\/(claude|ai|ia|llm)\b|email\/smtp/, `${f} importe ${m[1]}`);
      if (m[1].startsWith("./") && f.startsWith("lib/admin2027/")) suivre(`lib/admin2027/${m[1].slice(2)}.ts`);
    }
    assert.doesNotMatch(src, /sendMail|envoyerAvis|\bfetch\(/, f);
  };
  for (const d of ["lib/admin2027", "components/admin/a27"]) for (const f of readdirSync(join(root, d))) suivre(`${d}/${f}`);
  suivre("app/admin/briefing-actions.ts");
  assert.ok(vus.size > 15, `${vus.size} fichiers lus`);
});

await fin();
