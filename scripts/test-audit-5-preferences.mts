// Audit du 28 dec. 2026, lot 5 : preferences e-mail et refus.
//  - G3, F7 : un « non » vaut partout (fiches de la meme adresse, page de
//    preferences, campagnes) ; un report rate est signale puis repris ;
//  - G4 : les sujets decoches sont respectes ;
//  - A12 : apres le SQL 81, la base ne garde ni jeton ni adresse lisible, et
//    les liens deja envoyes marchent toujours ;
//  - G35 : un refus reste possible sans limite de temps ;
//  - F25, C10, I75 : corps de demande borne ; J34 : couleurs lisibles la nuit.
// Fausse base en memoire (le declencheur du SQL 81 est imite ici), faux envoi
// SMTP, personnes inventees, aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-preferences.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { createHash, randomBytes, randomUUID } from "node:crypto";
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
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif", EMAIL_RATE_LIMIT_PER_HOUR: "100000" });

type Ligne = Record<string, unknown>;
const db = installFakeSupabase({});
const partis: { to: unknown; subject: string; text: string }[] = [];
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: { to: unknown; subject: string; text: string }) => void partis.push(m) });

const sha = (x: string) => createHash("sha256").update(x, "utf8").digest("hex");
/** 0 : avant le SQL 81 ; 81 : jetons en empreintes ; 82 : adresses en clair retirees aussi (81b). */
let sql = 0;
/** Imite le declencheur du SQL 81. */
const declencheur = () => {
  if (!sql) return;
  for (const l of db.tables.email_preferences ?? []) {
    l.id ??= randomUUID();
    if (l.token) {
      const e = sha(String(l.token));
      if (!db.tables.email_preferences_jetons.some((j) => j.jeton_empreinte === e)) db.tables.email_preferences_jetons.push({ jeton_empreinte: e, preference_id: l.id });
      l.token = null;
    }
    if (sql === 82 && l.email_empreinte && l.email_chiffre) l.email = null;
  }
};
const base = globalThis.fetch;
let panne: (url: string, methode: string) => boolean = () => false;
globalThis.fetch = (async (u: string | URL | Request, i?: RequestInit) => {
  const url = String(u instanceof Request ? u.url : u);
  const m = (i?.method ?? "GET").toUpperCase();
  const refus = (code: string) => new Response(JSON.stringify({ code, message: "simule" }), { status: 400, headers: { "content-type": "application/json" } });
  if (panne(url, m)) return refus("57014");
  // Avant le SQL 81, les colonnes nouvelles n'existent pas.
  if (!sql && /\/email_preferences\b/.test(url) && /email_empreinte|email_chiffre/.test(url + String(i?.body ?? ""))) return refus(m === "POST" ? "PGRST204" : "42703");
  const r = await base(u, i);
  declencheur();
  return r;
}) as typeof fetch;

const ligneDuJeton = (p: unknown) => (db.tables.email_preferences ?? []).find((l) => l.token === p || (db.tables.email_preferences_jetons ?? []).some((j) => j.jeton_empreinte === sha(String(p)) && j.preference_id === l.id));
db.rpc.email_preferences_get = (a) => {
  const l = ligneDuJeton(a.p_token);
  return l ? [{ email: l.email ?? l.email_chiffre, topics: l.topics, unsubscribed_all: l.unsubscribed_all, unsubscribed_at: null }] : [];
};
db.rpc.email_preferences_set = (a) => {
  const l = ligneDuJeton(a.p_token);
  if (l) Object.assign(l, { topics: a.p_unsubscribe_all ? [] : a.p_topics, unsubscribed_all: a.p_unsubscribe_all });
  return !!l;
};
db.rpc.email_choix_enregistrer = (a) => {
  const d = db.tables.email_envoi_destinataires.find((x) => x.jeton_empreinte === sha(String(a.p_jeton)));
  if (!d) return "inconnu";
  db.tables.crm_contacts.find((c) => c.id === d.contact_id)!.consentement_offres = a.p_choix === "oui";
  return a.p_choix;
};

const P = (await import("../lib/email/preferences")) as unknown as {
  ensurePreferenceToken: (e: string, s?: unknown) => Promise<string | null>;
  lireDesinscrits: (s: unknown, sujet?: string | null) => Promise<((e: string) => boolean) | null>;
  lirePreference: (s: unknown, e: string) => Promise<{ desinscrit: boolean; sujets: string[] } | "illisible">;
};
const { enregistrerContact } = await import("../lib/crm/contacts");
const { supabaseService } = await import("../lib/supabase-service");
const { resetRateLimitMemory } = await import("../lib/rate-limit");
const { POST: enregistrer } = await import("../app/api/email-preferences/route");
const { POST: unClic } = await import("../app/api/email-preferences/un-clic/[token]/route");
const { POST: choisir } = await import("../app/api/garder-contact/route");
const { POST: choixUnClic } = await import("../app/api/garder-contact/un-clic/[jeton]/route");
const C = await import("../lib/email/campagnes");
const { maskEmail } = await import("../lib/email/smtp");
const svc = supabaseService();
as("admin");

const depart = (etat = 0) => {
  sql = etat;
  panne = () => false;
  partis.length = 0;
  db.missing.clear();
  resetRateLimitMemory();
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  for (const t of ["crm_contacts", "crm_historique", "crm_demandes", "crm_parties", "crm_affaires", "email_preferences", "email_preferences_jetons", "email_log", "email_envois", "email_envoi_destinataires", "journal_acces_conformite", "properties", "email_modeles_textes", "email_modeles_textes_personnel"]) db.tables[t] = [];
  db.tables.email_reglages = [{ id: 1, cadence_par_minute: 60 }];
};
let numero = 300;
db.defauts.crm_contacts = () => ({ id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), fusionne_dans: null });
db.defauts.email_preferences = () => ({ unsubscribed_all: false });
db.unique.email_preferences = "email";
const creer = async (email: string, accord: boolean | null = true, x: Ligne = {}): Promise<Ligne> => {
  const r = await enregistrerContact(svc, "test", { type_contact: "personne_physique", nom: `Exemple ${numero}`, prenom: "Client", telephone: `+352 621 000 ${numero}`, email, langue: "fr", roles: ["acheteur"], communes: ["Mamer"], consentement_offres: accord, ...x } as never);
  if (!r.ok) throw new Error(`creation refusee : ${r.erreur}`);
  return db.tables.crm_contacts.find((c) => c.reference === r.valeur.reference)!;
};
/** Deuxieme fiche avec la meme adresse (doublon ancien). */
const doublon = async (de: Ligne) => {
  const c = await creer(`autre${numero}@domaine-test.lu`);
  return Object.assign(c, { email: de.email, empreinte_email: de.empreinte_email });
};
const demande = (corps: unknown, url = "http://local.test/x") => new Request(url, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" }, body: typeof corps === "string" ? corps : JSON.stringify(corps) });
const desinscrire = (token: string) => enregistrer(demande({ token, topics: [], unsubscribeAll: true }));
const ADRESSE = "exemple.trois@domaine-test.lu";

await test("F7 : desinscription, toutes les fiches de l'adresse passent en refus, avec la date", async () => {
  depart();
  const a = await creer(ADRESSE);
  const b = await doublon(a);
  const token = (await P.ensurePreferenceToken(ADRESSE))!;
  assert.equal((await desinscrire(token)).status, 200);
  assert.deepEqual([a.consentement_offres, b.consentement_offres], [false, false]);
  assert.match(String(a.consentement_le), /^\d{4}-\d{2}-\d{2}$/, "date du refus gardee");
  assert.equal(partis.length, 0, "aucune alerte");
});
await test("F7 : report impossible : la desinscription tient, l'agence est prevenue sans adresse, le report est repris ensuite", async () => {
  for (const [nom, appel] of [["page", desinscrire], ["un clic", (t: string) => unClic(demande(""), { params: Promise.resolve({ token: t }) })]] as const) {
    depart();
    const a = await creer(ADRESSE);
    const token = (await P.ensurePreferenceToken(ADRESSE))!;
    panne = (u, m) => u.includes("/crm_contacts") && m === "PATCH";
    assert.equal((await appel(token)).status, 200, nom);
    assert.equal(db.tables.email_preferences[0].unsubscribed_all, true, nom);
    assert.equal(partis.length, 1, `${nom} : une alerte`);
    assert.ok(!partis[0].text.includes("domaine-test"), "aucune adresse dans l'alerte");
    panne = () => false;
    const R = (await import("../lib/email/refus")) as { reprendreRefus: (s: unknown) => Promise<number | null> };
    assert.equal(await R.reprendreRefus(svc), 1, nom);
    assert.equal(a.consentement_offres, false, `${nom} : repris`);
    assert.equal(await R.reprendreRefus(svc), 0, "deja fait : rien");
  }
});
await test("G3 : « non » d'une campagne : fiches de la meme adresse et page de preferences, sur les deux routes", async () => {
  const jeton = "j".repeat(43);
  for (const [nom, appel] of [["page", () => choisir(demande({ jeton, choix: "non" }))], ["un clic", () => choixUnClic(demande(""), { params: Promise.resolve({ jeton }) })]] as const) {
    depart();
    const a = await creer(ADRESSE);
    const b = await doublon(a);
    db.tables.email_envoi_destinataires = [{ id: "d1", contact_id: a.id, jeton_empreinte: sha(jeton) }];
    assert.equal((await appel()).status, 200, nom);
    assert.equal(b.consentement_offres, false, `${nom} : autre fiche`);
    assert.deepEqual(await P.lirePreference(svc, ADRESSE), { desinscrit: true, sujets: [] }, nom);
  }
  // Un « oui » ne change rien d'autre.
  depart();
  const a = await creer(ADRESSE, null);
  db.tables.email_envoi_destinataires = [{ id: "d1", contact_id: a.id, jeton_empreinte: sha(jeton) }];
  await choisir(demande({ jeton, choix: "oui" }));
  assert.equal(db.tables.email_preferences.length, 0);
});
await test("G4 : chaque modele a un sujet ou est range « sans sujet », et un sujet decoche arrete l'e-mail", async () => {
  const S = (await import("../lib/email/modeles-clients")) as unknown as { sujetDuModele: (id: string, origine?: string) => string | null | undefined };
  const { MODELES_EMAIL } = await import("../lib/email/modeles-clients");
  for (const m of MODELES_EMAIL) assert.notEqual(S.sujetDuModele(m), undefined, `${m} : a ranger`);
  assert.deepEqual([S.sujetDuModele("selection"), S.sujetDuModele("selection", "avant_premiere"), S.sujetDuModele("avis-de-valeur"), S.sujetDuModele("voeux")], ["biens", "offmarket", "marche", null]);
  const envoi = "11111111-1111-4111-8111-111111111111";
  let t = Date.now();
  for (const [modele, sujets, attendu] of [["avis-de-valeur", ["biens"], "ecarte"], ["avis-de-valeur", ["marche"], "envoye"], ["voeux", ["biens"], "envoye"]] as const) {
    depart();
    const c = await creer(ADRESSE, true, { roles: ["vendeur"], vend_commune: "Mamer", vend_types_bien: ["maison"] });
    db.tables.email_preferences = [{ email: ADRESSE, token: "x".repeat(32), topics: [...sujets], unsubscribed_all: false }];
    db.tables.email_envois = [{ id: envoi, modele, statut: "en_cours", origine: "manuel", bien_ids: [], cree_le: "2026-12-28T08:00:00Z", test_le: "2026-12-28T08:10:00Z", lance_le: "2026-12-28T08:20:00Z", dernier_envoi_le: null }];
    db.tables.email_envoi_destinataires = [{ id: "d1", envoi_id: envoi, contact_id: c.id, langue: "fr", etat: "a_envoyer", raison: null, jeton_empreinte: null, jeton_expire_le: null, version: null }];
    assert.equal((await C.envoyerSuivant(svc, envoi, new Date((t += 60_000)))).etat, attendu, `${modele} ${sujets}`);
    assert.equal(partis.length, attendu === "envoye" ? 1 : 0);
    assert.equal((await P.lireDesinscrits(svc, "marche"))!(ADRESSE), sujets[0] !== "marche");
    assert.equal((await P.lireDesinscrits(svc))!(ADRESSE), false, "pas desinscrit de tout");
  }
});
await test("G4 : « Proposer » un bien respecte le sujet « biens »", async () => {
  const { verifierProposition } = await import("../lib/email/proposer-bien");
  depart();
  const c = await creer(ADRESSE);
  db.tables.email_preferences = [{ email: ADRESSE, token: "x".repeat(32), topics: ["marche"], unsubscribed_all: false }];
  assert.deepEqual(await verifierProposition(svc, String(c.reference)), { ok: false, erreur: "refus" });
  db.tables.email_preferences[0].topics = ["biens"];
  assert.equal((await verifierProposition(svc, String(c.reference))).ok, true);
});
await test("G4 : plus aucun sujet coche vaut une desinscription totale", async () => {
  depart();
  const a = await creer(ADRESSE);
  const token = (await P.ensurePreferenceToken(ADRESSE))!;
  await enregistrer(demande({ token, topics: [], unsubscribeAll: false }));
  assert.equal(db.tables.email_preferences[0].unsubscribed_all, true);
  assert.equal(a.consentement_offres, false);
});
await test("A12 : apres le SQL 81, aucun jeton lisible en base ; le lien d'un ancien e-mail et le nouveau marchent", async () => {
  for (const etat of [81, 82]) {
    depart(0);
    const ancien = "ancienLien_0123456789-abcdefghij".slice(0, 32);
    db.tables.email_preferences = [{ id: randomUUID(), email: ADRESSE, token: ancien, topics: ["biens"], unsubscribed_all: false }];
    sql = 81;
    declencheur();
    sql = etat;
    const neuf = (await P.ensurePreferenceToken(ADRESSE))!;
    assert.match(neuf, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(await P.ensurePreferenceToken(ADRESSE), neuf, "toujours le meme nouveau lien");
    assert.equal(db.tables.email_preferences.length, 1, "aucun double");
    assert.ok(!JSON.stringify([db.tables.email_preferences, db.tables.email_preferences_jetons]).includes(neuf) && !JSON.stringify(db.tables).includes(ancien), "jeton en clair");
    assert.equal((await desinscrire(ancien)).status, 200, "lien deja envoye");
    assert.equal((await P.lirePreference(svc, ADRESSE) as { desinscrit: boolean }).desinscrit, true);
    assert.equal((await enregistrer(demande({ token: neuf, topics: ["biens"], unsubscribeAll: false }))).status, 200, "nouveau lien");
    assert.equal((await P.lirePreference(svc, ADRESSE) as { desinscrit: boolean }).desinscrit, false);
  }
});
await test("A12 : apres le SQL 81b, nouvelle adresse jamais en clair, refus toujours lu, adresse masquee a l'ecran", async () => {
  depart(82);
  const a = await creer(ADRESSE);
  const token = (await P.ensurePreferenceToken(ADRESSE))!;
  assert.ok(!JSON.stringify(db.tables.email_preferences).includes("domaine-test"), JSON.stringify(db.tables.email_preferences));
  // Le lien du premier e-mail et celui des suivants marchent tous les deux, sur la meme ligne.
  const suivant = (await P.ensurePreferenceToken(ADRESSE.toUpperCase()))!;
  assert.equal(db.tables.email_preferences.length, 1);
  assert.equal((await enregistrer(demande({ token: suivant, topics: ["biens"] }))).status, 200);
  assert.equal((await desinscrire(token)).status, 200);
  assert.equal(a.consentement_offres, false);
  assert.equal((await P.lireDesinscrits(svc))!(ADRESSE), true);
  assert.equal(maskEmail(String(db.tables.email_preferences[0].email_chiffre)), maskEmail(ADRESSE));
  delete process.env.FIELD_ENCRYPTION_KEY;
  assert.equal(await P.lirePreference(svc, ADRESSE), "illisible", "sans cle : dans le doute, rien ne part");
  assert.equal(await P.lireDesinscrits(svc), null);
  assert.equal(maskEmail(String(db.tables.email_preferences[0].email_chiffre)), "***");
});
await test("A12 : reprise des lignes existantes : essai sans ecrire, puis chiffrement, puis rien a faire", async () => {
  const { principal } = (await import("./chiffrer-preferences.mts" as string)) as { principal: (a: string[], e: Record<string, string | undefined>, s: { info: (l: string) => void; erreur: (l: string) => void }) => Promise<number> };
  depart(81);
  // Fiche deja chiffree par le site : sans elle, la reprise s'arrete (controle neutre N1).
  await creer("exemple90@domaine-test.lu");
  db.tables.email_preferences = [1, 2, 3].map((n) => ({ id: randomUUID(), email: `exemple${n}@domaine-test.lu`, token: null, topics: ["biens"], unsubscribed_all: n === 2 }));
  const dit: string[] = [];
  const lancer = async (...a: string[]) => principal(a, process.env, { info: (l) => dit.push(l), erreur: (l) => dit.push(l) });
  assert.equal(await lancer(), 0);
  assert.ok(db.tables.email_preferences.every((l) => !l.email_chiffre), "essai : rien d'ecrit");
  assert.equal(await lancer("--appliquer"), 0);
  assert.ok(db.tables.email_preferences.every((l) => String(l.email_chiffre).startsWith("f1:") && String(l.email_empreinte).startsWith("h1:")));
  sql = 82;
  declencheur();
  assert.equal((await P.lirePreference(svc, "exemple2@domaine-test.lu") as { desinscrit: boolean }).desinscrit, true);
  assert.ok(!dit.join("\n").includes("domaine-test"), "que des nombres");
  depart(0);
  await creer("exemple90@domaine-test.lu");
  db.tables.email_preferences = [{ email: ADRESSE, token: "x".repeat(32), topics: [], unsubscribed_all: false }];
  assert.equal(await lancer("--appliquer"), 1, "SQL 81 absent : message, rien d'ecrit");
  assert.match(dit.at(-1) ?? "", /SQL 81/);
});
await test("A12, G3, G35 : SQL 81 : porte par empreinte, « non » pour toute l'adresse et sans limite de temps, tables fermees", () => {
  const s = lire("supabase/manual/81_preferences_et_refus.sql").replace(/--[^\n]*/g, "");
  const fn = (n: string) => new RegExp(`CREATE OR REPLACE FUNCTION public\\.${n}\\([\\s\\S]*?\\$\\$;`).exec(s)?.[0] ?? "";
  for (const n of ["email_preferences_get", "email_preferences_set"]) assert.match(fn(n), /jeton_empreinte = encode\(sha256\(convert_to\(p_token, 'UTF8'\)\), 'hex'\)/, n);
  const choix = fn("email_choix_enregistrer");
  assert.match(choix, /jeton_expire_le < now\(\)\) AND p_choix = 'oui' THEN\s+RETURN 'expire'/);
  assert.match(choix, /empreinte_email = v_empreinte/);
  assert.match(choix, /IF v_refus AND p_choix = 'oui' THEN[\s\S]*RETURN 'refus';/);
  assert.match(s, /ALTER TABLE public\.email_preferences_jetons ENABLE ROW LEVEL SECURITY/);
  assert.match(s, /REVOKE ALL ON (TABLE )?public\.email_preferences_jetons FROM PUBLIC, anon, authenticated/);
  assert.match(s, /email_preferences_sauvegarde_81/);
  assert.ok(s.indexOf("BEGIN;") >= 0 && s.indexOf("COMMIT;") > s.indexOf("BEGIN;"));
  const b = lire("supabase/manual/81b_adresses_en_clair.sql").replace(/--[^\n]*/g, "");
  assert.match(b, /RAISE EXCEPTION/);
  assert.match(b, /SET email = NULL/);
});
await test("G35 : des desinscriptions groupees par une messagerie ne sont pas refusees", async () => {
  depart();
  const token = (await P.ensurePreferenceToken(ADRESSE))!;
  for (let i = 0; i < 60; i++) assert.equal((await unClic(demande(""), { params: Promise.resolve({ token }) })).status, 200, String(i));
  for (let i = 0; i < 60; i++) assert.notEqual((await choixUnClic(demande(""), { params: Promise.resolve({ jeton: "k".repeat(43) }) })).status, 429, String(i));
});
await test("F30 : desinscription, choix et confirmation du vendeur comptes par resultat ; le comptage en panne ne bloque rien", async () => {
  const { POST: confirmer } = await import("../app/api/espace-vendeur/confirmer/route");
  const { FORMULAIRES } = (await import("../lib/pilotage/form-events")) as { FORMULAIRES?: readonly string[] };
  const comptes = () => (db.tables.form_events ?? []).map((l) => [l.form, l.outcome]);
  const jeton = "j".repeat(43);
  const parcours: [string, string, (bon: boolean, token: string) => Promise<Response>][] = [
    ["page des preferences", "email_preferences", (bon, t) => desinscrire(bon ? t : "faux")],
    ["preferences, un clic", "email_preferences", (bon, t) => unClic(demande(""), { params: Promise.resolve({ token: bon ? t : "faux" }) })],
    ["page du choix", "garder_contact", (bon) => choisir(demande({ jeton: bon ? jeton : "faux", choix: "non" }))],
    ["choix, un clic", "garder_contact", (bon) => choixUnClic(demande(""), { params: Promise.resolve({ jeton: bon ? jeton : "faux" }) })],
  ];
  for (const [nom, form, appel] of parcours) {
    for (const comptage of [true, false]) {
      depart();
      db.tables.form_events = [];
      const a = await creer(ADRESSE);
      const token = (await P.ensurePreferenceToken(ADRESSE))!;
      db.tables.email_envoi_destinataires = [{ id: "d1", contact_id: a.id, jeton_empreinte: sha(jeton) }];
      if (!comptage) panne = (u) => u.includes("/form_events");
      assert.equal((await appel(true, token)).status, 200, `${nom}, comptage ${comptage}`);
      assert.equal(a.consentement_offres, false, `${nom} : refus enregistre, comptage ${comptage}`);
      assert.deepEqual(comptes(), comptage ? [[form, "ok"]] : [], nom);
    }
    db.tables.form_events = [];
    panne = () => false;
    assert.equal((await appel(false, "")).status, 400, nom);
    assert.deepEqual(comptes(), [[form, "invalid"]], nom);
    assert.ok(!/domaine-test|jjjj|faux/.test(JSON.stringify(db.tables.form_events)), "ni adresse ni jeton dans le comptage");
  }
  // Base en panne : visible dans la page Sante, la ou rien ne l'etait.
  depart();
  db.tables.form_events = [];
  panne = (u) => u.includes("/rpc/email_");
  assert.equal((await unClic(demande(""), { params: Promise.resolve({ token: "x".repeat(32) }) })).status, 500);
  assert.equal((await choixUnClic(demande(""), { params: Promise.resolve({ jeton }) })).status, 503);
  assert.deepEqual(comptes(), [["email_preferences", "db_error"], ["garder_contact", "db_error"]]);
  depart();
  db.tables.form_events = [];
  assert.equal((await confirmer(demande({ jeton: "faux" }))).status, 404);
  assert.deepEqual(comptes(), [["espace_vendeur", "invalid"]]);
  // Chaque parcours a son nom en clair dans la page Sante, dans les trois langues.
  assert.ok(FORMULAIRES?.includes("garder_contact"));
  const manque: string[] = [];
  for (const l of ["fr", "en", "de"]) for (const f of FORMULAIRES!) if (!JSON.parse(lire(`messages/${l}.json`)).admin_pilotage[`form_${f}`]) manque.push(`${l} form_${f}`);
  assert.deepEqual(manque, []);
});
await test("F25, C10, I75 : choix du contact : corps enorme ou illisible refuse avant la base", async () => {
  depart();
  db.calls.length = 0;
  assert.equal((await choisir(demande({ jeton: "j".repeat(43), choix: "non", x: "y".repeat(200_000) }))).status, 413);
  assert.equal((await choisir(demande("pas du json"))).status, 400);
  assert.ok(!db.calls.some((c) => c.includes("email_choix")));
});
await test("J34 : messages d'erreur dans la couleur du theme", () => {
  for (const f of ["components/email/EmailPreferencesForm.tsx", "components/email/ChoixContactForm.tsx"]) assert.ok(!/-red-\d/.test(lire(f)) && /text-erreur/.test(lire(f)), f);
});
await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
