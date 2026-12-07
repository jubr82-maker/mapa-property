/* eslint-disable @typescript-eslint/no-require-imports -- doublure CommonJS, chargee par fake-next.ts */
// Doublure de next-intl/server pour les tests (voir fake-next.ts) : vrais
// textes de messages/*.json, une cle absente fait echouer le test.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createTranslator } = require("next-intl");
const cache = {};
const load = (l) => (cache[l] ??= JSON.parse(readFileSync(join(__dirname, "../../../messages", `${l}.json`), "utf8")));
exports.getTranslations = async (arg) => {
  const { locale = "fr", namespace } = typeof arg === "string" ? { namespace: arg } : (arg ?? {});
  return createTranslator({ locale, namespace, messages: load(locale), timeZone: "Europe/Luxembourg", onError: (e) => { throw e; } });
};
exports.getMessages = async (arg) => load(arg?.locale ?? "fr");
exports.getLocale = async () => "fr";
exports.setRequestLocale = () => undefined;
exports.getRequestConfig = (fn) => fn;
