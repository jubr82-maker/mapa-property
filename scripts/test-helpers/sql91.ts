// SQL 91 (30/12/2026, execute en production) : lu tel quel, puis applique en memoire.
// Partage par scripts/test-elena.mts et scripts/test-pack-video.mts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chaines, type Ligne } from "./sql77";

export const sql91Entier = readFileSync(join(import.meta.dirname, "..", "..", "supabase/manual/91_pack_video_grille_complete.sql"), "utf8");
export const sql91 = sql91Entier.replace(/^--.*$/gm, "");
const plates = chaines(sql91.slice(sql91.indexOf("INSERT INTO pg_temp.textes_91"), sql91.indexOf("DROP TABLE IF EXISTS pg_temp.nouveaux_91")));
export const textes91: Ligne[] = Array.from({ length: plates.length / 5 }, (_, i) => {
  const [page, question, fr, en, de] = plates.slice(i * 5, i * 5 + 5);
  return { page, question, answer: { fr, en, de } };
});

/** Reponse d'une ligne apres le SQL 91. */
export function applique91(l: Ligne): Ligne {
  const t = textes91.find((x) => x.page === l.page && x.question === l.question);
  return t ? { ...l, answer: t.answer } : l;
}
