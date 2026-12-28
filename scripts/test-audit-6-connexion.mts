// Audit du 28 dec. 2026, lot 6, connexion a l'admin : C1 (cookie d'activite
// signe, jamais renouvele pour une session deja inactive), C2 (tentative de
// Passkey signee), F3 (anti-robots absent en ligne : alerte). Le vrai proxy.ts
// est execute, sur une fausse base. Sans reseau, aucun fichier de cles.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-connexion.mts
import { ADMIN, as, session } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { NextRequest } from "next/server";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

let reussis = 0;
let rates = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    rates++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const db = installFakeSupabase({ admin_connections: [], admin_auth_log: [], admin_alerts: [], email_log: [] });
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY"]) delete process.env[k];

// Supabase Auth : le compte admin est reconnu, la deconnexion est notee.
const deconnexions: string[] = [];
const base = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.pathname.startsWith("/auth/v1/user")) return Response.json({ id: ADMIN.id, email: ADMIN.email, aud: "authenticated", role: "authenticated", factors: [], app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
  if (url.pathname.startsWith("/auth/v1/logout")) {
    deconnexions.push(url.searchParams.get("scope") ?? "");
    return new Response(null, { status: 204 });
  }
  return base(input, init);
}) as typeof fetch;

const { default: proxy } = await import("../proxy");
const { ADMIN_ACTIVITY_COOKIE, PASSKEY_ATTEMPT_COOKIE } = await import("../lib/admin/security-config");
const { resetAdminActivity } = await import("../lib/admin/activity");
const { createSupabaseServerClient } = await import("../lib/supabase-ssr-server");
const passkey = await import("../app/admin/passkey-actions");
const auth = await import("../app/admin/auth-actions");
const { resetRateLimitMemory } = await import("../lib/rate-limit");
const { resetConnectionMemory } = await import("../lib/admin/connections");

const MIN = 60_000;
const SID = session.sessionId;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
/** Session Supabase inventee, ouverte il y a `minutes`. */
function cookieSession(minutes: number): string {
  const s = (ms: number) => Math.floor(ms / 1000);
  const jeton = [b64({ alg: "HS256", typ: "JWT" }), b64({ sub: ADMIN.id, email: ADMIN.email, role: "authenticated", aal: "aal2", session_id: SID, amr: [{ method: "totp", timestamp: s(Date.now() - minutes * MIN) }], iat: s(Date.now()), exp: s(Date.now() + 60 * MIN) }), Buffer.from("signature").toString("base64url")].join(".");
  return `base64-${b64({ access_token: jeton, refresh_token: "essai", token_type: "bearer", expires_in: 3600, expires_at: s(Date.now() + 60 * MIN), user: { id: ADMIN.id, email: ADMIN.email, factors: [] } })}`;
}
async function ouvrir(chemin: string, o: { minutes: number; cookies?: Record<string, string>; action?: boolean }) {
  deconnexions.length = 0;
  const jar = { "sb-fake-supabase-auth-token": cookieSession(o.minutes), ...o.cookies };
  const req = new NextRequest(`https://site.test${chemin}`, {
    method: o.action ? "POST" : "GET",
    headers: { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "), "user-agent": "essai", "x-forwarded-for": "203.0.113.9", ...(o.action ? { "next-action": "nimporte-quoi" } : {}) },
  });
  const res = await proxy(req);
  return { fermee: deconnexions.length > 0, vers: res.headers.get("location") ?? "", presence: res.cookies.get(ADMIN_ACTIVITY_COOKIE)?.value };
}
/** Vrai cookie pose par le serveur, il y a `minutes` (negatif : dans le futur). */
async function presenceDuServeur(minutes: number): Promise<string> {
  const vraie = Date.now;
  Date.now = () => vraie() - minutes * MIN;
  try {
    as("admin");
    await resetAdminActivity(await createSupabaseServerClient());
    return session.cookies.get(ADMIN_ACTIVITY_COOKIE)!.value;
  } finally {
    Date.now = vraie;
  }
}

await test("C1 : une session active, avec le cookie pose par le serveur, reste ouverte", async () => {
  const r = await ouvrir("/admin", { minutes: 180, cookies: { [ADMIN_ACTIVITY_COOKIE]: await presenceDuServeur(29) } });
  assert.deepEqual([r.fermee, r.vers], [false, ""]);
  assert.ok(r.presence?.includes(SID), "activite notee");
  const suivante = await ouvrir("/admin", { minutes: 180, cookies: { [ADMIN_ACTIVITY_COOKIE]: r.presence! } });
  assert.equal(suivante.fermee, false, "le cookie rendu par le proxy est accepte a la page suivante");
});
await test("C1 : apres 31 minutes, la session est fermee", async () => {
  const r = await ouvrir("/admin", { minutes: 180, cookies: { [ADMIN_ACTIVITY_COOKIE]: await presenceDuServeur(31) } });
  assert.equal(r.fermee, true);
  assert.match(r.vers, /\/admin\/login\?reason=idle/);
});
await test("C1 : un cookie d'activite fabrique ne prolonge rien", async () => {
  const vrai = await presenceDuServeur(31);
  for (const faux of [`${SID}:${Date.now()}`, `${SID}:${Date.now()}.${"0".repeat(32)}`, vrai.replace(/:\d+/, `:${Date.now()}`), String(Date.now())]) {
    assert.equal((await ouvrir("/admin", { minutes: 180, cookies: { [ADMIN_ACTIVITY_COOKIE]: faux } })).fermee, true, faux.slice(36));
  }
});
await test("C1 : une date dans le futur est refusee, meme signee", async () => {
  assert.equal((await ouvrir("/admin", { minutes: 180, cookies: { [ADMIN_ACTIVITY_COOKIE]: await presenceDuServeur(-600) } })).fermee, true);
});
await test("C1 : un envoi quelconque vers la page de connexion ne renouvelle pas une session inactive", async () => {
  const r = await ouvrir("/admin/login", { minutes: 180, action: true });
  assert.equal(r.fermee, false, "la connexion en cours n'est pas coupee");
  assert.equal(r.presence, undefined, "aucun cookie d'activite neuf");
});
await test("C1 et C2 : une tentative de Passkey fabriquee ne garde pas une session inactive", async () => {
  for (const faux of [`x.${Date.now()}`, `x.${Date.now()}.${"0".repeat(32)}`, `x.${Date.now() + 3_600_000}`]) {
    assert.equal((await ouvrir("/admin", { minutes: 180, cookies: { [PASSKEY_ATTEMPT_COOKIE]: faux } })).fermee, true, faux);
  }
});
await test("C1 : une vraie tentative de Passkey n'ouvre pas non plus une session inactive", async () => {
  session.cookies.clear();
  as("anonymous");
  assert.equal((await passkey.passkeyLoginStartAction("x")).ok, true);
  const tentative = session.cookies.get(PASSKEY_ATTEMPT_COOKIE)!.value;
  const r = await ouvrir("/admin", { minutes: 180, cookies: { [PASSKEY_ATTEMPT_COOKIE]: tentative } });
  assert.equal(r.presence, undefined, "aucun cookie d'activite neuf");
});
await test("C2 : la fin de la connexion par Passkey exige une tentative ouverte par le serveur", async () => {
  as("anonymous");
  for (const faux of [`x.${Date.now()}`, `x.${Date.now()}.${"0".repeat(32)}`]) {
    session.cookies.set(PASSKEY_ATTEMPT_COOKIE, { value: faux });
    assert.equal(((await passkey.passkeyLoginCompleteAction("defi", "{}")) as { error: string }).error, "no_attempt", faux);
    assert.equal(((await passkey.passkeyLoginReportAction("ceremony:ok")) as { error: string }).error, "no_attempt");
  }
  session.cookies.clear();
  await passkey.passkeyLoginStartAction("x");
  assert.equal(((await passkey.passkeyLoginCompleteAction("defi", "{}")) as { error: string }).error, "invalid", "tentative du serveur acceptee");
});

const alertes = () => db.tables.email_log.filter((r) => r.kind === "security_alert").length;
async function connexion() {
  resetConnectionMemory();
  session.cookies.clear();
  session.signIn = (email) => ({ user: { ...ADMIN, email } });
  as("anonymous");
  return auth.loginAction({ email: ADMIN.email, password: "bon-mot-de-passe", captchaToken: "" });
}
await test("F3 : anti-robots non regle en ligne, la connexion reste possible et une alerte part, une fois", async () => {
  const avant = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "production";
  try {
    resetRateLimitMemory();
    db.tables.email_log = [];
    assert.equal((await connexion()).ok, true, "Julien n'est pas enferme dehors");
    // Sans serveur d'envoi, une alerte est essayee deux fois (G19) : deux lignes.
    assert.equal(alertes(), 2);
    await connexion();
    as("anonymous");
    await passkey.passkeyLoginStartAction("x");
    assert.equal(alertes(), 2, "une alerte par jour, pas une par connexion");
  } finally {
    if (avant === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = avant;
  }
});
await test("F3 : hors ligne (Mac, preversion), aucune alerte", async () => {
  resetRateLimitMemory();
  db.tables.email_log = [];
  await connexion();
  assert.equal(alertes(), 0);
});

console.log(`${reussis} reussis, ${rates} echoues`);
process.exit(rates ? 1 : 0);
