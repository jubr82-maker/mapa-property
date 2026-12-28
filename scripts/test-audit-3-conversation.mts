// Audit du 28 dec. 2026, defaut B10 : apres une reponse d'Elena qui donne
// l'adresse de l'agence, ou apres un message bloque, la question suivante
// part. Seul le tour en cause est ecarte ; la question du moment, elle, reste
// bloquee si elle contient une donnee personnelle.
// Personnes et numeros inventes, fausse base et faux Claude, sans reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-conversation.mts
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";

const db = installFakeSupabase({ crm_contacts: [{ id: "1", prenom: "Oskar", nom: "Kronsteg" }] });
const { askClaude } = await import("../lib/elena/claude-answer");
const ctx = { entries: [], faqs: [{ id: "f1", question: "Quels documents pour vendre ?", answer: "Le passeport énergétique." }], properties: [] };
const corps: string[] = [];
db.external = ((url: URL, init?: RequestInit) => {
  if (url.hostname !== "api.anthropic.com") return undefined;
  corps.push(String(init?.body ?? ""));
  return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ found: true, answer: "Le passeport énergétique.", sources: ["F:f1"] }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
}) as never;

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
type Tour = { role: "user" | "assistant"; content: string };
const demander = async (question: string, avant: Tour[]) => {
  corps.length = 0;
  const r = await askClaude(question, avant, "fr", ctx, { apiKey: "cle-de-test-sans-valeur" });
  return { r, messages: corps.length ? (JSON.parse(corps[0]) as { messages: Tour[] }).messages : null };
};

await test("Elena a donne l'adresse de l'agence : la question suivante part", async () => {
  const { r, messages } = await demander("Quels documents pour vendre ?", [
    { role: "user", content: "Où est votre bureau ?" },
    { role: "assistant", content: "Notre bureau est au 26 Rue du Commerce, L-3450 Dudelange. Vous pouvez passer sur rendez-vous." },
  ]);
  assert.equal(r.kind, "answer", JSON.stringify(r));
  assert.equal(messages?.length, 3);
  assert.match(messages![1].content, /rendez-vous/, "le reste de la reponse est garde");
});

await test("un tour bloque (visiteur ou Elena) est ecarte seul, sa donnee ne part jamais", async () => {
  const cas: [Tour[], string[]][] = [
    [[{ role: "user", content: "Rappelez-moi au 621 - 123 - 456 pour une maison" }, { role: "assistant", content: "Bien noté." }], ["123", "456"]],
    [[{ role: "user", content: "Madame Kronsteg cherche une maison" }, { role: "assistant", content: "Bien noté." }], ["ronsteg"]],
    [[{ role: "user", content: "Une maison ?" }, { role: "assistant", content: "Votre numéro est le 621 123 456, au 12 rue des Lilas." }], ["621", "Lilas"]],
    [[{ role: "user", content: "mon mail est exemple9 arobase domaine-test point lu" }, { role: "assistant", content: "Merci." }], ["exemple9", "domaine-test"]],
  ];
  for (const [avant, secrets] of cas) {
    const { r, messages } = await demander("Quels documents pour vendre ?", avant);
    assert.equal(r.kind, "answer", avant.map((t) => t.content).join(" / "));
    assert.equal(messages?.length, 3);
    for (const s of secrets) assert.ok(!JSON.stringify(messages).includes(s), `${s} est parti`);
  }
});

await test("la question du moment garde ses barrieres : zero envoi", async () => {
  for (const q of ["Rappelez-moi au 621 - 123 - 456", "Madame Kronsteg vend, quels documents ?", "J'habite 26 Rue du Commerce, quels documents ?"]) {
    const { r, messages } = await demander(q, [{ role: "user", content: "Bonjour" }, { role: "assistant", content: "Bonjour." }]);
    assert.equal(r.kind, "unavailable", q);
    assert.equal(messages, null, q);
  }
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
