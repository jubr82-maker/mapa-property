// SQL 92 (31/12/2026, pas encore execute) : lu tel quel, puis applique en memoire.
// Partage par test-elena, test-faq et test-corrections-1230.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chaines, type Ligne } from "./sql77";

export const sql92Entier = readFileSync(join(import.meta.dirname, "..", "..", "supabase/manual/92_estimation_et_visite.sql"), "utf8");
export const sql92 = sql92Entier.replace(/^--.*$/gm, "");
const plates = chaines(sql92.slice(sql92.indexOf("INSERT INTO pg_temp.textes_92"), sql92.indexOf("DROP TABLE IF EXISTS pg_temp.nouveaux_92")));
export const textes92: Ligne[] = Array.from({ length: plates.length / 5 }, (_, i) => {
  const [page, question, fr, en, de] = plates.slice(i * 5, i * 5 + 5);
  return { page, question, answer: { fr, en, de } };
});

/** Reponse d'une ligne apres le SQL 92. questionEn, questionDe : pour « Yes » ou « No » selon la question, comme le SQL 88. */
export function applique92(l: Ligne, questionEn = "", questionDe = ""): Ligne {
  const t = textes92.find((x) => x.page === l.page && x.question === l.question) ?? textes92.find((x) => x.page === "*" && x.question === l.question);
  if (!t) return l;
  const en = /free/i.test(questionEn) ? t.answer.en.replace("**No, it is free.**", "**Yes, it is free.**") : t.answer.en;
  const de = /kostenlos/i.test(questionDe) ? t.answer.de.replace("**Nein, sie ist kostenlos.**", "**Ja, sie ist kostenlos.**") : t.answer.de;
  return { ...l, answer: { fr: t.answer.fr, en, de } };
}
