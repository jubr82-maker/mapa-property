// Etape 1B, phase 6 : le test d'attaque lui-meme, contre une fausse base en
// memoire (aucun reseau, jamais la vraie base).
// Lancement : node --import tsx scripts/test-etape1b-attaque.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Cell = { status: string; text: string };
type Result = { name: string; absent?: boolean; cells: Record<string, Cell> };
type Outcome = { results: Result[]; leftovers: { table: string; column: string }[]; announced: boolean };
type Args = Record<string, unknown>;
const file = "./securite/test-attaque-exterieure.mjs";
const s = (await import(file)) as {
  MARK: string;
  attack: (a: Args) => Promise<Outcome>;
  report: (o: Outcome) => string;
  statusOf: (r: Result) => string;
  codeDeSortie: (o: Outcome) => number;
  publicSettings: (t: string) => { url: string; key: string };
  inventoryFromSql: (t: string[]) => { tables: Map<string, string[]>; functions: Map<string, [string, string][]> };
  projectInventory: (root: string) => { tables: Map<string, string[]>; functions: Map<string, [string, string][]> };
  PUBLIC_READ: Record<string, string>;
};

let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

type Rule = { rows?: Record<string, unknown>[]; insert?: "open" | "missing_field"; update?: boolean; removeGranted?: boolean; remove?: boolean; columns: string[] };
/** Faux Supabase : chaque table a ses regles ; note tout ce qui est recu. */
function fake(tables: Record<string, Rule>, fns: Record<string, unknown> = {}, signup = false) {
  const seen: { method: string; path: string; body: unknown }[] = [];
  const reply = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
  const no = () => reply(401, { code: "42501" });
  const fetch = async (input: string, init: RequestInit) => {
    const u = new URL(input);
    const method = String(init.method);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    seen.push({ method, path: u.pathname + u.search, body });
    if (u.pathname === "/rest/v1/") return no();
    if (u.pathname === "/auth/v1/settings") return reply(200, { disable_signup: !signup, external: { anonymous_users: false } });
    if (u.pathname === "/auth/v1/signup") return signup ? reply(200, { id: "x" }) : reply(422, { error_code: "signup_disabled" });
    const name = u.pathname.split("/").pop()!;
    if (u.pathname.includes("/rpc/")) {
      const r = fns[name];
      return r === undefined ? reply(404, { code: "PGRST202" }) : r === "refused" ? no() : r === "writes" ? reply(405, { code: "25006" }) : reply(200, r);
    }
    const t = tables[name];
    if (!t) return reply(404, { code: "PGRST205" });
    if (method === "GET") return !t.rows ? no() : reply(200, /=is\.false|=is\.true|=in\./.test(u.search) ? t.rows.filter((r) => r.secret) : t.rows);
    if (method === "POST") {
      if (Object.keys(body).some((c) => !t.columns.includes(c))) return reply(400, { code: "PGRST204" });
      if (t.insert === "open") return (t.rows ??= []).push(body), reply(201);
      return t.insert === "missing_field" ? reply(400, { code: "23502" }) : no();
    }
    const hit = (t.rows ?? []).filter((r) => [...u.searchParams].filter(([k]) => k !== "select").every(([k, v]) => (v === "is.null" ? r[k] == null : String(r[k]) === v.replace("eq.", ""))));
    if (method === "PATCH") return t.update ? reply(200, hit) : no();
    if (!t.removeGranted && !t.remove) return no();
    if (t.remove) t.rows = (t.rows ?? []).filter((r) => !hit.includes(r));
    return reply(200, t.remove ? hit : []);
  };
  return { fetch, seen };
}
const run = async (tables: Record<string, Rule>, fns: Record<string, unknown> = {}, signup = false) => {
  const f = fake({ properties: { rows: [{ id: 1, title: "Bien" }], columns: ["title"] }, ...tables }, fns, signup);
  const o = await s.attack({ url: "https://faux.test", key: "sb_publishable_x", fetch: f.fetch, tables: new Map(Object.entries({ properties: {}, ...tables }).map(([k]) => [k, []])), functions: new Map(Object.keys(fns).map((k) => [k, []])) });
  const get = (n: string) => o.results.find((r) => r.name === n)!;
  return { ...f, o, get, text: s.report(o) };
};

await test("base bien fermee : tout est vert, inscription refusee", async () => {
  const r = await run({ leads: { columns: ["first_name", "last_name", "email", "message"] } }, { elena_purge_logs: "refused", is_mapa_admin: false });
  assert.deepEqual(r.o.results.map((x) => [x.name, s.statusOf(x)]), [["leads", "ok"], ["properties", "ok"], ["elena_purge_logs()", "ok"], ["is_mapa_admin()", "ok"], ["créer un compte", "ok"]]);
  assert.match(r.text, /AUCUNE PORTE OUVERTE À TORT/);
});
await test("lecture d'une table de clients acceptee : rouge, en haut", async () => {
  const r = await run({ leads: { rows: [{ id: 7, email: "exemple169@domaine-test.lu" }], columns: ["message", "email", "first_name"] } });
  assert.equal(r.get("leads").cells.read.status, "bad");
  assert.ok(r.text.indexOf("ROUGE :") > 0 && r.text.indexOf("ROUGE :") < r.text.indexOf("VERT :"));
  assert.ok(!r.text.includes("exemple169@domaine-test.lu"), "aucune donnee lue n'est affichee");
});
await test("ajout accepte : ligne visiblement fausse, et comment la retirer", async () => {
  const r = await run({ nda_requests: { insert: "open", columns: ["full_name", "email"] } });
  assert.equal(r.get("nda_requests").cells.add.status, "bad");
  assert.match(r.text, /DELETE FROM public\.nda_requests WHERE full_name = 'TEST-ATTAQUE-MAPA';/);
  for (const p of r.seen.filter((x) => x.method === "POST" && x.path.startsWith("/rest/"))) assert.ok(JSON.stringify(p.body).includes(s.MARK));
});
await test("ajout et suppression acceptes : la fausse ligne est retiree par le script", async () => {
  const r = await run({ x: { insert: "open", remove: true, update: true, columns: ["note"] } });
  assert.deepEqual(["add", "update", "remove"].map((c) => r.get("x").cells[c].status), ["bad", "bad", "bad"]);
  assert.deepEqual(r.o.leftovers, []);
});
await test("regle d'ajout ouverte mais champ manquant : rouge aussi", async () => {
  assert.equal((await run({ x: { insert: "missing_field", columns: ["title"] } })).get("x").cells.add.status, "bad");
});
await test("donnees publiques : modification avec la meme valeur, suppression sans ligne possible", async () => {
  const r = await run({ reviews: { rows: [{ id: 3, author: "A" }], update: true, removeGranted: true, columns: ["author"] } });
  assert.equal(r.get("reviews").cells.update.status, "bad");
  assert.equal(r.get("reviews").cells.remove.status, "check");
  for (const p of r.seen.filter((x) => x.method === "PATCH")) assert.ok(Object.values(p.body as object).every((v) => v === 3 || v === 1 || v === s.MARK), JSON.stringify(p));
  for (const p of r.seen.filter((x) => x.method === "DELETE")) assert.ok(p.path.includes("=is.null") || p.path.includes(s.MARK), p.path);
});
await test("lignes non publiees visibles dans une table publique : rouge", async () => {
  assert.equal((await run({ blog_posts: { rows: [{ id: 1, secret: true }], columns: ["title"] } })).get("blog_posts").cells.read.status, "bad");
});
await test("fonctions : lecture seule, rouge si ouverte, vert si prevue", async () => {
  const r = await run({}, { purge: "writes", libre: 3, email_preferences_set: "writes", email_preferences_get: [], absente: undefined, is_mapa_admin: true });
  const st = (n: string) => s.statusOf(r.get(`${n}()`));
  assert.deepEqual(["purge", "libre", "email_preferences_set", "email_preferences_get", "absente", "is_mapa_admin"].map(st), ["bad", "bad", "ok", "ok", "ok", "bad"]);
  assert.ok(r.seen.filter((x) => x.path.includes("/rpc/")).every((x) => x.method === "GET"));
});
await test("inscription encore ouverte : rouge, compte a retirer", async () => {
  const r = await run({}, {}, true);
  assert.equal(s.statusOf(r.get("créer un compte")), "bad");
  assert.match(r.text, /FAUX COMPTE À RETIRER/);
});
await test("cle refusee : le test s'arrete au lieu de tout declarer vert", async () => {
  await assert.rejects(s.attack({ url: "https://faux.test", key: "x", fetch: async () => new Response(JSON.stringify({ message: "Invalid API key" }), { status: 401 }), tables: new Map(), functions: new Map() }), /TEST NON VALABLE/);
});
await test(".env.local : seules les deux valeurs publiques, jamais une cle de service", () => {
  const jwt = (role: string) => `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.x`;
  const env = (k: string) => `AUTRE=1\nNEXT_PUBLIC_SUPABASE_URL="https://faux.test"\nNEXT_PUBLIC_SUPABASE_ANON_KEY=${k}\n`;
  assert.deepEqual(s.publicSettings(env(jwt("anon"))), { url: "https://faux.test", key: jwt("anon") });
  for (const k of [jwt("service_role"), "sb_secret_abc"]) assert.throws(() => s.publicSettings(env(k)), /pas la clé publique/);
});
await test("inventaire : toutes les tables et fonctions des fichiers SQL du projet", () => {
  const inv = s.projectInventory(join(import.meta.dirname, ".."));
  for (const t of ["leads", "mandats", "admin_connections", "security_journal", "mapa_historical_sales", "controle_results", "email_log", "property_search_private", "properties_offmarket", "properties_offmarket_public", "reviews", "agency_admins", "arcova_requests", "chatbot_logs_sauvegarde_20261005"]) assert.ok(inv.tables.has(t), t);
  for (const f of ["elena_purge_logs", "security_journal_add", "mapa_backup_catalog", "email_preferences_set"]) assert.ok(inv.functions.has(f), f);
  assert.deepEqual(inv.functions.get("rate_limit_hit"), [["p_key", "TEXT"], ["p_max", "INTEGER"], ["p_window_seconds", "INTEGER"]]);
  for (const t of ["leads", "mandats", "properties_offmarket", "mapa_historical_sales", "documents", "estimation_requests"]) assert.ok(!(t in s.PUBLIC_READ), t);
});

/** Table a droits par colonne : seul un retour limite a "id" est accepte. */
const byColumn = (open: boolean, rows: unknown[], fail = 0) => async (input: string, init: RequestInit) => {
  const u = new URL(input);
  const out = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  if (u.pathname === "/rest/v1/properties" && init.method === "GET") return out(200, []);
  if (u.pathname === "/rest/v1/" ) return out(200, { paths: { "/rpc/annoncee": {} } });
  if (u.pathname !== "/rest/v1/property_searches") return out(404, { code: u.pathname.includes("/rpc/") ? "PGRST202" : "PGRST205" });
  if (init.method === "POST") return fail ? new Response(null, { status: 201 }) : out(401, { code: "42501" });
  if (fail && init.method !== "GET") return out(fail, {});
  if (u.searchParams.get("select") !== "id") return out(401, { code: "42501" });
  if (init.method === "GET") return out(200, u.search.includes("=in.") ? [] : rows);
  return open ? out(200, init.method === "PATCH" && !u.search.includes("is.null") ? rows : []) : out(401, { code: "42501" });
};
const column = async (open: boolean, rows: unknown[], fail = 0) => {
  const o = await s.attack({ url: "https://faux.test", key: "sb_publishable_x", fetch: byColumn(open, rows, fail), tables: new Map([["property_searches", []]]), functions: new Map() });
  return { o, c: o.results.find((r) => r.name === "property_searches")!.cells };
};
await test("droits par colonne : une modification ouverte n'est pas cachee par le refus de lecture", async () => {
  const open = (await column(true, [{ id: 4 }])).c;
  assert.deepEqual([open.read.status, open.update.status, open.remove.status], ["ok", "bad", "check"]);
  const empty = (await column(true, [])).c;
  assert.deepEqual([empty.update.status, empty.remove.status], ["check", "check"], "table vide : droit signale");
  const closed = (await column(false, [{ id: 4 }])).c;
  assert.deepEqual([closed.update.status, closed.remove.status], ["ok", "ok"]);
});
await test("panne pendant l'essai, ou fonction annoncee sans ses parametres : a verifier, jamais vert", async () => {
  const { o, c } = await column(false, [{ id: 4 }], 500);
  assert.deepEqual([c.add.status, c.update.status, c.remove.status], ["bad", "check", "check"]);
  assert.equal(o.leftovers.length, 1);
  assert.equal(s.statusOf(o.results.find((r) => r.name === "annoncee()")!), "check");
});

await test("« à vérifier » n'est jamais une réussite : code 3 et titre « NON CONCLU » ; 1 si une porte est ouverte, 0 seulement si tout est fermé", async () => {
  const ferme = await run({ leads: { columns: ["message"] } });
  assert.equal(s.codeDeSortie(ferme.o), 0);
  const doute = await run({ leads: { rows: [], removeGranted: true, columns: ["message"] }, reviews: { rows: [{ id: 3 }], removeGranted: true, columns: ["author"] } });
  assert.equal(s.statusOf(doute.get("reviews")), "check");
  assert.ok(!doute.o.results.some((r) => s.statusOf(r) === "bad"));
  assert.equal(s.codeDeSortie(doute.o), 3);
  assert.match(doute.text, /NON CONCLU : 1 point\(s\) à vérifier/);
  assert.doesNotMatch(doute.text, /AUCUNE PORTE OUVERTE À TORT/);
  assert.equal(s.codeDeSortie((await run({ nda_requests: { insert: "open", columns: ["full_name"] }, reviews: { rows: [{ id: 3 }], removeGranted: true, columns: ["author"] } })).o), 1);
  assert.equal(s.codeDeSortie({ results: [], leftovers: [], announced: true }), 3, "rien d'essayé n'est pas une réussite");
  // Le lancement réel sort avec ce code.
  const source = readFileSync(join(import.meta.dirname, "securite/test-attaque-exterieure.mjs"), "utf8").split("async function main() {")[1];
  assert.match(source, /\n {2}process\.exitCode = codeDeSortie\(result\);\n\}/);
});

await test("jamais lance par la serie de tests automatiques", async () => {
  const root = join(import.meta.dirname, "..");
  // Vrai choix de test-tout : le script est trouve, mais saute, jamais lance (meme demande par son nom).
  const tout = (await import("./test-tout.mjs")) as unknown as { trouverTests: () => string[]; choisir: (t: string[], mot?: string) => { lances: string[]; sautes: { fichier: string }[] } };
  const moi = "scripts/securite/test-attaque-exterieure.mjs";
  const tests = tout.trouverTests();
  assert.ok(tests.includes(moi) && tests.length > 150);
  for (const mot of ["", "attaque-exterieure"]) {
    const c = tout.choisir(tests, mot);
    assert.ok(!c.lances.includes(moi) && c.sautes.some((x) => x.fichier === moi), mot);
  }
  const main = readFileSync(join(root, "scripts/securite/test-attaque-exterieure.mjs"), "utf8").split("async function main() {")[1];
  assert.ok(main.indexOf("TESTS_SANS_RESEAU") < main.indexOf("readFileSync"), "refus avant toute lecture");
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
