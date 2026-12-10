// Finitions (dec. 2026) : espaces insecables dans les textes des pages
// ecrits dans le code (mentions legales, honoraires, aides, frais par pays,
// villes, mandats, taux, reponses d'Elena). Seules les chaines de caracteres
// sont touchees, avec les regles de scripts/insecables-regles.mjs.
// Lancement : node scripts/insecables-textes.mjs (relancer ne change plus rien).
// La liste FICHIERS_TEXTES est aussi lue par le controle statique.
import { readFileSync, writeFileSync } from "node:fs";
import { corrigerInsecables } from "./insecables-regles.mjs";
import { FICHIERS_TEXTES } from "./insecables-fichiers.mjs";

const LITTERAL = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
let total = 0;
for (const f of FICHIERS_TEXTES) {
  const src = readFileSync(f, "utf8");
  let n = 0;
  const out = src.replace(LITTERAL, (lit) => {
    const c = corrigerInsecables(lit);
    if (c !== lit) n++;
    return c;
  });
  if (out !== src) writeFileSync(f, out);
  console.log(`${f} : ${n}`);
  total += n;
}
console.log(`Total : ${total}`);
