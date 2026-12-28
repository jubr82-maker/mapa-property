// Audit du 28 dec. 2026, lot 1 : exports de l'admin (I66, I67, E35, F40, F46, C14).
// Une lecture en panne refuse l'export, une longue liste sort entiere, la
// recherche trouve comme l'ecran, aucun document ne sort sans trace.
// Fausse base, personnes inventees, aucun reseau.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-exports.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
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

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
const J = await import("../lib/security/journal");
const { scellerFormulaire } = await import("../lib/security/formulaires-crypto");
const journal = () => db.tables.security_journal;
const journalMarche = (a: Ligne) => void journal().push({ action: a.p_action, detail: a.p_detail, target_type: a.p_target_type, item_count: a.p_count, created_at: new Date().toISOString() });

const ID = "00000000-0000-4000-8000-000000000501";
const uuid = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const bienOff = { reference: "OFF-1", title: "Bien fictif", city_label: "Villefictive" };
/** Une ligne fictive par table, avec son telephone ecrit « +352621000501 ». */
const LISTES: [string, "leads" | "mandats" | "offmarket_requests" | "estimation_requests", (n: number) => Ligne][] = [
  ["leads", "leads", (n) => ({ first_name: "Personne", last_name: `Inventee${n}`, email: "exemple501@domaine-test.lu", phone: "+352621000501", type: "contact" })],
  ["liste-attente", "leads", (n) => ({ first_name: "Personne", last_name: `Inventee${n}`, email: "exemple501@domaine-test.lu", phone: "+352621000501", type: "waitlist", message: "[RECHERCHE] maison" })],
  ["mandats", "mandats", (n) => ({ client_name: `Inventee${n}`, client_email: "exemple501@domaine-test.lu", client_phone: "+352621000501", type_transaction: "vente", status: "actif" })],
  ["offmarket-requests", "offmarket_requests", (n) => ({ prenom: "Personne", nom: `Inventee${n}`, email: "exemple501@domaine-test.lu", telephone: "+352621000501", property_id: ID, properties_offmarket: bienOff })],
  ["estimations", "estimation_requests", (n) => ({ contact_name: `Inventee${n}`, contact_email: "exemple501@domaine-test.lu", contact_phone: "+352621000501", inputs: { type: "maison" }, engine: "v1", status: "new" })],
];
const remettre = () => {
  for (const t of ["leads", "mandats", "offmarket_requests", "estimation_requests", "security_journal", "admin_alerts", "bo_audit_log"]) db.tables[t] = [];
  db.missing.clear();
  panne.tables.clear();
  db.rpc.security_journal_add = journalMarche;
  J.resetJournalMemory();
  as("admin");
};
const semer = (table: (typeof LISTES)[number][1], f: (n: number) => Ligne, nombre: number) => {
  db.tables[table] = Array.from({ length: nombre }, (_, n) => scellerFormulaire(table, { id: uuid(n), created_at: new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString(), workflow_status: "new", ...f(n) }));
};
const appeler = async (nom: string, query = "") => {
  const { GET } = (await import(`../app/api/admin/exports/${nom}/route`)) as { GET: (r: Request) => Promise<Response> };
  return GET(new Request(`https://site.test/x${query}`));
};

for (const [nom, table, f] of LISTES) {
  await test(`I66, I67, E35 (${nom}) : base en panne, aucun fichier, message lisible, rien au journal`, async () => {
    remettre();
    semer(table, f, 1);
    panne.tables.add(table);
    const r = await appeler(nom);
    assert.equal(r.status, 503);
    assert.match(r.headers.get("content-type") ?? "", /text\/plain/);
    assert.ok((await r.text()).length > 40);
    assert.equal(journal().length, 0);
  });
  await test(`I67 (${nom}) : 1 200 lignes sortent toutes`, async () => {
    remettre();
    semer(table, f, 1200);
    const r = await appeler(nom);
    assert.equal(r.status, 200);
    assert.equal(journal()[0].item_count, 1200);
  });
}
for (const nom of ["leads", "offmarket-requests", "liste-attente", "mandats"]) {
  await test(`F40 (${nom}) : un telephone ecrit autrement est trouve, comme a l'ecran`, async () => {
    remettre();
    const [, table, f] = LISTES.find((l) => l[0] === nom)!;
    semer(table, f, 2);
    db.tables[table].push(scellerFormulaire(table, { id: uuid(9), created_at: "2026-01-02T08:00:00Z", ...f(9), phone: "+352621000999", telephone: "+352621000999", client_phone: "+352621000999" }));
    assert.equal((await appeler(nom, `?q=${encodeURIComponent("+352 621 000 501")}`)).status, 200);
    assert.equal(journal()[0].item_count, 2);
  });
}
await test("F46 : la colonne « budget valide », jamais remplie, n'est plus dans l'export", () => {
  assert.ok(!/BUDGET_VALIDE/.test(lire("app/api/admin/exports/liste-attente/route.ts")));
});
await test("fiches PDF : une panne de lecture n'est pas une fiche introuvable", async () => {
  for (const [nom, table] of [["leads", "leads"], ["mandats", "mandats"], ["offmarket-requests", "offmarket_requests"], ["estimations", "estimation_requests"]] as const) {
    remettre();
    const { GET } = (await import(`../app/api/admin/exports/${nom}/[id]/route`)) as { GET: (r: Request, c: unknown) => Promise<Response> };
    const appel = () => GET(new Request("https://site.test/x"), { params: Promise.resolve({ id: ID }) });
    assert.equal((await appel()).status, 404, nom);
    panne.tables.add(table);
    assert.equal((await appel()).status, 503, nom);
  }
});
await test("C14 : aucun avis de valeur ne sort si le journal est en panne ; sinon une ligne d'export", async () => {
  const bien = { type: "appartement", commune: "Steinfort", livingSurface: 85, condition: "good", lift: true, replyLang: "fr", delaiVente: "3_mois" };
  const { preparerAvis, REGLAGES_VIDES } = await import("../lib/estimation/avis");
  for (const nom of ["avis-de-valeur", "avis-indicatif"]) {
    remettre();
    db.tables.estimation_requests = [{ id: ID, created_at: "2026-12-28T10:00:00Z", contact_name: "Personne Inventee", inputs: bien, client_output: null, internal_output: null, status: "new", locale: "fr" }];
    db.tables.estimation_avis = [{ id: "a1", estimation_id: ID, avis: preparerAvis(bien, REGLAGES_VIDES, { annee: 2026 }), langue: "fr" }];
    const { GET } = (await import(`../app/api/admin/exports/estimations/[id]/${nom}/route`)) as { GET: (r: Request, c: unknown) => Promise<Response> };
    const appel = () => GET(new Request("https://site.test/x?lang=fr"), { params: Promise.resolve({ id: ID }) });
    const r = await appel();
    assert.equal(r.status, 200, nom);
    assert.deepEqual(journal().map((l) => [l.action, l.detail, l.target_type]), [["export", "estimation_value_opinion", "estimation_requests"]], nom);
    db.rpc.security_journal_add = () => {
      throw new Error("panne");
    };
    await assert.rejects(appel(), /journal_unavailable/, nom);
  }
});
await test("messages dans les trois langues", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    const x = m.admin_workflow.export_unreadable;
    assert.ok(typeof x === "string" && !/[\u2013\u2014]/.test(x), l);
  }
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
