// Audit du 28 dec. 2026, lot 8, dossier lib/pilotage : I114 (plan du site en
// panne jamais signale), I140, I141, G19 (echecs avales), I142 (rafale de
// connexions sautee), I143, I190 (lectures coupees a 1 000 lignes), I147, A39,
// G28 (resume de la semaine), A27, D11, D33 (messages bruts), A28, A29, F30.
// Fausse base coupee a 1 000 lignes comme la vraie, faux SMTP, personnes
// inventees, aucun reseau. Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-pilotage.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

const vrai = { log: console.log, warn: console.warn, error: console.error, info: console.info };
let traces: string[] = [];
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  traces = [];
  const garder = (...a: unknown[]) => void traces.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  Object.assign(console, { log: garder, warn: garder, error: garder, info: garder });
  try {
    await fn();
    ok++;
    vrai.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    vrai.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif", EMAIL_RATE_LIMIT_PER_HOUR: "100000" });
delete process.env.PAGESPEED_API_KEY;
const db = installFakeSupabase({});
db.unique.admin_alerts = "key";
const journal: Record<string, unknown>[] = [];
db.rpc.security_journal_add = (a) => {
  journal.push(a);
  return null;
};
db.rpc.controle_try_lock = () => true;
db.rpc.controle_release_lock = () => null;
const panne = installerPanneLecture();
/** Comme la vraie base : jamais plus de 1 000 lignes par lecture. Refus d'ecriture par table. */
const refus = new Set<string>();
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  const methode = (init?.method ?? "GET").toUpperCase();
  if (url.origin === FAKE_SUPABASE_URL && url.pathname.startsWith("/rest/v1/")) {
    const table = url.pathname.replace("/rest/v1/", "");
    if (methode !== "GET" && methode !== "HEAD" && refus.has(table)) return new Response(JSON.stringify({ code: "57014", message: "panne" }), { status: 500, headers: { "content-type": "application/json" } });
    if (methode === "GET" && !table.startsWith("rpc/")) {
      const n = Number(url.searchParams.get("limit") ?? 1000);
      url.searchParams.set("limit", String(Math.min(n, 1000)));
      return suite(url, init);
    }
  }
  return suite(input, init);
}) as typeof fetch;

type Envoi = { subject?: string; text?: string };
const envois: Envoi[] = [];
let smtpEnPanne = false;
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({
  sendMail: async (m: Envoi) => {
    if (smtpEnPanne) throw Object.assign(new Error("connexion refusee"), { code: "ECONNREFUSED" });
    envois.push(m);
    return {};
  },
});

const FE = await import("../lib/pilotage/form-events");
const H = await import("../lib/pilotage/health");
const A = await import("../lib/pilotage/alerts");
const Store = await import("../lib/pilotage/controle-store");
const Run = await import("../lib/pilotage/controle-run");
const Site = await import("../lib/pilotage/controle-site");
const Google = await import("../lib/pilotage/controle-google");
const { loadLeadsControl } = await import("../lib/pilotage/leads-control");
const { buildWeeklySummary } = await import("../lib/pilotage/weekly-summary");
const { loadEstimationDemand, recordEstimationRefusal } = await import("../lib/pilotage/estimation-demand");
const { loadSeoHistory, loadDailyPositions } = await import("../lib/pilotage/seo");
const { loadIndexRequests } = await import("../lib/pilotage/index-requests-store");
const { logAdminAction } = await import("../lib/pilotage/audit");
const { supabaseService } = await import("../lib/supabase-service");

const vider = () => {
  panne.tables.clear();
  refus.clear();
  db.missing.clear();
  smtpEnPanne = false;
  envois.length = 0;
  journal.length = 0;
  for (const k of Object.keys(db.tables)) delete db.tables[k];
};
const ilYA = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const B = "https://mapaproperty.lu";

// ------------------------------------------------------------------- I114
const siteFaux = (plan: () => Response) =>
  (async (u: string | URL | Request) => {
    const p = new URL(String(u)).pathname;
    if (p === "/robots.txt") return new Response(`Sitemap: ${B}/sitemap.xml\n`, { status: 200 });
    if (p === "/sitemap.xml") return plan();
    return new Response("<html><head><title>x</title></head><body><h1>x</h1></body></html>", { status: 200, headers: { "content-type": "text/html" } });
  }) as typeof fetch;
const PLANS: [string, () => Response][] = [
  ["reponse 500", () => new Response("", { status: 500 })],
  ["page HTML a la place du plan", () => new Response("<html></html>", { status: 200 })],
  ["coupure", () => { throw new TypeError("fetch failed"); }],
];
for (const [nom, plan] of PLANS) {
  await test(`I114 : plan du site illisible (${nom}) : constat « a corriger »`, async () => {
    vider();
    const vus: { url: string; key: string }[] = [];
    await Site.stepSite(Site.newSiteCursor(B), Date.now() - 1, async (f) => void vus.push(...f), siteFaux(plan));
    const c = vus.find((f) => f.key === "sitemap_unreachable");
    assert.equal(c?.url, `${B}/sitemap.xml`);
  });
}
await test("I114 : plan lisible : aucun constat de panne", async () => {
  vider();
  const vus: string[] = [];
  await Site.stepSite(Site.newSiteCursor(B), Date.now() - 1, async (f) => void vus.push(...f.map((x) => x.key)), siteFaux(() => new Response(`<urlset><url><loc>${B}/fr</loc></url></urlset>`, { status: 200 })));
  assert.ok(!vus.includes("sitemap_unreachable"));
});
await test("I114 : controle Google de zero page : jamais « termine »", async () => {
  vider();
  await assert.rejects(
    Google.stepGoogle(Google.newGoogleCursor(), Date.now() + 5000, async () => undefined, { takeQuota: async (n) => n, previousKeys: async () => new Map(), inspect: async () => ({}), fetcher: siteFaux(PLANS[0][1]) }),
    /sitemap_unreachable/,
  );
});

// ------------------------------------------------------------- I140, I141
await test("I140 : resultats lus en partie : une erreur, jamais une liste courte", async () => {
  vider();
  db.tables.controle_results = Array.from({ length: 1200 }, (_, i) => ({ id: i, run_id: 1, url: `u${i}`, check_key: "page_ok", category: "normal" }));
  assert.equal((await Store.loadResults(1)).length, 1200);
  panne.tables.add("controle_results");
  await assert.rejects(Store.loadResults(1));
});
await test("I140 : passage en cours illisible : aucun second passage ouvert", async () => {
  vider();
  db.tables.controle_runs = [];
  panne.tables.add("controle_runs");
  await assert.rejects(Store.openRun("site", "test", false));
  assert.equal(db.tables.controle_runs.length, 0);
});
await test("I140 : passage non enregistre : l'echec est dit", async () => {
  vider();
  refus.add("controle_runs");
  await assert.rejects(Store.saveRun(1, { state: "done" }));
});
await test("I141 : journal des taches refuse par la base : trace dans la console", async () => {
  vider();
  refus.add("cron_runs");
  await H.recordCronRun("essai", true, "ok");
  assert.ok(traces.some((t) => t.includes("cron-runs")), traces.join("|"));
});

// -------------------------------------------------------------------- G19
await test("G19 : alerte de securite non partie : le resultat est rendu", async () => {
  vider();
  assert.equal(await A.sendAdminAlert("property_deleted", {}), true);
  smtpEnPanne = true;
  assert.equal(await A.sendAdminAlert("property_deleted", {}), false);
  assert.ok(traces.some((t) => t.includes("admin-alert")));
});
await test("G19 : e-mail du controle non parti : note au journal des taches", async () => {
  vider();
  db.tables.controle_runs = [{ id: 7, kind: "site", state: "done", started_at: ilYA(1) }];
  db.tables.controle_results = [{ id: 1, run_id: 7, url: `${B}/fr`, check_key: "http_error", category: "a_corriger", explanation: "x" }];
  smtpEnPanne = true;
  assert.deepEqual(await Run.notifyIfNeeded("site", 7), { sent: false });
  assert.deepEqual((db.tables.cron_runs ?? []).map((r) => [r.task, r.ok]), [["controle_alerte", false]]);
});

// ------------------------------------------------------------------- I142
const echecs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i, event: "login", success: false, created_at: ilYA(0.01) }));
await test("I142 : rafale : alerte meme si le compte saute de 4 a 6, une seule fois", async () => {
  vider();
  db.tables.admin_auth_log = echecs(4);
  await A.maybeAlertLoginBurst();
  assert.equal(envois.length, 0);
  db.tables.admin_auth_log = echecs(6);
  await A.maybeAlertLoginBurst();
  assert.equal(envois.length, 1);
  db.tables.admin_auth_log = echecs(9);
  await A.maybeAlertLoginBurst();
  assert.equal(envois.length, 1);
});
await test("I142 : e-mail non parti : l'echec suivant reessaie", async () => {
  vider();
  db.tables.admin_auth_log = echecs(5);
  smtpEnPanne = true;
  await A.maybeAlertLoginBurst();
  smtpEnPanne = false;
  db.tables.admin_auth_log = echecs(6);
  await A.maybeAlertLoginBurst();
  assert.equal(envois.length, 1);
});

// ------------------------------------------------------------- I143, I190
await test("I143, I190 : au-dela de 1 000 lignes, chaque lecture est complete", async () => {
  vider();
  const l = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
  db.tables.form_events = l(1500, (i) => ({ id: i, created_at: ilYA(0.001), form: "contact", outcome: "ok" }));
  db.tables.estimation_requests = l(1500, (i) => ({ id: `e${i}`, created_at: ilYA(1), status: "new", contact_email: null, inputs: { commune: "Steinfort" } }));
  db.tables.estimation_refusals = l(1500, (i) => ({ id: i, created_at: ilYA(1), reason: "country", place: "Lieu", country: null }));
  db.tables.leads = l(1500, (i) => ({ id: `l${i}`, created_at: ilYA(1), type: "contact", source: "contact", workflow_history: [] }));
  const jour = new Date(Date.now() - 4 * 86_400_000).toISOString().slice(0, 10);
  db.tables.seo_positions = l(1500, (i) => ({ id: i, week_start: i < 1100 ? "2026-12-14" : "2026-12-07", query: `q${i}`, clicks: 0, impressions: 1, position: 1 }));
  db.tables.seo_positions_daily = l(1500, (i) => ({ id: i, day: jour, query: "q", clicks: 0, impressions: 1, position: 1 }));
  db.tables.index_requests = l(1500, (i) => ({ url: `${B}/${i}`, requested_on: "2026-12-01" }));
  assert.equal((await H.loadFormHealth(14)).rows.reduce((a, r) => a + r.ok, 0), 1500, "formulaires");
  const d = await loadEstimationDemand(30);
  assert.deepEqual([d.total, d.refusalsTotal], [1500, 1500], "estimations");
  assert.equal((await loadLeadsControl(30)).requests.length, 1500, "demandes");
  assert.deepEqual((await loadSeoHistory()).weeks, ["2026-12-14", "2026-12-07"], "positions");
  assert.equal((await loadDailyPositions(30)).queries[0].impressions, 1500, "positions du jour");
  assert.equal((await loadIndexRequests(supabaseService())).requests.length, 1500, "indexation");
});

// -------------------------------------------------------- I147, A39, G28
const demandes = () => {
  db.tables.leads = [{ id: "l1", created_at: ilYA(60), type: "contact", source: "contact", first_name: "Personne", last_name: "Inventee", email: "exemple820@domaine-test.lu", workflow_history: [] }];
  db.tables.estimation_requests = [];
};
await test("A39, G28 : resume de la semaine : des nombres et un lien, jamais un nom", async () => {
  vider();
  demandes();
  const { text } = await buildWeeklySummary();
  assert.ok(!/Inventee|exemple820/.test(text), text.slice(0, 400));
  assert.ok(text.includes("/admin/activite"), "lien vers le suivi");
});
for (const table of ["leads", "estimation_requests"]) {
  await test(`I147 : ${table} illisible : le resume dit « non mesure », jamais « 0 demande »`, async () => {
    vider();
    demandes();
    panne.tables.add(table);
    assert.equal((await loadLeadsControl(30)).available, false);
    const { text } = await buildWeeklySummary();
    assert.match(text, /demandes[^\n]*non mesuré/i);
  });
}
await test("I147 : formulaires, e-mails ou connexions illisibles : « non mesure »", async () => {
  vider();
  demandes();
  for (const t of ["form_events", "email_log", "admin_auth_log"]) panne.tables.add(t);
  const { text } = await buildWeeklySummary();
  assert.equal((text.match(/non mesuré/gi) ?? []).length, 3, text);
});

// ------------------------------------------------ A27, D11, A28, A29, F30
await test("D11, A27 : aucune cause brute gardee ni affichee", async () => {
  vider();
  const secret = "invalid input syntax : Personne Inventee";
  const r = await Site.fetchFollow(`${B}/fr`, 1, (async () => { throw new Error(secret); }) as typeof fetch);
  assert.ok(!String(r.error).includes("Inventee"), r.error);
  const { runNightControls } = await import("../lib/pilotage/night-controls");
  const notes: string[] = [];
  await runNightControls(Date.now(), ["site"], { now: Date.now, run: async () => { throw new Error(secret); }, record: async (_t, _o, detail) => void notes.push(detail) });
  assert.ok(notes.length === 1 && !notes[0].includes("Inventee"), notes.join());
  const { readFileSync } = await import("node:fs");
  for (const f of ["daily-task", "controle-run", "controle-google", "controle-site", "psi", "night-controls"]) {
    assert.ok(!/\be\.message\b/.test(readFileSync(new URL(`../lib/pilotage/${f}.ts`, import.meta.url), "utf8")), f);
  }
});
await test("A28 : creer ou modifier une recherche laisse une ligne au journal de securite", async () => {
  vider();
  for (const action of ["property_search_created", "property_search_updated"] as const) await logAdminAction({ actorEmail: "a@domaine-test.lu", action, targetTable: "property_searches", targetId: "1" });
  assert.deepEqual(journal.map((j) => j.p_detail), ["property_search_created", "property_search_updated"]);
});
await test("A29 : lieu hors zone : un numero ou une adresse e-mail est masque", async () => {
  vider();
  await recordEstimationRefusal({ reason: "place_unknown", place: "Arlon exemple820@domaine-test.lu" });
  assert.equal(db.tables.estimation_refusals[0].place, "Arlon [email]");
});
await test("F30 : robot piege et adresse d'essai comptes a part, vraie demande « ok »", async () => {
  vider();
  const poster = (o?: "robot" | "essai") => FE.withFormEvents("contact_reveal", async () => (o ? FE.marquerReponse(Response.json({ ok: true }), o) : Response.json({ ok: true })))(new Request(`${B}/x`));
  await poster();
  await poster("robot");
  await poster("essai");
  assert.deepEqual(db.tables.form_events.map((r) => r.outcome), ["ok", "robot", "essai"]);
  const [ligne] = (await H.loadFormHealth(1)).rows;
  assert.deepEqual([ligne.ok, ligne.robot, ligne.essai], [1, 1, 1]);
});

vrai.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
