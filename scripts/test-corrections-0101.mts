// Corrections du 1er janvier 2027 (partie A) : choix du formulaire d'estimation,
// e-mail « avis de valeur », off-market sans source, SQL 93. Sans reseau ni base.
// Lancement : pnpm test:corrections-0101
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FILE_ENTRIES } from "../lib/elena/qa";
import { phraseVisite } from "../lib/estimation/avis-textes";
import { buildPayload, INITIAL_STATE, stepReady, stepsFor, type QState } from "../lib/estimation/estimate-questionnaire-logic";
import { lireVisite, parcoursDe, poserVisite, prixHt, remplirTarifs, visiteProposee } from "../lib/estimation/tarifs-visite";
import { compteur } from "./test-helpers/compteur";
import { textes91 } from "./test-helpers/sql91";
import { applique93, phrases93, sql93, sql93Entier, textes93 } from "./test-helpers/sql93";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const { test, fin } = compteur();
const LANGUES = ["fr", "en", "de"] as const;
type L = (typeof LANGUES)[number];
const TARIFS = { appartement: 350, maison: 500, grand: 650, tva: 17 };
const aPlat = (o: unknown, cle = ""): [string, string][] => (typeof o === "string" ? [[cle, plat(o)]] : Object.entries(o ?? {}).flatMap(([k, v]) => aPlat(v, cle ? `${cle}.${k}` : k)));
const questionnaire = (l: L) => JSON.parse(lire(`messages/${l}.json`)).estimate_questionnaire as Record<string, string>;

await test("A1 : « Connaitre la valeur, sans projet de vente », mot pour mot, gratuit et sans visite", () => {
  const choix: Record<L, [string, string]> = {
    fr: ["Connaître la valeur, sans projet de vente", "Vous recevez gratuitement les prix officiels de votre commune et l'avis de valeur en ligne, sans visite."],
    en: ["Know the value, with no plan to sell", "You receive the official prices for your municipality and the online valuation free of charge, without a visit."],
    de: ["Den Wert kennen, ohne Verkaufsabsicht", "Sie erhalten kostenlos die amtlichen Preise Ihrer Gemeinde und die Online-Werteinschätzung, ohne Besuch."],
  };
  for (const l of LANGUES) {
    const q = questionnaire(l);
    assert.deepEqual([plat(q.sale_valeur_seule), plat(q.sale_valeur_seule_sub)], choix[l], l);
    assert.equal(plat(JSON.parse(lire(`messages/estimation/${l}.json`)).fiche.p_valeur_seule), choix[l][0], l);
    assert.ok(!/\{tarif/.test(q.sale_valeur_seule_sub + q.done_value), l);
  }
  assert.ok(JSON.stringify(JSON.parse(lire("messages/fr.json"))).includes('"Veut seulement la valeur"'), "libelle de l'admin garde");
});

await test("A1 : le meme texte de prix sous succession, separation et banque ; le montant vient du reglage", () => {
  const mission: Record<L, string> = {
    fr: "Une mission spécifique avec un rapport écrit détaillé, à partir de {tarif}, entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property.",
    en: "A specific assignment with a detailed written report, from {tarif}, fully deducted from our fees if you then sell with MAPA Property.",
    de: "Ein besonderer Auftrag mit ausführlichem schriftlichem Bericht, ab {tarif}, vollständig von unserem Honorar abgezogen, wenn Sie danach mit MAPA Property verkaufen.",
  };
  for (const l of LANGUES) {
    assert.equal(plat(questionnaire(l).sale_mission_sub), mission[l], l);
    assert.ok(plat(remplirTarifs(mission[l], TARIFS, l)).includes(plat(prixHt({ ht: 350, tva: 17 }, l))), l);
  }
  const ecran = lire("components/forms/EstimateQuestionnaire.tsx");
  assert.match(ecran, /d === "valeur_seule" \? t\("sale_valeur_seule_sub"\) : parcoursDe\(d\) === "convenance" \? remplirTarifs\(t\("sale_mission_sub"/);
  assert.deepEqual(["succession", "separation", "banque"].map(parcoursDe), ["convenance", "convenance", "convenance"]);
});

await test("A1 : « Connaitre la valeur » : aucun ecran de visite, aucune visite ni tarif envoye, meme apres un changement d'avis", () => {
  for (const type of ["appartement", "maison", "terrain", "commerce"] as const) {
    assert.ok(!stepsFor(type, "valeur_seule").includes("visite"), type);
    for (const r of ["succession", "3_mois", ""] as const) assert.ok(stepsFor(type, r).includes("visite"), `${type} ${r}`);
  }
  // Le visiteur avait accepte une visite payante, puis il revient et choisit « Connaitre la valeur ».
  const s: QState = { ...INITIAL_STATE, type: "appartement", livingSurface: "85", delaiVente: "valeur_seule", visite: "oui", tarifAccepte: { ht: 350, tva: 17, texte: "fictif" } };
  assert.equal(stepReady("visite", s, 2027, TARIFS), true);
  const corps = buildPayload(s, { attribution: null, sessionId: "", locale: "fr", captchaToken: null });
  assert.deepEqual([corps.visiteDemandee, corps.tarifAccepte], [false, undefined]);
});

await test("A1 : le serveur refuse aussi la visite payante pour ce choix ; l'immeuble reste sur devis ; une ancienne demande reste lisible", () => {
  const b: Record<string, unknown> = { type: "maison", livingSurface: 120, delaiVente: "valeur_seule", visiteDemandee: true };
  assert.equal(poserVisite(b, TARIFS, new Date("2027-01-01T10:00:00Z")), "ok");
  const v = lireVisite(b);
  assert.deepEqual([v.demandee, v.surDevis, v.tarif, v.aConfirmer], [false, false, null, false]);
  const immeuble: Record<string, unknown> = { type: "immeuble", delaiVente: "valeur_seule", visiteDemandee: true };
  assert.equal(poserVisite(immeuble, TARIFS, new Date("2027-01-01T10:00:00Z")), "ok");
  assert.equal(lireVisite(immeuble).surDevis, true);
  const ancienne = { type: "maison", livingSurface: 120, delaiVente: "valeur_seule", visiteDemandee: true, visiteTarif: { ht: 500, tva: 17 } };
  assert.deepEqual(lireVisite(ancienne).tarif, { ht: 500, tva: 17 });
  assert.deepEqual([visiteProposee("valeur_seule"), visiteProposee("succession"), visiteProposee("valeur_seule", "immeuble")], [false, true, true]);
});

await test("A1 : l'e-mail de l'avis de valeur ne propose aucune visite payante pour ce choix, en quatre langues", () => {
  for (const l of ["fr", "en", "de", "lb"] as const) {
    const t = phraseVisite(l, { type: "maison", livingSurface: 120, delaiVente: "valeur_seule" }, TARIFS)!;
    assert.ok(t && !/\d|payant|charge|kostenpflichtig|kascht/i.test(t), `${l} : ${t}`);
    assert.ok(/\d/.test(phraseVisite(l, { type: "maison", livingSurface: 120, delaiVente: "succession" }, TARIFS)!), l);
  }
});

await test("A2 : e-mail « avis de valeur », paragraphe valide, sans contradiction ni montant", () => {
  const modele = (JSON.parse(lire("lib/email/modeles-emails.json")).modeles as { id: string; paragraphes: Record<string, string[]> }[]).find((m) => m.id === "avis-de-valeur")!;
  const p = (l: string) => plat(modele.paragraphes[l][1]);
  assert.ok(p("fr").startsWith("Si vous envisagez de vendre, je passe volontiers chez vous pour établir un avis de valeur de [votre maison à Mamer], sans engagement. Sans projet de vente, l'avis de valeur en ligne est gratuit. "));
  assert.ok(p("fr").includes("au tarif affiché sur notre page Honoraires"));
  for (const l of ["fr", "en", "de", "lb"]) assert.ok(!/même sans aucun projet|even with no plan|auch ganz ohne|och ganz ouni|\{tarif|€/i.test(p(l)), `${l} : ${p(l)}`);
  const allemand = modele.paragraphes.de.join(" ");
  assert.ok(!/Umschuldung/.test(allemand) && /Refinanzierung/.test(allemand));
});

const OFF: Record<L, string> = {
  fr: "Environ une vente de logement sur dix se fait sans annonce publique en Europe, et environ une sur trois dans le haut de gamme, selon les chiffres récents disponibles.",
  en: "Around one home sale in ten takes place without a public listing in Europe, and around one in three in the high-end segment, according to the recent figures available.",
  de: "Etwa jeder zehnte Wohnungsverkauf in Europa erfolgt ohne öffentliche Anzeige, im gehobenen Segment etwa jeder dritte, nach den neuesten verfügbaren Zahlen.",
};
await test("A3 : Elena et page ARCOVA, phrases exactes ; plus aucune tendance ni prime off-market sans source", () => {
  for (const id of ["E058", "E065", "E100"]) for (const l of LANGUES) assert.ok(plat(FILE_ENTRIES.find((e) => e.id === id)!.answer[l]).includes(OFF[l]), `${id} ${l}`);
  const arcova: Record<L, string> = { fr: "La discrétion protège la négociation.", en: "Discretion protects the negotiation.", de: "Diskretion schützt die Verhandlung." };
  for (const l of LANGUES) assert.ok(plat(JSON.parse(lire(`messages/${l}.json`)).arcova.valuation_text).startsWith(arcova[l]), l);
  const tendance = /de plus en plus|more and more|increasingly|immer mehr|zunehmend|prime (sensible|de)|meaningful premium|spürbare[nr]? Aufschlag|se valorise mieux|is better valued|bessere Bewertung/i;
  const sujet = /off[ -]?market|hors marché|sans annonce|arcova|confidenti|vertraulich/i;
  const textes = [
    ...["fr", "en", "de"].flatMap((l) => aPlat(JSON.parse(lire(`messages/${l}.json`)), l).filter(([k]) => !/^\w\w\.admin/.test(k))),
    ...aPlat(JSON.parse(lire("lib/elena/elena-qa.json")), "elena"),
    ...aPlat(JSON.parse(lire("lib/email/modeles-emails.json")), "emails"),
    ...["app", "lib"].flatMap((d) => (readdirSync(join(root, d), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).flatMap((f) => plat(lire(`${d}/${f}`)).split("\n").map((x, i): [string, string] => [`${d}/${f}:${i + 1}`, x]))),
  ];
  const fautes = textes.filter(([, v]) => tendance.test(v) && sujet.test(v)).map(([k, v]) => `${k} : ${v.slice(Math.max(0, v.search(tendance) - 60), v.search(tendance) + 100)}`);
  assert.equal(fautes.length, 0, `\n${fautes.join("\n")}`);
});

await test("A4 : SQL 93, Pack Video identique a Elena, et le SQL 91 ne change que par le moment du paiement", () => {
  assert.deepEqual(textes93.map((t) => [t.page, t.question]), [["elena", "Qu'est-ce que le Pack Vidéo ?"]]);
  const ajout: Record<L, string> = { fr: " payable à la signature du mandat,", en: " payable when the mandate is signed,", de: " zahlbar bei Unterzeichnung des Mandats," };
  const phrase: Record<L, string> = {
    fr: "Avec un mandat autonome : même tarif, payable à la signature du mandat, sans publication sur les réseaux de MAPA Property et sans publicité payante, et le Pack Vidéo n'est pas déduit des honoraires.",
    en: "With an autonomous mandate: same price, payable when the mandate is signed, without publication on MAPA Property's social media and without paid advertising, and the Video Pack is not deducted from the fees.",
    de: "Bei einem autonomen Mandat: gleicher Preis, zahlbar bei Unterzeichnung des Mandats, ohne Veröffentlichung in den sozialen Netzwerken von MAPA Property und ohne bezahlte Werbung, und das Videopaket wird nicht vom Honorar abgezogen.",
  };
  for (const l of LANGUES) {
    assert.equal(textes93[0].answer[l], FILE_ENTRIES.find((e) => e.id === "E034")!.answer[l], l);
    assert.ok(plat(textes93[0].answer[l]).endsWith(phrase[l]), l);
    const i = textes93[0].answer[l].lastIndexOf(ajout[l]);
    assert.equal(textes93[0].answer[l].slice(0, i) + textes93[0].answer[l].slice(i + ajout[l].length), textes91[0].answer[l], l);
  }
});

await test("A4 : SQL 93, off-market : les trois remplacements donnent les reponses d'Elena, et une seconde execution ne change rien", () => {
  assert.equal(phrases93.length, 3);
  for (const [i, id] of ["E058", "E065", "E100"].entries()) {
    const e = FILE_ENTRIES.find((x) => x.id === id)!;
    const p = phrases93[i];
    for (const l of LANGUES) {
      assert.ok(e.answer[l].includes(p.nouveau[l]), `${id} ${l}`);
      assert.ok(plat(p.nouveau[l]).startsWith(OFF[l]) && !e.answer[l].includes(p.ancien[l]), `${id} ${l}`);
    }
    const avant = { page: "elena", question: e.question.fr, answer: Object.fromEntries(LANGUES.map((l) => [l, e.answer[l].replace(p.nouveau[l], p.ancien[l])])) as Record<L, string> };
    const apres = applique93(avant);
    assert.deepEqual(apres.answer, { fr: e.answer.fr, en: e.answer.en, de: e.answer.de }, id);
    assert.deepEqual(applique93(apres), apres, `${id} rejoue`);
  }
});

await test("A4 : SQL 93, meme modele que le SQL 92 : une transaction, sauvegarde avant, rejouable, controles numerotes, aucun point d'exclamation", () => {
  assert.ok(sql93Entier.split("\n").slice(0, 4).includes("-- À exécuter par Julien après test local par Claude, après le SQL 92"));
  assert.ok(!sql93Entier.includes("!") && !/[\u2013\u2014]/.test(sql93Entier) && !/TTC/.test(sql93Entier));
  for (const x of ["BEGIN", "COMMIT"]) assert.equal((sql93.match(new RegExp(`^${x};`, "gm")) ?? []).length, 1, x);
  assert.equal((sql93.match(/INSERT INTO public\.sauvegarde_textes_20261227/g) ?? []).length, 3);
  assert.ok(sql93.lastIndexOf("INSERT INTO public.sauvegarde_textes_20261227") < sql93.indexOf("UPDATE public.faqs"));
  const temporaires = [...sql93.matchAll(/CREATE TEMP TABLE (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(temporaires, ["textes_93", "phrases_93", "nouveaux_93"]);
  for (const t of temporaires) assert.ok(sql93.includes(`DROP TABLE IF EXISTS pg_temp.${t};`) && sql93.indexOf(`DROP TABLE IF EXISTS pg_temp.${t};`) < sql93.indexOf(`CREATE TEMP TABLE ${t}`), t);
  assert.ok(!/\b(DELETE|TRUNCATE|ALTER|GRANT|REVOKE|POLICY)\b|DROP TABLE (?!IF EXISTS pg_temp\.(textes|phrases|nouveaux)_93;)/.test(sql93));
  const controles = sql93.slice(sql93.indexOf("COMMIT;"));
  assert.deepEqual([...controles.matchAll(/^SELECT '(\d)\./gm)].map((m) => m[1]), ["1", "2", "3", "4", "5"]);
  assert.equal((controles.match(/^UNION ALL$/gm) ?? []).length, 4);
});

await fin();
