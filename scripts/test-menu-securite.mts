// Controles de securite du menu, seuls (28 dec. 2026) : les memes que la
// section R de test:security, sans compilation, sans reseau et sans aucune cle.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-menu-securite.mts
import "./test-helpers/fake-next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { controlesMenuAdmin } from "./security/menu-admin-checks";

let ok = 0;
let ko = 0;
const check = (nom: string, bon: boolean, detail = "") => {
  if (bon) ok++;
  else ko++;
  console.log(`${bon ? "OK   " : "ECHEC"} ${nom}${!bon && detail ? ` : ${detail}` : ""}`);
};

controlesMenuAdmin(check, (p) => readFileSync(join(import.meta.dirname, "..", p), "utf8"))
  .then(() => {
    console.log(`\n${ok} controles reussis, ${ko} echec(s).`);
    process.exit(ko ? 1 : 0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
