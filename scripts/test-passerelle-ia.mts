// Point de passage unique vers les IA (25 dec. 2026). Echoue si un appel a
// une IA contourne lib/ia/passerelle.ts, si un champ non declare sort, ou si
// une donnee personnelle inventee traverse le nettoyage. Sans reseau : le
// corps envoye est intercepte. Donnees visiblement fausses.
// Lancement : node --import tsx scripts/test-passerelle-ia.mts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { trouverContournements, type Fichier } from "../lib/ia/contournements";
import { appelerIA, champsJournal, familleDe, FONCTIONS_IA, preparerEnvoi, type DemandeIA } from "../lib/ia/passerelle";
import { signerAccord } from "../lib/ia/accord";
import { mettreReperes, nettoyerTexteVisiteur, remettreReperes, resteDouteux } from "../lib/ia/nettoyage";
import { vocabulaireDuSite } from "../lib/ia/vocabulaire";
import { askClaude } from "../lib/elena/claude-answer";
import { claudeSearchFallback } from "../lib/search/claude-fallback";
import { translateFields } from "../lib/claude/translate-fields";
import { recordClaudeCall } from "../lib/claude/usage";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
// Base joignable et vide : sans base, la passerelle refuse tout (audit B8).
installFakeSupabase();

const root = join(import.meta.dirname, "..");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
function lireCode(): Fichier[] {
  const out: Fichier[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(join(root, dir))) {
      const p = `${dir}/${e}`;
      if (statSync(join(root, p)).isDirectory()) walk(p);
      else if (/\.(tsx?|mts|mjs|cjs|js)$/.test(p)) out.push({ chemin: p, contenu: readFileSync(join(root, p), "utf8") });
    }
  };
  for (const d of ["app", "components", "lib", "hooks", "i18n", "types"]) walk(d);
  for (const f of ["proxy.ts", "next.config.ts"]) out.push({ chemin: f, contenu: readFileSync(join(root, f), "utf8") });
  // Scripts lances a la main : memes regles, sauf les tests et controles (ils
  // citent les adresses d'IA pour verifier qu'elles ne sont pas appelees).
  const scripts: string[] = [];
  const walkS = (dir: string) => {
    for (const e of readdirSync(join(root, dir))) {
      const p = `${dir}/${e}`;
      if (statSync(join(root, p)).isDirectory()) walkS(p);
      else if (/\.(ts|mts|mjs|cjs|js)$/.test(e) && !/^(test-|_)|\.tmp\./.test(e) && !/securite-ia|security|test-helpers/.test(p)) scripts.push(p);
    }
  };
  walkS("scripts");
  for (const p of scripts) out.push({ chemin: p, contenu: readFileSync(join(root, p), "utf8") });
  return out;
}

const envoyes: string[] = [];
let reponse: (corps: string) => string = () => '{"found": false}';
const fetcher = async (_u: string, init: RequestInit) => {
  envoyes.push(String(init.body));
  return new Response(JSON.stringify({ content: [{ type: "text", text: reponse(String(init.body)) }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 });
};
const opts = { apiKey: "cle-de-test-factice", fetcher };
// Serie 2 (26 dec. 2026) : une annonce ne part qu'avec l'accord de Julien pour ce texte precis.
process.env.CRON_SECRET ??= "secret-de-test-sans-valeur";
const accordTraduction = async (champs: Record<string, string>) => {
  const p = await preparerEnvoi({ fonction: "traduction", champs });
  return p.ok ? signerAccord(p.empreinte) : null;
};
const demande = (d: Partial<DemandeIA>): DemandeIA => ({ fonction: "recherche", champs: { phrase: "maison" }, composer: (p) => ({ consigne: "s", messages: [{ role: "user", content: Object.values(p).join(" ") }] }), maxTokens: 10, ...d });

// ------------------------------------------------------- 1. contournements
await test("aucun appel a une IA hors du point de passage unique (tout le code du site et des scripts)", () => {
  assert.deepEqual(trouverContournements(lireCode()), []);
});
await test("PREUVE que ce test sait echouer : chaque contournement invente est trouve", () => {
  const cas: [string, string, string][] = [
    ["lib/x.ts", 'await fetch("https://api.openai.com/v1/chat")', "adresse_ia"],
    ["app/api/x/route.ts", 'const U = "https://api.anthropic.com/v1/messages";', "adresse_ia"],
    ["scripts/x.mjs", 'fetch("https://api.mistral.ai/v1")', "adresse_ia"],
    ["lib/x.ts", 'import { callClaudeMessages } from "@/lib/claude/client";', "client_direct"],
    ["lib/claude/x.ts", 'import * as c from "./client";', "client_direct"],
    ["lib/x.ts", 'const c = await import("@/lib/claude/client");', "client_direct"],
    ["lib/x.ts", 'import OpenAI from "openai";', "bibliotheque_ia"],
    ["lib/x.ts", 'import Anthropic from "@anthropic-ai/sdk";', "bibliotheque_ia"],
    ["lib/x.ts", "const k = process.env.MISTRAL_API_KEY;", "cle_ia"],
  ];
  for (const [chemin, contenu, regle] of cas) assert.deepEqual(trouverContournements([{ chemin, contenu }]), [{ chemin, regle }], contenu);
  // Le meme contournement ajoute au vrai code est trouve aussi.
  const code = lireCode();
  const i = code.findIndex((f) => f.chemin === "lib/search/claude-fallback.ts");
  code[i] = { ...code[i], contenu: `${code[i].contenu}\nvoid callClaudeMessages;` };
  assert.equal(trouverContournements(code).length, 1);
});
await test("un import de type ou de lecture de reponse n'est pas un contournement", () => {
  assert.deepEqual(trouverContournements([{ chemin: "lib/x.ts", contenu: 'import { parseJsonObject, type Fetcher } from "@/lib/claude/client";' }, { chemin: "lib/y.ts", contenu: "// https://api.openai.com" }]), []);
});

// ----------------------------------------------------- 2. liste fermee
await test("champ non declare, fonction inconnue ou code invalide : appel refuse, rien ne part", async () => {
  envoyes.length = 0;
  for (const d of [
    demande({ champs: { phrase: "maison", nom: "Client Exemple 1" } }),
    demande({ champs: { phrase: "maison", notes: "x" } }),
    demande({ fonction: "resume_kyc" as never }),
    demande({ fonction: "traduction", champs: { langue: "FR 1" } }),
  ]) {
    const r = await appelerIA(d, opts);
    assert.equal(r.ok, false);
    assert.equal((r as { code: string }).code, "doubt");
  }
  assert.equal(envoyes.length, 0);
});
await test("aucun champ interdit dans la liste : nom, e-mail, telephone, adresse, cadastre, naissance, KYC, message", () => {
  const interdits = /nom|name|mail|phone|tel|adress|cadastr|naiss|birth|kyc|piece|message|notes|client/i;
  for (const [f, r] of Object.entries(FONCTIONS_IA)) for (const c of [...Object.keys(r.champs), ...Object.keys("champsNumerotes" in r ? r.champsNumerotes : {})]) assert.ok(!interdits.test(c), `${f}.${c}`);
  assert.equal(familleDe("traduction", "hl_12"), "annonce");
  assert.equal(familleDe("traduction", "client_nom_1"), null);
  assert.equal(familleDe("elena", "constructor"), null);
});

// --------------------------------------------------------- 3. visiteur
const voc = await vocabulaireDuSite();
const v = (t: string) => nettoyerTexteVisiteur(t, voc);
const INTERDITS = ["dupont", "schmit", "exemplaire", "jean", "0123", "621", "domaine", "lilas", "LU28", "123/4567", "1980"];
await test("visiteur : nom sans formule ni majuscule, rue, telephone, IBAN, cadastre, naissance retires", () => {
  for (const t of [
    "bonjour ici jean dupont je veux vendre ma maison",
    "Schmit Jean, 621 000 001, maison à vendre",
    "j'habite rue des lilas et je vends",
    "parcelle 123/4567 à Mamer",
    "né le 12 mars 1980, je cherche un appartement",
    "je suis née en 1980 et je cherche",
    "mon mail exemple1@domaine-test.lu",
    "LU28 0019 4006 4475 0000",
    "mein name ist jean schmit und ich verkaufe",
    "dupont\u200b jean",
    "６２１ ０００ ００１",
  ]) {
    const s = v(t).toLowerCase();
    for (const x of INTERDITS) assert.ok(!s.includes(x.toLowerCase()), `« ${t} » -> « ${s} »`);
  }
});
await test("visiteur : 80 noms de famille inventes ou frequents, aucun ne passe", () => {
  const noms = "Zborowski Kieffer Reuter Theisen Wiltzius Ferreira Goncalves Kowalski Dubreuil Lentz Schroeder Thommes Biever Majerus Origer Hoffmann Tavares Peiffer Heirens Nilles Braquet Frisch Kasel Lamesch Neyens Pauly Quintus Rausch Schaack Thinnes Urbany Useldinger Wagener Zeimes Zens Bouvier Chevallier Delacroix Fontanel Girardot Jolibois Lemoine Montagnier Nougaret Perrault Quesnel Roquefort Sauvageot Tournier Vaillancourt Abadie Bensaid Cherkaoui Diallo Elmaleh Fassbender Giuliani Hrabal Ivanova Jankowski Kaczmarek Lindqvist Moretti Novakova Ozturk Papadopoulos Radulescu Stojanovic Tremblay Ulrichsen Vandenberghe Wojcik Yilmaz Zanetti".split(" ");
  // Limite connue : un nom qui est aussi un village (Marnach, Weiler) ou un mot courant (Petit) ne se distingue pas.
  const passes = noms.filter((n) => v(`bonjour ${n} ici`).toLowerCase().includes(n.toLowerCase()));
  assert.deepEqual(passes, []);
});
await test("visiteur : la question utile reste lisible (mots, lieux, prix, surfaces, faute de frappe)", () => {
  assert.equal(v("Quels documents pour vendre une maison à Steinfort ?"), "Quels documents pour vendre une maison à Steinfort ?");
  assert.ok(v("maison 4 chambres à Mamer pour 950 000 €, 180 m2").includes("950 000 €"));
  assert.ok(v("appartemnt à Strassen sous 900000").includes("appartement") && v("appartemnt à Strassen sous 900000").includes("900000"));
  assert.ok(v("How much are your fees for selling a house?").includes("fees"));
  assert.ok(v("Wie hoch ist die Provision beim Verkauf?").includes("Provision"));
});
await test("visiteur : au moindre doute l'appel est bloque (arobase deguisee, numero en lettres)", async () => {
  envoyes.length = 0;
  // Serie 2 (A5) : le passage douteux n'est pas transmis ; le reste peut partir.
  for (const t of ["ecrivez a exemple1 (at) domaine-test point lu", "six deux un zero zero zero zero zero un", "contact @ exemple"]) {
    const r = await appelerIA(demande({ champs: { phrase: t } }), opts);
    assert.ok((r as { code?: string }).code === "doubt" || r.ok, t);
  }
  const tout = envoyes.join("\n").toLowerCase();
  for (const x of ["exemple1", "domaine-test", "(at)", "deux un zero", "contact @"]) assert.ok(!tout.includes(x), x);
});
// Serie 4 (26/12) : test depasse. Avant : la question avec un telephone et
// une adresse partait masquee (2 corps envoyes). Maintenant la barriere 3
// bloque ces deux appels (zero corps). Au moins aussi strict : rien ne part ;
// une question propre part toujours, sans l'adresse du titre d'un bien.
await test("Elena et recherche : corps reellement envoye sans donnee, historique compris", async () => {
  envoyes.length = 0;
  const ctx = { entries: [], faqs: [], properties: [{ id: "p1", title: "Maison 12 rue des Lilas", type: "maison", transaction: "sale", place: "Mamer", price: "950 000 €", surface: 180, bedrooms: 4, href: "/x" }] };
  const r = await askClaude("jean dupont ici, 621 000 001, je veux vendre", [{ role: "user", content: "je suis schmit, rue des lilas 4" }, { role: "assistant", content: "Bonjour dupont" }], "fr", ctx, opts);
  assert.deepEqual(r.champs, ["langue", "contenu_publie", "historique_visiteur", "historique_elena", "question"]);
  assert.equal((r as { code?: string }).code, "doubt", "question bloquee");
  await claudeSearchFallback("dupont jean cherche grand chalet 621000001", undefined, opts);
  assert.equal(envoyes.length, 0, "aucun corps envoye");
  await askClaude("je veux vendre une maison a Mamer", [], "fr", ctx, opts);
  assert.equal(envoyes.length, 1, "question propre envoyee");
  const visiteur = JSON.stringify((JSON.parse(envoyes[0]) as { messages: unknown }).messages).toLowerCase();
  for (const x of INTERDITS) assert.ok(!visiteur.includes(x.toLowerCase()), x);
  assert.ok(!envoyes[0].includes("rue des Lilas"), "adresse dans le titre d'un bien");
  assert.ok(envoyes[0].includes("950 000 €"));
});

// ---------------------------------------------------------- 4. annonce
const ANNONCE = "Maison à vendre, 12 rue des Lilas, 3450 Dudelange. Prix : 1 250 000 €. 185 m2, 4 chambres, année 1998. Disponible le 01/03/2027. Parcelle n° 123/4567. Visites avec Mme Dupont Exemplaire, propriétaire : Jean Dupont, tél. 26 12 34 56, +352 621 000 001, exemple1@domaine-test.lu. Hauptstrasse 7. IBAN LU28 0019 4006 4475 0000.";
await test("annonce : adresse exacte, cadastre, noms, numeros deviennent des reperes ; commune, prix, date restent", () => {
  const { texte, reperes } = mettreReperes(ANNONCE);
  for (const x of ["Lilas", "123/4567", "Dupont", "26 12", "621", "exemple1", "Hauptstrasse 7", "LU28"]) assert.ok(!texte.includes(x), `${x} : ${texte}`);
  for (const x of ["Dudelange", "1 250 000 €", "185 m2", "4 chambres", "1998", "01/03/2027"]) assert.ok(texte.includes(x), `${x} : ${texte}`);
  assert.equal(resteDouteux(texte, "annonce"), null);
  assert.equal(remettreReperes(texte, reperes, false), ANNONCE);
});
await test("annonce ordinaire : aucun repere pose, aucun blocage", () => {
  for (const t of ["Belle maison de 4 chambres à Steinfort, jardin de 6 ares, garage pour 2 voitures.", "<p>Rue calme, proche des écoles.</p><ul><li>Prix : 12 500 000 €</li><li>Passeport énergétique B/C</li></ul>", "Place de parking 2, année 2015/2018, 3 2 120 45 2019"]) {
    const { texte, reperes } = mettreReperes(t);
    assert.equal(reperes.size, 0, `${t} -> ${texte}`);
    assert.equal(resteDouteux(texte, "annonce"), null, t);
  }
});
// Serie 4 (26/12) : test depasse. Avant : adresse et nom devenaient des
// reperes et l'appel partait. Maintenant les barrieres bloquent ce texte
// (zero appel). Les reperes servent aux mots que Julien masque sur l'apercu :
// meme controle (rien ne part, texte remis au retour, repere perdu = refus).
await test("traduction : reperes envoyes, texte d'origine remis chez nous ; repere perdu = reponse refusee", async () => {
  envoyes.length = 0;
  reponse = (c) => JSON.parse(c).messages[0].content.replace("Maison", "House");
  const f0 = { title: "Maison 12 rue des Lilas", description: "Contact : Jean Dupont \"le voisin\"" };
  const bloque = await translateFields(f0, "en", { ...opts, accord: await accordTraduction(f0) });
  assert.equal(bloque.ok, false, "adresse et nom : envoi bloque");
  assert.equal(envoyes.length, 0);
  const f1 = { title: "Maison Belvoran", description: "Visite \"Belvoran le voisin\"" };
  const masques = ["Belvoran"];
  const p = await preparerEnvoi({ fonction: "traduction", champs: f1, masques });
  const r = await translateFields(f1, "en", { ...opts, masques, accord: p.ok ? signerAccord(p.empreinte) : null });
  assert.ok(r.ok && r.values.title === "House Belvoran" && r.values.description === "Visite \"Belvoran le voisin\"", JSON.stringify(r));
  assert.ok(!envoyes[0].includes("Belvoran") && envoyes[0].includes("[[R1]]"));
  reponse = () => JSON.stringify({ title: "House", description: "x" });
  const p2 = await preparerEnvoi({ fonction: "traduction", champs: { title: "Maison Belvoran" }, masques });
  const perdu = await translateFields({ title: "Maison Belvoran" }, "en", { ...opts, masques, accord: p2.ok ? signerAccord(p2.empreinte) : null });
  assert.equal(perdu.ok, false);
  reponse = () => '{"found": false}';
});
await test("annonce : numero que le nettoyage ne reconnait pas = appel bloque", async () => {
  envoyes.length = 0;
  const r = await translateFields({ title: "Maison", description: "Code 9912345678 a rappeler" }, "en", opts);
  assert.equal((r as { code?: string }).code, "doubt");
  assert.equal(envoyes.length, 0);
});
await test("texte brut glisse a cote des champs : reconnu et bloque", async () => {
  envoyes.length = 0;
  const brut = "Maison 12 rue des Lilas";
  // Avec un accord valable : c'est le controle final qui bloque, pas l'absence d'accord.
  const r = await appelerIA(demande({ fonction: "traduction", champs: { title: brut }, accord: (await accordTraduction({ title: brut })) ?? undefined, composer: () => ({ consigne: "s", messages: [{ role: "user", content: brut }] }) }), opts);
  assert.equal(r.ok, false);
  assert.ok(!String((r as { raison?: string }).raison).startsWith("accord_"), String((r as { raison?: string }).raison));
  assert.equal(envoyes.length, 0);
});

// ----------------------------------------------------------- 5. journal
await test("journal : date, fonction, noms de champs et cout, jamais le contenu ; SQL 62 absent = meme ligne sans la colonne", async () => {
  const lignes: Record<string, unknown>[] = [];
  let colonne = true;
  const sb = { from: () => ({ insert: async (l: Record<string, unknown>) => (!colonne && "champs" in l ? { error: { code: "PGRST204" } } : (lignes.push(l), { error: null })) }) } as never;
  const ligne = { usage: "elena", inputTokens: 10, outputTokens: 5, usdPerEur: null, propertyId: null, requestId: "r", champs: ["question", "Client Exemple 1"] };
  assert.equal(await recordClaudeCall(sb, ligne), true);
  colonne = false;
  assert.equal(await recordClaudeCall(sb, ligne), true);
  assert.deepEqual(lignes[0].champs, ["question"]);
  assert.ok(!("champs" in lignes[1]));
  assert.deepEqual(champsJournal(["hl_0", "hl_1", "title"]), ["hl", "title"]);
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
