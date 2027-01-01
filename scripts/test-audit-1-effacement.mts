// Audit du 28 dec. 2026, lot 1, defauts A6, A7, A8, A35 et A36 : effacer une
// personne. Avant : l'anonymisation vidait la fiche seulement, disait « reussi »
// quand les textes n'etaient pas effaces, laissait les copies de fusion, les
// fiches absorbees et les formulaires du site ; un import Apimo ou une reprise
// recreait la personne.
// Fausse base en memoire, personnes inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-effacement.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerListeStockage } from "./test-helpers/liste-stockage";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");

type Ligne = Record<string, unknown>;
type Retour = { ok: boolean; erreur?: string; [k: string]: unknown };
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ crm_contacts: [], security_journal: [] });
db.evalOr = true;
const panne = installerPanneLecture();
const stockage = installerListeStockage(db);
// Panne d'ecriture, table par table, et colonnes obligatoires (NOT NULL), comme la vraie base.
const refus = new Set<string>();
const obligatoires: Record<string, string[]> = { nda_requests: ["full_name", "email"], leads: ["email"] };
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const m = (init?.method ?? "GET").toUpperCase();
  const table = url.pathname.replace("/rest/v1/", "");
  const rep = (code: string, message: string) => new Response(JSON.stringify({ code, message }), { status: 400, headers: { "content-type": "application/json" } });
  if (url.origin === FAKE_SUPABASE_URL && ["PATCH", "DELETE", "POST"].includes(m)) {
    if (refus.has(table)) return rep("57014", "canceling statement due to statement timeout");
    const corps = init?.body && m === "PATCH" ? (JSON.parse(String(init.body)) as Ligne) : {};
    const col = (obligatoires[table] ?? []).find((c) => corps[c] === null);
    if (col) return rep("23502", `null value in column "${col}" of relation "${table}" violates not-null constraint`);
  }
  return suite(input, init);
}) as typeof fetch;

const { sceller, empreinteEmail, empreinteTelephone, preparerContact } = await import("../lib/conformite/chiffrement");
const { ouvrirFormulaire, scellerFormulaire } = await import("../lib/security/formulaires-crypto");
const { supabaseService } = await import("../lib/supabase-service");
const { anonymiserContact } = await import("../lib/crm/anonymiser");
const C = await import("../lib/crm/contacts");
const I = await import("../lib/crm/import-apimo-serveur");
const E = (await import("../lib/crm/effacement").catch(() => ({}))) as unknown as typeof import("../lib/crm/effacement");
as("admin");
const svc = supabaseService();
const MAINTENANT = new Date("2026-12-28T10:00:00Z");
const anonymiser = (ref: string) => anonymiserContact(svc, "agent@domaine-test.lu", ref, ref, MAINTENANT) as Promise<Retour>;

const ID = (n: number) => `00000000-0000-4000-8000-00000000070${n}`;
const REF = (n: number) => `C-2020-070${n}`;
const MAIL = "personne.inventee@domaine-test.lu";
const TEL = "+352621000071";
const fiche = (n: number, plus: Ligne = {}): Ligne => ({
  id: ID(n), reference: REF(n), cree_le: "2020-01-01T08:00:00Z", type_contact: "personne_physique", langue: "fr", roles: ["vendeur"], types_bien: [], communes: [], options_bien: [], vend_types_bien: ["maison"],
  fusionne_dans: null, consentement_offres: null, consentement_le: null, anonymise_le: null, saluer_prenom: true, vend_commune: "Dudelange", vend_prix: 500000, origine_table: "leads", origine_id: `lead-${n}`, reference_apimo: `AP-${n}`, reference_externe: `EXT-${n}`,
  ...preparerContact({ nom: `Inventee${n}`, prenom: "Personne", telephone: TEL, email: MAIL, adresse: "1 rue du Test", date_naissance: "1970-01-01", lieu_naissance: "Testville", nationalite: "Testlande", prochaine_action: "Rappeler", adresse_rue: "1 rue du Test", adresse_ville: "Testville", fiche_complete: "{}" }), ...plus,
});
const FORMS = ["leads", "estimation_requests", "offmarket_requests", "nda_requests", "arcova_waitlist", "mandats", "property_search_private"] as const;
const semer = () => {
  panne.tables.clear();
  refus.clear();
  db.missing.clear();
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  const s = (n: number, table: "leads" | "estimation_requests" | "offmarket_requests" | "nda_requests" | "arcova_waitlist" | "mandats" | "property_search_private", l: Ligne): Ligne => scellerFormulaire(table, { id: ID(n), created_at: "2020-01-01T08:00:00Z", ...l });
  Object.assign(db.tables, {
    crm_contacts: [fiche(1), fiche(2, { fusionne_dans: ID(1), fusionne_le: "2020-02-01T08:00:00Z" }), fiche(3, { ...preparerContact({ nom: "Exemple 3", email: "autre@domaine-test.lu", telephone: "+352621000073" }) })],
    crm_demandes: [{ id: "d1", contact_id: ID(1), recue_le: "2020-01-01T08:00:00Z", ...sceller("crm_demandes", { message: "Message de Inventee1", demande: "x" }) }],
    crm_historique: [{ id: "h1", contact_id: ID(1), le: "2020-01-01T08:00:00Z", type_echange: "note", ...sceller("crm_historique", { texte: "Note sur Inventee1" }) }],
    crm_fusions: [{ id: "f1", garde_id: ID(1), absorbe_id: ID(2), avant_garde: fiche(1), avant_absorbe: fiche(2), annulee_le: null, annulable_jusqu: "2020-03-01T08:00:00Z" }],
    crm_controles_manuels: [{ id: "m1", contact_id: ID(1), controle: "presse", ...sceller("crm_controles_manuels", { note: "Article sur Inventee1" }) }],
    crm_recherche_details: [{ contact_id: ID(1), delai: "annee", villages: ["Belair"] }],
    leads: [
      s(1, "leads", { first_name: "Personne", last_name: "Inventee1", email: MAIL, phone: TEL, message: "Bonjour", status: "new", user_agent: "Navigateur", workflow_history: [{ at: "2020-01-02", to: "contacted", note: "vu avec Inventee1" }] }),
      s(2, "leads", { first_name: "Client", last_name: "Exemple 2", email: "autre@domaine-test.lu", phone: TEL, status: "new" }),
    ],
    estimation_requests: [s(1, "estimation_requests", { contact_name: "Inventee1", contact_email: MAIL, contact_phone: TEL, status: "deleted", ip_hash: "abc", inputs: { commune: "Dudelange", contactEmail: MAIL, contactName: "Inventee1", adresseBien: "1 rue du Test" }, internal_output: { total: 1, inputs_snapshot: { commune: "Dudelange", contactEmail: MAIL } } })],
    offmarket_requests: [s(1, "offmarket_requests", { prenom: "Personne", nom: "Inventee1", email: MAIL, telephone: TEL })],
    nda_requests: [s(1, "nda_requests", { full_name: "Inventee1", email: MAIL, phone: TEL, source_ip: "10.0.0.1" })],
    arcova_waitlist: [s(1, "arcova_waitlist", { full_name: "Inventee1", email: MAIL, phone: TEL })],
    mandats: [s(1, "mandats", { client_name: "Inventee1", client_email: MAIL, client_phone: TEL, status: "expire" }), s(4, "mandats", { client_name: "Inventee1", client_email: MAIL, client_phone: TEL, status: "vendu" })],
    property_search_private: [{ ...s(1, "property_search_private", { client_name: "Inventee1", client_email: MAIL, client_phone: TEL }), search_id: ID(1) }],
  });
};
const vide = (l: Ligne, cols: string[]) => { for (const c of cols) assert.ok(l[c] === null || l[c] === undefined, `${c} reste rempli`); };
const contact = (n: number) => db.tables.crm_contacts[n - 1];

await test("anonymisation : fiche, fiche absorbee, copies de fusion, textes et note de controle vides", async () => {
  semer();
  const r = await anonymiser(REF(1));
  assert.equal(r.ok, true, r.erreur);
  for (const n of [1, 2]) {
    vide(contact(n), ["prenom", "email", "telephone", "adresse", "date_naissance", "prochaine_action", "fiche_complete", "empreinte_email", "empreinte_telephone", "reference_apimo", "reference_externe", "origine_table", "origine_id", "vend_commune", "vend_prix"]);
    assert.ok(contact(n).anonymise_le, `fiche ${n} non marquee`);
  }
  assert.deepEqual(db.tables.crm_fusions[0].avant_garde, {});
  assert.deepEqual(db.tables.crm_fusions[0].avant_absorbe, {});
  vide(db.tables.crm_demandes[0], ["message", "demande"]);
  vide(db.tables.crm_historique[0], ["texte"]);
  vide(db.tables.crm_controles_manuels[0], ["note"]);
  assert.equal(db.tables.crm_recherche_details.length, 0);
});
await test("anonymisation : formulaires de la meme personne vides, ceux d'un autre e-mail intacts", async () => {
  semer();
  const autre = JSON.stringify([db.tables.leads[1], contact(3)]);
  const r = await anonymiser(REF(1));
  assert.equal(r.ok, true, r.erreur);
  for (const t of FORMS) {
    vide(db.tables[t][0], ["empreinte_email", "empreinte_telephone", "source_ip", "user_agent", "ip_hash"]);
    const texte = JSON.stringify(ouvrirFormulaire(t, db.tables[t][0]));
    for (const x of ["Inventee1", MAIL, TEL, "Bonjour", "1 rue du Test"]) assert.ok(!texte.includes(x), `${t} garde ${x}`);
  }
  // Colonnes obligatoires de la base : « Anonyme », toujours chiffre.
  assert.match(String(db.tables.nda_requests[0].full_name), /^f1:/);
  assert.equal((db.tables.estimation_requests[0].inputs as Ligne).commune, "Dudelange");
  assert.equal(JSON.stringify([db.tables.leads[1], contact(3)]), autre, "une autre personne a ete touchee");
  // Mandat conclu : garde, et dit.
  assert.match(JSON.stringify(ouvrirFormulaire("mandats", db.tables.mandats[1])), /Inventee1/);
  assert.equal(r.gardes, 2);
});
await test("telephone partage, fiche sans e-mail : la demande qui porte l'e-mail d'une autre personne reste intacte et comptee", async () => {
  semer();
  for (const n of [1, 2]) Object.assign(contact(n), { email: null, empreinte_email: null });
  const autres = JSON.stringify(db.tables.leads);
  const r = await anonymiser(REF(1));
  assert.equal(r.ok, true, r.erreur);
  assert.equal(JSON.stringify(db.tables.leads), autres, "la demande d'une autre personne est videe");
  assert.ok(Number(r.gardes) >= 2, `gardes ${r.gardes}`);
  // Meme regle quand on cherche une personne par son seul telephone.
  semer();
  db.tables.crm_contacts = [];
  const l = await E.listerPersonne(svc, "agent@domaine-test.lu", TEL);
  assert.ok(l.ok);
  assert.deepEqual([...new Set(l.valeur.lignes.filter((x) => x.table === "leads").map((x) => x.decision))], ["a_verifier"]);
});
await test("vieille fiche, demande de moins de 3 ans : anonymisation refusee, rien n'est ecrit ; une autre personne au meme telephone ne la bloque pas", async () => {
  // property_search_private n'a que updated_at (SQL 18) ; date absente : recente, dans le doute.
  for (const [t, dates] of [...FORMS.map((t) => [t, t === "property_search_private" ? { created_at: undefined, updated_at: "2026-12-20T08:00:00Z" } : { created_at: "2026-12-20T08:00:00Z" }] as const), ["leads", { created_at: null }] as const]) {
    semer();
    Object.assign(db.tables[t][0], dates);
    const avant = JSON.stringify(db.tables);
    assert.equal((await anonymiser(REF(1))).erreur, "demande_recente", t);
    assert.equal(JSON.stringify(db.tables), avant, `${t} : quelque chose est ecrit`);
  }
  semer();
  db.tables.leads[1].created_at = "2026-12-20T08:00:00Z";
  assert.equal((await anonymiser(REF(1))).ok, true);
  for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(lire(`messages/${l}.json`)).admin_effacement.erreurs.demande_recente?.length > 20, l);
  assert.match(lire("app/admin/contacts/_components/ListeContactsView.tsx"), /\[[^\]]*"demande_recente"[^\]]*\]\.includes\(code\)/);
});
await test("personne qui demande son effacement : la demande recente est montree avec sa date, une confirmation en plus est exigee, puis l'effacement est fait", async () => {
  semer();
  db.tables.leads[0].created_at = "2026-12-20T08:00:00Z";
  db.tables.crm_demandes[0].recue_le = "2026-12-21T08:00:00Z";
  const l = await E.listerPersonne(svc, "agent@domaine-test.lu", MAIL, MAINTENANT);
  assert.ok(l.ok);
  assert.deepEqual(l.valeur.recentes, [{ table: "crm_demandes", le: "2026-12-21T08:00:00Z" }, { table: "leads", le: "2026-12-20T08:00:00Z" }]);
  const avant = JSON.stringify([db.tables.crm_contacts, db.tables.leads, db.tables.effacements ?? []]);
  for (const x of [undefined, false, "true", 1]) assert.equal(((await E.effacerPersonne(svc, "agent@domaine-test.lu", MAIL, l.valeur.signature, MAINTENANT, x)) as Retour).erreur, "demande_recente", String(x));
  assert.equal(JSON.stringify([db.tables.crm_contacts, db.tables.leads, db.tables.effacements ?? []]), avant);
  assert.ok((await E.effacerPersonne(svc, "agent@domaine-test.lu", MAIL, l.valeur.signature, MAINTENANT, true)).ok);
  assert.ok(!JSON.stringify(ouvrirFormulaire("leads", db.tables.leads[0])).includes("Inventee1"));
  // Rien de recent : aucune confirmation en plus.
  semer();
  const v = await E.listerPersonne(svc, "agent@domaine-test.lu", MAIL, MAINTENANT);
  assert.ok(v.ok);
  assert.deepEqual(v.valeur.recentes, []);
  assert.ok((await E.effacerPersonne(svc, "agent@domaine-test.lu", MAIL, v.valeur.signature, MAINTENANT)).ok);
  const vue = lire("app/admin/contacts/_components/EffacerPersonne.tsx");
  assert.match(vue, /effacerPersonneAction\(saisie, liste\.signature, recentesVues\)/);
  assert.match(vue, /disabled=\{enCours \|\| \(liste\.recentes\.length > 0 && !recentesVues\)\}/);
});
await test("une table en panne : jamais « reussi », fiche non marquee, un second essai finit le travail", async () => {
  for (const table of ["crm_demandes", "crm_historique", "crm_fusions", "crm_controles_manuels", "crm_recherche_details", "leads", "mandats", "property_search_private", "effacements"]) {
    semer();
    refus.add(table);
    const r = await anonymiser(REF(1));
    assert.equal(r.ok, false, `${table} en panne : dit reussi`);
    assert.equal(contact(1).anonymise_le, null, `${table} : fiche marquee`);
    assert.ok(contact(1).empreinte_email, `${table} : empreinte deja perdue, le second essai ne retrouverait rien`);
    refus.clear();
    const encore = await anonymiser(REF(1));
    assert.equal(encore.ok, true, `${table} : ${encore.erreur}`);
    assert.ok(!JSON.stringify(ouvrirFormulaire("leads", db.tables.leads[0])).includes("Inventee1"));
  }
});
await test("lecture d'un formulaire en panne : rien n'est efface ni ecrit au journal", async () => {
  semer();
  panne.tables.add("arcova_waitlist");
  const avant = JSON.stringify(db.tables.crm_contacts);
  assert.equal((await anonymiser(REF(1))).ok, false);
  assert.equal(JSON.stringify(db.tables.crm_contacts), avant);
  assert.equal((db.tables.journal_acces_conformite ?? []).length, 0);
});
await test("table effacements : empreintes et date seulement ; sans elle, l'effacement s'arrete avant de commencer", async () => {
  semer();
  await anonymiser(REF(1));
  assert.ok(db.tables.effacements.length >= 3);
  for (const l of db.tables.effacements) {
    assert.match(String(l.empreinte), /^h1:/);
    assert.deepEqual(Object.keys(l).filter((k) => !["id", "created_at"].includes(k)).sort(), ["efface_le", "empreinte"]);
  }
  semer();
  db.missing.add("effacements");
  const avant = JSON.stringify([db.tables.crm_contacts, db.tables.leads]);
  assert.equal((await anonymiser(REF(1))).erreur, "sql78b");
  assert.equal(JSON.stringify([db.tables.crm_contacts, db.tables.leads]), avant);
});

await test("import Apimo : la personne effacee est ignoree et comptee, jamais recreee ni completee", async () => {
  semer();
  await anonymiser(REF(1));
  const e = await E.chargerEffaces(svc);
  assert.ok(e.ok);
  assert.equal(e.valeur.bloque([empreinteEmail(MAIL)], null), true);
  assert.equal(e.valeur.bloque([E.empreinteRefApimo("AP-1")], null), true);
  assert.equal(e.valeur.bloque([empreinteTelephone(TEL)], "2026-12-29T00:00:00Z"), false, "demande recue apres l'effacement");
  assert.equal(e.valeur.bloque([empreinteEmail("autre@domaine-test.lu")], null), false);
  // Une vraie ligne de fichier, dans l'apercu puis dans l'import.
  const lignes = [{ n: 2, v: { nom: "Inventee1", prenom: "Personne", email: MAIL, telephone: TEL } }, { n: 3, v: { nom: "Fictive", prenom: "Personne", email: "exemple704@domaine-test.lu" } }];
  const opts = { genre: "contacts", paysDefaut: "LU", types: {}, langues: {}, langueDefaut: "fr", listes: {}, listesConnues: { categorie: [], etape: [], origine: [], origine_precise: [], type: [] }, libelles: { champs: {} } } as never;
  const a = await I.analyserLignes(svc, lignes as never, opts);
  assert.ok(a.ok, (a as Retour).erreur);
  assert.deepEqual(a.valeur.map((x) => x.etat), ["efface", "nouveau"]);
  db.tables.crm_imports = [{ id: ID(9), numero: "IMP-1", cree_le: "2026-12-28T08:00:00Z", statut: "en_cours", details: {}, lignes_total: 2 }];
  const b = await I.importerLignes(svc, "agent@domaine-test.lu", ID(9), lignes as never, { ...(opts as object), doublons: "completer" } as never);
  assert.ok(b.ok, (b as Retour).erreur);
  assert.deepEqual([b.valeur.effaces, b.valeur.crees], [1, 1]);
  assert.equal(db.tables.crm_contacts.length, 4);
  // Une fiche anonymisee n'est plus une cible de l'import.
  const idx = await I.chargerIndex(svc);
  assert.ok(idx.ok);
  assert.ok(![...idx.valeur.values()].some((c) => c.id === ID(1) || c.id === ID(2)), "fiche anonymisee encore dans l'index");
});
await test("reprise : une demande d'avant l'effacement ne recree pas la personne ; une demande d'apres, si", async () => {
  semer();
  await anonymiser(REF(1));
  const d = (le: string, id: string) => ({ origine_table: "leads" as const, origine_id: id, le, nom: "Inventee1", prenom: "Personne", telephone: TEL, email: MAIL, roles: [], source: "site_internet" as const, texte: null });
  const p = await C.planifierReprise(svc, [d("2020-01-01T08:00:00Z", "x1"), d("2026-12-29T08:00:00Z", "x2")]);
  assert.ok(p.ok);
  assert.deepEqual(p.valeur.demandes.map((x) => x.etat), ["efface", "nouveau"]);
  // Les formulaires vides ne creent pas de contact « Anonyme ».
  const lues = await C.chargerDemandes(svc);
  assert.ok(lues.ok);
  assert.equal(lues.valeur.filter((x) => x.nom === "Anonyme" || x.email === "Anonyme").length, 0);
});
await test("conjoint au meme telephone, autre e-mail : importe et repris, et signale ; meme e-mail, meme reference Apimo ou telephone sans autre e-mail : toujours bloque", async () => {
  semer();
  await anonymiser(REF(1));
  const CONJOINT = "exemple705@domaine-test.lu";
  const lignes = [
    { n: 2, v: { nom: "Exemple 705", prenom: "Client", email: CONJOINT, telephone: TEL } },
    { n: 3, v: { nom: "Exemple 706", prenom: "Client", telephone: TEL } },
    { n: 4, v: { nom: "Inventee1", prenom: "Personne", email: "exemple707@domaine-test.lu", telephone: TEL, identifiant: "AP-1" } },
    { n: 5, v: { nom: "Inventee1", prenom: "Personne", email: MAIL, telephone: "+352621000079" } },
    { n: 6, v: { nom: "Fictive", prenom: "Personne", email: "exemple704@domaine-test.lu" } },
  ];
  const opts = { genre: "contacts", paysDefaut: "LU", types: {}, langues: {}, langueDefaut: "fr", listes: {}, listesConnues: { categorie: [], etape: [], origine: [], origine_precise: [], type: [] }, libelles: { champs: {} } } as never;
  const a = await I.analyserLignes(svc, lignes as never, opts);
  assert.ok(a.ok, (a as Retour).erreur);
  assert.deepEqual(a.valeur.map((x) => x.etat), ["nouveau", "efface", "efface", "efface", "nouveau"]);
  assert.deepEqual(a.valeur.map((x) => x.avertissements.some((w) => w.code === "telephone_efface")), [true, false, false, false, false]);
  db.tables.crm_imports = [{ id: ID(9), numero: "IMP-1", cree_le: "2026-12-28T08:00:00Z", statut: "en_cours", details: {}, lignes_total: 5 }];
  const b = await I.importerLignes(svc, "agent@domaine-test.lu", ID(9), lignes as never, { ...(opts as object), doublons: "completer" } as never);
  assert.ok(b.ok, (b as Retour).erreur);
  assert.deepEqual([b.valeur.effaces, b.valeur.crees], [3, 2]);
  const d = (id: string, email: string | null) => ({ origine_table: "leads" as const, origine_id: id, le: "2020-01-01T08:00:00Z", nom: "Exemple 705", prenom: "Client", telephone: TEL, email, roles: [], source: "site_internet" as const, texte: null });
  semer();
  await anonymiser(REF(1));
  const p = await C.planifierReprise(svc, [d("x1", null), d("x2", MAIL), d("x3", CONJOINT)]);
  assert.ok(p.ok);
  assert.deepEqual(p.valeur.demandes.map((x) => x.etat), ["efface", "efface", "nouveau"]);
  assert.deepEqual([p.valeur.comptes.leads.efface, p.valeur.comptes.leads.nouveau, p.valeur.comptes.leads.a_verifier], [2, 1, 1]);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    assert.ok(m.admin_import.erreurs.telephone_efface?.length > 20 && m.admin_effacement.reprise_a_verifier?.includes("{n"), l);
  }
  assert.match(lire("app/admin/contacts/_components/RepriseView.tsx"), /reprise_a_verifier/);
});
await test("table effacements absente ou illisible : import et reprise s'arretent", async () => {
  semer();
  db.missing.add("effacements");
  assert.equal(((await C.planifierReprise(svc, [])) as Retour).erreur, "sql78b");
  assert.equal(((await I.analyserLignes(svc, [], {} as never)) as Retour).erreur, "sql78b");
  db.missing.clear();
  panne.tables.add("effacements");
  assert.equal((await C.planifierReprise(svc, [])).ok, false);
  assert.equal((await I.analyserLignes(svc, [], {} as never)).ok, false);
});

await test("personne : la liste montre tout, sans un nom, et ne modifie rien", async () => {
  semer();
  const avant = JSON.stringify([db.tables.crm_contacts, db.tables.leads, db.tables.crm_fusions]);
  const r = await E.listerPersonne(svc, "agent@domaine-test.lu", MAIL.toUpperCase());
  assert.ok(r.ok);
  const l = r.valeur.lignes;
  for (const t of ["crm_contacts", "crm_demandes", "crm_historique", "crm_fusions", ...FORMS]) assert.ok(l.some((x) => x.table === t && x.decision === "effacable"), `${t} absent de la liste`);
  assert.ok(l.some((x) => x.table === "leads" && x.decision === "a_verifier"), "telephone partage non signale");
  assert.ok(l.some((x) => x.table === "mandats" && x.decision === "a_garder"));
  assert.deepEqual([...r.valeur.hors_du_site], ["apimo", "messagerie", "sauvegardes", "disque_kyc"]);
  assert.ok(!JSON.stringify(r.valeur).includes("Inventee"));
  assert.equal(JSON.stringify([db.tables.crm_contacts, db.tables.leads, db.tables.crm_fusions]), avant);
});
await test("personne : effacement refuse sans la bonne liste, puis fait pour elle", async () => {
  semer();
  const l = await E.listerPersonne(svc, "agent@domaine-test.lu", MAIL);
  assert.ok(l.ok);
  for (const s of [undefined, "", true, "0".repeat(64)]) assert.equal(((await E.effacerPersonne(svc, "agent@domaine-test.lu", MAIL, s)) as Retour).erreur, "liste_changee");
  db.tables.leads.push(scellerFormulaire("leads", { id: ID(8), email: MAIL, status: "new" }));
  assert.equal(((await E.effacerPersonne(svc, "agent@domaine-test.lu", MAIL, l.valeur.signature)) as Retour).erreur, "liste_changee", "une demande arrivee entre-temps");
  assert.ok(contact(1).email);
  const l2 = await E.listerPersonne(svc, "agent@domaine-test.lu", MAIL);
  assert.ok(l2.ok);
  // La demande arrivee entre-temps n'a pas de date : recente, dans le doute.
  assert.equal(((await E.effacerPersonne(svc, "agent@domaine-test.lu", MAIL, l2.valeur.signature, MAINTENANT)) as Retour).erreur, "demande_recente");
  const r = await E.effacerPersonne(svc, "agent@domaine-test.lu", MAIL, l2.valeur.signature, MAINTENANT, true);
  assert.ok(r.ok, (r as Retour).erreur);
  vide(contact(1), ["email", "telephone"]);
  assert.ok(contact(3).email, "autre personne touchee");
  assert.ok(!JSON.stringify(db.tables.journal_acces_conformite).includes(MAIL));
});
await test("personne cliente : fiche et affaire gardees avec la raison, formulaires effacables", async () => {
  semer();
  db.tables.crm_parties = [{ id: ID(5), contact_id: ID(2), affaire_id: ID(6), role: "vendeur" }];
  db.tables.crm_affaires = [{ id: ID(6), reference: "A-2020-0001" }];
  db.tables.kyc_dossiers = [{ id: ID(7), reference: "KYC-2020-0001", partie_id: ID(5) }];
  const l = await E.listerPersonne(svc, "agent@domaine-test.lu", TEL);
  assert.ok(l.ok);
  const de = (t: string) => l.valeur.lignes.filter((x) => x.table === t);
  assert.ok(de("crm_contacts").some((x) => x.id === ID(1) && x.decision === "a_garder" && x.raison === "conformite"), "la fiche gardee par la fusion suit sa fiche absorbee");
  assert.equal(de("crm_affaires")[0].decision, "a_garder");
  assert.equal(de("kyc_dossiers")[0].decision, "a_garder");
  await E.effacerPersonne(svc, "agent@domaine-test.lu", TEL, l.valeur.signature, MAINTENANT);
  assert.ok(contact(1).email, "fiche d'un client effacee");
});
await test("personne : une lecture en panne arrete la liste ; saisie sans e-mail ni telephone refusee", async () => {
  for (const t of ["kyc_filtrages", "crm_parties", "leads", "crm_contacts", "email_preferences"]) {
    semer();
    panne.tables.add(t);
    assert.equal((await E.listerPersonne(svc, "a", MAIL)).ok, false, t);
  }
  semer();
  for (const s of [undefined, "", "Inventee1", 12, {}]) assert.equal(((await E.listerPersonne(svc, "a", s)) as Retour).erreur, "saisie");
});
// E11 : extrait RBE d'une societe, avec un ancien extrait remplace (fichier sans lien) et celui de la fiche absorbee.
const RBE = (n: number, f: string) => `contacts/${REF(n)}/rbe/${f}.enc`;
const semerRbe = () => {
  semer();
  Object.assign(stockage, { panne: false, muet: false });
  db.storagePanne = false;
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  for (const n of [1, 2, 3]) {
    Object.assign(contact(n), { type_contact: "societe", rbe_fichier_chemin: RBE(n, "actuel"), rbe_fichier_type: "application/pdf", rbe_depose_le: "2020-01-01T08:00:00Z" });
    for (const f of ["actuel", "remplace"]) db.storage[`conformite/${RBE(n, f)}`] = Buffer.from("x");
  }
};
const fichiersDe = (n: number) => Object.keys(db.storage).filter((k) => k.includes(`/${REF(n)}/`)).length;
await test("E11 : l'extrait RBE (actuel, remplace, fiche absorbee) est efface avec la fiche, celui d'une autre societe reste", async () => {
  semerRbe();
  const r = await anonymiser(REF(1));
  assert.equal(r.ok, true, r.erreur);
  assert.deepEqual([fichiersDe(1), fichiersDe(2), fichiersDe(3)], [0, 0, 2]);
  for (const n of [1, 2]) vide(contact(n), ["rbe_fichier_chemin", "rbe_fichier_type", "rbe_depose_le"]);
  assert.ok(contact(3).rbe_fichier_chemin);
  semerRbe();
  const l = await E.listerPersonne(svc, "a", MAIL, MAINTENANT);
  assert.ok(l.ok);
  assert.deepEqual(l.valeur.lignes.filter((x) => x.table === "extrait_rbe").map((x) => [x.reference, x.nombre, x.decision]), [[REF(1), 2, "effacable"], [REF(2), 2, "effacable"]]);
  assert.ok((await E.effacerPersonne(svc, "a", MAIL, l.valeur.signature, MAINTENANT)).ok);
  assert.deepEqual([fichiersDe(1), fichiersDe(2), fichiersDe(3)], [0, 0, 2]);
});
await test("E11 : stockage en panne, ou qui repond sans rien effacer : erreur, fiche non marquee, un second essai finit", async () => {
  for (const poser of [() => { stockage.panne = true; }, () => { stockage.muet = true; }, () => { db.storagePanne = true; }]) {
    semerRbe();
    poser();
    assert.equal((await anonymiser(REF(1))).erreur, "stockage");
    assert.deepEqual([contact(1).anonymise_le, contact(1).rbe_fichier_chemin], [null, RBE(1, "actuel")]);
    Object.assign(stockage, { panne: false, muet: false });
    db.storagePanne = false;
    assert.equal((await anonymiser(REF(1))).ok, true);
    assert.equal(fichiersDe(1), 0);
  }
});
await test("E11 : fiche liee a une affaire, un filtrage ou une validation : l'extrait est garde et l'ecran le dit", async () => {
  for (const [table, ligne] of [["crm_parties", { id: ID(5), contact_id: ID(2), affaire_id: ID(6), role: "vendeur" }], ["crm_validations", { id: ID(5), contact_id: ID(1) }], ["kyc_filtrages", { id: ID(5), contact_id: ID(1) }]] as const) {
    semerRbe();
    db.tables[table] = [ligne];
    const l = await E.listerPersonne(svc, "a", MAIL, MAINTENANT);
    assert.ok(l.ok);
    assert.deepEqual(l.valeur.lignes.filter((x) => x.table === "extrait_rbe").map((x) => [x.decision, x.raison]), [["a_garder", "conformite"], ["a_garder", "conformite"]], table);
    await E.effacerPersonne(svc, "a", MAIL, l.valeur.signature, MAINTENANT);
    const r = await anonymiser(REF(1));
    assert.equal(r.ok, false, table);
    if (table !== "crm_parties") assert.equal(r.erreur, "conformite", table);
    assert.deepEqual([fichiersDe(1), fichiersDe(2), contact(1).anonymise_le], [2, 2, null], table);
  }
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_effacement;
    assert.ok(m.tables.extrait_rbe && m.erreurs.stockage && m.erreurs.conformite, l);
  }
  const codes = lire("app/admin/contacts/_components/ListeContactsView.tsx");
  for (const c of ["stockage", "conformite"]) assert.match(codes, new RegExp(`\\[[^\\]]*"${c}"[^\\]]*\\]\\.includes\\(code\\)`));
});
await test("estimation supprimee : donnees personnelles retirees sur confirmation, calcul garde", async () => {
  semer();
  assert.equal(((await E.effacerEstimation(svc, "a", ID(1), undefined)) as Retour).erreur, "confirmation");
  const r = await E.effacerEstimation(svc, "a", ID(1), ID(1));
  assert.ok(r.ok, (r as Retour).erreur);
  const l = db.tables.estimation_requests[0];
  vide(l, ["contact_name", "contact_email", "contact_phone", "empreinte_email", "empreinte_telephone", "ip_hash"]);
  assert.deepEqual(l.inputs, { commune: "Dudelange" });
  assert.deepEqual(l.internal_output, { total: 1, inputs_snapshot: { commune: "Dudelange" } });
  semer();
  db.tables.estimation_requests[0].status = "new";
  assert.equal(((await E.effacerEstimation(svc, "a", ID(1), ID(1))) as Retour).erreur, "pas_supprimee");
});

await test("completude : chaque table lue ou ecrite par le site est classee", () => {
  const SANS_PERSONNE = new Set(lire("scripts/test-audit-1-effacement.mts").match(/\/\* SANS PERSONNE\n([\s\S]*?)\*\//)?.[1].split(/\s+/).filter(Boolean) ?? []);
  const vues = new Set<string>();
  const parcourir = (d: string) => {
    for (const f of readdirSync(join(racine, d), { withFileTypes: true })) {
      const p = `${d}/${f.name}`;
      if (f.isDirectory()) parcourir(p);
      else if (/\.tsx?$/.test(f.name)) for (const m of lire(p).matchAll(/(?<!storage\s*)\.from\(\s*"([a-z_]+)"/g)) vues.add(m[1]);
    }
  };
  for (const d of ["app", "lib", "components"]) parcourir(d);
  const inconnues = [...vues].filter((t) => !(t in E.TABLES_PERSONNES) && !SANS_PERSONNE.has(t)).sort();
  if (inconnues.length) console.log(`  a classer : ${inconnues.join(" ")}`);
  assert.equal(inconnues.length, 0, "table non classee : porte-t-elle une donnee de personne ?");
});
// Biens, textes, prix, reglages, mesures anonymes, et tables d'identifiants
// seulement (crm_doublons_ecartes, crm_imports, crm_vendeurs_*, vendeurs_*,
// estimation_envois*). Espace proprietaire (SQL 95) : rattache au bien, ni nom
// ni coordonnees ; l'avis refuse e-mail, lien et long numero.
/* SANS PERSONNE
effacements
avis_prix_proprietaires liens_proprietaires
admin_alerts admin_connections admin_taches admin_taches_cochees bien_avant_premiere blog_posts blog_standard_ending
city_experiences city_photos claude_budget claude_credit claude_reminders claude_usage conformite_reglages
controle_google_quota controle_lock controle_results controle_runs controles_fuite crm_demandes_valeurs crm_doublons_ecartes
crm_imports crm_vendeurs_partis crm_vendeurs_relances crm_vues_contacts cron_runs csp_reports email_modeles_textes_personnel
email_reglages estimation_envois estimation_envois_journal faqs form_events index_requests interest_rates kyc_parcours_attentes
liens_clics listing_templates lu_market_prices_by_commune mapa_employer_settings mapa_sales_agents observatoire_prix_annonces
ordre_affichage prix_officiels_imports prix_officiels_lignes properties properties_offmarket_public property_images
property_searches property_views psi_runs publications_semaine push_abonnements quiz rapports_quotidiens reglages_prix
reglages_prix_historique reseaux_publications sanctions_entrees sanctions_listes securite_alertes securite_evenements
seo_positions seo_positions_daily site_content site_design_tokens tracking_events vendeur_vues_immotop vendeurs_relances vendeurs_suivi
*/

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
