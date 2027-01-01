// Elena sans aucune liberte (nov. 2026, partie E4), sans reseau.
// 30 questions reelles reformulees (FR, EN, DE). Pour chacune, la reponse
// doit etre EXACTEMENT :
//  - le texte d'une entree de lib/elena/elena-qa.json (langue du visiteur),
//  - ou le texte d'un modele de recherche ({lieu} remplace) avec des biens,
//  - ou une phrase figee d'un sujet verrouille (lib/chatbot/locked-topics.ts,
//    prioritaire et inchange, construite depuis les sources du site),
// jamais un texte invente. La reconnaissance est remplacee par un double de test : il
// ne peut que renvoyer un identifiant (valide, inconnu ou invalide), comme
// le vrai (lib/elena/recognize.ts, validRecognizedId).
// Lancement : node --import tsx scripts/test-elena.mts
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FILE_ENTRIES, type ElenaEntry } from "../lib/elena/qa";
import { elenaRespond, type ElenaProperty } from "../lib/elena/respond";
import { validRecognizedId, recognitionList } from "../lib/elena/recognize";
import { getLockedTopicsReply } from "../lib/chatbot/locked-topics";
import { normText } from "../lib/search/parse-query";
import { ELENA_BUTTON_PATHS } from "../lib/elena/button-paths";
import { compteur } from "./test-helpers/compteur";
import { applique77,cibles77, lignesDesPages, lignesInserees, sql77, transaction77 } from "./test-helpers/sql77";
import { applique88 } from "./test-helpers/sql88";
import { applique89 } from "./test-helpers/sql89";
import { applique90, textes90 } from "./test-helpers/sql90";
import { applique91 } from "./test-helpers/sql91";
import { applique92 } from "./test-helpers/sql92";
import { applique93 } from "./test-helpers/sql93";

const root = join(import.meta.dirname, "..");
const { test, fin } = compteur();

const props: ElenaProperty[] = [
  { id: "a", slug: "maison-steinfort-1", country: "Luxembourg", city: "Steinfort", transaction: "sale", property_type: "maison-individuelle", price: 850000, bedrooms: 3, surface: 140, title_fr: "Maison à Steinfort", cover_url: null },
  { id: "b", slug: "appart-strassen-2", country: "Luxembourg", city: "Strassen", transaction: "rent", property_type: "appartement", price: 2100, bedrooms: 2, surface: 80, title_fr: "Appartement à Strassen", cover_url: null },
  { id: "c", slug: "appart-belair-3", country: "Luxembourg", city: "Belair", transaction: "sale", property_type: "appartement", price: 990000, bedrooms: 2, surface: 95, title_fr: "Appartement à Belair", cover_url: null },
];

// Double de la reconnaissance : recouvrement de mots avec les questions et autres
// formulations ; renvoie un identifiant ou null (jamais de texte).
function fakeRecognize(text: string, entries: ElenaEntry[]): Promise<string | null> {
  const common = new Set(["quelle", "quel", "quels", "vous", "votre", "vos", "avez", "pour", "comment", "what", "your", "have", "with", "does", "haben", "sie", "ihre", "eine", "einen", "wie"]);
  const words = (s: string) => new Set(normText(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !common.has(w)));
  const t = words(text);
  let best: { id: string; score: number } | null = null;
  for (const e of entries.filter((x) => !x.isTemplate)) {
    const ref = words([e.question.fr, e.question.en, e.question.de, ...e.variants].join(" "));
    let score = 0;
    for (const w of t) if (ref.has(w)) score++;
    if (score > 0 && (!best || score > best.score)) best = { id: e.id, score };
  }
  return Promise.resolve(best?.id ?? null);
}

const deps = (recognize = fakeRecognize) => ({
  entries: FILE_ENTRIES,
  properties: props,
  recognize,
  locked: getLockedTopicsReply,
  priceLabel: (p: ElenaProperty) => String(p.price ?? ""),
});

const QUESTIONS: [string, "fr" | "en" | "de"][] = [
  ["vous prenez combien pour vendre", "fr"],
  ["c'est quoi le bellegen akt", "fr"],
  ["je cherche une maison à Steinfort", "fr"],
  ["vous êtes ouverts le samedi", "fr"],
  ["quelle météo demain", "fr"],
  ["asdfgh", "fr"],
  ["je voudrais connaître la valeur de ma maison", "fr"],
  ["appartement à louer à Strassen", "fr"],
  ["proposez-vous la gestion de mon bien", "fr"],
  ["comment voir les biens confidentiels", "fr"],
  ["how much do you charge to sell", "en"],
  ["what is the bellegen akt", "en"],
  ["I am looking for a house in Steinfort", "en"],
  ["are you open on Saturday", "en"],
  ["what's the weather tomorrow", "en"],
  ["asdfgh", "en"],
  ["can you value my flat", "en"],
  ["flat to rent in Strassen", "en"],
  ["do you offer property management", "en"],
  ["flat Kirchberg 2 bedrooms", "en"],
  ["wie viel nehmen Sie für den Verkauf, Ihre Provision", "de"],
  ["was ist der Bëllegen Akt", "de"],
  ["ich suche ein Haus in Steinfort", "de"],
  ["haben Sie samstags geöffnet", "de"],
  ["wie wird das Wetter morgen", "de"],
  ["asdfgh", "de"],
  ["können Sie meine Wohnung bewerten", "de"],
  ["Wohnung mieten in Strassen", "de"],
  ["Haus mieten Bertrange", "de"],
  ["Appartement de luxe à Belair", "fr"],
];

const templates = FILE_ENTRIES.filter((e) => e.isTemplate);
function allowed(reply: string, text: string, l: "fr" | "en" | "de", engine: string): boolean {
  if (engine === "locked") return reply === getLockedTopicsReply(text, l);
  if (FILE_ENTRIES.some((e) => !e.isTemplate && e.answer[l] === reply)) return engine !== "search";
  return templates.some((e) => new RegExp(`^${e.answer[l].replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace("\\{lieu\\}", ".+")}$`).test(reply)) && engine === "search";
}

await test("fichier valide : 106 entrees, trois langues, aucun tiret long", () => {
  assert.equal(FILE_ENTRIES.length, 106);
  for (const e of FILE_ENTRIES) for (const l of ["fr", "en", "de"] as const) assert.ok(e.answer[l] && !/[–—]/.test(e.answer[l]), `${e.id} ${l}`);
});

for (const [q, l] of QUESTIONS) {
  await test(`[${l}] ${q}`, async () => {
    const r = await elenaRespond(q, l, deps());
    assert.ok(allowed(r.reply, q, l, r.engine), `${r.engine} : ${r.reply}`);
    if (r.button) assert.ok(r.button.href.startsWith(`/${l}/`) || r.button.href === `/${l}`, r.button.href);
    for (const c of r.properties ?? []) assert.ok(c.href.startsWith(`/${l}/`) && !/^\/\//.test(c.href));
  });
}

await test("cas attendus : verrou, recherche, entree, defaut", async () => {
  assert.equal((await elenaRespond("c'est quoi le bellegen akt", "fr", deps())).engine, "locked");
  const s = await elenaRespond("je cherche une maison à Steinfort", "fr", deps());
  assert.equal(s.engine, "search");
  assert.deepEqual(s.properties?.map((p) => p.id), ["a"]);
  assert.equal(s.reply, FILE_ENTRIES.find((e) => e.id === "E098")?.answer.fr);
  assert.equal((await elenaRespond("quelle météo demain", "fr", deps())).entryId, "E094");
  const d = await elenaRespond("asdfgh", "fr", deps());
  assert.equal(d.entryId, "E095");
  assert.equal(d.offerContact, true);
  const near = await elenaRespond("maison à Kleinbettingen", "fr", deps());
  assert.equal(near.reply, "Aucun bien disponible à Kleinbettingen pour le moment. Voici les biens les plus proches. Vous pouvez aussi nous confier votre recherche.");
  const country = await elenaRespond("appartement", "fr", deps());
  assert.equal(country.entryId, "E101");
});

await test("reconnaissance : identifiant inconnu, modele ou reponse invalide = entree par defaut", async () => {
  for (const bad of ["E999", "E098", "E1", "", "<script>"]) {
    const r = await elenaRespond("une question imprevue", "fr", deps(() => Promise.resolve(validRecognizedId({ id: bad }, FILE_ENTRIES))));
    assert.equal(r.entryId, "E095", bad);
  }
  const down = await elenaRespond("une question imprevue", "en", deps(() => Promise.reject(new Error("indisponible"))));
  assert.equal(down.reply, FILE_ENTRIES.find((e) => e.id === "E095")?.answer.en);
  assert.equal(validRecognizedId("E013", FILE_ENTRIES), null, "pas un objet JSON");
  // Le filtre lui-meme (elenaRespond en a un second, qui cacherait un defaut ici).
  for (const [id, quoi] of [["E098", "modele de recherche"], ["E999", "identifiant inconnu"], ["e013", "minuscules"], ["", "vide"]] as const) assert.equal(validRecognizedId({ id }, FILE_ENTRIES), null, quoi);
  assert.equal(validRecognizedId({ id: "E013" }, FILE_ENTRIES), "E013");
  assert.ok(!recognitionList(FILE_ENTRIES).includes("E098"), "modeles jamais proposes au modele");
});

await test("hors sujet : entree prevue sans appel au modele, un seul Nous contacter", async () => {
  const none = deps(() => Promise.resolve(null));
  for (const [q, l] of [["quelle météo demain", "fr"], ["what's the weather tomorrow", "en"], ["wie wird das Wetter morgen", "de"], ["une recette de cuisine ?", "fr"], ["quelle météo vendredi ?", "fr"], ["combien de buts au match de foot ?", "fr"], ["une recette de cuisine pour mes parents", "fr"]] as const) {
    const r = await elenaRespond(q, l, none);
    assert.equal(r.entryId, "E094", q);
    assert.equal(r.reply, FILE_ENTRIES.find((e) => e.id === "E094")?.answer[l]);
  }
  assert.equal((await elenaRespond("météo du marché immobilier", "fr", none)).entryId, "E095", "question immobiliere jamais hors sujet");
  const panel = readFileSync(join(root, "components/chatbot/ChatbotPanel.tsx"), "utf8");
  assert.ok(panel.includes("m.offerContact && !m.button"), "proposition de contact seulement sans bouton de l'entree");
});

// Conditions du vrai serveur (13/11/2026) : entrees lues dans la table faqs,
// ou la ligne E094 a ete inseree par l'ancienne version du SQL 37 (5
// formulations, SQL 38 pas encore execute), et la reconnaissance ne trouve rien.
await test("hors sujet avec la base aux anciennes formulations : E094, aucun bouton de contact en double", async () => {
  const OLD_E094_VARIANTS = ["météo", "recette", "sport", "politique", "blague"];
  const tableEntries: ElenaEntry[] = FILE_ENTRIES.map((e) => (e.id === "E094" ? { ...e, id: "row-94", variants: OLD_E094_VARIANTS } : { ...e, id: `row-${e.id}` }));
  const tableDeps = { ...deps(() => Promise.resolve(null)), entries: tableEntries };
  const e094 = FILE_ENTRIES.find((e) => e.id === "E094");
  for (const q of ["quelle météo vendredi ?", "qui a gagné le match de foot ?", "raconte une blague"]) {
    const r = await elenaRespond(q, "fr", tableDeps);
    assert.equal(r.reply, e094?.answer.fr, q);
    assert.equal(r.offerContact, false, q);
    assert.equal(r.button, null, q);
  }
  // Question imprevue : un seul bouton de contact au plus (bouton de l'entree,
  // la proposition de contact n'est affichee que sans bouton).
  const d = await elenaRespond("une question imprevue", "fr", tableDeps);
  const shown = (d.button ? 1 : 0) + (d.offerContact && !d.button ? 1 : 0);
  assert.ok(shown <= 1, `${shown} boutons de contact`);
  // La reponse et le bouton restent ceux de la base (modifiables dans l'admin).
  const edited = tableEntries.map((e) => (e.id === "row-94" ? { ...e, answer: { ...e.answer, fr: "Texte modifie dans l'admin." } } : e));
  assert.equal((await elenaRespond("qui a gagné le match de foot ?", "fr", { ...tableDeps, entries: edited })).reply, "Texte modifie dans l'admin.");
});

await test("boutons : uniquement des chemins internes de la liste fermee", () => {
  for (const e of FILE_ENTRIES) if (e.button) assert.ok((ELENA_BUTTON_PATHS as readonly string[]).includes(e.button.path), `${e.id} ${e.button.path}`);
});

await test("route : plus aucun Mistral, Claude seulement sur le contenu valide et controle (etape 0)", () => {
  const route = readFileSync(join(root, "app/api/chatbot/route.ts"), "utf8");
  assert.ok(!/buildSystemPrompt|callMistral|parseAssistantReply|fallbackReply|mistral/i.test(route.replace(/\/\/.*$/gm, "")));
  assert.ok(/elenaRespond/.test(route) && /recognizeEntry/.test(route) && /askClaude\(/.test(route));
  assert.ok(!existsSync(join(root, "lib/mistral.ts")));
});

// SQL 77 (27/12/2026) : lu tel quel, puis applique en memoire (test-helpers/sql77.ts).
await test("SQL 77 : une transaction, sauvegarde avant chaque modification, seulement les 20 lignes prevues", () => {
  assert.equal((sql77.match(/^BEGIN;/gm) ?? []).length, 1);
  assert.equal((sql77.match(/^COMMIT;/gm) ?? []).length, 1);
  assert.equal(cibles77.length, 20);
  const ecritures = transaction77.split(/(?=^(?:INSERT INTO public|UPDATE )\S*)/m).slice(1);
  assert.equal(ecritures.length, 12);
  const condition = (b: string) => b.slice(b.indexOf("WHERE"), b.indexOf(";")).replace(/^WHERE c\.page_key = f\.page_key AND c\.question_fr = f\.question_fr\s+AND /, "").replace(/^WHERE /, "").replace(/\s+/g, " ");
  for (let i = 0; i < 12; i += 2) {
    assert.match(ecritures[i], /^INSERT INTO public\.sauvegarde_textes_20261227 \(tbl, id, col, ancien, le\)\nSELECT 'faqs', f\.id, 'answer_(\w\w)', f\.answer_\1, now\(\)\n/);
    assert.match(ecritures[i], /JOIN cibles_77 c ON c\.page_key = f\.page_key AND c\.question_fr = f\.question_fr/);
    assert.match(ecritures[i + 1], /^UPDATE public\.faqs f SET[\s\S]*FROM cibles_77 c\nWHERE c\.page_key = f\.page_key AND c\.question_fr = f\.question_fr\n/);
    assert.equal(/'answer_(\w\w)'/.exec(ecritures[i])?.[1], /answer_(\w\w) =/.exec(ecritures[i + 1])?.[1]);
    assert.equal(condition(ecritures[i]), condition(ecritures[i + 1]), "meme condition pour la sauvegarde et la modification");
  }
  assert.ok(!/\b(DELETE|TRUNCATE|ALTER|GRANT|REVOKE|POLICY)\b|DROP TABLE (?!IF EXISTS cibles_77;)/.test(sql77));
  assert.equal((sql77.slice(sql77.indexOf("COMMIT;")).match(/^SELECT /gm) ?? []).length, 3, "trois controles");
});

await test("SQL 77 applique aux SQL 24, 36 et 37 : textes attendus, aucun effet la seconde fois", () => {
  const base = [
    ...lignesDesPages().lignes,
    ...lignesInserees(readFileSync(join(root, "supabase/sql/37_elena_reponses.sql"), "utf8")),
  ];
  for (const c of cibles77) assert.equal(base.filter((l) => l.page === c.page && l.question === c.question).length, 1, `${c.page} ${c.question}`);
  for (const l of base) {
    const une = applique77(l);
    const deux = applique77(une.ligne);
    const vise = cibles77.some((c) => c.page === l.page && c.question === l.question);
    assert.equal(une.sauvegardes > 0, vise, `${l.page} ${l.question}`);
    assert.equal(deux.sauvegardes, 0, `seconde fois : ${l.page} ${l.question}`);
    assert.deepEqual(deux.ligne, une.ligne);
    if (!vise) continue;
    const { fr, en, de } = une.ligne.answer;
    assert.ok(!/hors\s+TVA/i.test(fr) && !/excluding\s+VAT/i.test(en) && !/(zuzüglich|ohne)\s+MwSt|0 Euro zzgl\. MwSt/i.test(de), `${l.page} ${l.question}`);
    if (/Bëllegen Akt/.test(l.question)) assert.ok(fr.endsWith(", sous réserve de la publication de la loi.") && en.endsWith(", subject to the law being published.") && de.endsWith(", vorbehaltlich der Veröffentlichung des Gesetzes."), l.page);
    if (/avance sur frais/.test(l.question)) for (const n of [250, 500]) assert.ok(fr.includes(`${n} euros HT (+ TVA 17 %)`) && en.includes(`${n} euros excl. VAT (+ 17% VAT)`) && de.includes(`${n} Euro zzgl. 17 % MwSt.`), `${l.page} ${n}`);
  }
});

await test("SQL 37, 77, 88, 89, 90, 91, 92 puis 93 : colonnes, 106 entrees sans doublon, controle final, reponses mot pour mot", () => {
  const sql = readFileSync(join(root, "supabase/sql/37_elena_reponses.sql"), "utf8");
  for (const c of ["variants_fr text[]", "button_path text", "button_label_fr text", "button_label_en text", "button_label_de text", "source text", "is_template boolean NOT NULL DEFAULT false"]) assert.ok(sql.includes(c), c);
  assert.equal((sql.match(/^INSERT INTO public\.faqs/gm) ?? []).length, 106);
  assert.equal((sql.match(/WHERE NOT EXISTS \(SELECT 1 FROM public\.faqs WHERE page_key = 'elena' AND question_fr = /g) ?? []).length, 106);
  assert.ok(/count\(\*\) AS lignes_elena/.test(sql));
  assert.ok(!/\b(GRANT|REVOKE|POLICY|ROW LEVEL)\b/.test(sql.replace(/^--.*$/gm, "")));
  // Chaque reponse du fichier, mot pour mot : celle de la base apres tous les SQL.
  // 29/12/2026 : le SQL 88 corrige E031, E043, E062, E063, E064, E070 et E084.
  // 30/12/2026 : le SQL 89 corrige E033 et E034 (Pack Video), le SQL 90 corrige
  // E022, E042, E044, E045 et E047 (estimation), le SQL 91 donne la grille
  // complete du Pack Video (E034). Plus aucune exception.
  const anglaise = new Map(FILE_ENTRIES.map((e) => [e.question.fr, e.question]));
  // E047 : le SQL 90 vise « J'ai fait une demande d'estimation, et maintenant ? »,
  // alors que le SQL 37 et le fichier d'Elena ecrivent « J'ai fait une estimation
  // en ligne, et maintenant ? ». Signale a Julien dans docs/soir-2026-12-30/bilan.md
  // (controle 1 du SQL 90 a verifier). Seul ecart admis, nomme ici.
  const VISEE_90: Record<string, string> = { "J'ai fait une estimation en ligne, et maintenant ?": "J'ai fait une demande d'estimation, et maintenant ?" };
  const visee = (q: string) => VISEE_90[q] ?? q;
  assert.deepEqual(textes90.map((t) => t.question).filter((q) => !FILE_ENTRIES.some((e) => visee(e.question.fr) === q)), [], "chaque question du SQL 90 existe chez Elena");
  assert.ok(FILE_ENTRIES.some((e) => e.id === "E047" && e.question.fr in VISEE_90), "ecart de E047 toujours reel");
  const base90 = (l: Parameters<typeof applique90>[0]) => ({ ...applique90({ ...l, question: visee(l.question) }), question: l.question });
  // 31/12/2026 : le SQL 92 (pas encore execute) corrige E022, E042, E043 et E047 ; meme question visee que le SQL 90 pour E047.
  const base92 = (l: Parameters<typeof applique92>[0]) => ({ ...applique92({ ...l, question: visee(l.question) }, anglaise.get(l.question)?.en, anglaise.get(l.question)?.de), question: l.question });
  // 01/01/2027 : le SQL 93 (pas encore execute) corrige E034 (moment du paiement) et la phrase off-market (E058, E065, E100).
  const enBase = new Map(lignesInserees(sql).map((l) => [l.question, applique93(base92(applique91(base90(applique89(applique88(applique77(l).ligne, anglaise.get(l.question)?.en, anglaise.get(l.question)?.de))))))]));
  assert.equal(enBase.size, 106);
  for (const e of FILE_ENTRIES) for (const l of ["fr", "en", "de"] as const) assert.equal(enBase.get(e.question.fr)?.answer[l], e.answer[l], `${e.id} ${l}`);
});

await fin();
