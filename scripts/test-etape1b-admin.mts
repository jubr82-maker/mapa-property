// Etape 1B, phase 5 : connexion notee une seule fois, bandeau de la panne des
// e-mails, texte de la page agence. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1b-admin.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADMIN, as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const read = (f: string) => readFileSync(join(import.meta.dirname, "..", f), "utf8");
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

const db = installFakeSupabase({ admin_connections: [], admin_alerts: [], email_log: [], leads: [], estimation_requests: [], offmarket_requests: [], arcova_waitlist: [] });
const conn = await import("../lib/admin/connections");
const { acknowledgeConnectionAction } = await import("../app/admin/connexions/actions");
const { loadEmailOutage } = await import("../lib/email/outage-store");
const { detectEmailOutage } = await import("../lib/email/outage");
const { EmailOutageBanner, OutageRequestsCounter } = await import("../components/admin/email/EmailOutagePanel");
const { renderToStaticMarkup } = await import("react-dom/server");

// ------------------------------------------------------------- connexions
const SID = "00000000-0000-4000-8000-0000000000bb";
const rows = () => db.tables.admin_connections;
/** Une requete du proxy sur une instance neuve, navigateur sans repere d'appareil. */
const request = (headers = session.headers) => {
  conn.resetConnectionMemory();
  const get = (n: string) => headers[n];
  const key = conn.sessionKeyOf(SID, get);
  return conn.recordDirectSession(key, ADMIN.email, conn.deviceFrom({ cookie: conn.deviceIdForSession(key), get }));
};

await test("plusieurs requetes en meme temps, sur des serveurs differents : une seule connexion notee", async () => {
  rows().length = 0;
  db.unique.admin_connections = "session_hash"; // index unique du SQL 46
  await Promise.all([request(), request(), request()]);
  assert.deepEqual(rows().map((r) => [r.step, r.result, r.new_device]), [["direct", "ok", true]]);
  assert.equal((await conn.loadConnectionAlerts()).length, 1);
});
await test("repere d'appareil identique pour les requetes d'un meme navigateur, accepte par le site", () => {
  const key = conn.sessionKeyOf(SID, (n) => session.headers[n]);
  assert.equal(conn.deviceIdForSession(key), conn.deviceIdForSession(key));
  assert.match(conn.deviceIdForSession(key), /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
});
await test("session copiee sur un autre appareil : toujours signalee", async () => {
  await request({ ...session.headers, "x-forwarded-for": "198.51.100.9" });
  assert.equal(rows().length, 2);
  assert.notEqual(rows()[0].device_hash, rows()[1].device_hash);
});
await test("connexion par code puis requete directe de la meme session : une seule ligne", async () => {
  rows().length = 0;
  const get = (n: string) => session.headers[n];
  const key = conn.sessionKeyOf(SID, get);
  const d = conn.deviceFrom({ cookie: conn.deviceIdForSession(key), get });
  await conn.recordConnection(d, { step: "code", result: "ok", email: ADMIN.email, sessionKey: key });
  await request();
  assert.deepEqual(rows().map((r) => r.step), ["code"]);
});
await test("doublon deja en base (07/12, 11 h 32) : une seule alerte, effacee d'un seul clic", async () => {
  db.unique.admin_connections = "";
  const row = (id: number, ms: number) => ({ id, created_at: new Date(Date.now() - 3_600_000 + ms).toISOString(), step: "direct", result: "ok", account: ADMIN.email, reason: null, browser: "Safari", system: "Mac", country: "LU", new_device: true });
  db.tables.admin_connections = [row(1, 0), row(2, 900), row(3, 60_000)];
  db.tables.admin_alerts = [];
  const alerts = await conn.loadConnectionAlerts();
  assert.deepEqual(alerts.map((a) => a.id), [3, 2], "deux connexions distinctes, pas trois");
  as("admin");
  assert.equal((await acknowledgeConnectionAction(2)).ok, true);
  assert.deepEqual((await conn.loadConnectionAlerts()).map((a) => a.id), [3]);
  assert.deepEqual(db.tables.admin_alerts.map((a) => a.key).sort(), ["connexion:1", "connexion:2"]);
});

// ------------------------------------------------------------ panne des e-mails
const now = new Date("2026-12-07T16:00:00Z");
const H = 3_600_000;
const START = "2026-11-25T08:10:00.000Z";
/** Journal tout en echec depuis le 25/11/2026 : deux envois par jour. */
const failing = () =>
  Array.from({ length: 25 }, (_, i) => ({ created_at: new Date(Date.parse(START) + i * 12 * H).toISOString(), success: false, failure_reason: "EAUTH", kind: i % 2 ? "lead_client" : "lead_internal", source: null as string | null }));
const banner = async () => {
  const state = await loadEmailOutage(now);
  const b = await EmailOutageBanner({ state });
  const c = await OutageRequestsCounter({ state });
  return { state, banner: b ? renderToStaticMarkup(b) : "", counter: Boolean(c) };
};
const lead = { id: "1", created_at: "2026-12-01T10:00:00.000Z", type: "contact" };

await test("journal tout en echec depuis le 25/11 : bandeau d'alerte forte affiche avec la date et le motif", async () => {
  db.tables.email_log = failing();
  db.tables.leads = [lead];
  const r = await banner();
  assert.equal(r.state.outage.active, true);
  assert.equal(r.state.outage.since, START);
  assert.equal(r.state.outage.failures, 25);
  assert.match(r.banner, /data-email-outage/);
  assert.match(r.banner, /kn-alerte-forte/);
  assert.equal(r.counter, true);
});
await test("situation vue en ligne (demandes affichees sans bandeau) : un envoi isole note reussi n'eteint plus le bandeau", async () => {
  for (const at of ["2026-12-07T15:30:00.000Z", "2026-12-06T21:00:00.000Z"]) {
    db.tables.email_log = [...failing(), { created_at: at, success: true, failure_reason: null as unknown as string, kind: "lead_internal", source: null }];
    const r = await banner();
    assert.match(r.banner, /data-email-outage/, at);
    assert.equal(r.state.outage.since, START);
    assert.equal(r.state.outage.isolatedSuccess, at);
    assert.equal(r.counter, true);
  }
});
await test("un essai local ou une preversion ne compte pas, ni en echec ni en succes", () => {
  const base = { failure_reason: null, kind: "test" };
  assert.equal(detectEmailOutage([...failing(), { ...base, created_at: "2026-12-07T15:30:00.000Z", success: true, source: "preview" }], now).active, true);
  // Audit du 28 dec. 2026 : une serie entiere, pour chacune des deux origines.
  // Un seul succes isole etait ignore de toute facon et ne prouvait rien.
  for (const source of ["local", "preview"]) {
    const serie = (success: boolean) => [1, 2, 3].map((i) => ({ ...base, created_at: new Date(now.getTime() - i * H).toISOString(), success, source }));
    assert.equal(detectEmailOutage(serie(false), now).active, false, `trois echecs (${source}) n'ouvrent pas de panne`);
    assert.equal(detectEmailOutage([...failing(), ...serie(true)], now).active, true, `trois succes de suite (${source}) ne ferment pas la panne`);
  }
  // Controle inverse : les memes series venues du site en ligne comptent.
  const enLigne = (success: boolean) => [1, 2, 3].map((i) => ({ ...base, created_at: new Date(now.getTime() - i * H).toISOString(), success, source: "production" }));
  assert.equal(detectEmailOutage(enLigne(false), now).active, true);
  assert.equal(detectEmailOutage([...failing(), ...enLigne(true)], now).active, false);
});
await test("vrai retour des e-mails : bandeau retire tout de suite (site en ligne, ou bouton de test)", () => {
  const s = { created_at: "2026-12-07T15:30:00.000Z", success: true, failure_reason: null };
  assert.equal(detectEmailOutage([...failing(), { ...s, kind: "lead_internal", source: "production" }], now).active, false);
  assert.equal(detectEmailOutage([...failing(), { ...s, kind: "test", source: "production" }], now).active, false);
  assert.equal(detectEmailOutage([...failing(), { ...s, kind: "test", source: null }], now).active, true, "test d'origine inconnue : pas une preuve");
  assert.equal(detectEmailOutage([...failing(), { ...s, kind: "other" }, { ...s, created_at: "2026-12-07T15:40:00.000Z", kind: "other" }], now).active, false, "deux succes de suite");
});
await test("chaque envoi note d'ou il part", async () => {
  // Vrai envoi, sans serveur d'e-mails regle : il echoue avant toute connexion,
  // et sa ligne au journal porte l'origine (28 dec. 2026, a la place d'un texte exact).
  const { sendMail, SMTP_REPLY_TO } = await import("../lib/email/smtp");
  const noms = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "VERCEL_ENV"];
  const avant = noms.map((n) => process.env[n]);
  try {
    for (const n of noms) delete process.env[n];
    for (const [env, attendu] of [["production", "production"], ["preview", "preview"], [null, "local"]] as const) {
      if (env) process.env.VERCEL_ENV = env;
      else delete process.env.VERCEL_ENV;
      db.tables.email_log = [];
      assert.deepEqual(await sendMail({ to: SMTP_REPLY_TO, subject: "Essai", text: "Essai", kind: "test" }), { ok: false, error: "smtp_not_configured" });
      assert.deepEqual(db.tables.email_log.map((l) => [l.source, l.success]), [[attendu, false]], attendu);
    }
  } finally {
    noms.forEach((n, i) => {
      if (avant[i] === undefined) delete process.env[n];
      else process.env[n] = avant[i];
    });
  }
});

// ------------------------------------------------------------- photos des communes
await test("photo masquee : remise en ligne refusee au-dela de 12, acceptee en dessous", async () => {
  const { setCityPhotoHidden } = await import("../app/admin/pages-villes/actions");
  const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
  db.tables.city_photos = Array.from({ length: 13 }, (_, i) => ({ id: id(i), city_slug: "strassen", hidden: i === 12 }));
  as("admin");
  const refused = await setCityPhotoHidden(id(12), false);
  assert.equal(refused.ok, false);
  assert.equal(db.tables.city_photos[12].hidden, true);
  assert.equal((await setCityPhotoHidden(id(0), true)).ok, true);
  assert.equal((await setCityPhotoHidden(id(12), false)).ok, true);
  assert.deepEqual([db.tables.city_photos[0].hidden, db.tables.city_photos[12].hidden, db.tables.city_photos.length], [true, false, 13]);
});

// ---------------------------------------------------------------- page agence
await test("page agence et qui sommes-nous : faits verifies seulement, rien sur une autre personne", () => {
  for (const [l, opened, born] of [["fr", "avril 2018", "janvier 2023"], ["en", "April 2018", "January 2023"], ["de", "April 2018", "Januar 2023"]]) {
    const m = JSON.parse(read(`messages/${l}.json`));
    // Finitions (dec. 2026) : espaces insecables (U+00A0) dans les textes ; comparaison sur espaces normales.
    for (const t of ([m.seo_long.agency[0].p[0], m.about_page.para_1] as string[]).map((x) => x.replace(/\u00a0/g, " "))) {
      assert.ok(t.includes("Julien Brebion") && t.includes(opened) && t.includes(born), `${l} : ${t}`);
    }
    const all = JSON.stringify([m.seo_long, m.about_page, m.intent_pages, m.author_page]);
    assert.doesNotMatch(all, /deux associés|two partners|zwei Partner|nos parcours|our backgrounds|unsere laufbahnen/i);
  }
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
