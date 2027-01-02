// Seconde moitie du rendu reel (2 janv. 2027) : le flux fait par
// rendu-serveur.ts devient du HTML, avec les vrais composants du navigateur,
// comme Next.js le fait avant d'envoyer la page. A importer apres fake-next.ts.
import * as nodeModule from "node:module";
import { join } from "node:path";
import { PassThrough, type Readable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createElement, type ReactNode } from "react";
import { renderToPipeableStream } from "react-dom/server";
import { textes, type Langue } from "./rendu-page";

const exiger = nodeModule.createRequire(import.meta.url);
const { registerHooks } = nodeModule as unknown as { registerHooks: (h: unknown) => void };
registerHooks({ resolve: (s: string, c: unknown, suite: (s: string, c: unknown) => unknown) => (s === "next/dynamic" ? { url: pathToFileURL(join(import.meta.dirname, "stubs/next-dynamic.cjs")).href, format: "commonjs", shortCircuit: true } : suite(s, c)) });
/** Un paquet installe se charge par require : une seule copie de chaque contexte React. */
const charger = async (id: string) => (!id.startsWith("file:") ? exiger(id) : id.includes("/node_modules/") ? exiger(fileURLToPath(id)) : await import(id)) as Record<string, unknown>;
const modules = new Map<string, Record<string, unknown>>();
const g = globalThis as unknown as Record<string, unknown>;
// Next.js 16.5 nomme ces deux fonctions __next_require__ et __next_chunk_load__.
g.__next_require__ = g.__webpack_require__ = (id: string) => modules.get(id) ?? (() => { throw new Error(`composant non charge : ${id}`); })();
g.__next_chunk_load__ = g.__webpack_chunk_load__ = () => Promise.resolve();
const C = exiger("next/dist/compiled/react-server-dom-webpack/client.node") as { createFromNodeStream: (s: Readable, o: unknown) => PromiseLike<ReactNode> };
const { NextIntlClientProvider } = exiger("next-intl") as typeof import("next-intl");

const moduleMap = new Proxy({}, { get: (_, id) => new Proxy({}, { get: (_x, nom) => ({ id: String(id), chunks: [], name: String(nom), async: false }) }) });
/** Action du serveur confiee a un composant : le navigateur recoit un nom, jamais le fichier. L'appeler pendant le rendu est une faute. */
const action = (id: string, nom: string) => {
  if (!modules.has(id)) modules.set(id, {});
  modules.get(id)![nom] ??= () => { throw new Error(`action ${nom} appelee pendant le rendu (${id})`); };
};
const serverModuleMap = new Proxy({}, { get: (_, cle) => { const [id, nom] = String(cle).split("#"); if (!modules.has(id) || !(nom in modules.get(id)!)) action(id, nom); return { id, chunks: [], name: nom, async: false }; } });
/** Un rendu qui ne finit pas est une panne, jamais une attente sans fin. */
const DELAI_MS = 5_000;
const avantDelai = <T>(p: PromiseLike<T>, quoi: string): Promise<T> => {
  let minuteur: NodeJS.Timeout;
  const limite = new Promise<never>((_, ko) => { minuteur = setTimeout(() => ko(new Error(`${quoi} : jamais fini`)), DELAI_MS); });
  return Promise.race([p, limite]).finally(() => clearTimeout(minuteur));
};

/** HTML complet d'un flux ; toute erreur d'un composant du navigateur est rendue dans `erreurs`. */
export async function rendreHtml(f: { flux: string; modules: string[] }, langue: Langue): Promise<{ html: string; erreurs: string[] }> {
  const brut = Buffer.from(f.flux, "base64");
  for (const m of f.modules) if (!modules.has(m)) modules.set(m, await avantDelai(charger(m), m));
  const erreurs: string[] = [];
  // Une erreur : son texte et la premiere ligne du projet qui la cause.
  const noter = (e: unknown) => {
    const ou = e instanceof Error ? (e.stack ?? "").split("\n").find((l) => l.includes("/mapa-property-nextjs/") && !l.includes("/node_modules/"))?.replace(/^.*\/mapa-property-nextjs\//, "") : undefined;
    const texte = `${e instanceof Error ? e.message : String(e)}${ou ? ` (${ou})` : ""}`;
    if (!erreurs.includes(texte)) erreurs.push(texte);
  };
  const source = new PassThrough();
  source.end(brut);
  const contenu = await avantDelai(C.createFromNodeStream(source, { moduleMap, serverModuleMap, moduleLoading: null }), "lecture du flux");
  const sortie = new PassThrough();
  const morceaux: Buffer[] = [];
  sortie.on("data", (d: Buffer) => morceaux.push(d));
  const fini = new Promise<void>((ok) => sortie.on("end", ok));
  await avantDelai(new Promise<void>((ok, ko) => {
    const r = renderToPipeableStream(
      createElement(NextIntlClientProvider, { locale: langue, messages: textes(langue), timeZone: "Europe/Luxembourg", onError: noter } as never, contenu),
      { onAllReady: () => { r.pipe(sortie); ok(); }, onShellError: ko, onError: noter },
    );
  }), "rendu de la page").then(() => avantDelai(fini, "ecriture de la page")).catch(noter);
  return { html: Buffer.concat(morceaux).toString("utf8"), erreurs };
}
