/* eslint-disable @typescript-eslint/no-require-imports -- doublure CommonJS, chargee par rendu-serveur.ts */
// Doublure de next-intl pour les composants SERVEUR (voir rendu-serveur.ts) :
// vrais textes de messages/*.json dans la langue de la page rendue, une cle
// absente fait echouer. Le fournisseur reste une reference vers le navigateur.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const reel = require("next-intl");
const cache = {};
const charger = (l) => (cache[l] ??= JSON.parse(readFileSync(join(__dirname, "../../../messages", `${l}.json`), "utf8")));
const langue = () => globalThis.__rscLangue ?? "fr";
exports.useLocale = () => langue();
exports.useMessages = () => charger(langue());
exports.useTimeZone = () => "Europe/Luxembourg";
exports.useTranslations = (namespace) =>
  reel.createTranslator({ locale: langue(), namespace, messages: charger(langue()), timeZone: "Europe/Luxembourg", onError: (e) => { throw e; } });
exports.createTranslator = reel.createTranslator;
exports.hasLocale = reel.hasLocale;
exports.NextIntlClientProvider = globalThis.__rscReference("next-intl", "NextIntlClientProvider");
