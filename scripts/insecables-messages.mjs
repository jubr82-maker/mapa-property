// Finitions (dec. 2026) : espaces insecables (U+00A0) dans les traductions
// messages/*.json, pour qu'un nombre ne soit jamais separe de son unite,
// ni un montant coupe entre ses milliers, ni une date entre jour, mois et
// annee. Meme regle que le controle statique (scripts/insecables-regles.mjs).
// Lancement : node scripts/insecables-messages.mjs  (reecrit les fichiers ;
// relancer ne change plus rien).
import { readFileSync, writeFileSync } from "node:fs";
import { corrigerInsecables, NAMESPACES_FIGES } from "./insecables-regles.mjs";

let total = 0;
for (const l of ["fr", "en", "de"]) {
  const f = `messages/${l}.json`;
  const m = JSON.parse(readFileSync(f, "utf8"));
  let n = 0;
  const marcher = (o) => {
    for (const k of Object.keys(o)) {
      if (typeof o[k] === "string") {
        const c = corrigerInsecables(o[k]);
        if (c !== o[k]) {
          n++;
          o[k] = c;
        }
      } else if (o[k] && typeof o[k] === "object") marcher(o[k]);
    }
  };
  for (const [ns, v] of Object.entries(m)) if (!NAMESPACES_FIGES.includes(ns) && v && typeof v === "object") marcher(v);
  writeFileSync(f, JSON.stringify(m, null, 2) + "\n");
  console.log(`${f} : ${n} texte(s) corrige(s)`);
  total += n;
}
console.log(`Total : ${total}`);
