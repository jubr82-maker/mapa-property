// Audit du 28 dec. 2026, lot 5 : envois groupes (lib/email/campagnes.ts).
//  - G3 : un refus donne ailleurs (page de preferences, autre fiche de la meme
//    adresse) arrete l'e-mail ; verification impossible : rien ne part ;
//  - G11, G12 : jamais deux fois le meme e-mail quand la reponse du serveur
//    s'est perdue ou que l'envoi n'a pas pu etre note ; Julien tranche ;
//  - G25, I149 : une lecture en panne ou un e-mail en cours dans un autre
//    onglet ne termine pas l'envoi ;
//  - G24 : les acquereurs du secteur sont recomptes au moment d'envoyer.
// Fausse base en memoire, faux envoi SMTP, personnes inventees, aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-campagnes.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const vraiLog = console.log;
const muet = () => {};
Object.assign(console, { log: muet, info: muet, warn: muet, error: muet });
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

for (const k of ["NEXT_PUBLIC_SITE_URL", "VERCEL_ENV", "OUTLOOK_COPIE_ENVOYES_ACTIF", "UPSTASH_REDIS_REST_URL"]) delete process.env[k];
const CLE = randomBytes(32).toString("base64");
process.env.FIELD_ENCRYPTION_KEY = CLE;
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif", EMAIL_RATE_LIMIT_PER_HOUR: "500" });

type Ligne = Record<string, unknown>;
const db = installFakeSupabase({});
db.evalOr = true;
const partis: { to: unknown }[] = [];
let smtp: () => void = muet;
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({
  sendMail: async (m: { to: unknown }) => {
    partis.push(m);
    smtp();
  },
});
// Panne choisie d'une requete : methode et table (ou debut d'adresse), sans toucher au reste.
const base = globalThis.fetch;
let panne: (url: string, methode: string, corps: string) => boolean = () => false;
globalThis.fetch = (async (u: string | URL | Request, i?: RequestInit) => {
  const url = String(u instanceof Request ? u.url : u);
  if (panne(url, (i?.method ?? "GET").toUpperCase(), String(i?.body ?? ""))) return new Response(JSON.stringify({ code: "57014", message: "panne simulee" }), { status: 500, headers: { "content-type": "application/json" } });
  // La vraie base donne un UUID a un nouvel envoi ; la fausse, un simple numero.
  if (i?.method === "POST" && url.includes("/email_envois?")) return base(u, { ...i, body: JSON.stringify({ id: randomUUID(), statut: "brouillon", cree_le: "2026-12-28T08:00:00Z", ...JSON.parse(String(i.body)) }) });
  return base(u, i);
}) as typeof fetch;

const C = await import("../lib/email/campagnes");
const { enregistrerContact } = await import("../lib/crm/contacts");
const { chargerListeEnrichie } = await import("../lib/crm/liste-enrichie");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
as("admin");

const ENVOI = "11111111-1111-4111-8111-111111111111";
let numero = 200;
const creer = async (o: { email: string; accord?: boolean | null } & Ligne): Promise<Ligne> => {
  const { email, accord = true, ...reste } = o;
  const r = await enregistrerContact(svc, "test", { type_contact: "personne_physique", nom: `Exemple ${numero}`, prenom: "Client", telephone: `+352 621 000 ${numero}`, email, langue: "fr", roles: ["acheteur"], communes: ["Mamer"], consentement_offres: accord, ...reste } as never);
  if (!r.ok) throw new Error(`creation refusee : ${r.erreur}`);
  return db.tables.crm_contacts.find((c) => c.reference === r.valeur.reference)!;
};
const destinataire = (c: Ligne, x: Ligne = {}): Ligne => ({ id: `d-${String(c.reference)}`, envoi_id: ENVOI, contact_id: c.id, langue: "fr", etat: "a_envoyer", raison: null, envoye_le: null, choix: null, echec_code: null, jeton_empreinte: null, jeton_expire_le: null, version: null, ...x });
const depart = (modele = "voeux", statut = "en_cours") => {
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  smtp = muet;
  panne = () => false;
  partis.length = 0;
  db.missing.clear();
  for (const t of ["crm_contacts", "crm_historique", "crm_demandes", "crm_parties", "crm_affaires", "email_preferences", "email_log", "email_envoi_destinataires", "journal_acces_conformite", "properties", "email_modeles_textes", "email_modeles_textes_personnel"]) db.tables[t] = [];
  db.tables.email_reglages = [{ id: 1, cadence_par_minute: 60 }];
  db.tables.email_envois = [{ id: ENVOI, modele, statut, origine: "manuel", fete_cle: null, bien_ids: [], cree_le: "2026-12-28T08:00:00Z", test_le: "2026-12-28T08:10:00Z", lance_le: "2026-12-28T08:20:00Z", termine_le: null, dernier_envoi_le: null }];
};
db.defauts.crm_contacts = () => ({ id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), fusionne_dans: null });
const D = (c: Ligne) => db.tables.email_envoi_destinataires.find((d) => d.contact_id === c.id)!;
let t = Date.now();
/** Un pas de l'envoi, une minute plus tard a chaque fois (la cadence ne gene jamais). */
const pas = () => C.envoyerSuivant(svc, ENVOI, new Date((t += 60_000)));
const desinscrire = (email: string) => (db.tables.email_preferences = [{ email, token: "x".repeat(32), topics: [], unsubscribed_all: true }]);

await test("temoin : accord donne, un e-mail part et l'envoi se termine", async () => {
  depart();
  const c = await creer({ email: "exemple.un@domaine-test.lu" });
  db.tables.email_envoi_destinataires = [destinataire(c)];
  assert.equal((await pas()).etat, "envoye");
  assert.equal(partis.length, 1);
  assert.equal(D(c).etat, "envoye");
  assert.equal((await pas()).etat, "termine");
});

await test("G3 : desinscrit par la page de preferences, ecarte « refus », rien ne part", async () => {
  depart();
  const c = await creer({ email: "Exemple.Deux@Domaine-Test.lu" });
  db.tables.email_envoi_destinataires = [destinataire(c)];
  desinscrire("exemple.deux@domaine-test.lu");
  assert.equal((await pas()).etat, "ecarte");
  assert.equal(partis.length, 0);
  assert.deepEqual([D(c).etat, D(c).raison, D(c).jeton_empreinte], ["ecarte", "refus", null]);
});

await test("G3 : autre fiche de la meme adresse en refus, rien ne part", async () => {
  depart();
  const refus = await creer({ email: "exemple.trois@domaine-test.lu", accord: false });
  const c = await creer({ email: "exemple.autre@domaine-test.lu" });
  c.email = refus.email;
  c.empreinte_email = refus.empreinte_email;
  db.tables.email_envoi_destinataires = [destinataire(c)];
  assert.equal((await pas()).etat, "ecarte");
  assert.equal(partis.length, 0);
  assert.equal(D(c).raison, "refus");
});

await test("G3 : verification impossible (preferences ou cle) : rien ne part, le contact reste « a envoyer », l'envoi s'arrete", async () => {
  depart();
  const c = await creer({ email: "exemple.quatre@domaine-test.lu" });
  db.tables.email_envoi_destinataires = [destinataire(c)];
  panne = (u) => u.includes("/email_preferences");
  const r = await pas();
  assert.deepEqual([r.etat, "code" in r ? r.code : ""], ["arrete", "refus_illisible"]);
  assert.deepEqual([partis.length, D(c).etat, D(c).jeton_empreinte], [0, "a_envoyer", null]);
  panne = () => false;
  delete process.env.FIELD_ENCRYPTION_KEY;
  const s = await pas();
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  assert.deepEqual([s.etat, partis.length, D(c).etat], ["arrete", 0, "a_envoyer"], "cle absente");
  assert.equal((await pas()).etat, "envoye", "reprise possible");
});

await test("G3 : la preparation ecarte aussi les refus, et refuse de preparer si elle ne peut pas les lire", async () => {
  depart("voeux", "brouillon");
  const a = await creer({ email: "exemple.a@domaine-test.lu" });
  const b = await creer({ email: "exemple.b@domaine-test.lu" });
  const refus = await creer({ email: "exemple.c@domaine-test.lu", accord: false });
  const double = await creer({ email: "exemple.d@domaine-test.lu" });
  double.email = refus.email;
  desinscrire("exemple.b@domaine-test.lu");
  const envoi = (await C.lireEnvoi(svc, ENVOI))!;
  const e = await chargerListeEnrichie(svc);
  const p = await C.preparerDestinataires(svc, "test", envoi, e, e.lignes);
  assert.ok(p.ok, JSON.stringify(p));
  assert.deepEqual([p.valeur.a_envoyer, p.valeur.ecartes.refus], [1, 3]);
  assert.deepEqual([D(a).etat, D(b).raison, D(double).raison], ["a_envoyer", "refus", "refus"]);
  panne = (u) => u.includes("/email_preferences");
  assert.deepEqual(await C.preparerDestinataires(svc, "test", envoi, e, e.lignes), { ok: false, erreur: "refus_illisible" });
});

await test("G11 : reponse du serveur perdue : un seul essai, « non confirme », le lien de l'e-mail garde sa valeur", async () => {
  depart();
  const c = await creer({ email: "exemple.cinq@domaine-test.lu" });
  db.tables.email_envoi_destinataires = [destinataire(c)];
  smtp = () => { throw Object.assign(new Error("coupure"), { code: "ETIMEDOUT", command: "DATA" }); };
  assert.equal((await pas()).etat, "echec");
  assert.equal(partis.length, 1, "un seul essai");
  assert.deepEqual([D(c).etat, D(c).echec_code], ["echec", "non_confirme"]);
  assert.ok(D(c).jeton_empreinte && D(c).jeton_expire_le, "le lien « ne plus me contacter » marche si l'e-mail est arrive");
});

await test("G11 : « Renvoyer les echecs » ne renvoie jamais un e-mail non confirme ni interrompu ; un vrai refus, oui", async () => {
  depart("voeux", "termine");
  const [a, b, c] = [await creer({ email: "e.a@domaine-test.lu" }), await creer({ email: "e.b@domaine-test.lu" }), await creer({ email: "e.c@domaine-test.lu" })];
  db.tables.email_envoi_destinataires = [destinataire(a, { etat: "echec", echec_code: "non_confirme" }), destinataire(b, { etat: "echec", echec_code: "interrompu" }), destinataire(c, { etat: "echec", echec_code: "EENVELOPE" })];
  assert.deepEqual(await C.renvoyerEchecs(svc, "test", ENVOI), { ok: true, valeur: 1 });
  assert.deepEqual([D(a).etat, D(b).etat, D(c).etat], ["echec", "echec", "a_envoyer"]);
});

await test("G11 : Julien tranche : « bien parti » ou « renvoyer », seulement un e-mail non confirme", async () => {
  depart("voeux", "termine");
  const [a, b, c] = [await creer({ email: "f.a@domaine-test.lu" }), await creer({ email: "f.b@domaine-test.lu" }), await creer({ email: "f.c@domaine-test.lu" })];
  db.tables.email_envoi_destinataires = [destinataire(a, { etat: "echec", echec_code: "non_confirme", jeton_empreinte: "e".repeat(64) }), destinataire(b, { etat: "echec", echec_code: "interrompu" }), destinataire(c, { etat: "envoye", echec_code: null })];
  const ids = [a, b, c].map((x) => String(D(x).id));
  db.tables.journal_acces_conformite = [];
  const T = (C as unknown as { trancher: (...x: unknown[]) => Promise<unknown> }).trancher;
  assert.deepEqual(await T(svc, "test", ENVOI, ids[0], "parti"), { ok: true, valeur: true });
  assert.deepEqual([D(a).etat, D(a).echec_code, D(a).jeton_empreinte], ["envoye", null, "e".repeat(64)]);
  assert.ok(D(a).envoye_le);
  assert.deepEqual(await T(svc, "test", ENVOI, ids[1], "renvoyer"), { ok: true, valeur: true });
  assert.deepEqual([D(b).etat, db.tables.email_envois[0].statut], ["a_envoyer", "en_cours"]);
  assert.deepEqual(await T(svc, "test", ENVOI, ids[2], "renvoyer"), { ok: false, erreur: "statut" });
  assert.equal(D(c).etat, "envoye");
  assert.equal(db.tables.journal_acces_conformite.length, 2, "une ligne au journal par decision");
});

await test("compte refuse, serveur absent ou limite horaire : l'envoi s'arrete, le contact reste « a envoyer »", async () => {
  const serveur = process.env.SMTP_HOST;
  for (const [cas, code] of [["compte", "envoi"], ["absent", "smtp_absent"], ["limite", "limite_horaire"]]) {
    depart();
    const c = await creer({ email: "exemple.dix@domaine-test.lu" });
    db.tables.email_envoi_destinataires = [destinataire(c)];
    if (cas === "compte") smtp = () => { throw Object.assign(new Error("refus"), { code: "EAUTH" }); };
    if (cas === "absent") delete process.env.SMTP_HOST;
    if (cas === "limite") process.env.EMAIL_RATE_LIMIT_PER_HOUR = "1";
    const r = await pas();
    process.env.SMTP_HOST = serveur;
    process.env.EMAIL_RATE_LIMIT_PER_HOUR = "500";
    assert.deepEqual([r.etat, "code" in r ? r.code : "", D(c).etat, D(c).jeton_empreinte], ["arrete", code, "a_envoyer", null], cas);
  }
});

await test("G12 : e-mail parti mais pas note : l'envoi s'arrete, le meme e-mail ne repart pas", async () => {
  depart();
  const c = await creer({ email: "exemple.six@domaine-test.lu" });
  db.tables.email_envoi_destinataires = [destinataire(c)];
  panne = (u, m, corps) => u.includes("/email_envoi_destinataires") && m === "PATCH" && corps.includes('"envoye"');
  const r = await pas();
  assert.deepEqual([r.etat, "code" in r ? r.code : ""], ["arrete", "ecriture"]);
  panne = () => false;
  for (let i = 0; i < 8; i++) await pas();
  assert.equal(partis.length, 1);
  assert.deepEqual([D(c).etat, D(c).echec_code], ["echec", "interrompu"]);
});

await test("G25 : e-mail en cours dans un autre onglet : l'envoi attend, puis « interrompu » apres 5 minutes", async () => {
  depart();
  const c = await creer({ email: "exemple.sept@domaine-test.lu" });
  const { nouveauJeton } = await import("../lib/email/jetons");
  const j = nouveauJeton(new Date(t + 60_000));
  db.tables.email_envoi_destinataires = [destinataire(c, { etat: "en_cours", jeton_empreinte: j.empreinte, jeton_expire_le: j.expire_le })];
  const r = await pas();
  assert.equal(r.etat, "attente");
  assert.deepEqual([D(c).etat, db.tables.email_envois[0].statut], ["en_cours", "en_cours"]);
  t += 5 * 60_000;
  assert.equal((await pas()).etat, "termine");
  assert.deepEqual([D(c).etat, D(c).echec_code], ["echec", "interrompu"]);
});

await test("I149 : lecture du destinataire, du contact ou du texte en panne : l'envoi n'est pas termine, le contact pas ecarte", async () => {
  for (const [table, fin] of [["email_envoi_destinataires", "select="], ["crm_contacts", ""], ["email_modeles_textes?", ""]] as const) {
    depart();
    const c = await creer({ email: "exemple.huit@domaine-test.lu" });
    db.tables.email_envoi_destinataires = [destinataire(c)];
    panne = (u, m) => m === "GET" && u.includes(`/${table}`) && u.includes(fin);
    const r = await pas();
    panne = () => false;
    assert.equal(r.etat, "arrete", `${table} : ${JSON.stringify(r)}`);
    assert.deepEqual([D(c).etat, db.tables.email_envois[0].statut, partis.length], ["a_envoyer", "en_cours", 0], table);
    assert.equal((await pas()).etat, "envoye", `${table} : reprise`);
  }
});

await test("G24 : acquereurs du secteur recomptes au moment d'envoyer : plus d'acquereur, rien ne part", async () => {
  depart("acquereurs-secteur");
  const vendeur = await creer({ email: "exemple.neuf@domaine-test.lu", roles: ["vendeur"], communes: [], vend_commune: "Mamer", vend_types_bien: ["maison"] });
  db.tables.email_envoi_destinataires = [destinataire(vendeur)];
  assert.equal((await pas()).etat, "ecarte");
  assert.deepEqual([D(vendeur).raison, partis.length], ["pas_d_acquereurs", 0]);
});

await test("G11 : ecran : deux boutons par e-mail non confirme, textes en trois langues, sans tiret long", () => {
  const liste = lire("app/admin/emails/_components/ListeDestinataires.tsx");
  assert.ok(/l\.a_trancher/.test(liste) && /trancherAction\(/.test(liste) && /"parti"/.test(liste) && /"renvoyer"/.test(liste));
  assert.match(lire("app/admin/emails/actions.ts"), /export async function trancherAction\([^\n]*\{\n\s*const admin = await requireAdmin\(\);\n\s*if \(!admin\.ok\) return/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).admin_emails;
    for (const x of [m.trancher_aide, m.trancher_parti, m.trancher_renvoyer, m.erreur.refus_illisible, m.erreur.lecture, m.erreur.preversion, m.raison.non_confirme]) assert.ok(typeof x === "string" && x.length > 3 && !/[\u2013\u2014]/.test(x), l);
  }
});

await test("avant-premiere d'un bien sans page publique : dit clairement, rien n'est prepare ni bloque ; bien publie : prepare", async () => {
  const { avantPremiereAction } = await import("../app/admin/emails/actions");
  const BIEN = "22222222-2222-4222-8222-222222222222";
  const bien = { id: BIEN, reference: "MAPA-0001", slug: "maison-exemple", title_fr: "Maison exemple", city: "Mamer", city_commune: "Mamer", country: "LU", price: 900000, bedrooms: 3, property_type: "maison", transaction: "sale", property_images: [] };
  for (const publie of [false, true]) {
    depart();
    db.tables.email_envois = [];
    db.tables.bien_avant_premiere = [];
    await creer({ email: "exemple.dix@domaine-test.lu", types_bien: ["maison"], budget_max: 1000000 });
    db.tables.properties = [{ ...bien, is_published: publie }];
    const r = await avantPremiereAction(BIEN);
    if (publie) {
      assert.ok(r.ok, JSON.stringify(r));
      assert.equal(db.tables.bien_avant_premiere.length, 1);
    } else {
      assert.deepEqual(r, { ok: false, erreur: "bien_non_publie" });
      assert.equal(db.tables.bien_avant_premiere.length, 0, "la publication n'attend pas 24 h pour rien");
      assert.ok(db.tables.email_envois.every((e) => e.statut === "annule"), "aucun brouillon ne reste");
    }
  }
  for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(lire(`messages/${l}.json`)).admin_emails.erreur.bien_non_publie, l);
});
await test("brouillons des fetes : une lecture en panne est dite, jamais « aucun brouillon »", async () => {
  const fete = new Date("2026-06-15T09:00:00Z");
  depart();
  db.tables.email_envois = [];
  db.defauts.email_envois = () => ({ statut: "brouillon", cree_le: "2026-06-15T09:00:00Z" });
  const lu = await C.preparerFetes(svc, fete);
  delete db.defauts.email_envois;
  assert.equal(lu.illisible, false);
  assert.ok(lu.brouillons.length >= 1, "jeu d'essai : une fete a cette date");
  panne = (u, m) => m === "GET" && u.includes("/email_envois");
  const r = await C.preparerFetes(svc, fete);
  panne = () => false;
  assert.deepEqual([r.sql60, r.illisible, r.brouillons], [true, true, []]);
  // Seule la seconde lecture (la liste des brouillons) tombe.
  panne = (u, m) => m === "GET" && u.includes("/email_envois") && u.includes("origine=eq.fete");
  assert.equal((await C.preparerFetes(svc, fete)).illisible, true);
  panne = () => false;
  db.missing.add("email_envois");
  const absent = await C.preparerFetes(svc, fete);
  assert.deepEqual([absent.sql60, absent.illisible], [false, false]);
  db.missing.clear();
  assert.match(lire("app/admin/emails/page.tsx"), /"illisible" in fetes && fetes\.illisible/);
});
await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
