// Audit du 28 dec. 2026, lot 3, derniers defauts : J42 et J62 (fenetre
// d'Elena au clavier et au lecteur d'ecran, portrait trop lourd), D18 (cle du
// jeton d'image), IA41 (questions a traiter coupees sans le dire), B20 (refus
// d'envoi a l'IA jamais comptes), I99 (panne des reponses d'Elena muette) et
// I195 (reponse de traduction illisible).
// Vrais composants, vraie page, fausse base, aucun reseau. Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-mineurs.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { rendre, texteDe } from "./test-helpers/mini-rendu";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const vrai = { ...console };
const erreurs: string[] = [];
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  erreurs.length = 0;
  for (const n of ["log", "info", "warn"] as const) console[n] = () => undefined;
  console.error = (...a: unknown[]) => void erreurs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  try { await fn(); ok++; vrai.log(`OK   ${nom}`); } catch (e) { ko++; vrai.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message.slice(0, 500) : String(e)}`); }
};

const db = installFakeSupabase({ crm_contacts: [], leads: [] });
const panne = installerPanneLecture();
process.env.CRON_SECRET = "secret-de-test-sans-valeur";
as("admin");

await test("J42 : fenetre d'Elena fermee hors du clavier, ouverte annoncee, fermee par Echap, reponses lues", async () => {
  const { ChatbotPanel } = await import("../components/chatbot/ChatbotPanel");
  let fermetures = 0;
  const props = { onClose: () => void fermetures++, pageContext: "home" };
  const fermee = rendre(ChatbotPanel, { ...props, open: false });
  assert.equal(fermee.un((n) => n.props.role === "dialog", "fenetre").props.inert, true, "champ atteignable au clavier, fenetre fermee");
  const m = rendre(ChatbotPanel, { ...props, open: true });
  const f = m.un((n) => n.props.role === "dialog", "fenetre");
  assert.ok(!f.props.inert);
  assert.match(String(f.props["aria-label"]), /Eléna/);
  m.agir(f, "onKeyDown", { key: "a" });
  assert.equal(fermetures, 0);
  m.agir(f, "onKeyDown", { key: "Escape" });
  assert.equal(fermetures, 1);
  assert.match(texteDe(m.un((n) => n.props.role === "log", "zone des messages")), /Eléna/);
  assert.equal(m.tous((n) => /opacity-70/.test(String(n.props.className ?? ""))).length, 0, "texte pali illisible");
});
await test("J42 : fenetre ouverte, la pastille cachee n'est plus atteignable ; a la fermeture elle reprend le curseur", () => {
  const src = lire("components/chatbot/ChatbotBubble.tsx");
  assert.match(src, /const cachee = open \|\| clearForButton;/);
  assert.match(src, /aria-hidden=\{cachee \|\| undefined\}/);
  assert.match(src, /tabIndex=\{cachee \? -1 : undefined\}/);
  assert.match(src, /bubbleRef\.current\?\.focus\(\)/);
});
await test("J62 : le portrait d'Elena est reduit par le site, jamais envoye en taille d'origine", () => {
  for (const f of ["ChatbotBubble", "ChatbotPanel"]) assert.doesNotMatch(lire(`components/chatbot/${f}.tsx`), /unoptimized/, f);
});

await test("D18 : le jeton d'image ne depend plus de la cle de la base quand un secret dedie existe", async () => {
  const { imageToken, checkImageToken } = await import("../lib/import-listing/token");
  const garde = { ...process.env };
  const u = "https://img.example.com/a.jpg";
  try {
    delete process.env.REVALIDATE_SECRET;
    process.env.SUPABASE_SERVICE_ROLE_KEY = "un";
    const j = imageToken("bien", u, 1000)!;
    process.env.SUPABASE_SERVICE_ROLE_KEY = "deux";
    assert.ok(checkImageToken("bien", u, j, 1001), "signe avec la cle de la base");
    delete process.env.CRON_SECRET;
    assert.ok(!checkImageToken("bien", u, j, 1001));
    assert.ok(imageToken("bien", u, 1000), "sans secret dedie, l'import de photos marche encore");
  } finally {
    Object.assign(process.env, garde);
  }
});

/** Elements d'une page serveur, sans l'afficher. */
function elements(x: unknown, out: { type: unknown; props: Record<string, unknown> }[] = []) {
  if (Array.isArray(x)) for (const e of x) elements(e, out);
  else if (x && typeof x === "object" && "props" in x) {
    const e = x as { type: unknown; props: Record<string, unknown> };
    out.push(e);
    elements(e.props.children, out);
  }
  return out;
}
await test("IA41 : une question a traiter ne disparait pas derriere 300 questions traitees ; au-dela de 300, l'ecran le dit", async () => {
  const page = (await import("../app/admin/elena-questions/page")).default;
  const ligne = (i: number, traitee: boolean) => ({ id: i, created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(), locale: "fr", question_masked: `Question ${i}`, handled_at: traitee ? "2026-12-01T00:00:00Z" : null });
  db.tables.elena_unanswered = [ligne(1, false), ...Array.from({ length: 320 }, (_, i) => ligne(i + 2, true))];
  const titres = async () => {
    const l = elements(await page());
    return { texte: JSON.stringify(l.map((e) => e.props.title).filter(Boolean)), questions: l.filter((e) => e.type === "p").length, coupee: l.find((e) => (e.type as { name?: string }).name === "ListeCoupee")?.props };
  };
  const un = await titres();
  assert.match(un.texte, /\b1\b/, `question 1 perdue : ${un.texte}`);
  db.tables.elena_unanswered = Array.from({ length: 450 }, (_, i) => ligne(i, false));
  const deux = await titres();
  assert.match(deux.texte, /450/, deux.texte);
  assert.deepEqual(deux.coupee, { total: 450, affichees: 300 });
});

await test("B20 : contenu publie qui bloque tout, ou base des noms en panne : compte et signale, sans le texte ; refus ordinaire : non", async () => {
  const { appelerIA } = await import("../lib/ia/passerelle");
  const { viderIndexContacts } = await import("../lib/ia/contacts-base");
  const composer = (p: Readonly<Record<string, string>>) => ({ consigne: "s", messages: [{ role: "user" as const, content: Object.values(p).join(" ") }] });
  const fetcher = async () => { throw new Error("aucun envoi attendu"); };
  const opts = { apiKey: "cle-de-test-sans-valeur", fetcher };
  const evenements = () => (db.tables.securite_evenements ?? []).filter((e) => e.type === "ia_bloquee");
  db.tables.securite_evenements = [];
  // Refus ordinaires : un visiteur ecrit son numero, un texte d'annonce sans accord.
  await appelerIA({ fonction: "elena", champs: { langue: "fr", contenu_publie: "Nos honoraires sont publics.", question: "rappelez-moi au 621 000 001" }, composer, maxTokens: 10 }, opts);
  await appelerIA({ fonction: "traduction", champs: { title: "Maison avec jardin" }, composer, maxTokens: 10 }, opts);
  assert.equal(evenements().length, 0, JSON.stringify(evenements()));
  const r = await appelerIA({ fonction: "elena", champs: { langue: "fr", contenu_publie: "Contact : 621 000 001.", question: "Quels sont vos honoraires ?" }, composer, maxTokens: 10 }, opts);
  assert.equal(r.ok, false);
  assert.deepEqual(evenements().map((e) => [e.gravite, (e.detail as { usage?: string }).usage]), [["orange", "elena"]]);
  assert.match(String((evenements()[0].detail as { raison?: string }).raison), /^publie_/);
  assert.doesNotMatch(JSON.stringify(evenements()), /621|honoraires/);
  viderIndexContacts();
  panne.tables.add("crm_contacts");
  await appelerIA({ fonction: "recherche", champs: { phrase: "maison" }, composer, maxTokens: 10 }, opts);
  panne.tables.clear();
  viderIndexContacts();
  assert.equal((evenements()[1]?.detail as { raison?: string } | undefined)?.raison, "contacts_illisibles");
});

await test("I99 : reponses d'Elena illisibles : celles du fichier servent, et la panne est ecrite au journal", async () => {
  const { loadElenaEntries } = await import("../lib/elena/qa");
  panne.tables.add("faqs");
  const r = await loadElenaEntries();
  panne.tables.clear();
  assert.equal(r.from, "file");
  assert.ok(r.entries.length > 100);
  assert.ok(erreurs.some((e) => /elena/i.test(e)), "panne muette");
});
await test("I195 : une liste a la place de la traduction est refusee, une reponse normale est lue", async () => {
  const { parseTranslation } = await import("../lib/claude/translate-listing");
  assert.deepEqual(parseTranslation('Voici : {"title":" House ","description":"d","short":"s"} fin'), { title: "House", description: "d", short: "s" });
  for (const t of ["", "texte", '["a"]', "{abime"]) assert.equal(parseTranslation(t), null, t);
  assert.match(lire("lib/claude/translate-listing.ts"), /parseJsonObject\(text\)/);
});

Object.assign(console, vrai);
console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
