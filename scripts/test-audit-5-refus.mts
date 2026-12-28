// Audit du 28 dec. 2026, lot 5 : aucun e-mail a une personne qui a refuse.
//  - G1 : l'e-mail « affinage » d'une estimation.
// Les vraies actions serveur s'executent en memoire : fausse session, fausse
// base, faux envoi SMTP. Personnes inventees, aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-refus.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { lignesTarifs } from "./test-helpers/tarifs";
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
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
    vraiLog(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 700) : e}`);
  }
};

for (const k of ["OUTLOOK_BROUILLONS_ACTIF", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
const CLE = randomBytes(32).toString("base64");
process.env.FIELD_ENCRYPTION_KEY = CLE;
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });

type Ligne = Record<string, unknown>;
const db = installFakeSupabase({
  estimation_requests: [], estimation_envois: [], reglages_prix: lignesTarifs(), email_log: [], email_preferences: [], security_journal: [],
  crm_contacts: [], crm_historique: [], crm_demandes: [], crm_parties: [], crm_affaires: [], journal_acces_conformite: [], email_envois: [], email_envoi_destinataires: [], properties: [],
});
db.unique.estimation_envois = "estimation_id,genre";
db.unique.email_preferences = "email";
const envois: { to: unknown }[] = [];
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: { to: unknown }) => void envois.push(m) });

const { sendRefinement } = await import("../app/admin/estimations/actions");
const C = await import("../lib/crm/contacts");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
const LANGUES = ["fr", "en", "de"] as const;
const messages = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))]));
const TIRETS = /[\u2013\u2014]/;

let numero = 100;
/** Contact invente : reference et identifiant poses comme par la vraie base. */
db.defauts.crm_contacts = () => ({ id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), fusionne_dans: null });
const creer = async (o: { email: string | null; accord: boolean | null; langue?: "fr" | "en" | "de" | "lb" }): Promise<Ligne> => {
  const r = await C.enregistrerContact(svc, "test", { type_contact: "personne_physique", nom: `Exemple ${numero}`, prenom: "Client", telephone: `+352 621 000 ${numero}`, email: o.email, langue: o.langue ?? "fr", roles: ["acheteur"], communes: ["Mamer"], consentement_offres: o.accord });
  if (!r.ok) throw new Error(`creation refusee : ${r.erreur}`);
  return db.tables.crm_contacts.find((c) => c.reference === r.valeur.reference)!;
};
const vider = () => {
  as("admin");
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  envois.length = 0;
  db.missing.clear();
  for (const t of ["crm_contacts", "crm_historique", "crm_affaires", "crm_parties", "email_preferences", "estimation_envois", "estimation_requests", "email_log"]) db.tables[t] = [];
};

// ---------------------------------------------------------------------------
// G1 : e-mail « affinage »
// ---------------------------------------------------------------------------
const ID = "00000000-0000-4000-8000-0000000000e5";
const ADRESSE = "exemple.refus@domaine-test.lu";
const estimation = () => {
  vider();
  db.tables.estimation_requests = [{ id: ID, created_at: "2026-12-20T10:00:00Z", contact_email: ADRESSE, consent: true, locale: "fr", refinement_sent_at: null, inputs: { type: "appartement", commune: "Mamer", livingSurface: 85, delaiVente: "3_mois" } }];
};
/** Rien n'est parti, rien n'est reserve, rien n'est note. */
const rienParti = () => {
  assert.equal(envois.length, 0, "aucun e-mail");
  assert.equal(db.tables.estimation_envois.length, 0, "aucun envoi reserve");
  assert.equal(db.tables.estimation_requests[0].refinement_sent_at, null, "aucune date d'envoi");
};

await test("G1 temoin : personne sans refus, un e-mail part", async () => {
  estimation();
  const r = await sendRefinement(ID);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(envois.length, 1);
});
await test("G1 : desinscrite par le lien de l'e-mail, rien ne part (adresse ecrite avec des majuscules comprise)", async () => {
  estimation();
  db.tables.estimation_requests[0].contact_email = "Exemple.Refus@Domaine-Test.lu";
  db.tables.email_preferences = [{ email: ADRESSE, token: "x".repeat(32), topics: [], unsubscribed_all: true }];
  assert.deepEqual(await sendRefinement(ID), { ok: false, reason: "opted_out" });
  rienParti();
});
await test("G1 : refus note dans la fiche du contact, rien ne part", async () => {
  estimation();
  await creer({ email: ADRESSE, accord: false });
  assert.deepEqual(await sendRefinement(ID), { ok: false, reason: "opted_out" });
  rienParti();
});
await test("G1 : verification impossible (preferences, contacts ou cle), rien ne part et l'admin le sait", async () => {
  for (const table of ["email_preferences", "crm_contacts"]) {
    estimation();
    db.missing.add(table);
    assert.deepEqual(await sendRefinement(ID), { ok: false, reason: "refusal_unreadable" }, table);
    rienParti();
  }
  estimation();
  delete process.env.FIELD_ENCRYPTION_KEY;
  const sansCle = await sendRefinement(ID);
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  assert.deepEqual(sansCle, { ok: false, reason: "refusal_unreadable" }, "cle absente");
  rienParti();
});
await test("G1 : la verification se fait juste avant l'envoi, apres la lecture des tarifs", async () => {
  estimation();
  db.calls.length = 0;
  await sendRefinement(ID);
  const rang = (c: string) => db.calls.indexOf(c);
  assert.ok(rang("reglages_prix:GET") >= 0 && rang("crm_contacts:GET") > rang("reglages_prix:GET"), db.calls.join(" "));
  assert.ok(db.calls.findIndex((c) => c.startsWith("estimation_envois:")) > rang("crm_contacts:GET"), db.calls.join(" "));
});
await test("G1 : les deux motifs ont un message clair dans les trois langues", () => {
  for (const l of LANGUES) for (const k of ["opted_out", "refusal_unreadable"]) {
    const m = messages[l].admin_estimations.refinement[k];
    assert.ok(typeof m === "string" && m.length > 30 && !TIRETS.test(m), `${l} ${k}`);
  }
  assert.ok(lire("app/admin/estimations/[id]/EstimationDetailClient.tsx").includes("t(`refinement.${res.reason}`)"), "l'ecran affiche le motif");
});

await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
