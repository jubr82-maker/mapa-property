// SQL 77 (27/12/2026) : lu tel quel, puis applique ici en memoire (replace()
// dans l'ordre du fichier, conditions LIKE comprises). Rien n'est recopie.
// Partage par scripts/test-elena.mts et scripts/test-faq.mts.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");

export type Lang = "fr" | "en" | "de";
export type Ligne = { page: string; question: string; answer: Record<Lang, string> };
const CHAINE = "'((?:[^']|'')*)'";
const brut = (s: string) => s.replace(/''/g, "'");
export const chaines = (s: string) => [...s.matchAll(new RegExp(CHAINE, "g"))].map((m) => brut(m[1]));
export const sql77 = readFileSync(join(root, "supabase/manual/77_textes_ht_bellegen.sql"), "utf8").replace(/^--.*$/gm, "");
export const cibles77 = [...sql77.slice(sql77.indexOf("INSERT INTO cibles_77"), sql77.indexOf("INSERT INTO public.sauvegarde")).matchAll(new RegExp(`\\(${CHAINE}, ${CHAINE}\\)`, "g"))].map((m) => ({ page: brut(m[1]), question: brut(m[2]) }));
export const transaction77 = sql77.slice(sql77.indexOf("BEGIN;"), sql77.indexOf("COMMIT;"));
const updates77 = transaction77.split(/(?=^UPDATE )/m).slice(1).map((b) => {
  const fin = b.slice(0, b.indexOf(";"));
  const [set, where] = [fin.slice(0, fin.indexOf("updated_at")), fin.slice(fin.indexOf("WHERE"))];
  return {
    lang: /answer_(fr|en|de) = /.exec(set)?.[1] as Lang,
    paires: [...set.matchAll(new RegExp(`${CHAINE}, ${CHAINE}\\)`, "g"))].map((m) => [brut(m[1]), brut(m[2])] as const),
    question: new RegExp(`f\\.question_fr = ${CHAINE}`).exec(where)?.[1],
    contient: [...where.matchAll(new RegExp(`answer_\\w+ LIKE ${CHAINE}`, "g"))].map((m) => brut(m[1]).slice(1, -1)),
    sansContenir: [...where.matchAll(new RegExp(`answer_\\w+ NOT LIKE ${CHAINE}`, "g"))].map((m) => brut(m[1]).slice(1, -1)),
  };
});
export function applique77(l: Ligne): { ligne: Ligne; sauvegardes: number } {
  const answer = { ...l.answer };
  let sauvegardes = 0;
  if (cibles77.some((c) => c.page === l.page && c.question === l.question))
    for (const u of updates77) {
      const t = answer[u.lang];
      if (u.question && brut(u.question) !== l.question) continue;
      if (!u.contient.some((x) => t.includes(x)) || u.sansContenir.some((x) => t.includes(x))) continue;
      sauvegardes++;
      answer[u.lang] = u.paires.reduce((s, [a, b]) => s.split(a).join(b), t);
    }
  return { ligne: { ...l, answer }, sauvegardes };
}
/** Lignes inserees par un SQL de reprise (24 ou 37) : page, question, reponses. */
export const lignesInserees = (sql: string): Ligne[] =>
  sql.split(/^INSERT INTO public\.faqs/m).slice(1).map((b) => {
    const [page, question, fr, , en, , de] = chaines(b.slice(b.indexOf("SELECT ")));
    return { page, question, answer: { fr, en, de } };
  });
/** Questions des pages en base : SQL 24, puis les corrections du SQL 36. */
export function lignesDesPages(): { lignes: Ligne[]; corrigees: string[] } {
  const corriges = readFileSync(join(root, "supabase/sql/36_faq_corrections.sql"), "utf8").split(/^UPDATE public\.faqs SET/m).slice(1).map((b) => {
    const [fr, en, de, question] = chaines(b);
    return { question, answer: { fr, en, de } };
  });
  return {
    lignes: lignesInserees(readFileSync(join(root, "supabase/sql/24_faq_reprise.sql"), "utf8")).map((l) => ({ ...l, answer: corriges.find((c) => c.question === l.question)?.answer ?? l.answer })),
    corrigees: corriges.map((c) => c.question),
  };
}
