// Audit du 28 dec. 2026, lot 5, G15 : « Preparer dans Outlook ».
//  - une personne qui a refuse (fiche, page de preferences, sujet decoche) ne
//    peut pas etre choisie, ni pour un brouillon ni pour une copie ;
//  - sans adresse, le refus ne peut pas etre verifie : rien n'est prepare ;
//  - lecture en panne : rien n'est prepare ;
//  - l'e-mail prepare est note sur la fiche du contact, une seule fois.
// Fausse base en memoire, faux client IMAP jamais appele, personnes inventees.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-outlook.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";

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

for (const k of ["OUTLOOK_BROUILLONS_ACTIF", "IONOS_IMAP_HOST", "IONOS_IMAP_USER", "IONOS_IMAP_PASSWORD", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const M = await import("../app/admin/emails/outlook-actions");
const { empreinteEmail, ouvrir } = await import("../lib/conformite/chiffrement");

const ADRESSE = "exemple.outlook@domaine-test.lu";
const CONTACT = "00000000-0000-4000-8000-0000000000c1";
const depart = (accord: boolean | null = null) => {
  as("admin");
  delete process.env.OUTLOOK_BROUILLONS_ACTIF;
  db.missing.clear();
  for (const t of ["email_modeles_textes", "email_modeles_textes_personnel", "properties", "crm_historique", "email_preferences"]) db.tables[t] = [];
  db.tables.crm_contacts = [{ id: CONTACT, reference: "C-2026-0901", empreinte_email: empreinteEmail(ADRESSE), consentement_offres: accord, fusionne_dans: null }];
};
const copier = (email = ADRESSE, id = "avis-de-valeur") => M.copierModeleAction(id, "fr", "general", { email, commune: "Steinfort" });
const code = (r: { ok: boolean; erreur?: string }) => (r.ok ? "ok" : r.erreur);

await test("refus sur la fiche ou desinscription : rien n'est prepare, ni copie ni brouillon", async () => {
  depart(false);
  assert.equal(code(await copier()), "refus");
  assert.equal(code(await copier(ADRESSE.toUpperCase())), "refus", "majuscules");
  process.env.OUTLOOK_BROUILLONS_ACTIF = "1";
  assert.equal(code(await M.deposerModeleAction("avis-de-valeur", "fr", "general", { email: ADRESSE, commune: "Steinfort" })), "refus");
  depart();
  db.tables.email_preferences = [{ email: ADRESSE, token: "x".repeat(32), topics: [], unsubscribed_all: true }];
  assert.equal(code(await copier()), "refus");
  assert.equal(db.tables.crm_historique.length, 0, "aucune trace d'un e-mail non prepare");
});
await test("sujet decoche : le modele de ce sujet est refuse, un autre reste possible", async () => {
  depart();
  db.tables.email_preferences = [{ email: ADRESSE, token: "x".repeat(32), topics: ["biens"], unsubscribed_all: false }];
  assert.equal(code(await copier()), "refus");
  assert.equal(code(await copier(ADRESSE, "avis-google")), "ok");
});
await test("lecture en panne : rien n'est prepare", async () => {
  depart();
  db.missing.add("email_preferences");
  assert.equal(code(await copier()), "verification");
});
await test("sans adresse : le site ne peut pas verifier, il la demande", async () => {
  depart();
  assert.equal(code(await copier("")), "adresse");
});
await test("e-mail prepare : note sur la fiche, une seule fois pour deux boutons, sans adresse", async () => {
  depart(true);
  assert.equal(code(await copier()), "ok");
  assert.equal(code(await copier()), "ok");
  assert.equal(db.tables.crm_historique.length, 1);
  const h = db.tables.crm_historique[0];
  assert.deepEqual([h.contact_id, h.type_echange], [CONTACT, "note"]);
  const texte = String((ouvrir("crm_historique", h) as { texte: string }).texte);
  assert.match(texte, /Outlook/);
  assert.ok(!texte.includes("domaine-test"));
  assert.notEqual(h.texte, texte, "texte chiffre dans la base");
  assert.equal(code(await copier(ADRESSE, "avis-google")), "ok");
  assert.equal(db.tables.crm_historique.length, 2, "un autre modele est note");
});
await test("personne sans fiche : l'e-mail est prepare, rien a noter", async () => {
  depart();
  assert.equal(code(await copier("inconnu@domaine-test.lu")), "ok");
  assert.equal(db.tables.crm_historique.length, 0);
});
await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
