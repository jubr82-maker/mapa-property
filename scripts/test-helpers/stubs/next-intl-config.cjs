/* eslint-disable @typescript-eslint/no-require-imports -- doublure CommonJS, chargee par rendu-serveur.ts */
// Doublure de next-intl/config (reglage que Next.js branche a la compilation) :
// langue de la page rendue, vrais textes de messages/*.json.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
exports.__esModule = true;
exports.default = async () => {
  const locale = globalThis.__rscLangue ?? "fr";
  return { locale, messages: JSON.parse(readFileSync(join(__dirname, "../../../messages", `${locale}.json`), "utf8")), timeZone: "Europe/Luxembourg" };
};
