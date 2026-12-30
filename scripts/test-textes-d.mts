// Corrections de textes (nov. 2026, partie D), sans reseau. Recherche dans
// tout le contenu PUBLIC du depot (app, components, lib, messages, public) :
// plus aucun "40 000" lie au Bëllegen Akt, ni "loyers encaissés", ni
// "selon l'usage" ; "Journal" a la place de "Blog" ; valeurs du chatbot a jour.
// Lancement : node --import tsx scripts/test-textes-d.mts
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LEGAL_FEES } from "../lib/legal-fees";
import { avecTarifs, FILE_ENTRIES } from "../lib/elena/qa";
import { compteur } from "./test-helpers/compteur";
import { reponsesVerrouillees } from "./test-helpers/elena-verrouillee";
import { TARIFS } from "./test-helpers/tarifs";

const root = join(import.meta.dirname, "..");
const PUBLIC = ["app", "components", "lib", "messages", "public"];
const { test, fin } = compteur();
const grep = (pattern: string) => {
  try {
    // Finitions (dec. 2026) : une espace du motif trouve aussi une espace
    // insecable (U+00A0), desormais dans les dates et les montants.
    return execFileSync("git", ["grep", "-n", "-I", "-i", "-P", pattern.replace(/ /g, "(?: |\u00a0)"), "--", ...PUBLIC], { cwd: root, encoding: "utf8" })
      .split("\n")
      .filter(Boolean)
      .filter((l) => !l.startsWith("lib/payroll/") && !l.startsWith("app/admin/"));
  } catch (e) {
    // Sortie 1 : rien trouve. Toute autre sortie est une recherche en panne (audit H5).
    if ((e as { status?: number }).status === 1) return [];
    throw new Error("recherche git impossible", { cause: e });
  }
};

test("la recherche fonctionne : un mot present est trouve, un motif faux est une erreur", () => {
  assert.ok(grep("Bëllegen Akt").length > 5);
  assert.throws(() => grep("(non ferme"), /recherche git impossible/);
});

test("Bëllegen Akt : 45 000 euros par acquereur (lib/legal-fees.ts)", () => {
  const b = LEGAL_FEES.LU.aids.find((a) => a.name === "Bëllegen Akt") as { amount_per_person?: number; legal_ref?: string };
  assert.equal(b.amount_per_person, 45000);
  assert.ok(!/3 juillet 2025/.test(b.legal_ref ?? ""));
});
test("aucun 40 000 lie au Bëllegen Akt dans le contenu public", () => {
  const hits = grep("(b[eë]llegen|bellegen).{0,200}(40[\\s\\x{00a0}\\x{202f}.,']?000|80[\\s\\x{00a0}\\x{202f}.,']?000)|(40[\\s\\x{00a0}\\x{202f}.,']?000).{0,120}(b[eë]llegen)|BELLEGEN_AKT_PER_BUYER = 40|bellegenAktBuyers \\?\\? 0\\) \\* 40000|amount: 40000");
  assert.deepEqual(hits, []);
});
test("aucun 'loyers encaissés' ni 'selon l'usage' (et equivalents EN, DE)", () => {
  assert.deepEqual(grep("loyers encaiss|selon l.?usage|selon usage|collected rents|rents collected|eingenommenen Mieten|je nach Brauch|nach Gepflogenheit"), []);
});
test("loi du 3 juillet 2025 retiree des textes publics", () => assert.deepEqual(grep("3 juillet 2025|3 July 2025|3\\. Juli 2025"), []));
test("location : un mois de loyer HT, etat des lieux inclus, loi du 23 juillet 2024", () => {
  // Finitions (dec. 2026) : espaces insecables (U+00A0) dans les textes ; comparaison sur espaces normales.
  const h = readFileSync(join(root, "lib/legal/honoraires.ts"), "utf8").replace(/\u00a0/g, " ");
  assert.ok(h.includes("un mois de loyer HT, état des lieux inclus, partagé par moitié entre le bailleur et le locataire conformément à la loi luxembourgeoise sur le bail d'habitation (loi du 23 juillet 2024)"));
  // 29 dec. 2026 : tarif de la gestion locative (les insecables du fichier sont ecrites \u00a0).
  assert.ok(h.replace(/\\u00a0/g, " ").includes("5 % HT du loyer annuel + TVA 17 %"));
  assert.ok(h.includes("MAPA Property n'encaisse pas les loyers."));
});
test("Journal a la place de Blog (FR, EN, DE)", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(readFileSync(join(root, `messages/${l}.json`), "utf8"));
    assert.equal(m.breadcrumb.blog, "Journal", l);
    assert.equal(m.not_found.link_blog, "Journal", l);
    assert.ok(/Journal/.test(m.booklet.close), l);
    assert.ok(/journal/i.test(m.seo_pages.blog.title) && !/blog/i.test(m.seo_pages.blog.title), l);
  }
  assert.equal(JSON.parse(readFileSync(join(root, "messages/fr.json"), "utf8")).seo_pages.blog.title, "Journal immobilier, analyses et fiscalité, MAPA Property");
});
test("base d'Elena : aucune ancienne valeur, 45 000 present", () => {
  // Audit I59 : les reponses vraiment lues par Elena, plus l'ancienne base jamais utilisee.
  const entrees = avecTarifs(FILE_ENTRIES, TARIFS);
  assert.ok(entrees.length > 100);
  for (const l of ["fr", "en", "de"] as const) {
    const k = entrees.map((e) => e.answer[l]).join("\n");
    assert.ok(!k.includes("{tarif"), l);
    assert.ok(!/40[\s  .,]?000|loyers encaiss|selon l.?usage|collected rents|eingenommenen/i.test(k), l);
    assert.ok(/45[\s  .,]?000/.test(k), l);
  }
});
test("SQL 36 : trois UPDATE cibles, controle final", () => {
  const s = readFileSync(join(root, "supabase/sql/36_faq_corrections.sql"), "utf8");
  assert.equal((s.match(/^UPDATE public\.faqs/gm) ?? []).length, 3);
  for (const q of ["Qu''est-ce que le Bëllegen Akt ?", "Quels sont les honoraires de mise en location ?", "Combien coûte la gestion locative ?"]) assert.ok(s.includes(`WHERE question_fr = '${q}'\n  AND page_key <> 'elena';`), q);
  assert.ok(/SELECT page_key, question_fr/.test(s));
  // Reponses d'Elena (SQL 37, memes intitules pour E051 et E069) jamais modifiees.
  assert.equal((s.match(/AND page_key <> 'elena'/g) ?? []).length, 4);
  assert.ok(!/40 000|encaissés|selon l''usage/.test(s.replace(/^--.*$/gm, "")));
});

test("reponses figees d'Elena : aucune ancienne valeur, et la vraie duree des mandats (28 dec. 2026)", () => {
  const dites = reponsesVerrouillees();
  assert.deepEqual(dites.filter((r) => /40[\s\u00a0\u202f.,]?000|loyers encaiss|selon l.?usage|collected rents|eingenommenen/i.test(r.texte)).map((r) => `${r.langue} ${r.sujet}`), []);
  for (const l of ["fr", "en", "de"]) {
    assert.match(dites.find((r) => r.langue === l && r.sujet === "bellegen")!.texte, /45[\s\u00a0\u202f.,]?000/, l);
    assert.match(dites.find((r) => r.langue === l && r.sujet === "duree")!.texte, /\b(deux\smois|two\smonths|zwei\sMonaten)\b/,`${l} : duree des mandats remplacee par un renvoi`);
    // Reprise 6, N1 : meme promesse que la page des mandats (« a partir de »), jamais une duree minimale.
    const duree = dites.find((r) => r.langue === l && r.sujet === "duree")!.texte;
    const page = JSON.parse(readFileSync(join(root, `messages/${l}.json`), "utf8")).mandate_common.duration_value as string;
    const DES = ({ fr: /^À\spartir\sde\sdeux\smois\./, en: /^From\stwo\smonths\./, de: /^Ab\szwei\sMonaten\./ } as Record<string, RegExp>)[l];
    const autres = FILE_ENTRIES.filter((e) => /mandat|mandate/i.test(e.question[l as "fr"]) && /durée minim|minimum term|Mindestlaufzeit/i.test(e.answer[l as "fr"])).map((e) => e.id);
    assert.deepEqual(autres, [], `${l} : autres reponses d'Elena`);
    assert.match(page, DES, `${l} : page des mandats`);
    assert.match(duree, DES, `${l} : Elena`);
    assert.ok(!/minim|mindest/i.test(duree), `${l} : Elena parle d'une duree minimale`);
  }
});

test("description Google : aucun texte ne parle encore de 160 caracteres (limite 155, 28 dec. 2026)", () => {
  const aPlat = (o: unknown, cle = ""): [string, string][] => (typeof o === "string" ? [[cle, o]] : Object.entries(o ?? {}).flatMap(([k, v]) => aPlat(v, cle ? `${cle}.${k}` : k)));
  const fautes = ["fr", "en", "de"].flatMap((l) => {
    const m = aPlat(JSON.parse(readFileSync(join(root, `messages/${l}.json`), "utf8")));
    assert.ok(m.some(([k]) => /\.seo_/.test(k)), l);
    return m.filter(([k, v]) => /\b160\b/.test(v) && (/seo/i.test(k) || /google|meta|caract|character|zeichen/i.test(v))).map(([k, v]) => `${l} ${k} : ${v}`);
  });
  assert.deepEqual(fautes, []);
});

await fin();
