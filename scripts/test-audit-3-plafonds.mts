// Audit du 28 dec. 2026, defauts F13, F14, B21, I93, I94, I95 : le plafond du
// jour couvre Elena ET la recherche, une limite illisible arrete l'IA (jamais
// le site), la depense est lue en entier, et l'alerte de depense est
// recommencee si son e-mail n'est pas parti.
// Vraies routes, fausse base coupee a 1 000 lignes comme Supabase, faux Claude,
// faux serveur SMTP. Sans reseau ni cle.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-plafonds.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "VERCEL_ENV", "OUTLOOK_BROUILLONS_ACTIF"]) delete process.env[k];
process.env.ANTHROPIC_API_KEY = randomUUID(); // Tiree au hasard : jamais une cle dans un fichier.
process.env.TRACKING_IP_SALT = "sel-de-test";
const db = installFakeSupabase({ crm_contacts: [], claude_usage: [], chatbot_logs: [], admin_alerts: [], email_log: [] });
db.unique.admin_alerts = "key";
const panne = installerPanneLecture();
// Supabase ne rend jamais plus de 1 000 lignes a la fois.
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.origin === FAKE_SUPABASE_URL && (init?.method ?? "GET") === "GET" && Number(url.searchParams.get("limit") ?? 1e9) > 1000) url.searchParams.set("limit", "1000");
  return suite(url, init);
}) as typeof fetch;
const reponse = JSON.stringify({ found: false, answer: "", sources: [] });
db.external = (url) => (url.hostname === "api.anthropic.com" ? Response.json({ content: [{ type: "text", text: reponse }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 10 } }) : undefined);
const appels = () => db.externalCalls.filter((c) => c.url.includes("anthropic")).length;

const chatbot = await import("../app/api/chatbot/route");
const recherche = await import("../app/api/search-ia/route");
const { spentTodayUsd, recordClaudeUsage } = await import("../lib/claude/record");
const { loadClaudeUsage } = await import("../lib/claude/usage");
const { maybeSendOveruseAlert } = await import("../lib/claude/overuse-alert");
const { loadClaudeDeadlines } = await import("../lib/claude/deadlines-store");
const { supabaseService } = await import("../lib/supabase-service");
const { resetRateLimitMemory } = await import("../lib/rate-limit");
const { viderIndexContacts } = await import("../lib/ia/contacts-base");

const vrai = { ...console };
let journal: string[] = [];
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  db.tables.claude_usage = [];
  db.tables.chatbot_logs = [];
  panne.tables.clear();
  db.missing.clear();
  resetRateLimitMemory();
  viderIndexContacts();
  journal = [];
  for (const n of ["log", "info", "warn", "error"] as const) console[n] = (...a: unknown[]) => void journal.push(JSON.stringify(a));
  try { await fn(); ok++; vrai.log(`OK   ${nom}`); } catch (e) { ko++; vrai.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
const poster = (route: { POST: (r: Request) => Promise<Response> }, chemin: string, corps: object, ip: string | null = "198.51.100.7") =>
  route.POST(new Request(`https://mapaproperty.lu/api/${chemin}`, { method: "POST", headers: { "content-type": "application/json", ...(ip ? { "x-forwarded-for": ip } : {}) }, body: JSON.stringify(corps) }));
const QUESTION = "Le parking visiteurs est-il gratuit devant vos bureaux ?";
const demander = async (ip?: string | null) => {
  const avant = appels();
  const r = await poster(chatbot, "chatbot", { locale: "fr", messages: [{ role: "user", content: QUESTION }] }, ip);
  return { statut: r.status, json: (await r.json()) as { reply: string }, appels: appels() - avant };
};
const chercher = async () => {
  const avant = appels();
  const r = await poster(recherche, "search-ia", { query: "quelque chose de sympa" });
  return { statut: r.status, json: (await r.json()) as { url: string }, appels: appels() - avant };
};
const maintenant = new Date().toISOString();
const ligne = (cost_usd: number, usage: string, id: number | string = 1, created_at = maintenant) => ({ id, created_at, cost_usd, usage, request_id: `r${id}` });

await test("temoin : sous le plafond, Elena et la recherche appellent l'IA", async () => {
  assert.deepEqual([(await demander()).appels, (await chercher()).appels], [1, 1]);
});

await test("F13, B21 : la recherche s'arrete au plafond du jour, sans tomber", async () => {
  db.tables.claude_usage = [ligne(3, "recherche")];
  const r = await chercher();
  assert.deepEqual([r.statut, r.appels], [200, 0]);
  assert.match(r.json.url, /^\/biens/);
});

await test("F13, B21 : un seul plafond pour les deux, 2 $ d'Elena et 1 $ de recherche", async () => {
  db.tables.claude_usage = [ligne(2, "elena"), ligne(1, "recherche", 2)];
  assert.deepEqual([(await demander()).appels, (await chercher()).appels], [0, 0]);
  assert.match((await demander()).json.reply, /formulaire|contact/i);
  // La traduction et l'import (admin) ne comptent pas.
  db.tables.claude_usage = [ligne(50, "traduction_en"), ligne(50, "import", 2)];
  assert.deepEqual([(await demander()).appels, (await chercher()).appels], [1, 1]);
});

await test("F14, I95 : depense du jour illisible ou table absente : zero appel, reponse quand meme, ligne au journal", async () => {
  for (const mettre of [() => panne.tables.add("claude_usage"), () => db.missing.add("claude_usage")]) {
    mettre();
    const d = await demander();
    const r = await chercher();
    assert.deepEqual([d.statut, d.appels, r.statut, r.appels], [200, 0, 200, 0]);
    assert.ok(d.json.reply.length > 0);
    assert.doesNotMatch(d.json.reply, /limite|aujourd/i, "le visiteur ne lit pas une limite inventee");
    assert.ok(journal.some((l) => /depense du jour/.test(l)), "rien au journal technique");
    panne.tables.clear();
    db.missing.clear();
  }
});

await test("F14 : compteur de messages illisible, ou visiteur sans adresse : zero appel, reponse quand meme", async () => {
  for (const [mettre, ip] of [[() => panne.tables.add("chatbot_logs"), "198.51.100.8"], [() => db.missing.add("chatbot_logs"), "198.51.100.8"], [() => {}, null]] as [() => void, string | null][]) {
    mettre();
    const d = await demander(ip);
    assert.deepEqual([d.statut, d.appels], [200, 0]);
    assert.doesNotMatch(d.json.reply, /limite/i);
    panne.tables.clear();
    db.missing.clear();
  }
});

await test("I95 : la depense est lue en entier au-dela de 1 000 lignes ; un cout non enregistre compte quand meme", async () => {
  db.tables.claude_usage = Array.from({ length: 2500 }, (_, i) => ligne(0.001, "elena", i + 1));
  assert.equal(Math.round((await spentTodayUsd(["elena"]))! * 1000), 2500);
  const avant = (await spentTodayUsd(["elena"]))!;
  const sauve = db.tables.claude_usage;
  db.missing.add("claude_usage");
  await recordClaudeUsage("elena", "claude-haiku-5-5", { inputTokens: 10_000_000, outputTokens: 0 });
  db.missing.clear();
  db.tables.claude_usage = sauve;
  assert.equal(Math.round(((await spentTodayUsd(["elena"]))! - avant) * 100), 100);
});

await test("I94 : totaux de l'admin complets au-dela de 1 000 lignes ; credit illisible : rien d'affiche comme sur, erreur au journal", async () => {
  db.tables.claude_credit = [{ id: 1, amount_usd: 20, loaded_on: maintenant.slice(0, 10) }];
  db.tables.claude_usage = Array.from({ length: 2500 }, (_, i) => ligne(0.001, "traduction_en", i + 1));
  const u = await loadClaudeUsage(supabaseService(), 1);
  assert.deepEqual([u.ready, Math.round(u.todayUsd * 1000), u.translationCount], [true, 2500, 2500]);
  panne.tables.add("claude_credit");
  assert.equal((await loadClaudeUsage(supabaseService(), 1)).ready, false);
  assert.ok(journal.some((l) => /claude\/usage/.test(l)));
  journal = [];
  assert.equal((await loadClaudeDeadlines(supabaseService())).creditReady, false);
  assert.ok(journal.some((l) => /claude\/deadlines/.test(l)));
});

await test("I93, G19 : lecture en panne dite au journal ; e-mail non parti : l'alerte repart au passage suivant, puis une seule fois", async () => {
  const now = new Date();
  const usage = [ligne(2, "elena")];
  db.tables.claude_usage = usage;
  panne.tables.add("claude_usage");
  assert.equal(await maybeSendOveruseAlert(now, { force: true }), "failed");
  assert.ok(journal.some((l) => /overuse/.test(l)));
  panne.tables.clear();
  assert.equal(await maybeSendOveruseAlert(now, { force: true }), "failed", "sans messagerie, l'alerte n'est pas partie");
  assert.equal(db.tables.admin_alerts.length, 0, "verrou garde apres un echec");
  const envois: unknown[] = [];
  (createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: unknown) => void envois.push(m) });
  Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
  assert.equal(await maybeSendOveruseAlert(now, { force: true }), "sent");
  assert.equal(await maybeSendOveruseAlert(now, { force: true }), "already");
  assert.equal(envois.length, 1);
});

Object.assign(console, vrai);
console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
