// Audit du 28 dec. 2026, lot 2 : alertes internes (IA20, C18). Fausse base en
// memoire, personnes inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-2-alertes.mts
import { ADMIN, as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  panne.tables.clear();
  db.missing.clear();
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
const { sceller } = await import("../lib/conformite/chiffrement");
const { signalerAlerteAction, preparerResumeGoamlAction } = await import("../app/admin/conformite/alertes/actions");
const { chargerFiche, lireContexte } = await import("../app/admin/conformite/alertes/_components/serveur");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
as("admin");

const U = (n: number) => `00000000-0000-4000-8000-000000000${n}`;
const contact = (n: number, nom: string) => ({ id: U(n), reference: `C-2026-0${n}`, ...sceller("crm_contacts", { nom, prenom: "Personne" }) });
const semer = (personnes: string[] = [U(401), U(402)]) => {
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  Object.assign(db.tables, {
    conformite_reglages: [{ id: 1, responsable_email: ADMIN.email, suppleant_email: null }],
    crm_contacts: [contact(401, "Exemplun"), contact(402, "Exempldeux")],
    crm_affaires: [{ id: U(301), reference: "A-2026-0001", prix: 1, date_compromis_prevue: null }],
    crm_parties: [{ id: U(201), role: "acquereur", affaire_id: U(301), contact_id: U(401), contact: contact(401, "Exemplun") }],
    kyc_dossiers: [{ id: U(101), reference: "KYC-2026-0001", partie_id: U(201), partie: { role: "acquereur", affaire_id: U(301), contact: { reference: "C-2026-0401" } } }],
    kyc_alertes: [{ id: U(501), reference: "AL-2026-001", statut: "ouverte", decision: "en_analyse", signale_le: "2026-12-01T08:00:00Z", signale_par: ADMIN.email, dossier_id: U(101), affaire_id: U(301), personnes_concernees: personnes, ...sceller("kyc_alertes", { faits: "Faits inventes" }) }],
  });
};
const resume = () => preparerResumeGoamlAction("AL-2026-001");

await test("IA20 : resume complet, chaque personne concernee avec son nom", async () => {
  semer();
  const r = await resume();
  assert.ok(r.ok, JSON.stringify(r));
  for (const x of ["Exemplun", "Exempldeux", "C-2026-0401", "C-2026-0402"]) assert.ok(r.texte.includes(x), x);
});
await test("IA20 : une lecture en panne refuse le resume, jamais une personne en moins", async () => {
  for (const t of ["crm_parties", "crm_contacts", "kyc_dossiers", "crm_affaires", "kyc_alertes"]) {
    semer();
    panne.tables.clear();
    panne.tables.add(t);
    assert.deepEqual(await resume(), { ok: false, erreur: "lecture" }, t);
  }
});
await test("IA20 : nom chiffre illisible, resume refuse ; fiche de contact absente, la personne reste citee", async () => {
  semer();
  const c = db.tables.crm_contacts[1];
  c.nom = `${String(c.nom).slice(0, -6)}AAAAAA`;
  assert.deepEqual(await resume(), { ok: false, erreur: "cle_absente" });
  semer([U(401), U(499)]);
  const f = await chargerFiche(svc, ADMIN.email, "AL-2026-001");
  assert.ok(f.ok);
  assert.deepEqual(f.valeur.personnes.map((p) => p.reference), ["C-2026-0401", U(499)]);
});
await test("IA20 : signalement, lecture en panne dite comme telle, pas « introuvable »", async () => {
  for (const t of ["kyc_dossiers", "crm_affaires", "crm_parties"]) {
    semer();
    panne.tables.clear();
    panne.tables.add(t);
    assert.deepEqual(await lireContexte(svc, { dossier: "KYC-2026-0001", affaire: null }), { ok: false, erreur: "lecture" }, t);
  }
});
await test("IA20 : registre en panne, aucun « 0 alerte »", () => {
  assert.match(lire("app/admin/conformite/alertes/_components/RegistreView.tsx"), /erreur \? null : <p className="k-sub">\{t\("registre_compte"/);
});
await test("C18 : signalement, la trace d'abord ; journal en panne, rien n'est ecrit", async () => {
  semer();
  db.calls.length = 0;
  const saisie = { affaire: "A-2026-0001", personnes: [], faits: "Faits inventes", operation_suspendue: true };
  const r = await signalerAlerteAction(saisie);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(db.calls.indexOf("journal_acces_conformite:POST") < db.calls.indexOf("kyc_alertes:POST"), "journal apres l'ecriture");
  const j = db.tables.journal_acces_conformite;
  assert.equal(j.length, 1);
  assert.equal(j[0].cible_id, db.tables.kyc_alertes.at(-1)?.id);
  semer();
  db.missing.add("journal_acces_conformite");
  assert.deepEqual(await signalerAlerteAction(saisie), { ok: false, erreur: "journal" });
  assert.equal(db.tables.kyc_alertes.length, 1);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
