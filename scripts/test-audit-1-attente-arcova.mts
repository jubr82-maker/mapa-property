// Audit du 28 dec. 2026, lot 1 : liste d'attente et inscriptions Arcova.
// IA47 et IA14 (totaux et coupure), IA48 et IA8 (panne n'est pas « introuvable »),
// date de relance au jour de Luxembourg, et la panne de lecture des
// croisements (demande du lot 6).
// Les pages s'executent sur la fausse base : aucun reseau, aucune cle,
// personnes inventees.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-attente-arcova.mts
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
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};

type Ligne = Record<string, unknown>;
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ leads: [], arcova_waitlist: [], security_journal: [], bo_audit_log: [], admin_alerts: [], properties: [] });
const panne = installerPanneLecture();
db.rpc.security_journal_add = (a) => void db.tables.security_journal.push({ action: a.p_action, target_type: a.p_target_type, item_count: a.p_count, created_at: new Date().toISOString() });

const { default: PageAttente } = await import("../app/admin/liste-attente/page");
const { default: PageAttenteFiche } = await import("../app/admin/liste-attente/[id]/page");
const { default: PageArcova } = await import("../app/admin/arcova/page");
const { default: PageArcovaFiche } = await import("../app/admin/arcova/[id]/page");
const { LIGNES_AFFICHEES } = await import("../components/admin/ListeCoupee");
const { biensPubliesAvecContacts } = await import("../lib/crm/croisements");
const { supabaseService } = await import("../lib/supabase-service");

const ID = "00000000-0000-4000-8000-000000000501";
const uuid = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const ligne = (i: number): Ligne => ({ id: uuid(i), created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(), first_name: "Personne", last_name: "Inventee", email: `exemple${i}@domaine-test.lu`, phone: null, company: null, role: null, message: null, notes: null, source: "site", status: "new", workflow_status: "new", next_follow_up: null, workflow_history: [] });
const remettre = () => {
  for (const t of Object.keys(db.tables)) db.tables[t] = [];
  panne.tables.clear();
  as("admin");
};
const parcourir = (n: unknown, f: (o: Record<string, unknown>) => void, vus = new Set<object>()) => {
  if (!n || typeof n !== "object" || vus.has(n)) return;
  vus.add(n);
  f(n as Record<string, unknown>);
  for (const [k, v] of Object.entries(n)) if (k !== "_owner" && k !== "_store") parcourir(v, f, vus);
};
const composants = (n: unknown) => {
  const out: { nom: string; props: Ligne }[] = [];
  parcourir(n, (o) => {
    if (typeof o.type === "function") out.push({ nom: (o.type as { name: string }).name, props: (o.props ?? {}) as Ligne });
  });
  return out;
};
const ouvrir = (page: unknown) => (page as (p: unknown) => Promise<unknown>)({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({}) });

for (const [nom, page, table, champ] of [["IA47, liste d'attente", PageAttente, "leads", "waitlist"], ["IA14, Arcova", PageArcova, "arcova_waitlist", "arcova_waitlist"]] as const) {
  await test(`${nom} : 1 200 inscriptions, totaux justes et coupure de l'affichage dite`, async () => {
    remettre();
    for (let i = 0; i < 1200; i++) db.tables[table].push({ ...ligne(i), type: "waitlist" });
    const c = composants(await ouvrir(page));
    assert.deepEqual(db.tables.security_journal.map((l) => [l.target_type, l.item_count]), [[champ, 1200]]);
    const coupe = c.find((x) => x.nom === "ListeCoupee");
    assert.ok(coupe, "la coupure est dite");
    assert.equal(coupe.props.total, 1200);
    // Lignes reellement donnees a l'ecran : pas plus que le nombre annonce.
    const annonce = Number(coupe.props.affichees ?? LIGNES_AFFICHEES);
    const table1 = c.find((x) => Array.isArray(x.props.items));
    const montrees = table1 ? (table1.props.items as unknown[]).length : c.filter((x) => x.nom === "AdminDateCell").length;
    assert.equal(montrees, annonce);
  });
  await test(`${nom} : une panne est dite, sans annoncer une base pas a jour`, async () => {
    remettre();
    db.tables[table].push({ ...ligne(1), type: "waitlist" });
    panne.tables.add(table);
    const c = composants(await ouvrir(page)).map((x) => x.nom);
    assert.ok(c.includes("ErreurExpliquee"));
    assert.ok(!c.includes("AdminNotice"), "une panne n'est pas un SQL manquant");
    assert.ok(!c.includes("ListeVide"));
  });
}
await test("IA48, IA8 : une fiche illisible n'est pas une fiche introuvable, et garde son aide", async () => {
  remettre();
  panne.tables.add("leads").add("arcova_waitlist");
  for (const p of [PageAttenteFiche, PageArcovaFiche]) {
    const c = composants(await ouvrir(p).catch(() => null)).map((x) => x.nom);
    assert.ok(c.includes("LectureImpossible") && c.includes("AidePage"), c.join(","));
  }
  panne.tables.clear();
  for (const p of [PageAttenteFiche, PageArcovaFiche]) await assert.rejects(ouvrir(p));
});
await test("Arcova : la relance en retard suit le jour de Luxembourg", () => {
  assert.ok(!/setHours\(/.test(lire("app/admin/arcova/page.tsx")));
});
await test("Croisements (demande du lot 6) : une panne n'est plus « aucun bien »", async () => {
  remettre();
  const svc = supabaseService();
  assert.equal((await biensPubliesAvecContacts(svc)).erreur, false);
  panne.tables.add("bo_audit_log");
  assert.equal((await biensPubliesAvecContacts(svc)).erreur, true);
  panne.tables.clear();
  db.tables.bo_audit_log.push({ action: "property_published", target_id: ID, created_at: new Date().toISOString() });
  panne.tables.add("properties");
  assert.equal((await biensPubliesAvecContacts(svc)).erreur, true);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
