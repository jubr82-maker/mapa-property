// Etape 1, phase 6 (dec. 2026) : en-tetes de securite, politique de contenu
// stricte en observation, cookies de session illisibles par le navigateur,
// Passkeys verifiees par le serveur. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1-entetes.mts
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { ADMIN, as, session, STRANGER } from "./test-helpers/fake-next";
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
const csp = await import("../lib/security/csp");
const { sessionCookieOptions } = await import("../lib/admin/session-cookie");
const passkey = await import("../app/admin/passkey-actions");
const webauthn = await import("../lib/admin/webauthn-browser");
const { default: config } = (await import("../next.config")) as { default: { headers: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]> } };

const walk = (dir: string): string[] => readdirSync(dir).flatMap((e) => (statSync(`${dir}/${e}`).isDirectory() ? walk(`${dir}/${e}`) : /\.tsx?$/.test(e) ? [`${dir}/${e}`] : []));
const code = ["app", "components", "lib"].flatMap(walk);
const policy = csp.strictCsp({});
const rule = (name: string) => policy.split("; ").find((d) => d.startsWith(`${name} `))?.split(" ").slice(1) ?? [];

await test("en-tetes envoyes sur toutes les adresses", async () => {
  const all = (await config.headers()).find((h) => h.source === "/(.*)");
  const get = (k: string) => all?.headers.find((h) => h.key === k)?.value ?? "";
  assert.match(get("Strict-Transport-Security"), /^max-age=63072000; includeSubDomains; preload$/);
  assert.equal(get("X-Frame-Options"), "SAMEORIGIN");
  assert.equal(get("X-Content-Type-Options"), "nosniff");
  assert.equal(get("Referrer-Policy"), "strict-origin-when-cross-origin");
  for (const p of ["camera=()", "microphone=()", "geolocation=()", "publickey-credentials-get=(self)"]) assert.ok(get("Permissions-Policy").includes(p), p);
  assert.ok(get("Content-Security-Policy").includes("frame-ancestors 'self'"));
  assert.equal(get("Content-Security-Policy-Report-Only"), csp.strictCsp());
});
await test("production : HSTS et upgrade-insecure-requests gardes ; developpement local (pnpm dev) : retires", async () => {
  const lire = async (c: typeof config) => {
    const all = (await c.headers()).find((h) => h.source === "/(.*)")?.headers ?? [];
    return { hsts: all.find((h) => h.key === "Strict-Transport-Security")?.value, csp: all.filter((h) => h.key.startsWith("Content-Security-Policy")).sort((a, b) => a.key.length - b.key.length).map((h) => h.value) };
  };
  const prod = await lire(config);
  assert.equal(prod.hsts, "max-age=63072000; includeSubDomains; preload");
  assert.ok(prod.csp[0]?.includes("upgrade-insecure-requests"), "production : upgrade-insecure-requests dans la politique qui bloque");
  // Mode developpement : la configuration est relue dans un processus a part
  // (NODE_ENV est lu au chargement du module, qui est deja en cache ici).
  const sortie = execFileSync(process.execPath, ["--import", "tsx", "-e", `import("./next.config.ts").then(async (m) => { const c = m.default.default ?? m.default; const all = (await c.headers()).find((h) => h.source === "/(.*)").headers; process.stdout.write(JSON.stringify(all)); })`], { env: { ...process.env, NODE_ENV: "development" }, encoding: "utf8" });
  const all = JSON.parse(sortie) as { key: string; value: string }[];
  const dev = { hsts: all.find((h) => h.key === "Strict-Transport-Security")?.value, csp: all.filter((h) => h.key.startsWith("Content-Security-Policy")).map((h) => h.value) };
  assert.equal(dev.hsts, undefined);
  assert.ok(dev.csp.length > 0 && dev.csp.every((v) => !v.includes("upgrade-insecure-requests")));
  assert.ok(dev.csp[0].includes("frame-ancestors 'self'"), "le reste de la politique est garde");
});
await test("aucune page n'utilise camera, micro ni position", () => {
  const users = code.filter((f) => /getUserMedia|navigator\.geolocation|PaymentRequest\(/.test(readFileSync(f, "utf8")));
  assert.deepEqual(users, []);
});
await test("politique stricte : liste fermee, sans eval ni source ouverte", () => {
  assert.ok(!policy.includes("'unsafe-eval'"));
  for (const d of policy.split("; ")) assert.ok(!/ (https:|http:|\*)( |$)/.test(d), d);
  assert.deepEqual(rule("object-src"), ["'none'"]);
  assert.deepEqual(rule("connect-src").filter((s) => s.includes("supabase")), [], "le navigateur ne parle jamais a la base");
});
await test("mode : observation par defaut, blocage avec CSP_STRICT=1, pas de rapport en developpement", () => {
  const keys = (env: Record<string, string>) => csp.cspHeaders("actuelle", env).map((h) => h.key);
  assert.deepEqual(keys({}), ["Content-Security-Policy", "Content-Security-Policy-Report-Only"]);
  assert.deepEqual(keys({ CSP_STRICT: "1" }), ["Content-Security-Policy"]);
  assert.ok(csp.cspHeaders("actuelle", { CSP_STRICT: "1" })[0].value.startsWith(csp.strictCsp({})));
  assert.deepEqual(keys({ NODE_ENV: "development" }), ["Content-Security-Policy"]);
});
await test("chaque service externe charge par le code du navigateur est dans la liste", () => {
  const allowed = [...rule("script-src"), ...rule("img-src"), ...rule("media-src"), ...rule("connect-src")];
  const ok = (host: string) => allowed.some((a) => a === `https://${host}` || (a.startsWith("https://*.") && host.endsWith(a.slice("https://*".length))));
  const missing: string[] = [];
  for (const f of code) {
    const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const client = /^\s*["']use client["']/.test(src);
    // Navigateur : script, image, video, cadre, appel. Les liens (href) ouvrent une page, ils ne chargent rien.
    const loads = [/\bsrc\s*[=:]\s*\{?\s*["'`]https:\/\/([\w.*-]+)/g, /\bposter\s*=\s*\{?\s*["'`]https:\/\/([\w.*-]+)/g, /url\(["']?https:\/\/([\w.*-]+)/g, ...(client ? [/(?:fetch|sendBeacon|tileLayer|import|open)\(\s*["'`]https:\/\/([\w.*{}-]+)/g] : [])];
    for (const re of loads) for (const m of src.matchAll(re)) if (!ok(m[1])) missing.push(`${f} : ${m[1]}`);
  }
  assert.deepEqual(missing, []);
});
await test("rapport : regle et nom du site seulement, extensions et bruit ignores", () => {
  const r = (o: Record<string, string>) => csp.readCspReport({ "csp-report": { "effective-directive": "img-src", ...o } });
  assert.deepEqual(r({ "blocked-uri": "https://inconnu.invalid/chemin?email=exemple164@domaine-test.lu", "document-uri": "https://mapaproperty.lu/fr?x=1" }), { directive: "img-src", source: "https://inconnu.invalid" });
  assert.deepEqual(r({ "blocked-uri": "eval" }), { directive: "img-src", source: "eval" });
  for (const bad of ["chrome-extension://abc", "safari-web-extension://abc", "javascript:alert(1)", "", "<script>"]) assert.equal(r({ "blocked-uri": bad }), null, bad);
  assert.equal(r({ "blocked-uri": "https://x.invalid", "source-file": "moz-extension://abc" }), null);
  assert.equal(csp.readCspReport({ "csp-report": { "effective-directive": "n'importe quoi", "blocked-uri": "https://x.invalid" } }), null);
  assert.equal(csp.readCspReport({}), null);
});
await test("route des rapports : note l'ecart, limite le debit, refuse un gros corps", async () => {
  const { POST } = await import("../app/api/csp-report/route");
  const got: unknown[] = [];
  db.rpc.csp_report_add = ((a: unknown) => { got.push(a); return null; }) as never;
  const send = (body: string) => POST(new Request("https://test.invalid/api/csp-report", { method: "POST", body, headers: { "x-forwarded-for": "203.0.113.40" } }));
  const good = JSON.stringify({ "csp-report": { "effective-directive": "script-src-elem", "blocked-uri": "https://inconnu.invalid/a.js" } });
  assert.equal((await send(good)).status, 204);
  assert.deepEqual(got, [{ p_directive: "script-src-elem", p_source: "https://inconnu.invalid" }]);
  await send(JSON.stringify({ x: "a".repeat(20_000) }));
  for (let i = 0; i < 40; i++) await send(good);
  assert.ok(got.length <= 20, String(got.length));
});
await test("cookies de session : HttpOnly, Secure, SameSite lax, partout ou ils sont poses", () => {
  const o = sessionCookieOptions({ maxAge: 10, httpOnly: false, sameSite: "none" as const });
  assert.deepEqual([o.httpOnly, o.secure, o.sameSite, o.path, o.maxAge], [true, true, "lax", "/", 10]);
  const writers = [...code, "proxy.ts"].filter((f) => /createServerClient\(/.test(readFileSync(f, "utf8")));
  assert.deepEqual(writers.sort(), ["lib/supabase-ssr-server.ts", "proxy.ts"]);
  for (const f of writers) assert.match(readFileSync(f, "utf8"), /\.set\(name, value, sessionCookieOptions\(options\)\)/, f);
});
await test("tous les cookies de l'admin sont illisibles par le code de la page", () => {
  for (const f of [...code, "proxy.ts"].filter((x) => /cookies\.set\(|jar\.set\(|cookieStore\.set\(/.test(readFileSync(x, "utf8")))) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/(?:cookies|jar|cookieStore|c)\.set\(\s*([A-Z_]{4,})[\s\S]{0,260}/g)) assert.ok(/httpOnly: true|deviceCookieOptions/.test(m[0]), `${f} : ${m[1]}`);
  }
});
await test("le code du navigateur ne lit ni session ni cookie de l'admin", () => {
  const readers = code.filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8")) && /document\.cookie|createBrowserClient|auth\.getSession/.test(readFileSync(f, "utf8")));
  assert.deepEqual(readers, []);
});

const CREDENTIAL = JSON.stringify({ id: "cle-de-test", response: { signature: "AAAA" } });
const start = async () => passkey.passkeyLoginStartAction("x");
await test("Passkey acceptee : session ouverte par le serveur, niveau lu chez Supabase", async () => {
  as("anonymous");
  session.passkey = { user: ADMIN, aal: "aal1" };
  const pre = await start();
  assert.ok(pre.ok && pre.challengeId === "defi-passkey");
  assert.deepEqual(await passkey.passkeyLoginCompleteAction("defi-passkey", CREDENTIAL), { ok: true, aal2: false });
  as("anonymous");
  session.passkey = { user: ADMIN, aal: "aal2" };
  await start();
  assert.deepEqual(await passkey.passkeyLoginCompleteAction("defi-passkey", CREDENTIAL), { ok: true, aal2: true });
});
await test("Passkey : refusee, hors liste, sans tentative ouverte ou illisible", async () => {
  as("anonymous");
  session.passkey = { error: "passkey_invalid" };
  await start();
  assert.deepEqual(await passkey.passkeyLoginCompleteAction("defi-passkey", CREDENTIAL), { ok: false, error: "passkey" });
  assert.ok(db.tables.admin_connections.some((r) => r.reason === "passkey_refused"));
  session.passkey = { user: STRANGER, aal: "aal2" };
  await start();
  assert.deepEqual(await passkey.passkeyLoginCompleteAction("defi-passkey", CREDENTIAL), { ok: false, error: "credentials" });
  as("anonymous");
  session.auth.length = 0;
  assert.deepEqual(await passkey.passkeyLoginCompleteAction("defi-passkey", CREDENTIAL), { ok: false, error: "no_attempt" });
  await start();
  assert.deepEqual(await passkey.passkeyLoginCompleteAction("defi-passkey", "pas du json"), { ok: false, error: "invalid" });
  assert.ok(!session.auth.includes("passkeyVerify"));
});
await test("ajout d'une Passkey : admin complet seulement", async () => {
  for (const who of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(who);
    await assert.rejects(passkey.passkeyRegisterStartAction(), /forbidden/);
    await assert.rejects(passkey.passkeyRegisteredAction("defi-ajout", CREDENTIAL, "Test"), /forbidden/);
  }
  as("admin");
  assert.equal((await passkey.passkeyRegisterStartAction()).ok, true);
  assert.equal((await passkey.passkeyRegisteredAction("defi-ajout", CREDENTIAL, "Test")).ok, true);
  assert.equal((await passkey.passkeyRegisteredAction("defi-ajout", "x".repeat(30_000), "Test")).ok, false);
});
await test("conversion WebAuthn de secours (navigateur ancien) : memes octets", () => {
  (globalThis as { window?: unknown }).window = { PublicKeyCredential: function PublicKeyCredential() {} };
  assert.equal(webauthn.toBase64Url(webauthn.fromBase64Url("-_8A_w")), "-_8A_w");
  const o = webauthn.requestOptions({ challenge: "AQID", rpId: "test.invalid", allowCredentials: [{ id: "BAU", type: "public-key" }] });
  assert.deepEqual([...new Uint8Array(o.challenge as ArrayBuffer)], [1, 2, 3]);
  assert.deepEqual([...new Uint8Array(o.allowCredentials![0].id as ArrayBuffer)], [4, 5]);
  const c = webauthn.creationOptions({ challenge: "AQID", user: { id: "Bg", name: "a", displayName: "a" }, rp: { name: "x" }, pubKeyCredParams: [] });
  assert.deepEqual([...new Uint8Array(c.user.id as ArrayBuffer)], [6]);
  delete (globalThis as { window?: unknown }).window;
});

console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
