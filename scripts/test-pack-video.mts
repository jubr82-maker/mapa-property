// Pack Video (30 dec. 2026) : la grille de Julien, la meme partout, en trois
// langues : pages des mandats, page Honoraires, Elena, SQL 89 et SQL 91 (execute).
// Quatre lignes de prix et deux regles : deduit des honoraires avec un mandat
// exclusif, semi-exclusif ou simple ; non deduit avec un mandat autonome.
// Sans reseau ni base. Lancement : pnpm test:pack-video
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { honoraires } from "../lib/legal/honoraires";
import { lignesTarif } from "../lib/legal/tableau-honoraires";
import { FILE_ENTRIES } from "../lib/elena/qa";
import { recognizeByRules } from "../lib/elena/recognize";
import { compteur } from "./test-helpers/compteur";
import { sql89, sql89Entier, textes89 } from "./test-helpers/sql89";
import { applique91, sql91, sql91Entier, textes91 } from "./test-helpers/sql91";
import { applique93 } from "./test-helpers/sql93";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const { test, fin } = compteur();
const LANGUES = ["fr", "en", "de"] as const;
type L = (typeof LANGUES)[number];

/** Grille de Julien (30 decembre 2026), avec la forme des prix de chaque langue. */
const GRILLE: Record<L, [string, string][]> = {
  fr: [["Appartement jusqu'à 150 m²", "750 € HT + TVA 17 %"], ["Appartement de plus de 150 m²", "sur devis"], ["Maison jusqu'à 350 m²", "1 250 € HT + TVA 17 %"], ["Maison de plus de 350 m²", "sur devis"]],
  en: [["Flat up to 150 m²", "€750 excl. VAT + VAT 17%"], ["Flat over 150 m²", "by quotation"], ["House up to 350 m²", "€1,250 excl. VAT + VAT 17%"], ["House over 350 m²", "by quotation"]],
  de: [["Wohnung bis 150 m²", "750 € netto + MwSt. 17 %"], ["Wohnung über 150 m²", "auf Angebot"], ["Haus bis 350 m²", "1 250 € netto + MwSt. 17 %"], ["Haus über 350 m²", "auf Angebot"]],
};
const PAYABLE: Record<L, RegExp> = { fr: /payable à la signature du mandat/i, en: /payable when the mandate is signed/i, de: /bei Unterzeichnung des Mandats zahlbar|zahlbar bei Unterzeichnung des Mandats/i };
const DEDUIT: Record<L, RegExp> = { fr: /entièrement déduit de nos honoraires à l'acte si la vente se fait/, en: /fully deducted from our fees at the notarial deed if the sale goes through/, de: /vollständig von unserem Honorar bei der notariellen Urkunde abgezogen, wenn der Verkauf zustande kommt/ };
const AUTONOME: Record<L, RegExp> = { fr: /même tarif, payable à la signature du mandat, sans publication sur les réseaux de MAPA Property et sans publicité payante/i, en: /same price, payable when the mandate is signed, without publication on MAPA Property's social media and without paid advertising/i, de: /gleicher Preis, zahlbar bei Unterzeichnung des Mandats, ohne Veröffentlichung in den sozialen Netzwerken von MAPA Property und ohne bezahlte Werbung/i };
const NON_DEDUIT: Record<L, RegExp> = { fr: /le Pack Vidéo n'est pas déduit des honoraires/i, en: /the Video Pack is not deducted from the fees/i, de: /das Videopaket wird nicht vom Honorar abgezogen/i };
/** Decision de Julien (31 dec. 2026), mot pour mot : page du mandat autonome et page Honoraires. */
const PHRASE_AUTONOME: Record<L, string> = {
  fr: "En mandat autonome, le Pack Vidéo est une option : même tarif, payable à la signature du mandat, et il n'est pas déduit des honoraires.",
  en: "With an autonomous mandate, the Video Pack is an option: same price, payable when the mandate is signed, and it is not deducted from the fees.",
  de: "Bei einem autonomen Mandat ist das Videopaket eine Option: gleicher Preis, zahlbar bei Unterzeichnung des Mandats, und es wird nicht vom Honorar abgezogen.",
};
/** Ce que le mandat autonome ne comprend pas, garde a la suite de la phrase. */
const SANS_PUBLICITE: Record<L, RegExp> = { fr: /sans publication sur les réseaux de MAPA Property et sans publicité payante/, en: /without publication on MAPA Property's social media and without paid advertising/, de: /ohne Veröffentlichung in den sozialen Netzwerken von MAPA Property und ohne bezahlte Werbung/ };
const DEDUCTION =/dédui|deduct|abgezogen|angerechnet/gi;
const messages = (l: L) => JSON.parse(lire(`messages/${l}.json`)).mandate_common as Record<string, string>;
const e034 = (l: L) => plat(FILE_ENTRIES.find((e) => e.id === "E034")!.answer[l]);
const section = (l: L) => honoraires[l].sections.find((s) => /^(Pack Vidéo|Video Pack|Videopaket)$/.test(s.heading ?? ""))!.paragraphs.map(plat);
const memeTexte = (s: string) => plat(s).replace(/\s/g, " ").toLowerCase();

await test("pages des mandats : quatre lignes, le bon prix devant le bon bien, en trois langues", () => {
  for (const l of LANGUES) {
    const m = messages(l);
    GRILLE[l].forEach(([bien, prix], i) => {
      assert.equal(plat(m[`pack_line_${i + 1}_label`]), bien, l);
      assert.equal(memeTexte(m[`pack_line_${i + 1}_price`]), prix.toLowerCase(), l);
    });
    assert.ok(PAYABLE[l].test(plat(m.pack_conditions)) && DEDUIT[l].test(plat(m.pack_conditions)), `${l} : conditions`);
  }
  const page = lire("app/[locale]/mandats/[type]/page.tsx");
  assert.match(page, /\{!recherche && \(\s*<section className=\{SECTION\} data-mandat-pack-video>/, "mandats de vente seulement");
  assert.match(page, /config\.slug === "autonome" \? "pack_autonome" : "pack_conditions"/);
  assert.match(page, /\(\[1, 2, 3, 4\] as const\)/, "les quatre lignes sont affichees");
});

await test("page Honoraires : meme grille, montants presentes en tableau", () => {
  for (const l of LANGUES) {
    const p = section(l);
    for (const [bien, prix] of GRILLE[l]) {
      const ligne = p.find((x) => x.startsWith(bien));
      assert.ok(ligne && ligne.includes(prix), `${l} ${bien} : ${ligne}`);
      assert.equal(lignesTarif(ligne!).length, 1, `${l} ${bien}`);
    }
    assert.ok(p.some((x) => PAYABLE[l].test(x) && DEDUIT[l].test(x)), `${l} : conditions`);
  }
});

await test("31 dec. : mandat autonome, la phrase exacte de Julien sur la page du mandat et sur la page Honoraires, en trois langues", () => {
  for (const l of LANGUES) {
    const autonome = [plat(messages(l).pack_autonome), ...section(l).filter((x) => x.startsWith(PHRASE_AUTONOME[l].slice(0, 20)))];
    assert.equal(autonome.length, 2, l);
    for (const t of autonome) assert.ok(t.startsWith(PHRASE_AUTONOME[l]) && SANS_PUBLICITE[l].test(t), `${l} : ${t}`);
  }
});

await test("Elena : la question sur le prix du pack video donne les quatre lignes et les deux regles", () => {
  for (const q of ["quel est le prix du pack vidéo ?", "How much is the video pack?", "Was kostet das Videopaket?"]) assert.equal(recognizeByRules(q, FILE_ENTRIES), "E034", q);
  for (const l of LANGUES) {
    for (const [bien, prix] of GRILLE[l]) assert.ok(e034(l).includes(`${bien}: ${prix}`) || e034(l).includes(`${bien} : ${prix}`), `${l} ${bien}`);
    assert.ok(PAYABLE[l].test(e034(l)) && DEDUIT[l].test(e034(l)) && AUTONOME[l].test(e034(l)) && NON_DEDUIT[l].test(e034(l)), l);
  }
});

await test("mandat autonome : meme tarif et non deduit des honoraires, ecrit partout, aucune autre deduction", () => {
  for (const l of LANGUES) {
    const elena = e034(l).slice(e034(l).search(/mandat autonome|autonomous mandate|autonomen Mandat/));
    const page = section(l).find((x) => x.startsWith(PHRASE_AUTONOME[l]))!;
    assert.ok(AUTONOME[l].test(elena) && NON_DEDUIT[l].test(elena), `${l} : ${elena}`);
    for (const t of [plat(messages(l).pack_autonome), page, elena]) assert.ok(t && t.match(DEDUCTION)?.length === 1, `${l} : ${t}`);
  }
});

await test("SQL 89 : memes reponses qu'Elena, une transaction, sauvegarde avant, rejouable, sans point d'exclamation", () => {
  assert.equal(textes89.length, 2);
  for (const t of textes89) {
    const e = FILE_ENTRIES.find((x) => x.question.fr === t.question)!;
    // La reponse sur le Pack Video est remplacee ensuite par les SQL 91 et 93.
    for (const l of LANGUES) assert.equal(plat(applique93(applique91(t)).answer[l]), plat(e.answer[l]), `${t.question} ${l}`);
  }
  assert.ok(!sql89Entier.includes("!") && !/[\u2013\u2014]/.test(sql89Entier));
  assert.equal((sql89.match(/^BEGIN;/gm) ?? []).length, 1);
  assert.equal((sql89.match(/^COMMIT;/gm) ?? []).length, 1);
  assert.equal((sql89.match(/INSERT INTO public\.sauvegarde_textes_20261227/g) ?? []).length, 3);
  assert.ok(sql89.lastIndexOf("INSERT INTO public.sauvegarde_textes_20261227") < sql89.indexOf("UPDATE public.faqs"));
  assert.ok(!/\b(DELETE|TRUNCATE|ALTER|GRANT|REVOKE|POLICY)\b|DROP TABLE (?!IF EXISTS pg_temp\.(textes|nouveaux)_89;)/.test(sql89));
  assert.equal((sql89.match(/^SELECT /gm) ?? []).length - (sql89.match(/^SELECT f\.id|^SELECT 'faqs'/gm) ?? []).length, (sql89.match(/^UNION ALL$/gm) ?? []).length + 1, "un seul tableau de controles");
});

await test("SQL 91 : une seule ligne, identique a Elena, en-tete d'execution, sauvegarde avant, trois controles", () => {
  assert.deepEqual(textes91.map((t) => [t.page, t.question]), [["elena", "Qu'est-ce que le Pack Vidéo ?"]]);
  // Identique a Elena une fois le SQL 93 passe (moment du paiement en mandat autonome).
  for (const l of LANGUES) assert.equal(applique93(textes91[0]).answer[l], FILE_ENTRIES.find((e) => e.id === "E034")!.answer[l], l);
  assert.ok(sql91Entier.includes("Exécuté en production le 30 décembre 2026, contrôles 0, 0, 1"));
  assert.ok(!sql91Entier.includes("!") && !/[\u2013\u2014]/.test(sql91Entier));
  assert.equal((sql91.match(/^BEGIN;/gm) ?? []).length, 1);
  assert.equal((sql91.match(/^COMMIT;/gm) ?? []).length, 1);
  assert.equal((sql91.match(/INSERT INTO public\.sauvegarde_textes_20261227/g) ?? []).length, 3);
  assert.ok(sql91.lastIndexOf("INSERT INTO public.sauvegarde_textes_20261227") < sql91.indexOf("UPDATE public.faqs"));
  assert.ok(sql91.includes("DROP TABLE IF EXISTS pg_temp.textes_91;") && sql91.includes("DROP TABLE IF EXISTS pg_temp.nouveaux_91;"));
  assert.ok(!/\b(DELETE|TRUNCATE|ALTER|GRANT|REVOKE|POLICY)\b|DROP TABLE (?!IF EXISTS pg_temp\.(textes|nouveaux)_91;)/.test(sql91));
  assert.deepEqual([...sql91.slice(sql91.indexOf("COMMIT;")).matchAll(/^SELECT '(\d)\./gm)].map((m) => m[1]), ["1", "2", "3"]);
});

await fin();
