// Espace conformite (dec. 2026) : recopie les modeles 07 (politique, dont la
// decision de nomination) et 08 (evaluation des risques) de
// docs/conformite/modeles dans lib/conformite/documents/modeles-sources.ts,
// pour que le serveur les rende en PDF et en Word sans lire le dossier docs.
// Le numero RCS est remplace par {{RCS}} (il ne vit que dans lib/legal).
// Espace insecable avant € et m² (meme longueur : les colonnes des tableaux
// restent alignees).
// Lancement : node scripts/conformite/generer-modeles.mjs
// Le test scripts/test-espace-conformite.mts verifie que la copie est a jour.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const SOURCES = { "07": "07-politique-anti-blanchiment.txt", "08": "08-evaluation-des-risques.txt" };
const lire = (f) => readFileSync(join(root, "docs/conformite/modeles", f), "utf8").replace(/\r\n/g, "\n").replace(/B241974/g, "{{RCS}}").replace(/(\d) (€|m²)/g, "$1\u00a0$2");
let out = "// Fichier produit par scripts/conformite/generer-modeles.mjs : ne pas modifier a la main.\n";
out += "// Source : docs/conformite/modeles (07 et 08). Le numero RCS est remplace par {{RCS}}.\n";
out += "export const MODELES_TEXTE: Record<\"07\" | \"08\", string> = {\n";
for (const [k, f] of Object.entries(SOURCES)) out += `  "${k}": ${JSON.stringify(lire(f))},\n`;
out += "};\n";
writeFileSync(join(root, "lib/conformite/documents/modeles-sources.ts"), out);
console.log("modeles-sources.ts ecrit");
