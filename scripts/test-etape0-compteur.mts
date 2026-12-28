// Etape 0, phase 4 (dec. 2026) : compteur Claude par usage et alerte de
// surconsommation (bandeau rouge ET e-mail). Sans reseau.
// Lancement : node --import tsx scripts/test-etape0-compteur.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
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

delete process.env.SMTP_HOST;
const db = installFakeSupabase({ claude_usage: [], admin_alerts: [], email_log: [] });
db.unique.admin_alerts = "key";
const { usageGroup, spendByUsage, overuseCheck, OVERUSE_MIN_USD } = await import("../lib/claude/spend");
const { recordClaudeUsage } = await import("../lib/claude/record");
const { maybeSendOveruseAlert, overuseEmail } = await import("../lib/claude/overuse-alert");

const now = new Date("2026-12-06T15:00:00Z");
const daysAgo = (d: number, h = 12) => new Date(Date.UTC(2026, 11, 6 - d, h)).toISOString();

await test("usages regroupes : Elena, traduction (en, de, off-market), import, recherche", () => {
  assert.equal(usageGroup("elena"), "elena");
  assert.equal(usageGroup("traduction_en"), "traduction");
  assert.equal(usageGroup("traduction"), "traduction");
  assert.equal(usageGroup("import"), "import");
  assert.equal(usageGroup("recherche"), "recherche");
  assert.equal(usageGroup("xyz"), "autre");
});
await test("depense du jour et du mois par usage", () => {
  const s = spendByUsage([
    { created_at: daysAgo(0), cost_usd: 0.5, usage: "elena" },
    { created_at: daysAgo(0), cost_usd: "0.25", usage: "traduction_de" },
    { created_at: daysAgo(3), cost_usd: 1, usage: "import" },
    { created_at: "2026-11-30T12:00:00Z", cost_usd: 9, usage: "elena" },
  ], now);
  assert.equal(s.today.elena, 0.5);
  assert.equal(s.today.traduction, 0.25);
  assert.equal(s.month.import, 1);
  assert.equal(s.month.elena, 0.5, "le mois precedent n'est pas compte");
  assert.equal(s.todayUsd, 0.75);
});
await test("alerte : jour > 3 fois la moyenne des 7 jours precedents", () => {
  const hist = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ created_at: daysAgo(d), cost_usd: 0.4, usage: "elena" }));
  assert.equal(overuseCheck([...hist, { created_at: daysAgo(0), cost_usd: 1.3, usage: "elena" }], now).alert, true);
  assert.equal(overuseCheck([...hist, { created_at: daysAgo(0), cost_usd: 1.1, usage: "elena" }], now).alert, false);
  assert.equal(overuseCheck([{ created_at: daysAgo(0), cost_usd: OVERUSE_MIN_USD / 2, usage: "elena" }], now).alert, false, "jamais pour quelques centimes");
});
await test("enregistrement : usage, modele, jetons, cout en dollars ; jamais le contenu", async () => {
  await recordClaudeUsage("elena", "claude-haiku-5-5", { inputTokens: 10000, outputTokens: 200 });
  const r = db.tables.claude_usage.at(-1)!;
  assert.equal(r.usage, "elena");
  assert.equal(r.model, "claude-haiku-5-5");
  assert.equal(r.input_tokens, 10000);
  assert.equal(Number(r.cost_usd), 0.0011);
  assert.ok("cost_eur" in r);
  assert.deepEqual(Object.keys(r).filter((k) => /text|content|message|question|answer/.test(k)), []);
});
await test("alerte par e-mail : une seule fois par jour, verrou en base", async () => {
  db.tables.claude_usage = [
    ...[1, 2, 3, 4, 5, 6, 7].map((d) => ({ created_at: daysAgo(d), cost_usd: 0.2, usage: "elena" })),
    { created_at: daysAgo(0, 10), cost_usd: 2, usage: "elena" },
  ];
  // Audit I93 : sans messagerie, l'alerte n'est pas notee « envoyee ».
  assert.equal(await maybeSendOveruseAlert(now, { force: true }), "failed");
  assert.ok(db.tables.email_log.some((e) => e.kind === "claude_overuse" && e.success === false), "envoi tente et journalise");
  assert.equal(db.tables.admin_alerts.length, 0);
  const envois: unknown[] = [];
  (createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: unknown) => void envois.push(m) });
  Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
  assert.equal(await maybeSendOveruseAlert(now, { force: true }), "sent");
  assert.equal(envois.length, 1);
  assert.equal(await maybeSendOveruseAlert(now, { force: true }), "already");
  assert.equal(db.tables.admin_alerts.filter((a) => String(a.key).startsWith("claude_overuse:")).length, 1);
  const mail = overuseEmail(overuseCheck(db.tables.claude_usage as never, now), db.tables.claude_usage as never, now);
  assert.ok(!/[–—]/.test(mail.subject + mail.text));
});
await test("accueil admin : bandeau d'alerte forte (independant de l'e-mail), budget restant, jour et mois par usage", () => {
  const home = read("app/admin/page.tsx");
  assert.ok(home.includes("<ClaudeOveruseBanner") && home.includes("<ClaudeSpendPanel"));
  const c = read("components/admin/ClaudeSpend.tsx");
  assert.ok(c.includes("<Alerte forte data-claude-overuse>") && c.includes("usage.byUsage.todayUsd") && c.includes("usage.budget.usd - usage.byUsage.monthUsd"));
  const fr = JSON.parse(read("messages/fr.json")).admin_claude_spend;
  assert.equal(fr.remaining, "Budget du mois restant");
});
await test("chaque appel a Claude est compte (Elena, traduction, import, recherche)", () => {
  assert.ok(read("app/api/chatbot/route.ts").includes('recordClaudeUsage("elena"'));
  assert.ok(read("app/api/search-ia/route.ts").includes('recordClaudeUsage("recherche"'));
  assert.ok(read("app/admin/properties/import-actions.ts").includes('recordClaudeUsage("import"'));
  assert.ok(read("app/admin/offmarket/actions.ts").includes('recordClaudeUsage("traduction"'));
  assert.ok(read("app/admin/properties/claude-actions.ts").includes("usage: `traduction_${o.lang}`"));
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
