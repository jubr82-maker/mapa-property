// Etape 0, phase 2 (dec. 2026) : Elena sur Claude (claude-haiku-5-5),
// masquage des donnees personnelles dans les 3 langues, limites, garde-fous
// contre les reponses inventees, questions sans bonne reponse, bulle vide.
// Sans reseau : faux service Claude et fausse base en memoire.
// Lancement : node --import tsx scripts/test-etape0-elena.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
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

const db = installFakeSupabase({ claude_usage: [], elena_unanswered: [] });
const { maskPii } = await import("../lib/security/mask-pii");
const { conversationLimit, overDailyBudget, ELENA_MAX_MESSAGE_CHARS, ELENA_MAX_CONVERSATION_MESSAGES, ELENA_DAILY_BUDGET_USD, ELENA_DAILY_MESSAGES_PER_VISITOR } = await import("../lib/elena/limits");
const { askClaude, checkAnswer, numbersIn, elenaSystem } = await import("../lib/elena/claude-answer");
const { FILE_ENTRIES } = await import("../lib/elena/qa");
const { elenaRespond } = await import("../lib/elena/respond");
const { recognizeEntry, recognizeByRules } = await import("../lib/elena/recognize");
const { unansweredRow, recordUnanswered } = await import("../lib/elena/unanswered");
const { replyText } = await import("../lib/chatbot/reply");
process.env.TRACKING_IP_SALT = "sel-de-test";
const { visitorKey } = await import("../lib/security/fingerprint");
const { claudeCostUsd } = await import("../lib/claude/pricing");

// ------------------------------------------------------------ masquage
await test("masquage FR : e-mail, telephone, adresse, IBAN, nom", () => {
  const m = maskPii("Bonjour, je m'appelle Jeanne Fictive, mail exemple158@domaine-test.lu, tel +352 621 000 000, j'habite 12 rue des Exemples, L-1234 Luxembourg, IBAN LU28 0019 4006 4475 0000");
  for (const leak of ["Jeanne", "Fictive", "exemple158", "621 000 000", "rue des Exemples", "LU28"]) assert.ok(!m.includes(leak), `fuite : ${leak} dans ${m}`);
  for (const tag of ["[nom]", "[email]", "[téléphone]", "[adresse]", "[iban]"]) assert.ok(m.includes(tag), `${tag} absent de ${m}`);
  assert.ok(maskPii("Mon nom est Testeur").includes("[nom]"));
  assert.ok(maskPii("Numéro de compte 1234-5678-9012").includes("[iban]"));
});
await test("masquage EN : my name is, telephone, adresse", () => {
  const m = maskPii("Hi, my name is John Placeholder, call me on 0044 20 0000 0000, I live at 221B Example Street");
  for (const leak of ["John", "Placeholder", "0000 0000", "Example Street"]) assert.ok(!m.includes(leak), `fuite : ${leak} dans ${m}`);
  assert.ok(m.includes("[nom]") && m.includes("[téléphone]") && m.includes("[adresse]"));
  assert.ok(maskPii("I'm called Testy").includes("[nom]"));
});
await test("masquage DE : ich heiße, mein Name ist, Strasse, Kontonummer", () => {
  const m = maskPii("Guten Tag, ich heiße Anna Beispiel, ich wohne in der Musterstraße 12, 3450 Dudelange. Kontonummer 1234567890123");
  for (const leak of ["Anna", "Beispiel", "Musterstraße", "1234567890123"]) assert.ok(!m.includes(leak), `fuite : ${leak} dans ${m}`);
  assert.ok(m.includes("[nom]") && m.includes("[adresse]") && m.includes("[iban]"));
  assert.ok(maskPii("Mein Name ist Fiktiv").includes("[nom]"));
  assert.ok(maskPii("ich heisse Muster").includes("[nom]"));
});
await test("masquage : prix, surfaces et questions ordinaires intacts", () => {
  for (const s of ["Je cherche un appartement à 750 000 € de 120 m2", "budget 1 250 000 euros", "Quels sont vos honoraires ?", "Haus in Esch für 900.000 €", "3 bedrooms under 2 500 EUR"]) assert.equal(maskPii(s), s);
});

await test("masquage : fixe a 6 chiffres, « I'm », « ich bin », « je suis » suivis d'un nom", () => {
  assert.equal(maskPii("appelez le 51 23 45"), "appelez le [téléphone]");
  assert.equal(maskPii("I'm Anna Fictive"), "I'm [nom]");
  assert.equal(maskPii("ich bin Peter Muster"), "ich bin [nom]");
  assert.equal(maskPii("Je suis Marie Inventee"), "Je suis [nom]");
  for (const s of ["I'm interested in a flat", "je suis intéressé", "Ich bin Käufer", "budget 12 500", "750 000 €"]) assert.equal(maskPii(s), s);
});
await test("limite de 40 messages par jour : bouton vers le formulaire de contact", () => {
  const route = read("app/api/chatbot/route.ts");
  const i = route.indexOf('reply: t("rate_limit_reached")');
  assert.ok(i > 0 && route.slice(i, i + 200).includes("/contact`, label: t(\"limit_contact_button\")"));
});

// ------------------------------------------------------------ limites
await test("limites : 500 caracteres, 20 messages, 40 par jour, 3 dollars", () => {
  assert.equal(ELENA_MAX_MESSAGE_CHARS, 500);
  assert.equal(ELENA_MAX_CONVERSATION_MESSAGES, 20);
  assert.equal(ELENA_DAILY_MESSAGES_PER_VISITOR, 40);
  assert.equal(ELENA_DAILY_BUDGET_USD, 3);
  assert.equal(conversationLimit("x".repeat(501), 1), "message_too_long");
  assert.equal(conversationLimit("x".repeat(500), 20), null);
  assert.equal(conversationLimit("bonjour", 21), "conversation_full");
  assert.equal(overDailyBudget(3), true);
  assert.equal(overDailyBudget(2.99), false);
  // Audit F14 : depense inconnue, aucun appel (avant : l'appel passait).
  assert.equal(overDailyBudget(null), true);
});
await test("limite par visiteur : aucune adresse IP en clair (empreinte salee)", () => {
  const k = visitorKey("203.0.113.7")!;
  assert.match(k, /^[0-9a-f]{32}$/);
  assert.ok(!k.includes("203"));
  const route = read("app/api/chatbot/route.ts");
  assert.ok(route.includes("visitorKey(ip)"));
  assert.ok(read("lib/rate-limit.ts").includes('securityKey("limit", value)'));
});

// ------------------------------------------------------------ Claude
const ctx = {
  entries: FILE_ENTRIES,
  faqs: [{ id: "f1", question: "Quels documents pour vendre ?", answer: "Le passeport énergétique et le titre de propriété." }],
  properties: [{ id: "p1", title: "Maison fictive à Testville", type: "maison", transaction: "sale", place: "Testville, Luxembourg", price: "850 000 €", surface: 140, bedrooms: 3, href: "/fr/biens/maison-fictive" }],
};
let claudeReply = "";
db.external = (url) => {
  if (url.hostname !== "api.anthropic.com") return undefined;
  return new Response(JSON.stringify({ content: [{ type: "text", text: claudeReply }], stop_reason: "end_turn", usage: { input_tokens: 9000, output_tokens: 80 } }), { status: 200 });
};

// Serie 4 (26/12) : test depasse. Avant : la question avec nom et e-mail
// partait masquee ([nom], [email]). Maintenant les barrieres la bloquent :
// aucun appel. Au moins aussi strict ; modele et en-tetes restent controles
// sur une question sans donnee personnelle.
await test("appel Claude : modele claude-haiku-5-5, en-tetes neutres, question masquee", async () => {
  claudeReply = JSON.stringify({ found: true, answer: "Il faut le passeport énergétique et le titre de propriété.", sources: ["F:f1"] });
  const avant = db.externalCalls.filter((c) => c.url.includes("anthropic")).length;
  const bloquee = await askClaude("Je m'appelle Paul Fictif, exemple142@domaine-test.lu. Quels documents pour vendre ?", [], "fr", ctx, { apiKey: "fausse-cle" });
  assert.equal(bloquee.kind, "unavailable");
  assert.equal(db.externalCalls.filter((c) => c.url.includes("anthropic")).length, avant, "aucun appel avec nom et e-mail");
  const r = await askClaude("Quels documents pour vendre ?", [], "fr", ctx, { apiKey: "fausse-cle" });
  assert.equal(r.kind, "answer");
  const call = db.externalCalls.filter((c) => c.url.includes("anthropic")).pop()!;
  const body = JSON.parse(call.body);
  assert.equal(body.model, "claude-haiku-5-5");
  assert.deepEqual(Object.keys(call.headers).sort(), ["anthropic-version", "content-type", "x-api-key"]);
  assert.ok(!call.body.includes("exemple142@domaine-test.lu") && !call.body.includes("Paul Fictif"), "donnees personnelles envoyees");
  assert.ok(!/MAPA|Brebion/i.test(JSON.stringify(call.headers)));
});
await test("Claude n'invente jamais un prix : nombre absent des sources = reponse refusee", async () => {
  claudeReply = JSON.stringify({ found: true, answer: "La maison coûte 790 000 €.", sources: ["P:p1"] });
  const r = await askClaude("Combien coute la maison ?", [], "fr", ctx, { apiKey: "k" });
  assert.equal(r.kind, "not_found");
  claudeReply = JSON.stringify({ found: true, answer: "La maison fictive à Testville est proposée à 850 000 €, 140 m2, 3 chambres.", sources: ["P:p1"] });
  const ok = await askClaude("Combien coute la maison ?", [], "fr", ctx, { apiKey: "k" });
  assert.equal(ok.kind, "answer");
  assert.deepEqual(numbersIn("1.250.000 € et 3,5 %"), ["1250000", "3.5"]);
});
await test("reponse citant une entree validee avec un chiffre invente : texte exact de l'entree", async () => {
  const e = FILE_ENTRIES.find((x) => !x.isTemplate && /\d/.test(x.answer.fr))!;
  const checked = checkAnswer({ found: true, answer: "Cela prend 999 jours.", sources: [e.id] }, ctx, "fr");
  assert.equal(checked.ok, false);
  assert.equal((checked as { fallbackEntryId: string | null }).fallbackEntryId, e.id);
});
await test("pas d'information : found=false, source inconnue ou JSON invalide", async () => {
  for (const reply of [JSON.stringify({ found: false, answer: "", sources: [] }), JSON.stringify({ found: true, answer: "Oui.", sources: ["E999"] }), "texte libre"]) {
    claudeReply = reply;
    const r = await askClaude("Question imprevue", [], "fr", ctx, { apiKey: "k" });
    assert.ok(r.kind === "not_found" || r.kind === "unavailable", reply);
  }
});
await test("consigne : uniquement le contenu valide, aucun nom de l'agence ni de personne", () => {
  const sys = elenaSystem(ctx, "de");
  assert.ok(sys.includes("Answer ONLY with information written in the SOURCES"));
  assert.ok(sys.includes("found=false"));
  assert.ok(sys.includes("[F:f1]") && sys.includes("[P:p1]") && sys.includes("[PAGE:/contact]"));
});
await test("cout : Haiku 5.5 a 0,10 $ et 0,50 $ par million de jetons", () => {
  assert.equal(Number(claudeCostUsd(1_000_000, 1_000_000, "claude-haiku-5-5").toFixed(2)), 0.6);
});

await test("pages publiques : leur contenu publie est une source citable", () => {
  const sys = elenaSystem({ ...ctx, pages: [{ path: "/legal/honoraires", text: "Mandat exclusif : 3 % du prix net vendeur." }] }, "fr");
  assert.ok(sys.includes("[PAGE:/legal/honoraires] Mandat exclusif : 3 % du prix net vendeur."));
  const ok = checkAnswer({ found: true, answer: "Le mandat exclusif est a 3 %.", sources: ["PAGE:/legal/honoraires"] }, { ...ctx, pages: [{ path: "/legal/honoraires", text: "Mandat exclusif : 3 % du prix net vendeur." }] }, "fr");
  assert.equal(ok.ok, true);
  assert.ok(read("app/api/chatbot/route.ts").includes("INTENT_PAGES[k].path"));
});
// ------------------------------------------------------------ parcours Elena
const props = [{ id: "a", slug: "x", country: "Luxembourg", city: "Testville", transaction: "sale", property_type: "maison", price: 850000, bedrooms: 3, surface: 140, title_fr: "Maison fictive", cover_url: null }];
const base = { entries: FILE_ENTRIES, properties: props, recognize: recognizeEntry, locked: () => null, priceLabel: () => "850 000 €" };
await test("question reconnue par regles : texte exact, sans appel a Claude", async () => {
  const e = FILE_ENTRIES.find((x) => x.id === "E002")!;
  assert.equal(recognizeByRules(e.question.fr, FILE_ENTRIES), "E002");
  let called = false;
  const r = await elenaRespond(e.question.fr, "fr", { ...base, generate: async () => { called = true; return null; } });
  assert.equal(r.reply, e.answer.fr);
  assert.equal(called, false);
});
await test("question inconnue : Claude repond depuis les sources ; sinon entree par defaut et formulaire", async () => {
  const r = await elenaRespond("Le parking visiteurs est-il gratuit devant vos bureaux ?", "fr", { ...base, generate: async () => ({ text: "Il faut le passeport énergétique.", entryIds: [], propertyIds: [], pagePaths: [] }) });
  assert.equal(r.engine, "claude");
  assert.equal(r.answered, true);
  const none = await elenaRespond("Le parking visiteurs est-il gratuit devant vos bureaux ?", "fr", { ...base, generate: async () => null });
  assert.equal(none.entryId, "E095");
  assert.equal(none.offerContact, true);
  assert.equal(none.answered, false);
});
await test("questions sans bonne reponse : notees masquees, avec date et langue", async () => {
  const row = await unansweredRow("Je m'appelle Jean Fictif, quel est le prix au m2 à Testville ? exemple159@domaine-test.lu", "de");
  assert.equal(row.locale, "de");
  assert.ok(!row.question_masked.includes("Jean") && !row.question_masked.includes("@"));
  await recordUnanswered("Question inventée, mon nom est Testeur", "fr");
  const saved = db.tables.elena_unanswered.pop()!;
  assert.ok(String(saved.question_masked).includes("[nom]") && saved.created_at);
});
await test("journal d'Elena : question masquee avant enregistrement", () => {
  const route = read("app/api/chatbot/route.ts");
  // Audit B12 : nettoyage de la passerelle (plus fort que maskPii seul) ; la
  // route est executee dans scripts/test-audit-3-journal.mts.
  assert.ok(route.includes("await texteSansPersonne(entry.question)") && route.includes("answer: maskPii(entry.answer)"));
  assert.ok(route.includes("recordUnanswered(lastUser, locale)"));
  assert.ok(route.includes('recordClaudeUsage("elena", CLAUDE_FAST_MODEL'));
  // Audit F13 : plafond commun, route executee dans scripts/test-audit-3-plafonds.mts.
  assert.ok(route.includes("const depense = await spentTodayUsd(USAGES_VISITEURS);") && route.includes("if (overDailyBudget(depense)) {"));
});
await test("admin : page « Questions sans bonne réponse » et bouton de reponse validee", () => {
  const page = read("app/admin/elena-questions/page.tsx");
  assert.ok(page.includes("requireAdminPage()") && page.includes("question_masked") && page.includes("/admin/faq/new?page=elena"));
  assert.ok(read("app/admin/elena-questions/actions.ts").includes("assertAdminAction()"));
  assert.equal(JSON.parse(read("messages/fr.json")).admin_elena_questions.draft, "Rédiger une réponse validée");
});
await test("bulle d'Elena jamais vide (reponse d'erreur sans texte)", () => {
  const texts = { rate: "limite", error: "erreur" };
  assert.equal(replyText(undefined, 429, texts), "limite");
  assert.equal(replyText("", 500, texts), "erreur");
  assert.equal(replyText("  ", 200, texts), "erreur");
  assert.equal(replyText("Bonjour", 200, texts), "Bonjour");
  assert.ok(read("components/chatbot/ChatbotPanel.tsx").includes("replyText(json?.reply, res.status"));
});
await test("aucun appel reseau reel (seuls les faux services ont repondu)", () => {
  assert.ok(db.blocked.every((o) => o !== "https://api.anthropic.com"));
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
