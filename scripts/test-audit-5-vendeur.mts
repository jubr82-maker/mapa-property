// Audit du 28 dec. 2026, lot 5 : espace vendeur.
//  - A30 : aucune coordonnee dans un avis, montre ou non ;
//  - F35 : deux confirmations en meme temps previennent l'agence une fois ;
//  - C15 : une alerte ne se ferme que depuis son bien ;
//  - C11 : aucune ligne changee, l'admin ne lit pas « enregistre » ;
//  - I188 : une panne n'est ni un « lien invalide », ni une liste vide ;
//  - C13, IA103 : chaque action laisse une trace, sans donnee de client.
// Fausse base en memoire, personnes inventees, aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-vendeur.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const vraiLog = console.log;
const muet = () => {};
const alertes: string[] = [];
Object.assign(console, { log: muet, info: muet, error: muet, warn: (x: unknown) => void alertes.push(String(x)) });
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    vraiLog(`PASS ${nom}`);
  } catch (e) {
    ko++;
    vraiLog(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "VAPID_PUBLIC_KEY", "NEXT_PUBLIC_SITE_URL"]) delete process.env[k];
const db = installFakeSupabase({});
let panne: (url: string) => boolean = () => false;
const base = globalThis.fetch;
globalThis.fetch = (async (u: string | URL | Request, i?: RequestInit) => {
  if (panne(String(u instanceof Request ? u.url : u))) return new Response(JSON.stringify({ code: "57014", message: "simule" }), { status: 500, headers: { "content-type": "application/json" } });
  return base(u, i);
}) as typeof fetch;

const E = await import("../lib/vendeur/espace");
const G = await import("../lib/vendeur/gestion");
const A = await import("../app/admin/properties/[id]/espace-vendeur/actions");
const { POST: confirmer } = await import("../app/api/espace-vendeur/confirmer/route");
const { nouveauJeton } = await import("../lib/email/jetons");
const { supabaseService } = await import("../lib/supabase-service");
const { resetRateLimitMemory } = await import("../lib/rate-limit");
const { resetJournalMemory } = await import("../lib/security/journal");
const svc = supabaseService();

const NOW = new Date();
const id = (n: number) => `00000000-0000-4000-8000-000000000${n}`;
const [B1, B2, C1, V1, AF1, ACCES, DEMANDE] = [101, 102, 201, 301, 601, 401, 501].map(id);
const dans = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const journal: Record<string, unknown>[] = [];
db.rpc.security_journal_add = (a) => void journal.push(a);
let jeton = "";
let jetonDemande = "";
const depart = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.missing.clear();
  panne = () => false;
  alertes.length = 0;
  journal.length = 0;
  resetRateLimitMemory();
  resetJournalMemory();
  as("admin");
  const j = nouveauJeton(NOW);
  const d = nouveauJeton(NOW);
  jeton = j.jeton;
  jetonDemande = d.jeton;
  db.tables.properties = [{ id: B1, slug: "bien-un", title_fr: "Maison exemple", city: "Mamer", is_published: true, mandate_type: "exclusive" }, { id: B2, slug: "bien-deux", title_fr: "Autre exemple", city: "Mamer", is_published: true, mandate_type: "simple" }];
  db.tables.crm_affaires = [{ id: AF1, reference: "A-2026-0001", property_id: B1, type_affaire: "vente", statut: "en_cours" }];
  db.tables.crm_parties = [{ affaire_id: AF1, contact_id: C1, role: "vendeur" }];
  db.tables.crm_contacts = [{ id: C1, reference: "C-2026-0001", nom: "Exemple", prenom: "Client", email: null, langue: "fr", roles: ["vendeur"], fusionne_dans: null }];
  db.tables.vendeur_acces = [{ id: ACCES, property_id: B1, contact_id: C1, affaire_id: AF1, mandat: "exclusive", empreinte: j.empreinte, cree_le: dans(-1000), expire_le: dans(864e5), revoque_le: null, revoque_raison: null, alerte_vue_le: null }];
  db.tables.vendeur_visites = [{ id: V1, property_id: B1, visite_le: dans(-864e5), statut: "faite", avis: null, avis_montre_le: null }];
  db.tables.vendeur_demandes = [{ id: DEMANDE, acces_id: ACCES, action: "prix", empreinte: d.empreinte, creee_le: dans(-1000), expire_le: dans(864e5), confirmee_le: null, traitee_le: null }];
};
const ouvrir = () => E.ouvrirEspace(svc, jeton, "203.0.113.5", "fr", NOW);

await test("A30 : coordonnees refusees dans un avis, meme cache", async () => {
  depart();
  for (const montrer of [true, false]) assert.deepEqual(await G.enregistrerAvis(svc, B1, V1, "Rappeler exemple1@domaine-test.lu", montrer, "admin"), { ok: false, erreur: "coordonnees" });
  assert.equal(db.tables.vendeur_visites[0].avis, null);
  assert.deepEqual(await G.enregistrerAvis(svc, B1, V1, "", false, "admin"), { ok: true }, "vider reste possible");
});
await test("F35 : deux confirmations en meme temps, une seule alerte, la meme reponse", async () => {
  depart();
  const vues: string[] = [];
  const prevenir = (async (_t: string, lien: string) => { vues.push(lien); return 1; }) as never;
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => E.confirmerDemande(svc, jetonDemande, NOW, { prevenir }))), ["prix", "prix", "prix"]);
  assert.equal(vues.length, 1);
});
await test("C15 : l'alerte d'un lien coupe ne se ferme que depuis son bien", async () => {
  depart();
  Object.assign(db.tables.vendeur_acces[0], { revoque_le: dans(-500), revoque_raison: "mandat" });
  assert.equal((await A.alerteVueAction(B2, ACCES)).ok, false);
  assert.equal(db.tables.vendeur_acces[0].alerte_vue_le, null);
  assert.deepEqual(await A.alerteVueAction(B1, ACCES), { ok: true });
  assert.ok(db.tables.vendeur_acces[0].alerte_vue_le);
});
await test("C11 : rien de change dans la base : dit clairement", async () => {
  depart();
  const non = { ok: false, erreur: "absent" };
  assert.deepEqual(await A.revoquerAction(B2, ACCES), non);
  assert.deepEqual(await A.statutVisiteAction(B2, V1, "annulee"), non);
  assert.deepEqual(await A.avisAction(B2, V1, "Belle lumière.", true), non);
  assert.deepEqual(await A.traiterAction(B2, DEMANDE), non);
  assert.equal(journal.length, 0, "aucune trace d'une action sans effet");
});
await test("I188 : panne de lecture, le vendeur ne lit pas « lien invalide » et rien n'est coupe", async () => {
  for (const table of ["/vendeur_acces", "/crm_affaires", "/properties"]) {
    depart();
    panne = (u) => u.includes(table);
    assert.equal((await ouvrir()).etat, "panne", table);
    assert.ok(alertes.length > 0, `${table} : trace technique`);
    assert.equal(await E.demanderAction(svc, jeton, "prix", NOW), "echec", table);
    assert.equal(db.tables.vendeur_acces[0].revoque_le, null);
  }
  depart();
  assert.equal((await ouvrir()).etat, "ok", "temoin");
});
await test("I188 : confirmation pendant une panne : 503, le lien reste bon ensuite", async () => {
  const demande = () => confirmer(new Request("http://local.test/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jeton: jetonDemande }) }));
  depart();
  panne = (u) => u.includes("/vendeur_demandes");
  assert.equal((await demande()).status, 503);
  panne = (u) => u.includes("/vendeur_acces");
  assert.equal((await demande()).status, 503);
  panne = () => false;
  assert.equal((await demande()).status, 200);
});
await test("I188 : cote admin, une liste illisible n'est jamais une liste vide", async () => {
  for (const table of ["/vendeur_acces", "/vendeur_visites", "/vendeur_demandes", "/vendeur_etapes", "/vendeur_vues_immotop", "/crm_contacts"]) {
    depart();
    panne = (u) => u.includes(table);
    assert.equal((await G.chargerGestion(svc, B1)).illisible, true, table);
  }
  depart();
  assert.equal((await G.chargerGestion(svc, B1)).illisible, false, "temoin");
  panne = (u) => u.includes("/vendeur_");
  assert.equal((await G.controlerLiens(svc)) , 0);
  assert.equal(await G.liensCoupes(svc), null, "panne : ni « aucun lien coupe »");
  assert.equal(await G.demandesOuvertes(svc), null, "ni « aucune demande »");
  assert.ok(alertes.length >= 3, "trois traces techniques");
});
await test("I188 : demandes et liens coupes, panne d'une seule lecture, SQL absent, base saine", async () => {
  const poser = () => {
    depart();
    Object.assign(db.tables.vendeur_demandes[0], { confirmee_le: dans(-10) });
    db.tables.vendeur_acces.push({ ...db.tables.vendeur_acces[0], id: id(402), empreinte: "autre", revoque_le: dans(-500), revoque_raison: "mandat" });
  };
  poser();
  assert.deepEqual((await G.demandesOuvertes(svc))?.map((d) => d.bienId), [B1], "temoin");
  assert.deepEqual((await G.liensCoupes(svc))?.map((l) => l.bienId), [B1], "temoin");
  panne = (u) => u.includes("/vendeur_acces");
  assert.equal(await G.demandesOuvertes(svc), null, "demandes lues mais biens illisibles : une demande ne disparait pas");
  poser();
  for (const t of ["vendeur_acces", "vendeur_demandes"]) db.missing.add(t);
  assert.deepEqual([await G.demandesOuvertes(svc), await G.liensCoupes(svc)], [[], []], "SQL 67 pas lance : rien n'existe encore, ce n'est pas une panne");
  // Bandeau en tete du CRM, execute : rien a dire sur une base saine et vide ; une panne d'une seule lecture est dite.
  const { VendeursARappeler } = await import("../app/admin/contacts/_components/VendeursARappeler");
  const sain = () => {
    depart();
    for (const t of ["estimation_requests", "vendeurs_suivi", "vendeurs_relances", "estimation_envois"]) db.tables[t] = [];
  };
  sain();
  assert.equal(await VendeursARappeler(), null, "temoin : aucun bloc");
  for (const [quoi, filtre] of [["demandes", "/vendeur_demandes"], ["liens coupes", "revoque_raison=eq.mandat"]]) {
    sain();
    panne = (u) => decodeURIComponent(u).includes(filtre);
    assert.notEqual(await VendeursARappeler(), null, `bandeau du CRM : ${quoi} illisibles`);
  }
  const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
  assert.match(lire("app/admin/vendeurs/page.tsx"), /demandes === null \? [\s\S]{0,200}<ErreurExpliquee cle="commun\.lecture" \/>/, "la page Vendeurs le dit");
  assert.match(lire("app/admin/properties/[id]/espace-vendeur/page.tsx"), /g\.illisible \|\| coupes === null \? <p[^>]*data-illisible/, "la page du bien le dit");
});
await test("I188 : fiche du vendeur illisible a la seconde lecture : « doute », jamais « contact absent » ; aucun acces ouvert ni coupe", async () => {
  for (const reussies of [0, 1, 2]) {
    depart();
    db.tables.crm_contacts[0].email = "exemple1@domaine-test.lu";
    let n = 0;
    const enPanne = () => { n = 0; panne = (u) => u.includes("/crm_contacts") && ++n > reussies; };
    enPanne();
    assert.equal(await E.contactParId(svc, C1), undefined, `panne apres ${reussies} lecture(s)`);
    enPanne();
    assert.deepEqual(await G.creerAcces(svc, { bienId: B1, affaireId: AF1, contactId: C1, qui: "admin" }, NOW), { ok: false, erreur: "doute" });
    enPanne();
    const choix = await G.choixDestinataires(svc, B1);
    assert.equal(choix.ok && choix.affaires[0].vendeurs[0].raison, "doute");
    enPanne();
    assert.deepEqual(await G.envoyerLien(svc, { bienId: B1, jeton, affaireId: AF1, contactId: C1, emailVu: "exemple1@domaine-test.lu" }, NOW), { ok: false, erreur: "doute" });
    assert.equal(db.tables.vendeur_acces.length, 1, "aucun lien cree");
    assert.equal(db.tables.vendeur_acces[0].revoque_le, null, "aucun lien coupe");
  }
  depart();
  assert.equal((await E.contactParId(svc, C1))?.reference, "C-2026-0001", "temoin");
  db.tables.crm_contacts = [];
  assert.equal(await E.contactParId(svc, C1), null, "vraiment absent");
});
await test("C13, IA103 : chaque action laisse une ligne au journal, sans donnee", async () => {
  depart();
  const actions: [string, () => Promise<{ ok: boolean }>][] = [
    ["choix", () => A.choixAction(B1)],
    ["visite", () => A.visiteAction(B1, "2027-01-05T10:00")],
    ["statut", () => A.statutVisiteAction(B1, V1, "faite")],
    ["avis", () => A.avisAction(B1, V1, "Belle lumière au salon.", true)],
    ["immotop", () => A.immotopAction(B1, NOW.toISOString().slice(0, 10), 12)],
    ["etape", () => A.etapeAction(B1, "Visite groupée", "")],
    ["traiter", () => (Object.assign(db.tables.vendeur_demandes[0], { confirmee_le: dans(-10) }), A.traiterAction(B1, DEMANDE))],
    ["revoquer", () => A.revoquerAction(B1, ACCES)],
  ];
  for (const [nom, f] of actions) {
    journal.length = 0;
    const r = await f();
    assert.equal(r.ok, true, `${nom} : ${JSON.stringify(r)}`);
    assert.equal(journal.length, 1, `${nom} : ${JSON.stringify(journal)}`);
    // L'adresse de l'administrateur fictif est attendue ; tout le reste est relu.
    const sansActeur = JSON.stringify(journal[0], (k, v) => (k === "p_actor" ? undefined : v));
    assert.ok(!/lumi|group|Exemple|domaine-test/i.test(sansActeur), `${nom} : ${sansActeur}`);
  }
});
await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
