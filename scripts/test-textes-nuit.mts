// Textes de la nuit du 29 au 30 dec. 2026, sans reseau ni base : estimation
// gratuite, mandat de recherche, gestion locative, protection des donnees, gras.
// Lancement : pnpm test:textes-nuit
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cgu } from "../lib/legal/cgu";
import { cgv } from "../lib/legal/cgv";
import { honoraires } from "../lib/legal/honoraires";
import { rgpd } from "../lib/legal/rgpd";
import { FILE_ENTRIES } from "../lib/elena/qa";
import { morceauxGras, reponsePourGoogle, sansGras } from "../lib/faq/gras";
import { remplirTarifs } from "../lib/estimation/tarifs-visite";
import { TexteGras } from "../components/ui/TexteGras";
import { compteur } from "./test-helpers/compteur";
import { sql88, textes88 } from "./test-helpers/sql88";

const root = join(import.meta.dirname, "..");
const { test, fin } = compteur();
const LANGUES = ["fr", "en", "de"] as const;
type L = (typeof LANGUES)[number];
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const aPlat = (o: unknown, cle = ""): [string, string][] =>
  typeof o === "string" ? [[cle, plat(o)]] : Object.entries(o ?? {}).flatMap(([k, v]) => aPlat(v, cle ? `${cle}.${k}` : k));
const messages = Object.fromEntries(LANGUES.map((l) => [l, aPlat(JSON.parse(readFileSync(join(root, `messages/${l}.json`), "utf8")))])) as Record<L, [string, string][]>;
const publics = (l: L) => messages[l].filter(([k]) => !k.startsWith("admin"));
const legal = (l: L): [string, string][] => Object.entries({ cgu, cgv, honoraires, rgpd }).flatMap(([nom, doc]) => aPlat((doc as Record<L, unknown>)[l], nom));
const elena = (l: L): [string, string][] => FILE_ENTRIES.map((e) => [e.id, plat(e.answer[l])]);
const base88 = (l: L): [string, string][] => textes88.map((t) => [`sql88 ${t.page} ${t.question}`, plat(t.answer[l])]);
const tout = (l: L) => [...publics(l), ...legal(l), ...elena(l), ...base88(l)];
const fautes = (l: L, re: RegExp, textes = tout(l)) => textes.filter(([, v]) => re.test(v)).map(([k, v]) => `${l} ${k} : ${v.slice(Math.max(0, v.search(re) - 40), v.search(re) + 60)}`);

test("messages : memes cles en francais, en anglais et en allemand", () => {
  // Les listes (mots cles des annonces) n'ont pas la meme longueur dans chaque langue : le rang est ignore.
  const cles = (l: L) => [...new Set(messages[l].map(([k]) => k.replace(/\.\d+(?=\.|$)/g, ".n")))].sort();
  assert.deepEqual(cles("en"), cles("fr"));
  assert.deepEqual(cles("de"), cles("fr"));
});

test("anciennes regles disparues : avance de 250 ou 500, 100 km, preavis de 15 jours, gestion a 6-8 %", () => {
  const ancien: Record<L, RegExp> = {
    fr: /(?<!\d )\b(250|500) (€|euros) HT|jusqu'à 100 km|préavis de 15 jours|6 % à 8 %|HT du loyer mensuel/i,
    en: /€(250|500) \(?excl|\b(250|500) euros excl|up to 100 km|15 days' notice|6% to 8%|of (the )?monthly rent/i,
    de: /(?<!\d )\b(250|500) (€|Euro) (zzgl|netto)|bis 100 km|Frist von 15 Tagen|6 % bis 8 %|der Monatsmiete[.,:;]/i,
  };
  for (const l of LANGUES) assert.deepEqual(fautes(l, ancien[l]), [], l);
});

test("aucun montant TTC dans les textes vus par un client", () => {
  const ttc = /\bTTC\b|incl\. VAT|including VAT|VAT included|inkl\. MwSt|einschließlich MwSt/i;
  for (const l of LANGUES) assert.deepEqual(fautes(l, ttc), [], l);
});

test("aucun tiret long ni demi-cadratin dans les textes legaux, Elena et le SQL 88", () => {
  for (const l of LANGUES) assert.deepEqual(fautes(l, /[\u2013\u2014]/, [...legal(l), ...elena(l), ...base88(l)]), [], l);
  assert.ok(!/[\u2013\u2014]/.test(sql88));
});

test("estimation : texte du 29 dec. en base (SQL 88, historique), regle du 31 dec. chez Elena et sur la page Vendre", () => {
  const attendu = [
    "**Non, elle est gratuite.** Dès votre demande en ligne, vous recevez par e-mail les prix de vente officiels de votre commune. Sous 24 heures (48 heures le week-end), Julien Brebion, directeur immobilier chez MAPA Property, vous envoie un avis de valeur personnalisé. La visite d'estimation chez vous est elle aussi gratuite et sans engagement.",
    "**Un cas particulier :** si vous avez besoin d'une évaluation pour un motif précis, sans projet de vente (succession, séparation, dossier bancaire…), il s'agit d'une mission spécifique avec un rapport écrit détaillé. Ce travail est facturé à partir de 350 € HT + TVA 17 %.",
    "**Et si vous vendez ensuite avec MAPA Property, ce montant est entièrement déduit de nos honoraires de vente.**",
  ].join("\n\n");
  const rempli = (s: string) => plat(remplirTarifs(s, { appartement: 350, maison: 500, grand: 650, tva: 17 }, "fr"));
  assert.equal(rempli(textes88.find((t) => t.page === "*")!.answer.fr), attendu);
  // 31 dec. 2026 : visite gratuite « si vous envisagez de vendre » (le SQL 92 apportera ce texte en base).
  const nouveau = [
    "**Non, elle est gratuite.** Dès votre demande en ligne, vous recevez par e-mail les prix de vente officiels de votre commune. Sous 24 heures (48 heures le week-end), Julien Brebion, directeur immobilier chez MAPA Property, vous envoie un avis de valeur personnalisé.",
    "**La visite d'estimation est gratuite et sans engagement si vous envisagez de vendre.** Pour une évaluation à un motif précis (succession, séparation, dossier bancaire) sans projet de vente, nous proposons une mission spécifique à partir de 350 € HT + TVA 17 %, **entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property.**",
  ].join("\n\n");
  assert.equal(rempli(FILE_ENTRIES.find((e) => e.id === "E043")!.answer.fr), nouveau);
  const site = publics("fr").find(([k]) => k === "intent_pages.sell.faq_a4")![1];
  assert.equal(rempli(site), nouveau);
});

test("pages de presentation du mandat de recherche : aucun montant en euros", () => {
  for (const l of LANGUES)
    assert.deepEqual(fautes(l, /\d ?(€|euro)|€ ?\d/i, publics(l).filter(([k]) => /^(mandate_recherche|mandates_home\.recherche|intent_pages\.search)/.test(k))), [], l);
});

test("estimation deduite des honoraires de vente : page Honoraires et CGV", () => {
  const deduit: Record<L, RegExp> = { fr: /entièrement déduit de nos honoraires|dédui/, en: /deducted from our sale fees|deducted/, de: /von unserem Verkaufshonorar abgezogen|abgezogen/ };
  for (const l of LANGUES) for (const nom of ["honoraires", "cgv"]) assert.ok(legal(l).some(([k, v]) => k.startsWith(nom) && /350|évaluation|valuation|Bewertung|vendez|sell|verkaufen/.test(v) && deduit[l].test(v)), `${l} ${nom}`);
});

test("gras : affiche en <strong>, jamais d'etoile a l'ecran, chez Google ni dans un e-mail", () => {
  assert.deepEqual(morceauxGras("a **b** c"), [{ texte: "a ", gras: false }, { texte: "b", gras: true }, { texte: " c", gras: false }]);
  assert.deepEqual(morceauxGras("5 * 3 ** 2"), [{ texte: "5 * 3 ** 2", gras: false }]);
  for (const l of LANGUES) {
    const t = FILE_ENTRIES.find((e) => e.id === "E043")!.answer[l];
    const h = renderToStaticMarkup(createElement(TexteGras, { texte: t }));
    assert.equal((h.match(/<strong/g) ?? []).length, 3, l);
    assert.ok(!h.includes("*") && !sansGras(t).includes("*") && !/[*\n]/.test(reponsePourGoogle(t)), l);
  }
  for (const [k, v] of LANGUES.flatMap((l) => tout(l))) assert.equal((v.match(/\*\*/g) ?? []).length % 2, 0, k);
});

test("SQL 88 : une transaction, sauvegarde avant modification, aucune suppression ni droit modifie", () => {
  assert.equal((sql88.match(/^BEGIN;/gm) ?? []).length, 1);
  assert.equal((sql88.match(/^COMMIT;/gm) ?? []).length, 1);
  assert.equal(textes88.length, 13);
  assert.ok(sql88.lastIndexOf("INSERT INTO public.sauvegarde_textes_20261227") < sql88.indexOf("UPDATE public.faqs"));
  assert.ok(!/\b(DELETE|TRUNCATE|ALTER|GRANT|REVOKE|POLICY)\b|DROP TABLE (?!IF EXISTS pg_temp\.(textes|nouveaux)_88;)/.test(sql88));
});

await fin();
