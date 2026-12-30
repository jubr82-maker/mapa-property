// SQL 88 (29/12/2026) : lu tel quel, puis applique ici en memoire. Partage par
// scripts/test-elena.mts, test-faq.mts et test-textes-nuit.mts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chaines, type Ligne } from "./sql77";

export const sql88 = readFileSync(join(import.meta.dirname, "..", "..", "supabase/manual/88_textes_estimation_recherche_gestion.sql"), "utf8").replace(/^--.*$/gm, "");
const valeurs = sql88.slice(sql88.indexOf("INSERT INTO pg_temp.textes_88"), sql88.indexOf("DROP TABLE IF EXISTS pg_temp.nouveaux_88"));
const plates = chaines(valeurs);
export const textes88: Ligne[] = Array.from({ length: plates.length / 5 }, (_, i) => {
  const [page, question, fr, en, de] = plates.slice(i * 5, i * 5 + 5);
  return { page, question, answer: { fr, en, de } };
});

/** Reponse d'une ligne apres le SQL 88. questionEn, questionDe : pour « Yes » ou « No » selon la question. */
export function applique88(l: Ligne, questionEn = "", questionDe = ""): Ligne {
  const t = textes88.find((x) => x.page === l.page && x.question === l.question) ?? textes88.find((x) => x.page === "*" && x.question === l.question);
  if (!t) return l;
  const en = /free/i.test(questionEn) ? t.answer.en.replace("**No, it is free.**", "**Yes, it is free.**") : t.answer.en;
  const de = /kostenlos/i.test(questionDe) ? t.answer.de.replace("**Nein, sie ist kostenlos.**", "**Ja, sie ist kostenlos.**") : t.answer.de;
  return { ...l, answer: { fr: t.answer.fr, en, de } };
}
