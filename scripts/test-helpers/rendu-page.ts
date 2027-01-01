// Rend une vraie page du site en memoire (2 janv. 2027) : composants serveur
// compris, textes de messages/*.json, aucune requete reseau. A importer apres
// fake-next.ts et installFakeSupabase().
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { cloneElement, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

export type Langue = "fr" | "en" | "de";
export const LANGUES: readonly Langue[] = ["fr", "en", "de"];
const racine = join(import.meta.dirname, "..", "..");
const messages = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(readFileSync(join(racine, `messages/${l}.json`), "utf8"))])) as Record<Langue, Record<string, Record<string, string>>>;
export const textes = (l: Langue) => messages[l];

const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");

/** Attend chaque composant serveur asynchrone, a tous les niveaux. */
async function resoudre(n: ReactNode): Promise<ReactNode> {
  if (Array.isArray(n)) return Promise.all(n.map(resoudre)) as Promise<ReactNode>;
  if (!isValidElement(n)) return n;
  const e = n as ReactElement<Record<string, unknown>>;
  if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction") return resoudre(await (e.type as unknown as (p: unknown) => Promise<ReactNode>)(e.props));
  const c = e.props.children as ReactNode;
  if (c === undefined) return e;
  return cloneElement(e, {}, ...(Array.isArray(c) ? ((await resoudre(c)) as ReactNode[]) : [await resoudre(c)]));
}

export async function rendre(n: ReactNode, l: Langue): Promise<string> {
  const contenu = await resoudre(n);
  return renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: messages[l] as never, timeZone: "Europe/Luxembourg" } as never, contenu));
}

export const rendrePage = (Page: unknown, l: Langue) =>
  rendre(createElement(Page as never, { params: Promise.resolve({ locale: l }), searchParams: Promise.resolve({}) } as never), l);
