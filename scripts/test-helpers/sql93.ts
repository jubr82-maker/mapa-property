// SQL 93 (01/01/2027, pas encore execute) : lu tel quel, puis applique en memoire.
// Partage par test-corrections-0101, test-pack-video et test-elena.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chaines, type Ligne } from "./sql77";

export const sql93Entier = readFileSync(join(import.meta.dirname, "..", "..", "supabase/manual/93_offmarket_et_pack_video.sql"), "utf8");
export const sql93 = sql93Entier.replace(/^--.*$/gm, "");
const entre = (debut: string, fin: string) => chaines(sql93.slice(sql93.indexOf(debut), sql93.indexOf(fin)));
const plates = entre("INSERT INTO pg_temp.textes_93", "DROP TABLE IF EXISTS pg_temp.phrases_93");
export const textes93: Ligne[] = Array.from({ length: plates.length / 5 }, (_, i) => {
  const [page, question, fr, en, de] = plates.slice(i * 5, i * 5 + 5);
  return { page, question, answer: { fr, en, de } };
});
type Trois = { fr: string; en: string; de: string };
const paires = entre("INSERT INTO pg_temp.phrases_93", "DROP TABLE IF EXISTS pg_temp.nouveaux_93");
export const phrases93: { ancien: Trois; nouveau: Trois }[] = Array.from({ length: paires.length / 6 }, (_, i) => {
  const [aFr, nFr, aEn, nEn, aDe, nDe] = paires.slice(i * 6, i * 6 + 6);
  return { ancien: { fr: aFr, en: aEn, de: aDe }, nouveau: { fr: nFr, en: nEn, de: nDe } };
});

/** Reponse d'une ligne apres le SQL 93. */
export function applique93(l: Ligne): Ligne {
  const t = textes93.find((x) => x.page === l.page && x.question === l.question);
  if (t) return { ...l, answer: t.answer };
  const change = (lg: keyof Trois) => phrases93.reduce((s, p) => s.replaceAll(p.ancien[lg], p.nouveau[lg]), l.answer[lg]);
  return { ...l, answer: { fr: change("fr"), en: change("en"), de: change("de") } };
}
