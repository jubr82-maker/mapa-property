// SQL 90 (30/12/2026, corrige puis execute en production) : lu tel quel, puis applique en memoire.
// Partage par test-elena, test-faq et test-corrections-1230.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chaines, type Ligne } from "./sql77";

export const sql90Entier = readFileSync(join(import.meta.dirname, "..", "..", "supabase/manual/90_recherche_et_delais.sql"), "utf8");
export const sql90 = sql90Entier.replace(/^--.*$/gm, "");
const plates = chaines(sql90.slice(sql90.indexOf("INSERT INTO pg_temp.textes_90"), sql90.indexOf("DROP TABLE IF EXISTS pg_temp.nouveaux_90")));
export const textes90: Ligne[] = Array.from({ length: plates.length / 5 }, (_, i) => {
  const [page, question, fr, en, de] = plates.slice(i * 5, i * 5 + 5);
  return { page, question, answer: { fr, en, de } };
});

/** Reponse d'une ligne apres le SQL 90. */
export function applique90(l: Ligne): Ligne {
  const t = textes90.find((x) => x.page === l.page && x.question === l.question);
  return t ? { ...l, answer: t.answer } : l;
}
