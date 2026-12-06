// Faux next-intl/server pour mesurer les metadonnees hors Next (etape 0).
import { createTranslator } from "next-intl";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const root = join(import.meta.dirname, "..", "..", "..");
const cache = {};
const messages = (l) => (cache[l] ??= JSON.parse(readFileSync(join(root, "messages", `${l}.json`), "utf8")));
let current = "fr";
export function setRequestLocale(l) { current = l; }
export async function getTranslations(arg) {
  const o = typeof arg === "string" ? { namespace: arg } : arg ?? {};
  const locale = o.locale ?? current;
  return createTranslator({ locale, messages: messages(locale), namespace: o.namespace, onError() {}, getMessageFallback: ({ key }) => `??${key}` });
}
export async function getMessages(o) { return messages(o?.locale ?? current); }
export async function getLocale() { return current; }
export async function getFormatter() { return { number: (n) => String(n), dateTime: (d) => String(d) }; }
