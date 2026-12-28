// Etape 1, phase 4 (dec. 2026) : connexions de l'admin surveillees, blocage
// apres 5 echecs, alerte nouvel appareil, deconnexion de tous les appareils.
// Sans reseau. Lancement : node --import tsx scripts/test-etape1-connexions.mts
import { strict as assert } from "node:assert";
import { ADMIN, as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

let pass = 0;
let fail = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const db = installFakeSupabase({ admin_connections: [], admin_auth_log: [], admin_alerts: [], bo_audit_log: [] });
const auth = await import("../app/admin/auth-actions");
const passkey = await import("../app/admin/passkey-actions");
const conn = await import("../lib/admin/connections");
const device = await import("../lib/admin/device");
const rl = await import("../lib/rate-limit");
const { acknowledgeConnectionAction } = await import("../app/admin/connexions/actions");

const FACTOR = "00000000-0000-4000-8000-0000000000f1";
const rows = () => db.tables.admin_connections;
const fresh = (keepRows = false) => {
  if (!keepRows) db.tables.admin_connections = [];
  db.missing.clear();
  conn.resetConnectionMemory();
  rl.resetRateLimitMemory();
  session.cookies.clear();
  session.headers["x-forwarded-for"] = "203.0.113.7";
  session.auth.length = 0;
  session.startedAt = undefined;
  session.mfaCodeOk = true;
  session.signIn = (email, password) => (password === "bon-mot-de-passe" ? { user: { ...ADMIN, email } } : { error: "invalid_credentials" });
  as("anonymous");
};
const login = (password: string) => auth.loginAction({ email: ADMIN.email, password, captchaToken: "x" });

await test("appareil : navigateur, systeme et pays en clair", () => {
  const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  assert.deepEqual(device.describeDevice(ua), { browser: "Safari", system: "iPhone" });
  assert.deepEqual(device.describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0"), { browser: "Edge", system: "Windows" });
  assert.deepEqual(device.describeDevice("curl/8"), { browser: null, system: null });
  assert.equal(device.countryFromHeaders((n) => (n === "x-vercel-ip-country" ? "LU" : null)), "LU");
  assert.equal(device.countryName("LU", "fr"), "Luxembourg");
  assert.equal(device.countryFromHeaders(() => "<script>"), null);
  assert.equal(device.countryFromHeaders((n) => (n === "cf-ipcountry" ? "LU" : null)), null, "en-tete que le visiteur peut inventer");
});
await test("connexion complete : mot de passe puis code, notee sans adresse IP ni secret", async () => {
  fresh();
  assert.equal((await login("bon-mot-de-passe")).ok, true);
  as("no_second_factor");
  assert.equal((await auth.mfaVerifyAction(FACTOR, "123456")).ok, true);
  assert.deepEqual(rows().map((r) => [r.step, r.result, r.new_device]), [["password", "partial", false], ["code", "ok", true]]);
  const dump = JSON.stringify([rows(), db.tables.admin_auth_log]);
  assert.ok(!dump.includes("203.0.113.7") && !dump.includes("bon-mot-de-passe") && !dump.includes("123456"));
});
await test("nouvel appareil : alerte une seule fois, effacee par Julien, refusee sans second facteur", async () => {
  let alerts = await conn.loadConnectionAlerts();
  assert.equal(alerts.length, 1);
  as("no_second_factor");
  assert.equal((await auth.mfaVerifyAction(FACTOR, "123456")).ok, true);
  assert.equal((await conn.loadConnectionAlerts()).length, 1, "meme appareil : pas de seconde alerte");
  as("no_second_factor");
  await assert.rejects(acknowledgeConnectionAction(Number(alerts[0].id)), /forbidden/);
  as("admin");
  assert.equal((await acknowledgeConnectionAction(Number(alerts[0].id))).ok, true);
  alerts = await conn.loadConnectionAlerts();
  assert.equal(alerts.length, 0);
});
await test("5 echecs : appareil bloque 30 minutes, meme avec le bon mot de passe, bandeau affiche", async () => {
  fresh();
  for (let i = 0; i < 4; i++) assert.equal(((await login("faux")) as { error: string }).error, "credentials");
  assert.equal(rows().some((r) => r.result === "blocked"), false);
  await login("faux");
  assert.equal(rows().filter((r) => r.result === "blocked").length, 1);
  session.auth.length = 0;
  assert.equal(((await login("bon-mot-de-passe")) as { error: string }).error, "blocked");
  assert.deepEqual(session.auth.filter((a) => a.startsWith("signIn")), [], "aucun essai transmis");
  assert.equal((await conn.loadConnectionAlerts()).filter((a) => a.result === "blocked").length, 1);
});
await test("blocage : tient sur une autre instance et sans le cookie, fini apres 30 minutes", async () => {
  fresh(true);
  assert.equal(((await login("bon-mot-de-passe")) as { error: string }).error, "blocked");
  session.headers["x-forwarded-for"] = "198.51.100.4";
  session.cookies.clear();
  assert.equal((await login("bon-mot-de-passe")).ok, true, "une autre connexion internet n'est pas bloquee");
  fresh(true);
  for (const r of rows()) r.created_at = new Date(Date.now() - 31 * 60_000).toISOString();
  assert.equal((await login("bon-mot-de-passe")).ok, true);
});
await test("blocage : codes a 6 chiffres compris, a la connexion et a l'inscription d'un appareil", async () => {
  for (const tryCode of [auth.mfaVerifyAction, auth.enrollConfirmAction]) {
    fresh();
    as("no_second_factor");
    session.mfaCodeOk = false;
    for (let i = 0; i < 5; i++) assert.equal(((await tryCode(FACTOR, "000000")) as { error: string }).error, "code");
    session.mfaCodeOk = true;
    assert.equal(((await tryCode(FACTOR, "123456")) as { error: string }).error, "blocked");
    assert.equal(((await passkey.passkeyLoginStartAction("x")) as { error: string }).error, "blocked");
  }
});
await test("SQL 45 absent : le blocage fonctionne en memoire, rien ne casse", async () => {
  fresh();
  db.missing.add("admin_connections");
  for (let i = 0; i < 5; i++) await login("faux");
  assert.equal(((await login("bon-mot-de-passe")) as { error: string }).error, "blocked");
  assert.deepEqual(await conn.loadConnections(), { available: false, rows: [] });
  assert.deepEqual(await conn.loadConnectionAlerts(), []);
});
await test("tentatives pendant le blocage : affichees, sans le prolonger", async () => {
  fresh();
  for (let i = 0; i < 5; i++) await login("faux");
  for (let i = 0; i < 3; i++) await login("faux");
  assert.equal(rows().filter((r) => r.result === "blocked").length, 1);
  assert.equal(rows().filter((r) => r.reason === "device_blocked").length, 3);
});
await test("trop de tentatives (compteur commun) : refus note aussi, 30 lignes au plus", async () => {
  fresh();
  as("no_second_factor");
  const { hitLimit } = rl;
  const d = await conn.currentDevice();
  for (let i = 0; i < 15; i++) await hitLimit(d.networkHash, { windowMs: device.LOGIN_FAILURE_WINDOW_MS, max: 15, namespace: "admin-code" });
  for (let i = 0; i < 40; i++) assert.equal(((await auth.mfaVerifyAction(FACTOR, "123456")) as { error: string }).error, "blocked");
  assert.equal(rows().filter((r) => r.reason === "device_blocked").length, 30);
});
await test("Passkey : reponse illisible notee comme un refus", async () => {
  fresh();
  // Tentative ouverte par le serveur (cookie signe, audit C2) : une valeur inventee est refusee.
  session.cookies.set("mapa_passkey_attempt", { value: `x.${Date.now()}` });
  assert.equal(((await passkey.passkeyLoginCompleteAction("defi", "pas du json")) as { error: string }).error, "no_attempt");
  assert.equal((await passkey.passkeyLoginStartAction("x")).ok, true);
  assert.equal(((await passkey.passkeyLoginCompleteAction("defi", "pas du json")) as { error: string }).error, "invalid");
  assert.deepEqual(rows().map((r) => [r.step, r.result, r.reason]), [["passkey", "refused", "passkey_refused"]]);
});
await test("deconnexion simple ou par inactivite : cet appareil seulement", async () => {
  fresh();
  as("admin");
  await auth.logoutAction();
  assert.deepEqual(session.auth.filter((a) => a.startsWith("signOut")), ["signOut:local"]);
});
await test("onglets : l'activite d'un autre onglet repousse la fermeture", async () => {
  const { idleRemainingMs } = await import("../lib/admin/idle");
  const [now, limit] = [1_000_000_000, 30 * 60_000];
  assert.equal(idleRemainingMs(now, now - limit, null, limit), 0);
  assert.equal(idleRemainingMs(now, now - limit, String(now - 60_000), limit), limit - 60_000);
  for (const bad of ["abc", "", String(now + 60_000)]) assert.equal(idleRemainingMs(now, now - limit, bad, limit), 0, bad);
});
await test("session abandonnee 31 minutes : exports, routes, actions et ventes refuses sans passer par le proxy", async () => {
  const { requireAdminRoute, requireAdmin, assertAdminAction, requireAdminPage } = await import("../lib/admin/require-admin");
  const { requireSalesAdmin, requireSalesAdminPage } = await import("../lib/admin/sales-auth");
  const { ADMIN_ACTIVITY_COOKIE } = await import("../lib/admin/security-config");
  const route = await import("../app/api/admin/exports/leads/route");
  const exportLeads = () => (route.GET as unknown as (r: Request) => Promise<Response>)(new Request("https://site.test/x"));
  fresh();
  db.tables.leads = [];
  // Un export ne sort qu'avec sa ligne au journal (audit A31).
  db.rpc.security_journal_add = () => null;
  as("admin");
  session.startedAt = Date.now() - 3 * 3_600_000;
  const { signValue } = await import("../lib/admin/signed-cookies");
  const seen = (minutes: number) => session.cookies.set(ADMIN_ACTIVITY_COOKIE, { value: signValue("admin-presence", `${session.sessionId}:${Date.now() - minutes * 60_000}`) });
  session.cookies.set(ADMIN_ACTIVITY_COOKIE, { value: `${session.sessionId}:${Date.now()}` });
  assert.equal((await exportLeads()).status, 403, "cookie d'activite invente (audit C1)");
  seen(29);
  assert.equal((await exportLeads()).status, 200);
  assert.equal((await requireSalesAdmin()).ok, true);
  session.cookies.delete(ADMIN_ACTIVITY_COOKIE);
  assert.equal((await exportLeads()).status, 403, "session ancienne sans trace d'activite");
  seen(31);
  assert.equal((await exportLeads()).status, 403);
  assert.equal((await requireAdminRoute()).ok, false);
  assert.equal((await requireAdmin()).ok, false);
  assert.equal((await requireSalesAdmin()).ok, false);
  await assert.rejects(assertAdminAction(), /forbidden/);
  await assert.rejects(requireAdminPage());
  await assert.rejects(requireSalesAdminPage("/admin/ventes-realisees"));
});
await test("cookie d'activite : envoye aussi aux routes /api/admin", async () => {
  fresh();
  await login("bon-mot-de-passe");
  const { ADMIN_ACTIVITY_COOKIE } = await import("../lib/admin/security-config");
  const c = session.cookies.get(ADMIN_ACTIVITY_COOKIE);
  assert.deepEqual([c?.options?.path, c?.options?.httpOnly, c?.options?.secure], ["/", true, true]);
});
await test("nouveau mot de passe sans l'ancien : seulement apres le lien recu par e-mail, une fois, pour ce compte", async () => {
  const { openRecovery, RECOVERY_COOKIE } = await import("../lib/admin/recovery");
  const pw = "Mot-de-passe-de-test-2026!";
  const reset = async () => (await auth.resetPasswordAction({ next: pw, confirm: pw })) as { ok: boolean; error?: string };
  fresh();
  as("admin");
  assert.equal((await reset()).error, "invalid_link", "admin reste ouvert, aucun lien");
  session.cookies.set(RECOVERY_COOKIE, { value: `${Date.now()}.00000000000000000000000000000000` });
  assert.equal((await reset()).error, "invalid_link", "preuve inventee");
  await openRecovery("un-autre-compte");
  assert.equal((await reset()).error, "invalid_link", "preuve d'un autre compte");
  assert.ok(!session.auth.includes("updateUser"));
  await openRecovery(ADMIN.id);
  assert.equal((await reset()).ok, true);
  assert.equal((await reset()).error, "invalid_link", "preuve deja utilisee");
});
await test("compte inconnu : l'adresse saisie n'est pas gardee dans la liste", async () => {
  fresh();
  await auth.loginAction({ email: "exemple162@domaine-test.lu", password: "faux", captchaToken: "x" });
  assert.equal(rows()[0].account, null);
});
await test("tout deconnecter : reserve a l'admin complet, ferme toutes les sessions", async () => {
  for (const who of ["anonymous", "no_second_factor", "stranger"] as const) {
    fresh();
    as(who);
    await assert.rejects(auth.signOutEverywhereAction(), /forbidden/);
    assert.deepEqual(session.auth.filter((a) => a.startsWith("signOut")), []);
  }
  as("admin");
  assert.equal((await auth.signOutEverywhereAction()).ok, true);
  assert.ok(session.auth.includes("signOut:global"));
  assert.ok(db.tables.admin_auth_log.some((r) => r.event === "logout_all"));
});
await test("session ouverte hors de la page de connexion : notee une fois", async () => {
  fresh();
  const d = conn.deviceFrom({ cookie: null, get: (n) => session.headers[n] });
  await conn.recordDirectSession("session-x", ADMIN.email, d);
  await conn.recordDirectSession("session-x", ADMIN.email, d);
  assert.deepEqual(rows().map((r) => [r.step, r.new_device]), [["direct", true]]);
});
await test("activite : signal accepte seulement d'un admin complet", async () => {
  const { GET } = await import("../app/admin/presence/route");
  as("no_second_factor");
  assert.equal((await GET()).status, 403);
  as("admin");
  assert.equal((await GET()).status, 204);
});

console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
