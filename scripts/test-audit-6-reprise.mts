// Audit du 28 dec. 2026, lot 6 : A32 (une restauration ne ramene pas une
// personne effacee) et F7 (les refus manques sont refaits chaque matin).
// Fausse base, personnes inventees, aucun reseau, aucun fichier de cles.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-reprise.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let reussis = 0;
let rates = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    rates++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.CRON_SECRET = `essai-${randomUUID()}`;
const db = installFakeSupabase({});
db.evalOr = true;
const panne = installerPanneLecture();
as("admin");
const { empreinteEmail, empreinteTelephone, preparerContact } = await import("../lib/conformite/chiffrement");
const { ouvrirFormulaire, scellerFormulaire } = await import("../lib/security/formulaires-crypto");
const { supabaseService } = await import("../lib/supabase-service");
const R = await import("./restauration/rejouer-effacements.mjs");

const ID = (n: number) => `00000000-0000-4000-8000-0000000006${n}`;
const MAIL = "personne.effacee@domaine-test.lu";
const TEL = "+352621000632";
const EFFACE = "2026-12-20T10:00:00.000Z";
const LISTE = [{ empreinte: empreinteEmail(MAIL)!, efface_le: EFFACE }, { empreinte: empreinteTelephone(TEL)!, efface_le: EFFACE }];
const fiche = (n: number, email: string | null, plus: Ligne = {}): Ligne => ({
  id: ID(n), reference: `C-2020-06${n}`, cree_le: "2020-01-01T08:00:00Z", fusionne_dans: null, anonymise_le: null, roles: [], consentement_offres: null, ...preparerContact({ nom: `Exemple${n}`, email, telephone: TEL }), ...plus,
});
const lead = (n: number, email: string | null, le: string): Ligne => scellerFormulaire("leads", { id: ID(n), created_at: le, status: "new", last_name: `Exemple${n}`, email, phone: TEL, message: "Bonjour" });
const semer = () => {
  panne.tables.clear();
  db.missing.clear();
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  // La base restauree : la personne effacee est revenue, et sa conjointe (meme telephone) aussi.
  db.tables.crm_contacts = [fiche(10, MAIL), fiche(11, "conjoint@domaine-test.lu")];
  db.tables.leads = [lead(10, MAIL, "2026-12-01T08:00:00Z"), lead(11, "conjoint@domaine-test.lu", "2026-12-01T08:00:00Z")];
};
const lignes: string[] = [];
const rejouer = (appliquer: boolean) => {
  lignes.length = 0;
  return R.rejouerEffacements({ svc: supabaseService(), effacements: LISTE, appliquer, afficher: (m) => void lignes.push(m) });
};
const etat = () => JSON.stringify([db.tables.crm_contacts, db.tables.leads]);

await test("A32 : l'essai compte, ne nomme personne et ne change rien", async () => {
  semer();
  const avant = etat();
  assert.equal(await rejouer(false), 0);
  assert.equal(etat(), avant);
  assert.equal((db.tables.effacements ?? []).length, 0);
  assert.match(lignes.join("\n"), /1 personne/);
  assert.doesNotMatch(lignes.join("\n"), /Exemple|domaine-test|352/);
});
await test("A32 : la personne effacee est de nouveau effacee partout, celle qui partage son telephone reste", async () => {
  semer();
  const autre = JSON.stringify([db.tables.crm_contacts[1], db.tables.leads[1]]);
  assert.equal(await rejouer(true), 0);
  assert.equal(db.tables.crm_contacts[0].email, null);
  assert.equal(db.tables.crm_contacts[0].anonymise_le, EFFACE, "date d'origine gardee");
  assert.doesNotMatch(JSON.stringify(ouvrirFormulaire("leads", db.tables.leads[0])), /Exemple10|personne\.effacee/);
  assert.equal(JSON.stringify([db.tables.crm_contacts[1], db.tables.leads[1]]), autre);
  assert.deepEqual(db.tables.effacements.map((l) => l.empreinte).sort(), LISTE.map((l) => l.empreinte).sort(), "la liste est remise dans la base");
  // Relancer ne trouve plus rien.
  assert.equal(await rejouer(true), 0);
  assert.match(lignes.join("\n"), /0 personne/);
});
await test("A32 : une demande recue apres l'effacement n'est jamais effacee ; elle est signalee", async () => {
  semer();
  db.tables.leads.push(lead(12, MAIL, "2026-12-24T08:00:00Z"));
  const avant = etat();
  assert.equal(await rejouer(true), 1);
  assert.equal(etat(), avant);
  assert.match(lignes.join("\n"), /a regarder a la main/i);
});
await test("A32 : telephone seul, partage par une autre personne : rien n'est efface, signale", async () => {
  semer();
  db.tables.crm_contacts = [fiche(10, null), fiche(11, "conjoint@domaine-test.lu")];
  db.tables.leads = [];
  const avant = etat();
  assert.equal(await rejouer(true), 1);
  assert.equal(etat(), avant);
});
await test("A32 : une table illisible arrete tout avant la premiere ecriture", async () => {
  semer();
  panne.tables.add("mandats");
  const avant = etat();
  await assert.rejects(rejouer(true));
  assert.equal(etat(), avant);
  assert.equal((db.tables.effacements ?? []).length, 0);
});

await test("F7 : la tache du matin refait les refus manques, et note l'echec", async () => {
  const { GET } = await import("../app/api/cron/daily/route");
  const matin = async () => (await (await GET(new Request("http://site.test/api/cron/daily", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }))).json()) as { results: { task: string; ok: boolean; detail: string }[] };
  semer();
  db.external = (() => new Response("{}", { status: 503 })) as never;
  db.tables.email_preferences = [{ id: 1, email: MAIL, unsubscribed_all: true, topics: [] }];
  const r = await matin();
  assert.deepEqual(r.results.find((x) => x.task === "reprise_refus"), { task: "reprise_refus", ok: true, detail: "fiches 1" });
  assert.equal(db.tables.crm_contacts[0].consentement_offres, false);
  assert.equal(db.tables.crm_contacts[1].consentement_offres, null);
  assert.ok(r.results.some((x) => x.task === "retention"), "le reste de la tache continue");
  panne.tables.add("email_preferences");
  assert.equal((await matin()).results.find((x) => x.task === "reprise_refus")?.ok, false);
  assert.ok(db.tables.cron_runs.some((l) => l.task === "reprise_refus" && l.ok === false));
});

console.log(`\n${reussis} reussis, ${rates} echoues`);
process.exit(rates ? 1 : 0);
