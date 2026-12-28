// Audit du 28 dec. 2026, priorite 3, defaut IA30 : dans la liste des contacts,
// la confirmation « Anonymiser » donnee pour un contact restait ouverte quand
// un autre contact etait choisi : un clic effacait definitivement le mauvais.
// Le serveur verifie maintenant la reference confirmee, et n'efface rien si
// une lecture est en panne. Meme regle pour l'envoi « a N contacts ».
// Fausse base en memoire, personnes inventees, aucun reseau.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-p3-anonymisation.mts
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
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");

type Ligne = Record<string, unknown>;
type Retour = { ok: boolean; erreur?: string };
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ crm_contacts: [], security_journal: [] });
db.evalOr = true;
const panne = installerPanneLecture();
const { sceller } = await import("../lib/conformite/chiffrement");
const A = await import("../app/admin/contacts/actions");
const E = await import("../app/admin/emails/actions");
// Appel tolerant : avant la correction, l'action ne prenait que la reference.
const anonymiser = A.anonymiserAction as (ref: string, confirmee?: unknown) => Promise<Retour>;
const lancer = E.lancerAction as (id: string, confirmes?: unknown) => Promise<Retour>;
as("admin");

const ID = (n: number) => `00000000-0000-4000-8000-00000000060${n}`;
const REF = (n: number) => `C-2026-060${n}`;
const contact = (n: number): Ligne => ({
  id: ID(n), reference: REF(n), cree_le: "2020-01-01T08:00:00Z", type_contact: "personne_physique", langue: "fr", roles: ["acheteur"], types_bien: [], communes: [], options_bien: [],
  fusionne_dans: null, consentement_offres: null, consentement_le: null, anonymise_le: null, saluer_prenom: false,
  ...sceller("crm_contacts", { nom: `Exemple ${n}`, prenom: "Client", telephone: `+352 000 000 60${n}`, email: `exemple60${n}@domaine-test.lu` }),
});
const semer = () => {
  panne.tables.clear();
  Object.assign(db.tables, {
    crm_contacts: [contact(1), contact(2)], crm_demandes: [], crm_historique: [], crm_parties: [], crm_affaires: [], kyc_dossiers: [], email_envois: [], email_envoi_destinataires: [],
    properties: [], journal_acces_conformite: [],
  });
};
const intact = (n: number, avant: string) => assert.equal(JSON.stringify(db.tables.crm_contacts[n - 1]), avant, `${REF(n)} modifie`);
const photo = (n: number) => JSON.stringify(db.tables.crm_contacts[n - 1]);

await test("confirme pour le contact affiche : anonymise, lui seul", async () => {
  semer();
  const autre = photo(2);
  assert.deepEqual(await anonymiser(REF(1), REF(1)), { ok: true });
  assert.ok(db.tables.crm_contacts[0].anonymise_le);
  assert.equal(db.tables.crm_contacts[0].email, null);
  assert.equal(db.tables.crm_contacts[0].anonymise_par, ADMIN.email);
  intact(2, autre);
});
await test("confirme pour un contact, appele pour un autre : refuse, aucun des deux n'est touche", async () => {
  semer();
  const [a, b] = [photo(1), photo(2)];
  const r = await anonymiser(REF(2), REF(1));
  assert.equal(r.ok, false);
  assert.equal(r.erreur, "confirmation");
  intact(1, a);
  intact(2, b);
  assert.equal(db.tables.journal_acces_conformite.length, 0, "anonymisation notee au journal");
});
await test("sans confirmation, ou confirmation illisible : refuse, rien n'est efface", async () => {
  for (const c of [undefined, null, "", true, {}, [REF(1)], REF(1).toLowerCase()]) {
    semer();
    const a = photo(1);
    assert.equal((await anonymiser(REF(1), c)).ok, false, String(c));
    intact(1, a);
  }
});
await test("lecture en panne (demandes, historique, affaires, choix) : un contact recent ou client n'est jamais efface", async () => {
  const recent = "2026-12-20T08:00:00Z";
  const cas: [string, Ligne][] = [
    ["crm_demandes", { id: "d", contact_id: ID(1), recue_le: recent }],
    ["crm_historique", { id: "h", contact_id: ID(1), le: recent, type_echange: "visite" }],
    ["crm_parties", { id: "p", contact_id: ID(1), affaire_id: "a", role: "vendeur" }],
    ["email_envoi_destinataires", { id: "e", contact_id: ID(1), envoi_id: "x", etat: "envoye", choix_le: recent }],
  ];
  for (const [table, l] of cas) {
    semer();
    db.tables[table] = [l];
    const a = photo(1);
    assert.equal((await anonymiser(REF(1), REF(1))).erreur, "pas_a_anonymiser", `${table} : lecture bonne`);
    panne.tables.add(table);
    assert.equal((await anonymiser(REF(1), REF(1))).ok, false, `${table} en panne`);
    intact(1, a);
  }
});
await test("ecran des contacts : l'apercu repart de zero pour chaque contact, la reference confirmee part au serveur", () => {
  const s = lire("app/admin/contacts/_components/ListeContactsView.tsx");
  assert.match(s, /<ApercuContact\s+key=\{choisi\}/);
  assert.match(s, /anonymiserAction\(ligne\.reference, confirmer\)/);
  assert.match(s, /setConfirmer\(ligne\.reference\)/);
  // Une reponse lente pour l'ancien contact ne s'affiche jamais sous le nouveau.
  assert.match(s, /apercu=\{apercu\?\.reference === choisi \? apercu : null\}/);
});

const ENVOI = "11111111-1111-4111-8111-111111111160";
const semerEnvoi = (n: number) => {
  semer();
  db.tables.email_envois = [{ id: ENVOI, modele: "voeux", statut: "brouillon", origine: "manuel", bien_ids: [], cree_le: "2026-12-28T08:00:00Z", test_le: "2026-12-28T08:10:00Z", lance_le: null }];
  db.tables.email_envoi_destinataires = Array.from({ length: n }, (_, i) => ({ id: `d${i}`, envoi_id: ENVOI, contact_id: ID(1), etat: "a_envoyer" }));
};
await test("envoi confirme pour 2 contacts, liste passee a 3 : refuse, rien ne part", async () => {
  semerEnvoi(3);
  assert.deepEqual(await lancer(ENVOI, 2), { ok: false, erreur: "nombre_change" });
  assert.equal(db.tables.email_envois[0].statut, "brouillon");
  for (const c of [undefined, null, "3", Number.NaN]) assert.equal((await lancer(ENVOI, c)).ok, false, String(c));
  assert.equal(db.tables.email_envois[0].statut, "brouillon");
});
await test("envoi confirme pour le bon nombre : lance", async () => {
  semerEnvoi(2);
  assert.deepEqual(await lancer(ENVOI, 2), { ok: true, n: 2 });
  assert.equal(db.tables.email_envois[0].statut, "en_cours");
  const s = lire("app/admin/emails/_components/EnvoiPilote.tsx");
  assert.match(s, /setConfirmer\(aEnvoyer\)/);
  assert.match(s, /confirmer === aEnvoyer/);
  assert.match(s, /lancerAction\(id, confirmer\)/);
});
await test("fusion et relance : le formulaire repart de zero quand la paire ou le palier change", () => {
  assert.match(lire("app/admin/contacts/_components/DoublonsView.tsx"), /<FusionForm key=\{`\$\{a\.reference\}-\$\{b\.reference\}`\}/);
  assert.match(lire("app/admin/vendeurs/page.tsx"), /<Relance key=\{r\.palier\}/);
});
await test("messages : les deux refus sont ecrits dans les trois langues", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = (JSON.parse(lire(`messages/${l}.json`)) as Record<string, Record<string, string>>).admin_protection;
    for (const k of ["confirmation_changed", "read_incomplete", "count_changed"]) assert.ok(m[k]?.length > 20, `${l} ${k}`);
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
