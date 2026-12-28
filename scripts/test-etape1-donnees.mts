// Etape 1, phase 3 (dec. 2026) : empreintes avec sel secret, limites communes,
// revelation du contact, chiffrement des leads, retrait de Sentry. Le code est
// parcouru en entier : un fichier ajoute sans la bonne protection fait
// echouer ce test.
// Sans reseau. Lancement : node --import tsx scripts/test-etape1-donnees.mts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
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
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(join(root, dir))) {
    const p = join(dir, e);
    if (statSync(join(root, p)).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mjs)$/.test(p)) out.push(p);
  }
  return out;
}
const code = [...walk("app"), ...walk("components"), ...walk("lib"), "proxy.ts", "next.config.ts"];
const having = (re: RegExp) => code.filter((f) => re.test(read(f)));

await test("sel secret : lu a un seul endroit, aucun sel de secours ecrit dans le code", () => {
  assert.deepEqual(having(/mapa_default_salt/), []);
  assert.deepEqual(having(/process\.env\.TRACKING_IP_SALT/), ["lib/security/fingerprint.ts"]);
});
await test("revelation du contact : chaque composant qui l'appelle affiche Turnstile", () => {
  const callers = having(/["'`]\/api\/contact-reveal/).filter((f) => f.startsWith("components") || f.startsWith("app/["));
  assert.deepEqual(callers, ["components/contact-reveal.tsx"]);
  assert.deepEqual(callers.filter((f) => !/<Turnstile/.test(read(f))), []);
});
await test("coordonnees : aucun composant du navigateur ne les importe (type seul permis)", () => {
  const bad = having(/(^|\n)import (?!type )[^;]*from "@\/lib\/contact\/reveal-lines"/);
  assert.deepEqual(bad.sort(), ["app/api/contact-reveal/route.ts", "lib/estimation/value-opinion-pdf.ts"]);
});
await test("leads : chaque lecture du telephone ou du message passe par le dechiffrement", () => {
  const readers = having(/\.from\(["']leads["']\)/).filter((f) => /\b(phone|message)\b/.test(read(f)));
  assert.deepEqual(readers.filter((f) => !/openLead|sealLead|insertLeadWithConsent/.test(read(f))), []);
});

await test("Sentry : plus aucun fichier ni import", () => {
  assert.deepEqual(having(/@sentry\/|SENTRY_/), []);
  assert.ok(!readdirSync(root).some((f) => f.startsWith("sentry.")));
});

// --------------------------------------------------------- comportement reel
const db = installFakeSupabase({ properties: [{ id: "bien-fictif", slug: "bien-fictif", property_type: "maison", transaction: "sale", city: "Mamer", price: 1, is_published: true }], leads: [], property_views: [], tracking_events: [], offmarket_requests: [], form_events: [], chatbot_logs: [] });
const req = (path: string, body: unknown, ip = "203.0.113.9", ua = "Mozilla/5.0 (Test)", cookie = "") =>
  new Request(`https://site.test${path}`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip, "user-agent": ua, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
const setEnv = (k: string, v: string | undefined) => {
  if (v === undefined) delete process.env[k];
  else process.env[k] = v;
};
const { viewFingerprint, visitorKey, securityKey, isTrackingSaltConfigured } = await import("../lib/security/fingerprint");
const rl = await import("../lib/rate-limit");

await test("empreintes : avec sel secret, differentes si le sel change, nulles sans sel", () => {
  setEnv("TRACKING_IP_SALT", undefined);
  assert.equal(viewFingerprint("203.0.113.9", "ua"), null);
  assert.equal(visitorKey("203.0.113.9"), null);
  assert.equal(isTrackingSaltConfigured(), false);
  assert.match(securityKey("limit", "203.0.113.9"), /^[0-9a-f]{32}$/, "la protection ne s'arrete jamais");
  setEnv("TRACKING_IP_SALT", "sel-a");
  const a = viewFingerprint("203.0.113.9", "ua");
  assert.match(String(a), /^v2[0-9a-f]{30}$/);
  setEnv("TRACKING_IP_SALT", "sel-b");
  assert.notEqual(viewFingerprint("203.0.113.9", "ua"), a);
});
await test("suivi : sans sel ou sans cookie d'accord rien n'est ecrit ; avec les deux la vue porte l'empreinte v2", async () => {
  const { POST: track } = await import("../app/api/track/route");
  const { POST: view } = await import("../app/api/track-view/route");
  const ev = { session_id: "s1", event_type: "property_view", event_data: { property_id: "bien-fictif" } };
  // Audit du 28 dec. 2026 (F29) : le cookie de suivi, pose apres l'accord, est exige.
  const essai = async (cookie: string) => {
    rl.resetRateLimitMemory();
    assert.equal((await track(req("/api/track", ev, undefined, undefined, cookie))).status, 200);
    rl.resetRateLimitMemory(); // autre instance : la meme vue est rejugee
    assert.equal((await view(req("/api/track-view", { propertyId: "bien-fictif" }, undefined, undefined, cookie))).status, 200);
  };
  setEnv("TRACKING_IP_SALT", undefined);
  await essai("mp_sess=s1");
  assert.deepEqual([db.tables.property_views.length, db.tables.tracking_events.length], [0, 0]);
  setEnv("TRACKING_IP_SALT", "sel-de-test");
  await essai("");
  assert.deepEqual([db.tables.property_views.length, db.tables.tracking_events.length], [0, 0]);
  await essai("mp_sess=s1");
  assert.equal(db.tables.property_views.length, 2);
  assert.ok(db.tables.property_views.every((r) => String(r.visitor_hash).startsWith("v2")));
  assert.equal(db.tables.property_views[0].visitor_hash, db.tables.property_views[1].visitor_hash);
});
await test("limite commune : deux instances partagent le compteur de la base", async () => {
  const counts = new Map<string, number>();
  db.rpc.rate_limit_hit = (a) => {
    const n = (counts.get(String(a.p_key)) ?? 0) + 1;
    counts.set(String(a.p_key), n);
    return [{ allowed: n <= Number(a.p_max), remaining: Math.max(0, Number(a.p_max) - n), reset_in_ms: 1000 }];
  };
  rl.resetRateLimitMemory();
  const opt = { windowMs: 60_000, max: 3, namespace: "essai" };
  for (let i = 0; i < 3; i++) assert.equal((await rl.hitLimit("x", opt)).ok, true);
  rl.resetRateLimitMemory(); // seconde instance : memoire vide
  assert.equal((await rl.hitLimit("x", opt)).ok, false);
  assert.ok([...counts.keys()].every((k) => !k.includes("203.") && /^essai:[0-9a-f]{32}$/.test(k)));
});
await test("limite commune absente (SQL 45 non execute) : la memoire continue, sans insister", async () => {
  delete db.rpc.rate_limit_hit;
  rl.resetRateLimitMemory();
  db.calls.length = 0;
  const opt = { windowMs: 60_000, max: 2, namespace: "repli" };
  assert.deepEqual([(await rl.hitLimit("y", opt)).ok, (await rl.hitLimit("y", opt)).ok, (await rl.hitLimit("y", opt)).ok], [true, true, false]);
  assert.equal(db.calls.filter((c) => c === "rpc:rate_limit_hit").length, 1);
});
await test("limite commune : toutes les portes publiques l'utilisent (audience exceptee)", () => {
  const local = having(/shared: false/).sort();
  assert.deepEqual(local, ["app/api/csp-report/route.ts", "app/api/track-view/route.ts", "app/api/track/route.ts", "app/l/[code]/route.ts", "lib/tracking/vue-bien.ts"]);
  assert.deepEqual(having(/[^t] rateLimit\(req/).filter((f) => f.startsWith("app/")), [], "appel sans await");
});

const { POST: reveal } = await import("../app/api/contact-reveal/route");
await test("revelation du contact : refusee sans jeton, avec un mauvais jeton, acceptee avec un bon", async () => {
  rl.resetRateLimitMemory();
  setEnv("TURNSTILE_SECRET_KEY", "fausse-cle");
  db.external = (url, init) => (url.hostname === "challenges.cloudflare.com" ? new Response(JSON.stringify({ success: String(init?.body).includes("response=bon-jeton") })) : undefined);
  assert.equal((await reveal(req("/api/contact-reveal", {}))).status, 403);
  assert.equal((await reveal(req("/api/contact-reveal", { token: "mauvais" }))).status, 403);
  const ok = await reveal(req("/api/contact-reveal", { token: "bon-jeton" }));
  assert.equal(ok.status, 200);
  assert.equal(((await ok.json()) as { lines: unknown[] }).lines.length, 4);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.equal((await reveal(req("/api/contact-reveal", { token: "bon-jeton" }, "203.0.113.9", "curl/8"))).status, 403);
});
await test("revelation du contact : cle Turnstile absente en production = refus", async () => {
  setEnv("TURNSTILE_SECRET_KEY", undefined);
  setEnv("NODE_ENV", "production");
  assert.equal((await reveal(req("/api/contact-reveal", { token: "bon-jeton" }))).status, 403);
  setEnv("NODE_ENV", undefined);
});

const { sealLead, openLead, LEAD_LOCKED } = await import("../lib/security/lead-crypto");
const key = randomBytes(32).toString("base64");
await test("leads : rien ne change sans la cle ; chiffres avec ; anciennes lignes toujours lisibles", () => {
  const row = { email: "exemple161@domaine-test.lu", phone: "+352 000 000 000", message: "f1: message invente" };
  setEnv("FIELD_ENCRYPTION_KEY", undefined);
  assert.equal(sealLead(row), row);
  setEnv("FIELD_ENCRYPTION_KEY", key);
  const sealed = sealLead(row);
  assert.ok(sealed.phone.startsWith("f1:") && !sealed.phone.includes("000") && !sealed.message.includes("invente"));
  // Barriere IA (15 dec. 2026) : l'e-mail aussi est chiffre ; empreinte h1:
  // pour la recherche exacte, retiree a la lecture.
  assert.ok(sealed.email.startsWith("f1:") && !sealed.email.includes("domaine-test"));
  assert.ok(String((sealed as Record<string, unknown>).empreinte_email).startsWith("h1:"));
  assert.deepEqual(openLead(sealed), row);
  assert.deepEqual(openLead(row), row, "ligne en clair");
  assert.throws(() => assert.equal(openLead({ ...sealed, phone: sealed.message }).phone, row.message), "champ deplace illisible");
  setEnv("FIELD_ENCRYPTION_KEY", undefined);
  assert.equal(openLead(sealed).phone, LEAD_LOCKED);
});
await test("leads : formulaire de contact chiffre en base, puis export admin en clair", async () => {
  setEnv("FIELD_ENCRYPTION_KEY", key);
  rl.resetRateLimitMemory();
  const { POST: contact } = await import("../app/api/contact/route");
  const r = await contact(req("/api/contact", { email: "exemple161@domaine-test.lu", name: "Clientine Fictive", phone: "+352 621 000 001", message: "Texte inventé", rgpd_consent: true }));
  assert.equal(r.status, 200);
  const saved = db.tables.leads[0];
  assert.ok(String(saved.phone).startsWith("f1:") && String(saved.message).startsWith("f1:"));
  db.tables.leads.push({ id: "00000000-0000-4000-8000-0000000000b2", created_at: new Date().toISOString(), email: "exemple163@domaine-test.lu", phone: "+352 333", message: "Ancien en clair", first_name: "Ancien" });
  as("admin");
  const { exportLead } = await import("../app/admin/leads/actions");
  saved.id = "00000000-0000-4000-8000-0000000000b1";
  // Audit du 28 dec. 2026 (A31) : sans journal, rien ne sort ; avec lui, une ligne par export, sans donnee.
  const sansTrace = (await exportLead(String(saved.id))) as { ok: boolean; data?: unknown };
  assert.deepEqual([sansTrace.ok, "data" in sansTrace], [false, false], "aucun export sans trace");
  const traces: Record<string, unknown>[] = [];
  db.rpc.security_journal_add = (a) => (traces.push(a), null);
  const out = (await exportLead(String(saved.id))) as { ok: boolean; data?: { lead: Record<string, unknown> } };
  assert.equal(out.ok, true);
  assert.equal(out.data?.lead.phone, "+352 621 000 001");
  const old = (await exportLead("00000000-0000-4000-8000-0000000000b2")) as { data?: { lead: Record<string, unknown> } };
  assert.equal(old.data?.lead.message, "Ancien en clair");
  assert.deepEqual(traces.map((a) => [a.p_action, a.p_detail, a.p_target_type, a.p_target_id]), ["b1", "b2"].map((n) => ["export", "file_json", "leads", `00000000-0000-4000-8000-0000000000${n}`]));
  assert.ok(!/621 000 001|Clientine|Ancien|exemple16/.test(JSON.stringify(traces)));
  delete db.rpc.security_journal_add;
  setEnv("FIELD_ENCRYPTION_KEY", undefined);
});
await test("purges : les fonctions SQL sont appelees par la tache de nuit, absentes sans erreur", async () => {
  const { purgeExpiredRows } = await import("../lib/pilotage/retention");
  let r = await purgeExpiredRows();
  assert.ok(r.ok && r.detail.includes("elena_purge_logs:absente"));
  db.rpc.elena_purge_logs = () => 7;
  db.rpc.rate_limits_purge = () => 3;
  r = await purgeExpiredRows();
  assert.ok(r.detail.includes("elena_purge_logs:7") && r.detail.includes("rate_limits_purge:3"));
});

console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
