// SQL 89 (30/12/2026 ; le SQL 91 remplace ensuite la reponse sur le Pack Video) : lu tel quel, puis applique en memoire.
// Partage par scripts/test-elena.mts et scripts/test-pack-video.mts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chaines, type Ligne } from "./sql77";

export const sql89Entier = readFileSync(join(import.meta.dirname, "..", "..", "supabase/manual/89_pack_video.sql"), "utf8");
export const sql89 = sql89Entier.replace(/^--.*$/gm, "");
const plates = chaines(sql89.slice(sql89.indexOf("INSERT INTO pg_temp.textes_89"), sql89.indexOf("DROP TABLE IF EXISTS pg_temp.nouveaux_89")));
export const textes89: Ligne[] = Array.from({ length: plates.length / 5 }, (_, i) => {
  const [page, question, fr, en, de] = plates.slice(i * 5, i * 5 + 5);
  return { page, question, answer: { fr, en, de } };
});

/** Reponse d'une ligne apres le SQL 89. */
export function applique89(l: Ligne): Ligne {
  const t = textes89.find((x) => x.page === l.page && x.question === l.question);
  return t ? { ...l, answer: t.answer } : l;
}
