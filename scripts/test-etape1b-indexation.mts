// Etape 1B, phases 1 et 2 : demandes d'indexation suivies (tri, exclusions,
// retour apres 14 jours, compteur, blocage a 10) et listes filtrees classees
// « Normal, rien a faire ». Sans reseau : base simulee en memoire.
// Lancement : node --import tsx scripts/test-etape1b-indexation.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createTranslator } from "next-intl";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const ir = await import("../lib/pilotage/index-requests");
const store = await import("../lib/pilotage/index-requests-store");
const core = await import("../lib/pilotage/controle-core");
const { googleFactsOf } = await import("../lib/pilotage/google-facts");
type Key = import("../lib/pilotage/controle-core").CheckKey;
type Fact = import("../lib/pilotage/index-requests").GoogleFact;

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const B = "https://mapaproperty.lu";
const U = (p: string) => `${B}${p}`;
const pend = (...paths: string[]) => paths.map((p) => ({ url: U(p), key: "g_pending_discovered" as Key }));
const fact = (key: Key, lastCrawlAt: string | null = null, checkedOn = "2026-12-07"): Fact => ({ key, lastCrawlAt, checkedOn });

// Base simulee : une table, les operations dont le suivi se sert.
type Row = Record<string, unknown>;
function db(rows: Row[], mode: "full" | "sql43" | "absent" = "full") {
  const api = {
    rows,
    from: () => {
      let op = "select";
      let cols = "";
      let payload: Row = {};
      let url: unknown;
      const run = () => {
        if (mode === "absent") return { data: null, error: { code: "PGRST205" } };
        if (mode === "sql43" && (/request_count/.test(cols) || "request_count" in payload)) return { data: null, error: { code: op === "select" ? "42703" : "PGRST204" } };
        if (op === "select") return { data: api.rows.map((r) => ({ ...r })), error: null };
        if (op === "upsert") {
          const hit = api.rows.find((r) => r.url === payload.url);
          if (hit) Object.assign(hit, payload);
          else api.rows.push({ ...payload });
        }
        if (op === "update") for (const r of api.rows) if (r.url === url) Object.assign(r, payload);
        if (op === "delete") api.rows = api.rows.filter((r) => r.url !== url);
        return { data: null, error: null };
      };
      const q = {
        select: (c: string) => ((cols = c), q),
        limit: () => q,
        order: () => q,
        range: () => q,
        eq: (_k: string, v: unknown) => ((url = v), q),
        upsert: (p: Row) => ((op = "upsert"), (payload = p), q),
        update: (p: Row) => ((op = "update"), (payload = p), q),
        delete: () => ((op = "delete"), q),
        then: (res: (v: unknown) => unknown) => Promise.resolve(run()).then(res),
      };
      return q;
    },
  };
  return api as unknown as import("@supabase/supabase-js").SupabaseClient & { rows: Row[] };
}

await test("tri : accueil, services, agence, Luxembourg-Ville, qui sommes-nous, auteur, autres villes, biens, articles", () => {
  const expected = ["/fr", "/en", "/fr/services/vendre", "/fr/agence-immobiliere-luxembourg", "/fr/villes/luxembourg-ville", "/fr/qui-sommes-nous", "/fr/auteur/julien-brebion", "/fr/villes/mamer", "/fr/biens", "/fr/biens/maison-1"];
  const shuffled = [...expected].reverse().concat("/fr/blog/article-1", "/fr/contact");
  const plan = ir.planIndexRequests(pend(...shuffled), new Map(), [], "2026-12-07");
  assert.deepEqual(plan.toSubmit.map((x) => x.url), expected.map(U));
  assert.equal(plan.toSubmit.length, 10, "dix adresses au plus");
  assert.equal(plan.later, 2);
  assert.ok(core.importanceOf("/fr/blog/x") > core.importanceOf("/fr/biens/x") && core.importanceOf("/fr/contact") > core.importanceOf("/fr/blog/x"));
});

await test("la page Luxembourg-Ville citee dans le tri existe bien", async () => {
  const { cities } = await import("../lib/cities");
  assert.ok(cities.some((c) => c.slug === "luxembourg-ville"));
});

await test("exclusions : indexee, demandee depuis moins de 14 jours, visitee par Google apres la demande", () => {
  const pending = pend("/fr/a", "/fr/b", "/fr/c", "/fr/d", "/fr/e");
  const facts = new Map<string, Fact>([
    [U("/fr/a"), fact("g_indexed")],
    [U("/fr/c"), fact("g_pending_crawled", "2026-11-20T08:00:00Z")],
    [U("/fr/d"), fact("g_pending_crawled", "2026-10-30T08:00:00Z")],
  ]);
  const plan = ir.planIndexRequests(pending, facts, [
    { url: U("/fr/b"), requestedOn: "2026-11-24" },
    { url: U("/fr/c"), requestedOn: "2026-11-10" },
    { url: U("/fr/d"), requestedOn: "2026-11-10" },
  ], "2026-12-07");
  assert.deepEqual(plan.toSubmit.map((x) => [x.url, x.attempt]), [[U("/fr/d"), 2], [U("/fr/e"), 1]]);
});

await test("retour apres 14 jours seulement, avec la mention « 2e demande »", () => {
  const req = [{ url: U("/fr/a"), requestedOn: "2026-11-18", requestedAt: "2026-11-18T10:00:00Z", count: 1 }];
  const at = (today: string) => ir.planIndexRequests(pend("/fr/a"), new Map(), req, today);
  assert.equal(at("2026-12-01").toSubmit.length, 0, "13 jours");
  assert.equal(at("2026-12-01").tracked[0].step, "waiting");
  const back = at("2026-12-02");
  assert.deepEqual([back.toSubmit[0].attempt, back.toSubmit[0].requestedOn, back.tracked[0].step], [2, "2026-11-18", "again"]);
  const t = createTranslator({ locale: "fr", messages: { x: JSON.parse(read("messages/fr.json")).admin_controle } as never, namespace: "x" as never }) as unknown as (k: string, v?: Record<string, unknown>) => string;
  assert.equal(t("attempt_next", { n: back.toSubmit[0].attempt }), "2e demande");
});

await test("suivi : Demandee le, puis Google est repasse le, puis Indexee le", () => {
  const req = [{ url: U("/fr/a"), requestedOn: "2026-12-01", requestedAt: "2026-12-01T10:00:00Z", count: 1 }];
  const step = (f?: Fact, r = req) => ir.planIndexRequests([], new Map(f ? [[U("/fr/a"), f]] : []), r, "2026-12-07").tracked[0];
  assert.deepEqual([step().step, step().crawledOn], ["waiting", null]);
  assert.equal(step(fact("g_pending_crawled", "2026-12-01T09:00:00Z")).step, "waiting", "passage une heure AVANT la demande : ne compte pas");
  const seen = step(fact("g_pending_crawled", "2026-12-01T11:00:00Z"));
  assert.deepEqual([seen.step, seen.crawledOn], ["crawled", "2026-12-01"], "une heure apres, le meme jour");
  const indexed = step(fact("g_indexed", "2026-12-03T11:00:00Z", "2026-12-04"));
  assert.deepEqual([indexed.step, indexed.crawledOn, indexed.indexedOn], ["indexed", "2026-12-03", "2026-12-04"]);
  // La memoire garde les dates quand les resultats de la nuit sont purges.
  const kept = step(undefined, [{ ...req[0], lastCrawlAt: "2026-12-03T11:00:00Z", indexedOn: "2026-12-04" } as (typeof req)[0]]);
  assert.deepEqual([kept.step, kept.crawledOn, kept.indexedOn], ["indexed", "2026-12-03", "2026-12-04"]);
  const dropped = step(fact("g_pending_crawled", "2026-12-06T11:00:00Z"), [{ ...req[0], indexedOn: "2026-12-04" } as (typeof req)[0]]);
  assert.equal(dropped.step, "crawled", "sortie de l'index : de nouveau en cours");
});

await test("demande sans heure (avant le SQL 46) : comparaison au jour pres", () => {
  const r = { requestedOn: "2026-12-01" };
  assert.equal(ir.crawledAfter(r, "2026-12-01T20:00:00Z"), false);
  assert.equal(ir.crawledAfter(r, "2026-12-02T08:00:00Z"), true);
  assert.equal(ir.crawledAfter(r, null), false);
  assert.equal(ir.crawledAfter(r, "illisible"), false);
});

await test("un clic enregistre la demande avec sa date ; le deuxieme clic du jour ne compte pas double", async () => {
  const d = db([]);
  const now = new Date("2026-12-07T09:00:00Z");
  assert.equal(await store.setIndexRequest(d, U("/fr/a"), true, now), "ok");
  assert.equal(await store.setIndexRequest(d, U("/fr/a"), true, now), "ok");
  assert.equal(d.rows.length, 1);
  assert.deepEqual([d.rows[0].requested_on, d.rows[0].requested_at, d.rows[0].request_count], ["2026-12-07", now.toISOString(), 1]);
});

await test("compteur du jour et blocage a 10, meme si l'ecran est perime", async () => {
  const d = db([]);
  const now = new Date("2026-12-07T09:00:00Z");
  for (let i = 0; i < 7; i++) await store.setIndexRequest(d, U(`/fr/p${i}`), true, now);
  const plan = (today: string) => store.loadIndexRequests(d).then((m) => ir.planIndexRequests(pend("/fr/z"), new Map(), m.requests, today));
  const seven = await plan("2026-12-07");
  assert.deepEqual([seven.requestedLast24h, seven.remaining, seven.limitReached], [7, 3, false]);
  for (let i = 7; i < 10; i++) assert.equal(await store.setIndexRequest(d, U(`/fr/p${i}`), true, now), "ok");
  assert.equal(await store.setIndexRequest(d, U("/fr/z"), true, now), "limit");
  assert.equal(d.rows.length, 10, "rien d'ecrit au-dela de 10");
  const ten = await plan("2026-12-07");
  assert.deepEqual([ten.remaining, ten.limitReached, ten.toSubmit.length], [0, true, 1], "la liste reste visible, boutons grises");
  assert.equal((await plan("2026-12-08")).limitReached, false, "etape 1C : libre 24 heures apres les demandes (ici le lendemain a midi)");
  assert.equal(await store.setIndexRequest(d, U("/fr/p0"), false, now), "ok", "corriger une erreur reste possible");
  assert.equal((await plan("2026-12-07")).remaining, 1);
});

await test("compteur : jour de Luxembourg, pas celui du serveur", async () => {
  const d = db([]);
  await store.setIndexRequest(d, U("/fr/a"), true, new Date("2026-12-07T23:30:00Z"));
  assert.equal(d.rows[0].requested_on, "2026-12-08");
});

await test("textes du compteur (etape 1C : 24 heures glissantes) et message de limite", () => {
  const t0 = createTranslator({ locale: "fr", messages: { x: JSON.parse(read("messages/fr.json")).admin_controle } as never, namespace: "x" as never }) as unknown as (k: string, v?: Record<string, unknown>) => string;
  // Finitions (dec. 2026) : espaces insecables (U+00A0) dans les textes ; comparaison sur espaces normales.
  const t = (k: string, v?: Record<string, unknown>) => t0(k, v).replace(/\u00a0/g, " ");
  assert.equal(t("requested_24h", { count: 7, left: 3 }), "7 demandes faites ces dernières 24 heures, 3 restantes");
  assert.equal(t("requested_24h", { count: 1, left: 9 }), "1 demande faite ces dernières 24 heures, 9 restantes");
  assert.equal(t("requested_next_at", { when: "today", time: "14 h 05" }), "Prochaine demande possible vers 14 h 05");
  const keys = ["submit_button", "requested_24h", "requested_next_at", "requested_limit_rolling", "attempt_next", "track_requested", "track_crawled", "track_indexed", "track_again", "tracking_not_ready"];
  for (const l of ["fr", "en", "de"]) for (const k of keys) assert.ok(JSON.parse(read(`messages/${l}.json`)).admin_controle[k], `${l}.${k}`);
});

await test("2e demande faite par erreur puis decochee : la premiere demande revient", async () => {
  const d = db([{ url: U("/fr/a"), requested_on: "2026-11-18", requested_at: "2026-11-18T10:00:00Z", request_count: 1 }]);
  const now = new Date("2026-12-07T09:00:00Z");
  await store.setIndexRequest(d, U("/fr/a"), true, now);
  assert.equal(d.rows[0].request_count, 2);
  await store.setIndexRequest(d, U("/fr/a"), false, now);
  assert.deepEqual([d.rows[0].requested_on, d.rows[0].requested_at, d.rows[0].request_count], ["2026-11-18", "2026-11-18T10:00:00Z", 1]);
  await store.setIndexRequest(d, U("/fr/a"), false, now);
  assert.equal(d.rows.length, 0, "premiere demande decochee : retiree");
});

await test("controle de la nuit : passages et indexation ajoutes a la memoire, une seule fois", async () => {
  const d = db([
    { url: U("/fr/a"), requested_on: "2026-12-01", requested_at: "2026-12-01T10:00:00Z", request_count: 1 },
    { url: U("/fr/b"), requested_on: "2026-12-01", requested_at: "2026-12-01T10:00:00Z", request_count: 1 },
  ]);
  const row = (url: string, check_key: Key, lastCrawlTime?: string) => ({ run_id: 1, url, check_key, category: "normal", explanation: "", details: lastCrawlTime ? { lastCrawlTime } : {}, created_at: "2026-12-05T01:30:00Z" });
  const facts = googleFactsOf([row(U("/fr/a"), "g_indexed", "2026-12-04T10:00:00Z"), row(U("/fr/b"), "g_pending_crawled", "2026-11-04T10:00:00Z"), row(U("/fr/a"), "g_dropped"), row(U("/sitemap.xml"), "g_sitemap_ok"), row(U("/fr/b"), "g_inspect_failed")]);
  assert.deepEqual([...facts.keys()], [U("/fr/a"), U("/fr/b")]);
  assert.equal(facts.get(U("/fr/b"))?.key, "g_pending_crawled", "une inspection en echec n'efface pas l'etat connu");
  assert.equal(await store.syncIndexTracking(d, facts), 1);
  assert.deepEqual([d.rows[0].last_crawl_at, d.rows[0].indexed_on], ["2026-12-04T10:00:00Z", "2026-12-05"]);
  assert.equal(d.rows[1].last_crawl_at, undefined, "passage anterieur a la demande");
  assert.equal(await store.syncIndexTracking(d, facts), 0, "rien de nouveau");
});

await test("sans SQL 46 : la demande est quand meme enregistree ; sans SQL 43 : « pas prete »", async () => {
  const old = db([], "sql43");
  assert.equal(await store.setIndexRequest(old, U("/fr/a"), true, new Date("2026-12-07T09:00:00Z")), "ok");
  const m = await store.loadIndexRequests(old);
  assert.deepEqual([m.ready, m.tracking, m.requests[0].requestedOn], [true, false, "2026-12-07"]);
  const none = db([], "absent");
  assert.deepEqual(await store.loadIndexRequests(none), { ready: false, tracking: false, requests: [] });
  assert.equal(await store.setIndexRequest(none, U("/fr/a"), true), "not_ready");
});

await test("bouton : copie, nouvel onglet, enregistrement, gris a 10 ; adresses du site seulement", () => {
  const btn = read("components/admin/pilotage/RequestIndexButton.tsx");
  assert.match(btn, /copyText\(url/);
  assert.match(btn, /target="_blank"/);
  assert.match(btn, /markIndexRequested\(url, true, ok\)/);
  assert.match(btn, /limitReached \? \(\s*<button type="button" disabled/);
  const act = read("app/admin/controle-google/actions.ts");
  assert.ok(act.indexOf("requireAdmin()") < act.indexOf("setIndexRequest("));
  assert.match(act, /startsWith\(`\$\{CONTROLE_PUBLIC_ORIGIN\}\/`\)/);
  const run = read("lib/pilotage/controle-run.ts");
  assert.match(run, /if \(kind === "google"\) await syncIndexTracking\(/);
});

// ----------------------------------------------------------------- Phase 2
await test("liste filtree dont Google garde la liste principale : « Normal, rien a faire », avec l'explication", async () => {
  const s = { verdict: "NEUTRAL", coverageState: "Duplicate, Google chose different canonical than user", googleCanonical: U("/en/biens"), userCanonical: U("/en/biens?transaction=sale") };
  assert.equal(core.googleStatusKey(s, U("/en/biens?transaction=sale")), "g_filtered_list");
  assert.equal(core.googleStatusKey(s), "g_filtered_list");
  assert.equal(core.googleStatusKey({ ...s, verdict: "PASS" }, U("/en/biens?transaction=sale")), "g_filtered_list");
  assert.equal(core.categoryOf("g_filtered_list"), "normal");
  assert.equal(JSON.parse(read("messages/fr.json")).admin_controle.check_g_filtered_list, "Liste filtrée : Google garde la liste principale, comme prévu");
  // Passage complet simule : le constat enregistre est bien celui-la.
  const { stepGoogle, newGoogleCursor } = await import("../lib/pilotage/controle-google");
  const c = newGoogleCursor();
  c.phase = "inspect";
  c.urls = [U("/en/biens?transaction=sale")];
  const found: { key: string }[] = [];
  await stepGoogle(c, Date.now() + 60_000, async (f) => void found.push(...f), { takeQuota: async (n) => n, previousKeys: async () => new Map([[c.urls[0], "g_indexed" as Key]]), inspect: async () => ({ indexStatusResult: s }) });
  assert.deepEqual(found.map((f) => f.key), ["g_filtered_list"], "ni « a corriger », ni « sortie de l'index »");
});

await test("les vrais ecarts restent « A corriger »", () => {
  const dup = (url: string, google: string) => core.googleStatusKey({ verdict: "NEUTRAL", coverageState: "Duplicate, Google chose different canonical than user", googleCanonical: U(google), userCanonical: U(url) }, U(url));
  assert.equal(dup("/en/biens?transaction=sale", "/fr/biens"), "g_canonical_other", "autre langue");
  assert.equal(dup("/en/biens?transaction=sale", "/en/biens?transaction=rent"), "g_canonical_other", "autre filtre");
  assert.equal(dup("/fr/villes/mamer", "/fr/villes/strassen"), "g_canonical_other");
  assert.equal(dup("/en/biens", "/fr/biens"), "g_canonical_other");
  assert.equal(core.googleStatusKey({ verdict: "PASS", googleCanonical: U("/en/biens?transaction=sale"), userCanonical: U("/en/biens?transaction=sale") }, U("/en/biens?transaction=sale")), "g_indexed");
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
