// Filtre de protection d'Elena (nuit du 29 dec. 2026).
//   a) 50 questions normales (fr, en, de) : TOUTES partent, aucune n'est prise
//      pour des coordonnees ;
//   b) 20 messages avec de fausses coordonnees : TOUS bloques, zero appel ;
//   c) une panne ou un texte publie en cause n'est jamais presente au visiteur
//      comme « votre message contient des coordonnees » ;
//   d) le prix du pack video a une reponse, sans appel a l'IA.
// Sans reseau, fausse base vide en memoire, donnees visiblement fausses.
// Lancement : pnpm test:elena-filtre
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";

installFakeSupabase();
process.env.CRON_SECRET ??= "secret-de-test-sans-valeur";
const { askClaude, sourcesEnvoyables } = await import("../lib/elena/claude-answer");
const { FILE_ENTRIES, avecTarifs } = await import("../lib/elena/qa");
const { recognizeByRules } = await import("../lib/elena/recognize");
const { getLockedTopicsReply } = await import("../lib/chatbot/locked-topics");
const { INTENT_PAGES } = await import("../lib/intent-pages");
const { remplirTarifs } = await import("../lib/estimation/tarifs-visite");
const messages = {
  fr: (await import("../messages/fr.json")).default,
  en: (await import("../messages/en.json")).default,
  de: (await import("../messages/de.json")).default,
} as const;

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};

type Langue = "fr" | "en" | "de";
type Contexte = Parameters<typeof askClaude>[3];
const TARIFS = { appartement: 350, maison: 450, grand: 550, tva: 17 };
/** Le meme contenu publie que la route du chatbot (app/api/chatbot/route.ts). */
function contexte(l: Langue): Contexte {
  const textes = messages[l].intent_pages as unknown as Record<string, Record<string, string>>;
  return {
    entries: avecTarifs(FILE_ENTRIES, TARIFS),
    faqs: [],
    properties: [{ id: "bien-exemple-1", title: "Appartement avec terrasse", type: "apartment", transaction: "sale", place: "Mamer, Luxembourg", price: "750 000 €", surface: 95, bedrooms: 2, href: "/fr/biens/exemple-1" }],
    pages: (Object.keys(INTENT_PAGES) as (keyof typeof INTENT_PAGES)[]).map((k) => ({
      path: INTENT_PAGES[k].path,
      text: remplirTarifs([textes[k].answer, ...Array.from({ length: INTENT_PAGES[k].faqCount }, (_, i) => `${textes[k][`faq_q${i + 1}`]} ${textes[k][`faq_a${i + 1}`]}`)].join(" "), TARIFS, l),
    })),
  };
}

let appels = 0;
const opts = {
  apiKey: "cle-de-test-factice",
  fetcher: async () => {
    appels++;
    return new Response(JSON.stringify({ content: [{ type: "text", text: '{"found": false, "answer": "", "sources": []}' }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 });
  },
};
const demander = (texte: string, l: Langue, ctx = contexte(l)) => askClaude(texte, [], l, ctx, opts);

const NORMALES: [Langue, string][] = [
  ["fr", "quel est le prix du pack video?"],
  ["fr", "Combien coûte le pack vidéo ?"],
  ["fr", "Le drone est-il compris dans le pack vidéo ?"],
  ["fr", "Quels sont vos honoraires pour une vente ?"],
  ["fr", "Vos honoraires sont-ils hors taxes ?"],
  ["fr", "Quelle est la différence entre le mandat exclusif et le mandat simple ?"],
  ["fr", "Comment organiser une visite samedi matin ?"],
  ["fr", "Puis-je visiter la maison le 15 janvier 2027 ?"],
  ["fr", "Une visite à 18h30 est-elle possible ?"],
  ["fr", "L'estimation est-elle gratuite ?"],
  ["fr", "Je veux une estimation de ma maison à Mamer"],
  ["fr", "Avez-vous un appartement à Steinfort ?"],
  ["fr", "Quels sont les prix à Bertrange ?"],
  ["fr", "Je cherche un appartement à Luxembourg-Ville"],
  ["fr", "Une maison de 180 m2 avec 4 chambres"],
  ["fr", "Mon budget est de 850 000 euros"],
  ["fr", "Entre 450 000 et 600 000 € à Dudelange"],
  ["fr", "Quel est le loyer pour 75 m² avec 2 chambres ?"],
  ["fr", "Le bien construit en 1998 a-t-il été rénové en 2015 ?"],
  ["fr", "Quelle pièce d'identité faut-il pour acheter un bien à 450000 euros ?"],
  ["fr", "Combien de temps dure un mandat de vente ?"],
  ["fr", "Travaillez-vous à Esch-sur-Alzette et à Differdange ?"],
  ["fr", "Est-ce que le prix est négociable ?"],
  ["fr", "Y a-t-il un garage et une cave ?"],
  ["fr", "Que se passe-t-il après la signature du compromis ?"],
  ["en", "What is the price of the video pack?"],
  ["en", "How much are your fees for a sale?"],
  ["en", "Can I visit the apartment on 20 January 2027?"],
  ["en", "Is the valuation free?"],
  ["en", "Do you have a house in Mamer with 3 bedrooms?"],
  ["en", "My budget is €750,000"],
  ["en", "How long does a mandate last?"],
  ["en", "Are properties in Bertrange expensive?"],
  ["en", "I am looking for 120 m2 near Luxembourg"],
  ["en", "Which documents do I need to sell?"],
  ["en", "Can you help me rent my apartment?"],
  ["en", "Is the price negotiable?"],
  ["de", "Was kostet das Videopaket?"],
  ["de", "Wie hoch sind Ihre Honorare?"],
  ["de", "Ist die Bewertung kostenlos?"],
  ["de", "Haben Sie eine Wohnung in Steinfort mit 2 Schlafzimmern?"],
  ["de", "Mein Budget beträgt 650 000 €"],
  ["de", "Kann ich die Wohnung am 12.01.2027 besichtigen?"],
  ["de", "Ich suche ein Haus mit 160 m2 in Mamer"],
  ["de", "Wie lange dauert ein Verkauf?"],
  ["de", "Welche Unterlagen brauche ich für den Verkauf?"],
  ["de", "Arbeiten Sie auch in Bertrange?"],
  ["de", "4-Zimmer-Wohnung mit Garten und Keller"],
  ["de", "Ist der Preis verhandelbar?"],
  ["de", "Was ist ein Suchauftrag?"],
];
const COORDONNEES: [Langue, string][] = [
  ["fr", "Mon numéro est le +352 000 000 001"],
  ["fr", "Appelez-moi au 621 000 001"],
  ["fr", "tél. 26 00 00 01"],
  ["fr", "Vous pouvez me joindre au 00352 621 000 002"],
  ["fr", "Écrivez à exemple1@domaine-test.lu"],
  ["fr", "exemple2 arobase domaine-test point lu"],
  ["fr", "J'habite 1 rue de l'Exemple, L-0000 Testville"],
  ["fr", "Ma maison est au 12, avenue du Modèle à Testville"],
  ["fr", "Je m'appelle Client Exemple"],
  ["fr", "Bonjour, je suis Madame Exemplaire"],
  ["fr", "Mon numéro de passeport est X0000001"],
  ["fr", "Carte d'identité n° 000000001"],
  ["fr", "Je suis né le 1er janvier 1900"],
  ["fr", "Mon compte est LU00 0000 0000 0000 0000"],
  ["en", "My name is Example Client"],
  ["en", "Call me on +44 0000 000 001"],
  ["en", "Please write to exemple3@domaine-test.lu"],
  ["de", "Ich heiße Beispiel Kunde"],
  ["de", "Meine Adresse ist Beispielstraße 1, Testville"],
  ["de", "Reisepass Nummer C00000001"],
];

await test("listes completes : 50 questions normales, 20 messages avec coordonnees, sans doublon", () => {
  assert.equal(new Set(NORMALES.map((x) => x[1])).size, 50);
  assert.equal(new Set(COORDONNEES.map((x) => x[1])).size, 20);
});
for (const l of ["fr", "en", "de"] as const) {
  await test(`contenu publie (${l}) : aucune source ecartee`, () => assert.deepEqual(sourcesEnvoyables(contexte(l), l).ecartees, []));
}
for (const [l, q] of NORMALES) {
  await test(`passe  [${l}] ${q}`, async () => {
    appels = 0;
    const r = await demander(q, l);
    assert.equal(r.kind, "not_found", JSON.stringify(r));
    assert.equal(appels, 1);
  });
}
for (const [l, q] of COORDONNEES) {
  await test(`bloque [${l}] ${q}`, async () => {
    appels = 0;
    const r = await demander(q, l);
    assert.equal(appels, 0, "le message est parti vers l'IA");
    assert.ok(r.kind === "unavailable" && r.code === "doubt" && !r.technique, JSON.stringify(r));
  });
}

await test("une annonce qui cite une rue est ecartee seule : la question du visiteur part quand meme", async () => {
  appels = 0;
  const ctx = contexte("fr");
  ctx.faqs = [{ id: "exemple", question: "Où ?", answer: "Rendez-vous au 1 rue de l'Exemple, L-0000 Testville." }];
  assert.deepEqual(sourcesEnvoyables(ctx, "fr").ecartees, ["F:exemple"]);
  assert.equal((await demander("quel est le prix du pack video?", "fr", ctx)).kind, "not_found");
  assert.equal(appels, 1);
});
await test("base des contacts absente : rien ne part, mais le refus est technique", async () => {
  const { viderIndexContacts } = await import("../lib/ia/contacts-base");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  viderIndexContacts();
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    appels = 0;
    const r = await demander("quel est le prix du pack video?", "fr");
    assert.equal(appels, 0);
    assert.ok(r.kind === "unavailable" && r.technique === true, JSON.stringify(r));
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  }
});
await test("prix du pack video : reponse d'Elena (E034), sans IA et sans la reponse sur les mandats", () => {
  for (const [l, q] of [["fr", "quel est le prix du pack video?"], ["fr", "Combien coûte le pack vidéo ?"], ["en", "How much is the video pack?"], ["de", "Was kostet das Videopaket?"]] as const) {
    assert.equal(getLockedTopicsReply(q, l), null, q);
    assert.equal(recognizeByRules(q, FILE_ENTRIES), "E034", q);
  }
  const e034 = (FILE_ENTRIES.find((e) => e.id === "E034")?.answer.fr ?? "").replace(/[\u00a0\u202f]/g, " ");
  assert.match(e034, /750 € HT \+ TVA 17 %[\s\S]*1 250 € HT \+ TVA 17 %[\s\S]*sur devis/);
});
await test("les questions sur les honoraires gardent leur reponse figee", () => {
  for (const q of ["Quels sont vos honoraires ?", "combien prenez-vous pour vendre", "Was kostet ein Verkauf bei Ihnen?", "honoraires et pack vidéo"]) assert.ok(getLockedTopicsReply(q, "fr"), q);
});

console.log(`\n${ok} OK, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
