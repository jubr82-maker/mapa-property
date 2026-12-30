// Pack Video (30 dec. 2026) : la grille de Julien, la meme partout, en trois
// langues : pages des mandats, page Honoraires, Elena et SQL 89 (non execute).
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

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const { test, fin } = compteur();
const LANGUES = ["fr", "en", "de"] as const;
type L = (typeof LANGUES)[number];

/** Grille de Julien (25 avril 2026), avec la forme des prix de chaque langue. */
const GRILLE: Record<L, [string, string][]> = {
  fr: [["Appartement jusqu'à 150 m²", "750 € HT + TVA 17 %"], ["Maison jusqu'à 350 m²", "1 250 € HT + TVA 17 %"], ["Maison de plus de 350 m²", "sur devis"]],
  en: [["Flat up to 150 m²", "€750 excl. VAT + VAT 17%"], ["House up to 350 m²", "€1,250 excl. VAT + VAT 17%"], ["House over 350 m²", "by quotation"]],
  de: [["Wohnung bis 150 m²", "750 € netto + MwSt. 17 %"], ["Haus bis 350 m²", "1 250 € netto + MwSt. 17 %"], ["Haus über 350 m²", "auf Angebot"]],
};
const PAYABLE: Record<L, RegExp> = { fr: /payable à la signature du mandat/i, en: /payable when the mandate is signed/i, de: /bei Unterzeichnung des Mandats zahlbar|zahlbar bei Unterzeichnung des Mandats/i };
const DEDUIT: Record<L, RegExp> = { fr: /entièrement déduit de nos honoraires à l'acte si la vente se fait/, en: /fully deducted from our fees at the notarial deed if the sale goes through/, de: /vollständig von unserem Honorar bei der notariellen Urkunde abgezogen, wenn der Verkauf zustande kommt/ };
const AUTONOME: Record<L, RegExp> = { fr: /même tarif( que pour les autres mandats)?, sans publication sur les réseaux de MAPA Property et sans publicité payante/i, en: /same price( as for the other mandates)?, without publication on MAPA Property's social media and without paid advertising/i, de: /gleicher Preis( wie bei den anderen Mandaten)?, ohne Veröffentlichung in den sozialen Netzwerken von MAPA Property und ohne bezahlte Werbung/i };
const DEDUCTION = /dédui|deduct|abgezogen|angerechnet/i;
const messages = (l: L) => JSON.parse(lire(`messages/${l}.json`)).mandate_common as Record<string, string>;
const e034 = (l: L) => plat(FILE_ENTRIES.find((e) => e.id === "E034")!.answer[l]);
const section = (l: L) => honoraires[l].sections.find((s) => /^(Pack Vidéo|Video Pack|Videopaket)$/.test(s.heading ?? ""))!.paragraphs.map(plat);
const memeTexte = (s: string) => plat(s).replace(/\s/g, " ").toLowerCase();

await test("pages des mandats : trois lignes, le bon prix devant le bon bien, en trois langues", () => {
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
    assert.ok(p.some((x) => AUTONOME[l].test(x)), `${l} : autonome`);
  }
});

await test("Elena : la question sur le prix du pack video donne la grille", () => {
  for (const q of ["quel est le prix du pack vidéo ?", "How much is the video pack?", "Was kostet das Videopaket?"]) assert.equal(recognizeByRules(q, FILE_ENTRIES), "E034", q);
  for (const l of LANGUES) {
    for (const [bien, prix] of GRILLE[l]) assert.ok(e034(l).includes(`${bien}: ${prix}`) || e034(l).includes(`${bien} : ${prix}`), `${l} ${bien}`);
    assert.ok(PAYABLE[l].test(e034(l)) && DEDUIT[l].test(e034(l)) && AUTONOME[l].test(e034(l)), l);
  }
});

await test("mandat autonome : aucune deduction annoncee, nulle part (question pour Julien)", () => {
  for (const l of LANGUES) {
    const elena = e034(l).slice(e034(l).search(/mandat autonome|autonomous mandate|autonomen Mandat/));
    const page = section(l).find((x) => /^(Mandat autonome|Autonomous mandate|Autonomes Mandat)/.test(x))!;
    for (const t of [plat(messages(l).pack_autonome), page, elena]) assert.ok(t && AUTONOME[l].test(t) && !DEDUCTION.test(t), `${l} : ${t}`);
  }
});

await test("SQL 89 : memes reponses qu'Elena, une transaction, sauvegarde avant, rejouable, sans point d'exclamation", () => {
  assert.equal(textes89.length, 2);
  for (const t of textes89) {
    const e = FILE_ENTRIES.find((x) => x.question.fr === t.question)!;
    for (const l of LANGUES) assert.equal(plat(t.answer[l]), plat(e.answer[l]), `${t.question} ${l}`);
  }
  assert.ok(!sql89Entier.includes("!") && !/[\u2013\u2014]/.test(sql89Entier));
  assert.equal((sql89.match(/^BEGIN;/gm) ?? []).length, 1);
  assert.equal((sql89.match(/^COMMIT;/gm) ?? []).length, 1);
  assert.equal((sql89.match(/INSERT INTO public\.sauvegarde_textes_20261227/g) ?? []).length, 3);
  assert.ok(sql89.lastIndexOf("INSERT INTO public.sauvegarde_textes_20261227") < sql89.indexOf("UPDATE public.faqs"));
  assert.ok(!/\b(DELETE|TRUNCATE|ALTER|GRANT|REVOKE|POLICY)\b|DROP TABLE (?!IF EXISTS pg_temp\.(textes|nouveaux)_89;)/.test(sql89));
  assert.equal((sql89.match(/^SELECT /gm) ?? []).length - (sql89.match(/^SELECT f\.id|^SELECT 'faqs'/gm) ?? []).length, (sql89.match(/^UNION ALL$/gm) ?? []).length + 1, "un seul tableau de controles");
});

await fin();
