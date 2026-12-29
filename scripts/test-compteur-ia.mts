// Compteur de consommation de l'IA (nuit du 29 dec. 2026).
//   a) les petits montants se voient (avant : « 0 $ » sous un demi-centime) ;
//   b) un appel arrete par le delai est compte par estimation ;
//   c) une connexion impossible ou un envoi bloque ne compte rien.
// Sans reseau : faux appels en memoire. Lancement : pnpm test:compteur-ia
import { strict as assert } from "node:assert";

const { formatUsd } = await import("../lib/claude/budget");
const { claudeCostUsd, CLAUDE_FAST_MODEL } = await import("../lib/claude/pricing");
const { callClaudeMessages } = await import("../lib/claude/client");
const { summarize } = await import("../lib/claude/usage");

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
const net = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const demande: Parameters<typeof callClaudeMessages>[0] = { model: CLAUDE_FAST_MODEL as "claude-haiku-5-5", system: "Consigne de test.", messages: [{ role: "user" as const, content: "Question de test." }], maxTokens: 100 };

await test("montants ronds : affichage inchange", () => {
  assert.equal(net(formatUsd(0)), "0 $");
  assert.equal(net(formatUsd(200)), "200 $");
  assert.equal(net(formatUsd(12.34)), "12,34 $");
  assert.equal(net(formatUsd(0.25)), "0,25 $");
});
await test("une question a Elena (6 000 jetons lus, 200 ecrits) ne s'affiche plus « 0 $ »", () => {
  const usd = claudeCostUsd(6000, 200, CLAUDE_FAST_MODEL);
  assert.ok(usd > 0 && usd < 0.005);
  assert.equal(net(formatUsd(usd)), "0,0007 $");
  assert.equal(net(formatUsd(0.00001)), "< 0,0001 $");
});
await test("dix petites questions font bouger le total du mois", () => {
  const now = new Date("2026-12-29T12:00:00Z");
  const lignes = Array.from({ length: 10 }, (_, i) => ({ created_at: `2026-12-29T10:0${i}:00Z`, cost_usd: 0.0007, request_id: `appel-${i}`, usage: "elena" }));
  const s = summarize(lignes, null, now, null);
  assert.equal(s.monthCount, 10);
  assert.equal(net(formatUsd(s.monthUsd)), "0,0070 $");
});
await test("delai depasse : l'appel est compte par estimation", async () => {
  const r = await callClaudeMessages({ ...demande, timeoutMs: 10 }, {
    apiKey: "cle-de-test-factice",
    fetcher: (_url, init) => new Promise((_, rejeter) => init.signal?.addEventListener("abort", () => rejeter(new Error("arret")))),
  });
  assert.ok(!r.ok && r.code === "network");
  assert.ok(r.usage.inputTokens > 0);
  assert.equal(r.usage.outputTokens, 0);
});
await test("connexion impossible : rien a compter", async () => {
  const r = await callClaudeMessages(demande, { apiKey: "cle-de-test-factice", fetcher: async () => { throw new Error("pas de reseau"); } });
  assert.deepEqual(r, { ok: false, code: "network", usage: { inputTokens: 0, outputTokens: 0 } });
});
await test("reponse en erreur mais facturee : les jetons rendus sont comptes", async () => {
  const r = await callClaudeMessages(demande, { apiKey: "cle-de-test-factice", fetcher: async () => new Response(JSON.stringify({ content: [{ type: "text", text: "debut" }], stop_reason: "max_tokens", usage: { input_tokens: 40, cache_read_input_tokens: 5, output_tokens: 100 } }), { status: 200 }) });
  assert.ok(!r.ok && r.code === "incomplete");
  assert.deepEqual(r.usage, { inputTokens: 45, outputTokens: 100 });
});

console.log(`\n${ok} OK, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
