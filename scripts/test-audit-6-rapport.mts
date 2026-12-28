// Audit du 28 decembre 2026, lot 6 : rapport du jour (I148, I190) et controle
// de sante du site (I8, F19, D17). Une lecture ratee, un nombre absent ou un
// controle trop ancien donnent orange, jamais vert.
// Sans reseau, fausse base en memoire, donnees inventees.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-rapport.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
delete process.env.SMTP_HOST;
const vides = ["securite_evenements", "security_journal", "admin_connections", "admin_auth_log", "controles_fuite", "claude_usage", "cron_runs", "controle_runs", "sanctions_listes", "kyc_alertes", "kyc_dossiers", "kyc_copies_hors_ligne", "crm_contacts", "email_envois", "bo_audit_log", "properties"];
const db = installFakeSupabase(Object.fromEntries(vides.map((t) => [t, []])));
// La vraie base rend 1 000 lignes au plus par lecture, meme avec un limit plus grand.
const suite = globalThis.fetch;
globalThis.fetch = (async (u: RequestInfo | URL, init?: RequestInit) => {
  const r = await suite(u, init);
  if ((init?.method ?? "GET") !== "GET" || !r.headers.get("content-type")?.includes("json")) return r;
  const corps = await r.clone().json();
  return Array.isArray(corps) && corps.length > 1000 ? new Response(JSON.stringify(corps.slice(0, 1000)), { status: r.status, headers: r.headers }) : r;
}) as typeof fetch;
const panne = installerPanneLecture();
const rq = await import("../lib/security/rapport-quotidien");
const { supabaseService } = await import("../lib/supabase-service");
const { CONTROLES_FUITE } = await import("../lib/security/controle-fuite");

let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  panne.tables.clear();
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${(e instanceof Error ? e.message : String(e)).slice(0, 400)}`);
  }
};

const MAINTENANT = new Date("2026-12-15T06:00:00Z");
const ilYA = (heures: number) => new Date(MAINTENANT.getTime() - heures * 3_600_000).toISOString();
const fuite = (heures: number) => {
  db.tables.controles_fuite = CONTROLES_FUITE.map((controle, i) => ({ id: i + 1, controle, etat: "vert", fait_le: ilYA(heures), detail: {} }));
};
const site = (heures: number) => {
  db.tables.controle_runs = ["site", "google"].map((kind, i) => ({ id: i + 1, kind, state: "done", started_at: ilYA(heures), finished_at: ilYA(heures), counters: { aCorriger: 0 } }));
};
fuite(1);
site(24);
const etat = async (cle: string) => {
  const r = await rq.construireRapport(supabaseService(), MAINTENANT);
  assert.ok(rq.rapportSansDonnee(r));
  return r.blocs.flatMap((b) => b.lignes).find((l) => l.cle === cle)!;
};

await test("I148 : tout est lu et recent, les lignes sont vertes (le controle ne force pas orange)", async () => {
  for (const c of ["alertes", "connexions", "exports", "fiche_piege", "controle_fuite", "cles_code", "controle_site", "controle_google", "fetes_brouillon", "biens_contacts"]) assert.equal((await etat(c)).etat, "vert", c);
});
await test("I148 : une lecture en panne donne orange, jamais vert ni zero", async () => {
  for (const [table, cles] of [
    ["securite_evenements", ["alertes", "exports", "fiche_piege"]],
    ["admin_connections", ["connexions"]],
    ["admin_auth_log", ["connexions"]],
    ["controles_fuite", ["controle_fuite", "cles_code", "fiche_piege"]],
    ["email_envois", ["fetes_brouillon"]],
    ["bo_audit_log", ["biens_contacts"]],
  ] as const) {
    panne.tables.clear();
    panne.tables.add(table);
    for (const c of cles) assert.equal((await etat(c)).etat, "orange", `${c} avec ${table} en panne`);
  }
  panne.tables.clear();
  panne.tables.add("email_envois");
  assert.equal((await etat("fetes_brouillon")).valeurs.nombre, null, "une panne n'est pas « zero brouillon »");
  panne.tables.clear();
  panne.tables.add("bo_audit_log");
  assert.equal((await etat("biens_contacts")).valeurs.biens, null);
});
await test("I148 : un controle vert mais trop ancien donne orange", async () => {
  fuite(60);
  for (const c of ["fiche_piege", "controle_fuite", "cles_code"]) assert.equal((await etat(c)).etat, "orange", c);
  fuite(1);
  // Un seul des quatre controles de fuite est ancien : la ligne n'est pas verte.
  db.tables.controles_fuite.find((l) => l.controle === "pages_publiques")!.fait_le = ilYA(60);
  assert.equal((await etat("controle_fuite")).etat, "orange");
  fuite(1);
  site(24 * 40);
  assert.equal((await etat("controle_site")).etat, "orange");
  assert.equal((await etat("controle_google")).etat, "orange");
  site(24);
});
await test("I148 : un controle rouge ancien reste rouge", async () => {
  fuite(60);
  db.tables.controles_fuite.find((l) => l.controle === "cles_publiques")!.etat = "rouge";
  assert.equal((await etat("cles_code")).etat, "rouge");
  fuite(1);
});
await test("I190 : la depense de l'IA est comptee au-dela de 1 000 lignes", async () => {
  db.tables.claude_usage = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1, created_at: ilYA(0.5), cost_usd: 0.01 }));
  const cout = await etat("cout");
  assert.equal(cout.valeurs.jour, 25);
  assert.equal((await etat("appels")).valeurs.appels, 2500);
  db.tables.claude_usage = [];
});

const sante = async () => {
  const { GET } = await import("../app/api/health/route");
  const r = await GET();
  return { status: r.status, corps: (await r.json()) as Record<string, unknown> };
};
await test("I8, F19 : le controle de sante ne dit plus que le stockage va bien sans l'avoir regarde", async () => {
  as("anonymous");
  const r = await sante();
  assert.equal(r.status, 200);
  assert.ok(!("supabase_storage" in r.corps));
  panne.tables.add("properties");
  const p = await sante();
  assert.deepEqual([p.status, p.corps.status, p.corps.db], [503, "error", false]);
});
await test("D17 : la version du code n'est donnee qu'a l'admin connecte", async () => {
  process.env.VERCEL_GIT_COMMIT_SHA = "abcdef0123456789";
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    assert.ok(!("version" in (await sante()).corps), qui);
  }
  as("admin");
  assert.equal((await sante()).corps.version, "abcdef0");
  delete process.env.VERCEL_GIT_COMMIT_SHA;
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
