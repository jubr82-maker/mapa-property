// Etape 0, phase 3 (dec. 2026) : plus aucun Mistral (offre gratuite fermee
// le 01/01/2027). Import, recherche intelligente et traduction passent par
// Claude. Sans reseau : faux service Claude.
// Lancement : node --import tsx scripts/test-etape0-sans-mistral.mts
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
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
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(join(root, dir))) {
    const p = join(dir, e);
    if (statSync(join(root, p)).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|json)$/.test(e)) out.push(p);
  }
  return out;
}

await test("aucun appel ni module Mistral dans le site (hors regle des robots d'indexation)", () => {
  assert.ok(!existsSync(join(root, "lib/mistral.ts")) && !existsSync(join(root, "lib/translate.ts")) && !existsSync(join(root, "lib/search/mistral-fallback.ts")));
  assert.ok(!existsSync(join(root, "app/admin/properties/translate-actions.ts")), "action du bouton Mistral retiree");
  const files = [...walk("app"), ...walk("lib"), ...walk("components"), "messages/fr.json", "messages/en.json", "messages/de.json"];
  const hits = files.filter((f) => f !== "lib/robots-rules.ts" && /api\.mistral\.ai|MISTRAL_API_KEY|mistralJson|translateBatch|from "@\/lib\/mistral"|from "@\/lib\/translate"/.test(read(f)));
  assert.deepEqual(hits, []);
  const visible = ["messages/fr.json", "messages/en.json", "messages/de.json", "lib/legal/rgpd.ts"].filter((f) => /mistral/i.test(read(f)));
  assert.deepEqual(visible, [], "plus aucune mention de Mistral dans les textes du site");
});
await test("reglages admin : ligne Mistral remplacee par Anthropic", () => {
  const s = read("app/admin/settings/page.tsx");
  assert.ok(!s.includes("processor_mistral") && s.includes("processor_anthropic"));
  assert.ok(JSON.parse(read("messages/fr.json")).admin_settings.processor_anthropic.includes("Anthropic"));
});
await test("bouton de traduction Mistral retire, bouton Claude (claude-sonnet-5-5) garde", () => {
  const form = read("components/admin/PropertyEditForm.tsx");
  assert.ok(!/translateFromFrench|onMistral|translatePropertyFromFrench/.test(form) && /<ClaudeTranslateButton/.test(form));
  assert.ok(/export const CLAUDE_MODEL = "claude-sonnet-5-5"/.test(read("lib/claude/pricing.ts")));
});

const db = installFakeSupabase({ claude_usage: [] });
let reply = "";
db.external = (url) => (url.hostname === "api.anthropic.com" ? new Response(JSON.stringify({ content: [{ type: "text", text: reply }], stop_reason: "end_turn", usage: { input_tokens: 300, output_tokens: 40 } }), { status: 200 }) : undefined);

await test("recherche intelligente : claude-haiku-5-5, texte masque, valeurs reverifiees", async () => {
  const { claudeSearchFallback } = await import("../lib/search/claude-fallback");
  reply = JSON.stringify({ place: "Strassen", type: "maison", transaction: "sale", budget_max: 900000, bedrooms_min: 3, surface_min: null });
  // Serie 4 (26/12) : test depasse. Avant : la phrase avec nom et e-mail
  // partait masquee. Maintenant elle est bloquee (aucun appel) ; la meme
  // recherche sans donnee personnelle part (au moins aussi strict).
  const nAvant = db.externalCalls.length;
  const bloquee = await claudeSearchFallback("je m'appelle Paul Fictif exemple142@domaine-test.lu, quelque chose de grand pres de Strassen sous 900000", undefined, { apiKey: "k" });
  assert.equal(db.externalCalls.length, nAvant, "nom et e-mail : aucun appel");
  assert.equal(bloquee.parsed, null);
  const r = await claudeSearchFallback("quelque chose de grand pres de Strassen sous 900000", undefined, { apiKey: "k" });
  const call = db.externalCalls.pop()!;
  const body = JSON.parse(call.body);
  assert.equal(body.model, "claude-haiku-5-5");
  assert.ok(!call.body.includes("exemple142@domaine-test.lu") && !call.body.includes("Paul Fictif"));
  assert.ok(r.parsed && r.parsed.places.length > 0 && r.parsed.budgetMax === 900000);
  reply = JSON.stringify({ place: "Atlantide", type: "fusee", transaction: null, budget_max: 5, bedrooms_min: null, surface_min: null });
  const none = await claudeSearchFallback("un truc sympa", undefined, { apiKey: "k" });
  assert.equal(none.parsed, null, "lieu, type et budget inventes refuses");
  const route = read("app/api/search-ia/route.ts");
  assert.ok(route.includes("claudeSearchFallback(") && route.includes('recordClaudeUsage("recherche"'));
});
await test("import d'annonce : lecture par claude-haiku-5-5, traduction par claude-sonnet-5-5, compteur", () => {
  const s = read("app/admin/properties/import-actions.ts");
  // Serie 2 (26 dec. 2026) : l'import ne traduit plus de lui-meme ; la
  // traduction (Sonnet) passe par le bouton Traduire, avec l'accord de Julien.
  assert.ok(/fonction: "import"/.test(s) && /import: \{ modele: CLAUDE_FAST_MODEL/.test(read("lib/ia/passerelle.ts")) && !/translateFields\(/.test(s));
  assert.ok(s.includes('recordClaudeUsage("import", CLAUDE_FAST_MODEL'));
  assert.ok(/traduction: \{ modele: CLAUDE_MODEL/.test(read("lib/ia/passerelle.ts")));
});
await test("off-market : traduction a l'enregistrement par Claude (Sonnet), valeurs gardees si echec", async () => {
  const { translateFields } = await import("../lib/claude/translate-fields");
  reply = JSON.stringify({ title: "Villa test", description: "Fictional description." });
  // Serie 2 (26 dec. 2026) : sans accord de Julien pour ce texte, rien ne
  // part ; l'off-market garde ses valeurs et l'ecran le dit (defaut 11).
  const avant = db.externalCalls.length;
  const bloque = await translateFields({ title: "Villa test", description: "Description fictive." }, "en", { apiKey: "k" });
  assert.ok(!bloque.ok && String(bloque.raison).startsWith("accord_"));
  assert.equal(db.externalCalls.length, avant, "aucun appel sans accord");
  process.env.CRON_SECRET ??= "secret-de-test-sans-valeur";
  const { preparerEnvoi } = await import("../lib/ia/passerelle");
  const { signerAccord } = await import("../lib/ia/accord");
  // Serie 5 (26/12) : « fictive », absent des textes du site, est masque par
  // defaut. Avant : il partait tel quel. Maintenant : Julien le declare
  // normal ("=fictive") sur l'apercu, et l'accord porte sur ce choix.
  const p = await preparerEnvoi({ fonction: "traduction", champs: { title: "Villa test", description: "Description fictive." }, masques: ["=fictive"] });
  const r = await translateFields({ title: "Villa test", description: "Description fictive.", empty: "" }, "en", { apiKey: "k", accord: p.ok ? signerAccord(p.empreinte) : null, masques: ["=fictive"] });
  assert.ok(r.ok && r.values.title === "Villa test" && !("empty" in r.values));
  assert.equal(JSON.parse(db.externalCalls.pop()!.body).model, "claude-sonnet-5-5");
  const off = read("app/admin/offmarket/actions.ts");
  assert.ok(off.includes('translateFields(fr, "en")') && off.includes('recordClaudeUsage("traduction", CLAUDE_MODEL'));
});
await test("Elena : reconnaissance par regles simples, sans reseau", () => {
  const rec = read("lib/elena/recognize.ts");
  assert.ok(!/fetch\(|callClaude|mistral/i.test(rec.replace(/\/\/.*$/gm, "")));
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
