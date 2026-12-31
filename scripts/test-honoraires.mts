// Corrections avant mise en ligne, 27 dec. 2026 : page Honoraires, SQL 74a,
// numero de facture colle. En memoire : fausse session, fausse base. Aucun
// reseau, aucun fichier de cles, donnees fictives ; aucun fichier n'est ecrit.
// Lancement : node --import tsx scripts/test-honoraires.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerSql74 } from "./test-helpers/sql74";
import { lignesTarifs } from "./test-helpers/tarifs";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ").replace(/&#x27;/g, "'");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? (e.message || String(e.stack)).slice(0, 1500) : e}`);
  }
};

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ email_log: [], reglages_prix: lignesTarifs() });
installerSql74(db);
const { honoraires } = await import("../lib/legal/honoraires");
const { remplirTarifs } = await import("../lib/estimation/tarifs-visite");
const { TarifsVisite } = await import("../components/legal/TarifsVisite");
const { LegalLayout } = await import("../components/legal/LegalLayout");
const { avecTarifs, FILE_ENTRIES } = await import("../lib/elena/qa");
const F = await import("../lib/estimation/facturation");
const V = await import("../app/admin/estimations/visite-actions");
const LANGUES = ["fr", "en", "de"] as const;
const D = { appartement: 350, maison: 500, grand: 650, tva: 17 };
/** Texte vu sur la page, compose comme dans app/[locale]/legal/honoraires/page.tsx. */
const vue = (l: (typeof LANGUES)[number]) => {
  const parle = (p: string) => p.includes("{tarif_appartement}");
  const h = honoraires[l];
  const sections = h.sections.map((s) => ({ ...s, paragraphs: s.paragraphs.filter((p) => !parle(p)).map((p) => remplirTarifs(p, D, l)), suite: s.paragraphs.some(parle) ? createElement(TarifsVisite, { langue: l, tarifs: D }) : undefined }));
  return plat(renderToStaticMarkup(createElement(LegalLayout, { ...h, sommaire: "Sommaire", imprimer: "Imprimer", sections })).replace(/<[^>]+>/g, "\n"));
};
const section = (l: (typeof LANGUES)[number], titre: string) => honoraires[l].sections.find((s) => s.heading === titre)!.paragraphs.map(plat);

await test("a) Estimation : les quatre phrases demandees, puis le bloc des tarifs", () => {
  const t = vue("fr");
  const attendu = [
    "Prix officiels de votre commune : envoyés gratuitement par e-mail, tout de suite.",
    "Avis de valeur personnalisé : gratuit, sous 24 heures (48 heures le week-end).",
    "Si vous envisagez de vendre : une visite d'estimation gratuite et sans engagement.",
    "Évaluation à un motif précis, sans projet de vente (succession, séparation, dossier bancaire) : mission spécifique avec un rapport écrit détaillé, selon les tarifs ci-dessous, sur facture.",
    "L'estimation en ligne est gratuite pour tous.", "350 € HT + TVA 17 %", "Modalités de facturation",
  ];
  // Derniere place : depuis le 27 dec. 2026, le sommaire cite aussi les titres, en haut de page.
  const places = attendu.map((x) => t.lastIndexOf(x));
  assert.ok(places.every((p, i) => p >= 0 && (i === 0 || p > places[i - 1])), JSON.stringify(places));
  for (const [l, titre] of [["fr", "Estimation"], ["en", "Valuation"], ["de", "Bewertung"]] as const) assert.equal(section(l, titre).length, 5, `${l} : quatre phrases et la ligne des tarifs`);
});
await test("a, b) plus de simulateur, de mandat de vente potentiel, ni de PDF qui prime ; aucun TTC", () => {
  for (const l of LANGUES) {
    const t = vue(l);
    assert.ok(!/simulat|dans le cadre d'un mandat|mandat de vente potentiel|PDF (?:officiel )?(?:ci-dessus )?prime|prevails|PDF ist maßgeblich|Vorrang/i.test(t), l);
    assert.ok(!/TTC|incl\. VAT|inkl\. MwSt|409|585|760/.test(t), l);
    assert.ok(!/[\u2013\u2014]/.test(t), l);
  }
});
await test("b) la meme regle dans l'intro et dans le Disclaimer, en trois langues", () => {
  const regle = {
    // 30 dec. 2026 : il n'y a plus de PDF, la regle ne parle plus que du mandat ou du devis signe.
    fr: "Les honoraires indiqués dans le mandat ou le devis signé s'appliquent. Pour l'évaluation à un motif précis, sans projet de vente, les tarifs de cette page s'appliquent.",
    en: "The fees stated in the signed mandate or quotation apply. For a valuation for a specific purpose, with no plan to sell, the prices on this page apply.",
    de: "Es gelten die Honorare, die im unterzeichneten Mandat oder Angebot stehen. Bei der Bewertung für einen bestimmten Zweck, ohne Verkaufsabsicht, gelten die Preise dieser Seite.",
  };
  for (const l of LANGUES) assert.ok(!/PDF/.test(vue(l)), `${l} : PDF`);
  for (const l of LANGUES) assert.ok(honoraires[l].intro![0].endsWith(regle[l]) && honoraires[l].sections.at(-1)!.paragraphs[0].endsWith(regle[l]), l);
});
await test("c) enregistrement et notaire chez l'acquereur ; huissier et deplacements chez le Mandant", () => {
  for (const [l, acquereur, mandant, taxe, huissier] of [
    ["fr", "Frais à la charge de l'acquéreur", "Frais à la charge du Mandant", /enregistrement.*transcription.*notaire/, /huissier/],
    ["en", "Costs payable by the buyer", "Costs payable by the Mandant", /[Rr]egistration.*transcription.*notary/, /Bailiff/],
    ["de", "Kosten zu Lasten des Käufers", "Kosten zu Lasten des Mandanten", /Eintragungs.*Übertragungs.*Notar/, /Gerichtsvollzieher/],
  ] as const) {
    const [a, m] = [section(l, acquereur), section(l, mandant)];
    assert.ok(a.length === 2 && taxe.test(a[0]) && a[1].includes("Bëllegen Akt"), l);
    assert.ok(m.length === 2 && huissier.test(m[0]) && m[1].includes("200 km"), l);
    assert.ok(!taxe.test(m.join(" ")) && !/Bëllegen/.test(m.join(" ")), l);
  }
});
await test("d, e) Bëllegen Akt sous reserve de publication, sans l'ancienne condition ; date du jour", () => {
  assert.equal(section("fr", "Frais à la charge de l'acquéreur")[1], "Le Bëllegen Akt est un crédit d'impôt sur les droits d'enregistrement, porté à 45 000 € par acquéreur pour les actes signés depuis le 16 juillet 2026, sous réserve de la publication de la loi votée le 17 décembre 2026, pour la résidence principale.");
  for (const l of LANGUES) assert.ok(!/primo|first-time|Erstkäufer/i.test(vue(l)) && /: \d{1,2}(er|\.)? \p{L}+ \d{4}$/u.test(plat(honoraires[l].updatedAt)), `${l} : ${honoraires[l].updatedAt}`);
});
await test("commissions de vente et de recherche, location : memes taux ; regles du 29 dec. 2026 pour l'avance et la gestion", () => {
  // Les empreintes du 27 dec. couvraient aussi les avances et la gestion, reecrites
  // depuis : les taux qui n'ont pas change sont compares un par un.
  for (const l of LANGUES) {
    const [vente, recherche, avance, location] = honoraires[l].sections.slice(0, 4).map((s) => s.paragraphs.map(plat));
    assert.deepEqual(vente.map((p) => /(\d) ?%/.exec(p)?.[1]), ["3", "4", "5", "1"], l);
    assert.match(recherche[0], /3 ?% \S+ 5 ?%/, l);
    assert.match(recherche[1], /3 ?% \S+ 8 ?%/, l);
    assert.equal(recherche.length, 5, l);
    const montants = { fr: ["1 500 € HT + TVA 17 %", "5 000 € HT + TVA 17 %"], en: ["€1,500 excl. VAT + VAT 17%", "€5,000 excl. VAT + VAT 17%"], de: ["1 500 € netto + MwSt. 17 %", "5 000 € netto + MwSt. 17 %"] }[l];
    for (const m of montants) assert.ok(avance[1].includes(m), `${l} ${m}`);
    assert.ok(avance[4].includes(montants[0]) && /14/.test(avance[4]), `${l} : penalite et 14 jours`);
    assert.equal(honoraires[l].sections[2].bullets?.length, 8, l);
    assert.ok(!/(?<!\d)(?<!1[ ,])(250 ?€|500 ?€|€250|€500)/.test(avance.join(" ")), `${l} : anciennes avances`);
    assert.match(location[1], /^[^:]+: 5 ?%.*17 ?%/, l);
  }
});
// Audit I59 : reponses vraiment lues par Elena (l'ancienne base de connaissance, jamais utilisee, est retiree).
await test("Elena : nouvelles phrases et tarifs lus ; les frais annexes restent hors de son texte", () => {
  const entrees = avecTarifs(FILE_ENTRIES, D);
  for (const [l, phrase, titres] of [["fr", "La visite d'estimation est gratuite et sans engagement si vous envisagez de vendre", /Frais à la charge/], ["en", "The valuation visit is free and without obligation if you are considering selling", /Costs payable/], ["de", "Der Bewertungsbesuch ist kostenlos und unverbindlich, wenn Sie einen Verkauf in Betracht ziehen", /Kosten zu Lasten/]] as const) {
    const k = plat(entrees.map((e) => e.answer[l]).join("\n"));
    assert.ok(k.includes(phrase) && k.includes("350") && !titres.test(k) && !k.includes("{tarif"), l);
  }
});
await test("2. SQL 74a : seulement les recherches publiees", () => {
  const sql = lire("supabase/manual/74a_lecture_textes_fourchette.sql");
  assert.ok(sql.includes("AND x.status = 'published'") && !/'paused'|'found'/.test(sql));
});
await test("3. numero de facture colle : nettoye avant l'envoi, accepte ; un mauvais numero reste refuse", async () => {
  const ID = "00000000-0000-4000-8000-0000000000f1";
  const colles: [string, string][] = [["\u00a02026-0002\u00a0", "2026-0002"], ["\u00a02026\u20110002\u202f", "2026-0002"], ["\t2026-0002\t", "2026-0002"], ["FA\u00a0 \t 2026-0002", "FA 2026-0002"]];
  for (const [colle, propre] of colles) {
    assert.deepEqual([F.nettoyerNumeroFacture(colle), F.numeroFacture(colle)], [propre, propre]);
    as("admin");
    for (const t of ["estimation_avis", "estimation_envois", "estimation_envois_journal", "estimation_visite_journal", "estimation_raisons_journal"]) db.tables[t] = [];
    db.tables.estimation_requests = [{ id: ID, created_at: "2026-05-01T08:00:00.000Z", contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", consent: true, locale: "fr", inputs: { type: "appartement", delaiVente: "succession", visiteDemandee: true, visiteTarif: { ht: 350, tva: 17 } }, status: "new" }];
    assert.deepEqual(await V.changerFacturationAction(ID, "facturee", "a_facturer", colle), { ok: true });
    assert.equal(db.tables.estimation_visite_journal[0].numero_facture, propre);
  }
  for (const n of ["\u00a0\t", "sans chiffre", "2026\u20130002"]) assert.equal(F.numeroFacture(n), null, n);
  assert.match(lire("app/admin/estimations/[id]/VisiteEtRapport.tsx"), /changer\(pas\.suivant, pas\.suivant === "facturee" \? nettoyerNumeroFacture\(saisie\) : null\)/);
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
