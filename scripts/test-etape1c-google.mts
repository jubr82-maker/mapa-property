// Etape 1C (dec. 2026) : corrections du Controle Google. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1c-google.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createTranslator } from "next-intl";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const ir = await import("../lib/pilotage/index-requests");
const store = await import("../lib/pilotage/index-requests-store");
const view = await import("../lib/pilotage/controle-view");
type Key = import("../lib/pilotage/controle-core").CheckKey;
type ResultRow = import("../lib/pilotage/controle-store").ResultRow;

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

// Base simulee : index_requests et admin_alerts.
type Row = Record<string, unknown>;
function db(init: Row[] = []) {
  const tables: Record<string, Row[]> = { index_requests: [...init], admin_alerts: [] };
  const api = {
    tables,
    from: (table: string) => {
      let op = "select";
      let payload: Row = {};
      const eqs: [string, unknown][] = [];
      const keyOf = table === "admin_alerts" ? "key" : "url";
      const rows = () => tables[table].filter((r) => eqs.every(([k, v]) => r[k] === v));
      const run = (single = false) => {
        if (op === "select") {
          const data = rows().map((r) => ({ ...r }));
          return { data: single ? (data[0] ?? null) : data, error: null };
        }
        if (op === "upsert") {
          const hit = tables[table].find((r) => r[keyOf] === payload[keyOf]);
          if (hit) Object.assign(hit, payload);
          else tables[table].push({ ...payload });
        }
        if (op === "update") for (const r of rows()) Object.assign(r, payload);
        if (op === "delete") tables[table] = tables[table].filter((r) => !rows().includes(r));
        return { data: null, error: null };
      };
      const q = {
        select: () => q,
        limit: () => q,
        order: () => q,
        range: () => q,
        eq: (k: string, v: unknown) => (eqs.push([k, v]), q),
        upsert: (p: Row) => ((op = "upsert"), (payload = p), q),
        update: (p: Row) => ((op = "update"), (payload = p), q),
        delete: () => ((op = "delete"), q),
        maybeSingle: () => Promise.resolve(run(true)),
        then: (res: (v: unknown) => unknown) => Promise.resolve(run()).then(res),
      };
      return q;
    },
  };
  return api as unknown as import("@supabase/supabase-js").SupabaseClient & { tables: Record<string, Row[]> };
}

const req = (path: string, at: string) => ({ url: U(path), requested_on: ir.dayOf(at), requested_at: at, request_count: 1 });

await test("limite sur 24 heures glissantes (et non par jour du calendrier), constante 10", async () => {
  assert.equal(ir.DAILY_REQUEST_LIMIT, 10);
  // 10 demandes hier soir entre 22 h 00 et 22 h 45 (Luxembourg = UTC+1 en decembre).
  const rows = Array.from({ length: 10 }, (_, i) => req(`/fr/p${i}`, new Date(Date.parse("2026-12-08T21:00:00Z") + i * 5 * 60_000).toISOString()));
  const d = db(rows);
  // Ce matin a 9 h : nouveau jour du calendrier, mais 10 demandes dans les 24 h.
  const morning = new Date("2026-12-09T08:00:00Z");
  assert.equal(await store.setIndexRequest(d, U("/fr/z"), true, morning), "limit");
  const m = await store.loadIndexRequests(d);
  const plan = ir.planIndexRequests([{ url: U("/fr/z"), key: "g_pending_discovered" as Key }], new Map(), m.requests, "2026-12-09", morning);
  assert.deepEqual([plan.requestedLast24h, plan.remaining, plan.limitReached], [10, 0, true]);
  // La plus ancienne (21:00Z) sort de la fenetre a 21:00Z le lendemain = 22 h 00 a Luxembourg.
  assert.equal(plan.nextAllowedAt, "2026-12-09T21:00:00.000Z");
  assert.equal(ir.luxHourMinute(plan.nextAllowedAt!), "22 h 00");
  // A 22 h 01 (Luxembourg) une demande redevient possible.
  assert.equal(await store.setIndexRequest(d, U("/fr/z"), true, new Date("2026-12-09T21:01:00Z")), "ok");
});
await test("sans heure exacte (avant SQL 46) : la demande compte des minuit de son jour", () => {
  const start = ir.luxDayStart("2026-12-09");
  assert.equal(new Date(start).toISOString(), "2026-12-08T23:00:00.000Z", "hiver : UTC+1");
  assert.equal(new Date(ir.luxDayStart("2026-07-01")).toISOString(), "2026-06-30T22:00:00.000Z", "ete : UTC+2");
  const w = ir.requestWindow(Array.from({ length: 10 }, () => ({ requestedOn: "2026-12-09", requestedAt: null })), new Date("2026-12-09T15:00:00Z"));
  assert.deepEqual(w, { count: 10, nextAllowedAt: "2026-12-09T23:00:00.000Z" });
});
await test("« Google a refuse » : marque retiree et pause de 24 heures enregistree, demandes refusees pendant la pause", async () => {
  const now = new Date("2026-12-09T10:00:00Z");
  const d = db([]);
  assert.equal(await store.setIndexRequest(d, U("/fr/a"), true, now), "ok");
  // Ce que fait l'action markGoogleRefused : retrait puis pause.
  assert.equal(await store.setIndexRequest(d, U("/fr/a"), false, now), "ok");
  assert.equal(d.tables.index_requests.length, 0, "marque « indexation demandee » retiree");
  const until = await store.setIndexPause(d, U("/fr/a"), now);
  assert.equal(until, "2026-12-10T10:00:00.000Z");
  assert.equal(d.tables.admin_alerts[0].key, store.INDEX_PAUSE_KEY);
  assert.equal(await store.loadIndexPause(d, new Date("2026-12-09T20:00:00Z")), until);
  assert.equal(await store.setIndexRequest(d, U("/fr/b"), true, new Date("2026-12-09T20:00:00Z")), "paused");
  assert.equal(await store.loadIndexPause(d, new Date("2026-12-10T10:00:01Z")), null, "reprise apres 24 heures");
  assert.equal(await store.setIndexRequest(d, U("/fr/b"), true, new Date("2026-12-10T10:00:01Z")), "ok");
  const act = read("app/admin/controle-google/actions.ts");
  const fn = act.slice(act.indexOf("export async function markGoogleRefused"));
  assert.ok(fn.indexOf("requireAdmin()") < fn.indexOf("setIndexRequest(") && fn.indexOf("setIndexRequest(") < fn.indexOf("setIndexPause("));
});
await test("liste du jour : bouton « Google a refuse » sur chaque page, heure de reprise et prochaine demande affichees", () => {
  const page = read("app/admin/controle-google/page.tsx");
  const toSubmit = page.slice(page.indexOf("plan.toSubmit.map"), page.indexOf("plan.later > 0"));
  assert.ok(toSubmit.includes("<GoogleRefusedButton url={s.url}"));
  const recent = page.slice(page.indexOf("plan.recent.map"));
  assert.ok(recent.includes("<GoogleRefusedButton url={r.url}"));
  assert.ok(/t\("refused_paused", when\(paused\)\)/.test(page) && /t\("requested_next_at", when\(plan\.nextAllowedAt\)\)/.test(page));
  assert.ok(/plan\.limitReached && plan\.nextAllowedAt \? \(/.test(page), "compteur remplace par l'heure quand la limite est atteinte");
  const t = createTranslator({ locale: "fr", messages: { x: JSON.parse(read("messages/fr.json")).admin_controle } as never, namespace: "x" as never }) as unknown as (k: string, v?: Record<string, unknown>) => string;
  assert.equal(t("requested_next_at", { when: "today", time: "14 h 05" }), "Prochaine demande possible vers 14 h 05");
  assert.equal(t("requested_next_at", { when: "tomorrow", time: "08 h 30" }), "Prochaine demande possible demain vers 08 h 30");
  assert.equal(t("refused_button"), "Google a refusé (quota dépassé)");
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`)).admin_controle;
    for (const k of ["requested_24h", "requested_next_at", "requested_limit_rolling", "refused_button", "refused_paused", "refused_paused_hint", "refused_paused_error", "refused_err", "recent_title", "recent_intro", "recent_at", "live_run", "open_run_active"]) {
      assert.ok(typeof m[k] === "string" && m[k] && !/[–—]/.test(m[k]), `${l}.${k}`);
    }
  }
});
await test("un seul etat du controle : progression en direct OU etat enregistre, jamais les deux", () => {
  const panel = read("components/admin/pilotage/ControleRunPanel.tsx");
  assert.ok(/showLive \? \(/.test(panel), "progression en direct a la place de la photo enregistree");
  assert.ok(/r\.state === "running"\s*\?\s*t\("open_run_active"/.test(panel), "un passage qui tourne n'est plus annonce « en pause »");
  assert.ok(/\(pending \? liveQuota : null\) \?\? quotaUsed/.test(panel), "inspections du jour mises a jour pendant le controle, puis l'etat enregistre");
  assert.ok(/const showLive = pending && live !== null;/.test(panel), "une fois le controle fini, plus de « en cours » a cote de « termine »");
  const page = read("app/admin/controle-google/page.tsx");
  assert.ok(!page.includes('t("open_run') && !page.includes('t("quota_used"') && !page.includes("<RunControleButton") && page.includes("<ControleRunPanel"), "la page ne montre plus sa propre photo a cote du panneau");
  assert.ok(/quotaUsed = kind === "google" \? await googleQuotaUsed/.test(read("app/admin/pilotage-actions.ts")));
});
await test("anciens resultats « Google choisit une autre adresse » d'une liste filtree : lus comme « Normal, rien a faire »", () => {
  const row = (url: string, gc: string): ResultRow => ({ run_id: 2, url, check_key: "g_canonical_other", category: "a_corriger", explanation: "ancien", details: { googleCanonical: gc } });
  const rows = view.reclassifyFilteredLists([row(U("/en/biens?transaction=sale"), U("/en/biens")), row(U("/fr/biens/maison-1"), U("/fr/biens/maison-2"))], () => "Liste filtrée : Google garde la liste principale, comme prévu");
  assert.deepEqual([rows[0].check_key, rows[0].category, rows[0].explanation], ["g_filtered_list", "normal", "Liste filtrée : Google garde la liste principale, comme prévu"]);
  assert.deepEqual([rows[1].check_key, rows[1].category], ["g_canonical_other", "a_corriger"], "un vrai ecart reste a corriger");
  const g = view.groupResults(rows);
  assert.deepEqual([g.counts.a_corriger, g.counts.normal], [1, 1]);
  assert.equal(JSON.parse(read("messages/fr.json")).admin_controle.zone_normal.startsWith("Normal"), true);
});
await test("recherches publiees : au moins 3 liens internes dans les trois langues, meme seule et dans une commune sans page", async () => {
  const { DEMO, inboundCounts } = await import("./seo/compte-liens-internes.mjs");
  for (const l of ["fr", "en", "de"]) {
    const n = inboundCounts(l, { ...DEMO, properties: DEMO.properties.filter((p: { city: string }) => p.city !== "Hesperange"), searches: [DEMO.searches[1]] });
    assert.ok(n.get("/recherches/R-2026-002")! >= 3, `${l} : ${n.get("/recherches/R-2026-002")}`);
    const all = inboundCounts(l);
    for (const s of DEMO.searches) assert.ok(all.get(`/recherches/${s.reference}`)! >= 3, `${l} ${s.reference}`);
  }
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
