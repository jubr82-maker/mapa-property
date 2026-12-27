import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { typographieMessages } from "@/lib/format/typographie";
import { routing } from "./routing";

// Espaces insecables du francais, posees une fois par processus.
let francais: Record<string, unknown> | null = null;
async function messagesDe(locale: string): Promise<Record<string, unknown>> {
  if (locale === "fr" && francais) return francais;
  const bruts = (await import(`../messages/${locale}.json`)).default as Record<string, unknown>;
  if (locale !== "fr") return bruts;
  francais = typographieMessages(bruts);
  return francais;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  return {
    locale,
    messages: await messagesDe(locale),
  };
});
