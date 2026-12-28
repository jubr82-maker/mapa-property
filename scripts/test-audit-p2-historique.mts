// Audit du 28 dec. 2026, priorite 2, defaut IA81 (A42) : une lecture en panne
// remplacait tout l'historique de suivi par la seule derniere ligne, sans que
// l'admin le sache. Cinq modules : leads, mandats, demandes off-market, liste
// d'attente, ARCOVA. Les actions s'executent vraiment, sur la fausse base en
// memoire : aucun reseau, aucun fichier de cles, personnes inventees.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-p2-historique.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import type { TableFormulaire } from "../lib/security/formulaires-crypto";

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

type Ligne = Record<string, unknown>;
type Retour = { ok: boolean; error?: string };
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ leads: [], mandats: [], offmarket_requests: [], arcova_waitlist: [], security_journal: [] });
const panne = installerPanneLecture();

const fc = await import("../lib/security/formulaires-crypto");
const leads = await import("../app/admin/leads/actions");
const mandats = await import("../app/admin/mandats/actions");
const offmarket = await import("../app/admin/offmarket/actions");
const attente = await import("../app/admin/liste-attente/actions");
const arcova = await import("../app/admin/arcova/actions");
as("admin");

const ID = "00000000-0000-4000-8000-000000000501";
const ANCIEN = [{ at: "2026-12-01T08:00:00Z", from: "new", to: "on_hold", reason: "Motif invente" }, { at: "2026-12-02T08:00:00Z", note: "Note ancienne" }];
type Module = { nom: string; table: TableFormulaire; statut: (id: string, s: string, r?: string) => Promise<Retour>; note: (id: string, n: string) => Promise<Retour>; relance: (id: string, d: string | null) => Promise<Retour> };
const MODULES: Module[] = [
  { nom: "leads", table: "leads", statut: leads.updateWorkflowStatus, note: leads.addAdminNote, relance: leads.setNextFollowUp },
  { nom: "mandats", table: "mandats", statut: mandats.updateWorkflowStatus, note: mandats.addAdminNote, relance: mandats.setNextFollowUp },
  { nom: "off-market", table: "offmarket_requests", statut: offmarket.updateRequestWorkflowStatus, note: offmarket.addRequestAdminNote, relance: offmarket.setRequestNextFollowUp },
  { nom: "liste d'attente", table: "leads", statut: attente.updateWorkflowStatus, note: attente.addAdminNote, relance: attente.setNextFollowUp },
  { nom: "ARCOVA", table: "arcova_waitlist", statut: arcova.updateWorkflowStatus, note: arcova.addAdminNote, relance: arcova.setNextFollowUp },
];
const semer = (m: Module, plus: Ligne = {}) => {
  panne.tables.clear();
  panne.apresLecture = undefined;
  db.tables[m.table] = [fc.scellerFormulaire(m.table, { id: ID, type: "waitlist", property_id: null, workflow_status: "on_hold", workflow_history: ANCIEN, admin_notes: "Note ancienne", ...plus }) as Ligne];
};
const lu = (m: Module) => fc.ouvrirFormulaire(m.table, db.tables[m.table][0]) as { workflow_history: Ligne[]; admin_notes: string; workflow_status: string };
const textes = (m: Module) => lu(m).workflow_history.map((h) => h.note ?? h.reason);
const actions = (m: Module) => [["statut", () => m.statut(ID, "in_progress", "Raison nouvelle")], ["note", () => m.note(ID, "Note nouvelle")]] as const;

for (const m of MODULES) {
  await test(`${m.nom} : lecture en panne, echec dit, rien n'est ecrit (statut et note)`, async () => {
    for (const [nom, agir] of actions(m)) {
      semer(m);
      const avant = JSON.stringify(db.tables[m.table]);
      const n = db.calls.length;
      panne.tables.add(m.table);
      const r = await agir();
      assert.equal(r.ok, false, `${nom} : reussite annoncee`);
      assert.ok((r.error ?? "").length > 10, `${nom} : aucun motif`);
      assert.ok(!db.calls.slice(n).includes(`${m.table}:PATCH`), `${nom} : la base a ete modifiee`);
      assert.equal(JSON.stringify(db.tables[m.table]), avant, nom);
    }
  });
  await test(`${m.nom} : lecture bonne, ancien historique garde, statut puis note ajoutes`, async () => {
    semer(m);
    for (const [nom, agir] of actions(m)) assert.deepEqual(await agir(), { ok: true }, nom);
    assert.deepEqual(textes(m), ["Motif invente", "Note ancienne", "Raison nouvelle", "Note nouvelle"]);
    const l = lu(m);
    assert.deepEqual([l.workflow_status, l.admin_notes, l.workflow_history[2].from, l.workflow_history[2].to], ["in_progress", "Note nouvelle", "on_hold", "in_progress"]);
    assert.ok(!/nouvelle|invente|ancienne/i.test(JSON.stringify(db.tables[m.table])), "texte en clair dans la base");
  });
  await test(`${m.nom} : note ajoutee par quelqu'un d'autre au meme moment, les deux sont gardees`, async () => {
    for (const [nom, agir] of actions(m)) {
      semer(m);
      panne.apresLecture = () => {
        panne.apresLecture = undefined;
        (db.tables[m.table][0].workflow_history as Ligne[]) = [...(db.tables[m.table][0].workflow_history as Ligne[]), { at: "2026-12-03T08:00:00Z", note: "Note du collegue" }];
      };
      assert.deepEqual(await agir(), { ok: true }, nom);
      assert.deepEqual(textes(m).slice(0, 3), ["Motif invente", "Note ancienne", "Note du collegue"], nom);
      assert.equal(textes(m).length, 4, nom);
    }
  });
  await test(`${m.nom} : fiche supprimee entre-temps ou historique dans un format inconnu, echec dit, rien n'est ecrit`, async () => {
    for (const [nom, agir] of actions(m)) {
      semer(m);
      db.tables[m.table] = [];
      assert.equal((await agir()).ok, false, `${nom} : fiche absente`);
      semer(m, { workflow_history: { ancien: "format" } });
      const avant = JSON.stringify(db.tables[m.table]);
      assert.equal((await agir()).ok, false, `${nom} : format inconnu`);
      assert.equal(JSON.stringify(db.tables[m.table]), avant, nom);
    }
    db.tables[m.table] = [];
    assert.equal((await m.relance(ID, "2026-12-30")).ok, false, "relance sur une fiche absente");
  });
}
await test("premier suivi (historique vide ou jamais rempli) : la ligne est creee", async () => {
  for (const m of MODULES) for (const h of [null, []]) {
    semer(m, { workflow_history: h, admin_notes: null });
    assert.deepEqual(await m.note(ID, "Premiere note"), { ok: true });
    assert.deepEqual(textes(m), ["Premiere note"], m.nom);
  }
});
await test("liste d'attente : un lead d'un autre type n'est jamais modifie", async () => {
  const m = MODULES[3];
  semer(m, { type: "contact" });
  const avant = JSON.stringify(db.tables.leads);
  for (const [nom, agir] of actions(m)) assert.equal((await agir()).ok, false, nom);
  assert.equal(JSON.stringify(db.tables.leads), avant);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
