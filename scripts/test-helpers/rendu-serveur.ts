// Rendu SERVEUR reel d'une page (2 janv. 2027), avec le meme moteur que Next.js
// (React Server Components). A charger avec --conditions=react-server.
//
// Ce que rendu-page.ts ne peut pas voir : il charge le serveur et le navigateur
// dans le meme programme, donc une fonction d'un fichier « use client » appelee
// par le serveur y marche, alors qu'elle arrete la page en production. Ici,
// comme dans Next.js, tout fichier « use client » est remplace par des
// references : en appeler une, ou passer une fonction au navigateur, echoue.
// Le resultat (un flux) est ensuite rendu en page par rendu-navigateur.ts.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createElement } from "react";
import ts from "typescript";

type Reference = { (...a: unknown[]): unknown; $$id?: string };
type Serveur = {
  registerClientReference: (f: Reference, id: string, nom: string) => Reference;
  registerServerReference: (f: Reference, id: string, nom: string) => Reference;
  renderToPipeableStream: (modele: unknown, manifeste: unknown, o: { onError: (e: unknown) => string }) => { pipe: (s: NodeJS.WritableStream) => void };
};
const g = globalThis as unknown as Record<string, unknown>;
g.__webpack_require__ ??= () => { throw new Error("module demande par le serveur de rendu"); };
g.__webpack_chunk_load__ ??= () => Promise.resolve();
const exiger = nodeModule.createRequire(import.meta.url);
const S = exiger("next/dist/compiled/react-server-dom-webpack/server.node") as Serveur;

const reference = (id: string, nom: string) =>
  S.registerClientReference(() => { throw new Error(`Attempted to call ${nom}() from the server but ${nom} is on the client.`); }, id, nom);
g.__rscReference = reference;

/** Noms exportes d'un fichier « use client ». */
function exportsDe(source: string, fichier: string): string[] {
  if (/\/node_modules\//.test(fichier)) {
    const noms = new Set<string>();
    for (const m of source.matchAll(/\bexports\.([A-Za-z_$][\w$]*)\s*=/g)) noms.add(m[1]);
    for (const m of source.matchAll(/^\s{4}([A-Za-z_$][\w$]*): (?:null|function\(\))/gm)) noms.add(m[1]);
    for (const m of source.matchAll(/defineProperty\(exports,\s*["']([\w$]+)["']/g)) noms.add(m[1]);
    for (const m of source.matchAll(/\bexport\s*\{([^}]*)\}/g)) for (const x of m[1].split(",")) { const n = x.trim().split(/\s+as\s+/).pop(); if (n) noms.add(n); }
    for (const m of source.matchAll(/\bexport\s+(?:async\s+)?(?:function|const|class|let)\s+([\w$]+)/g)) noms.add(m[1]);
    if (/\bexport\s+default\b/.test(source)) noms.add("default");
    return [...noms].filter((n) => n !== "__esModule");
  }
  const sf = ts.createSourceFile(fichier, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  for (const s of sf.statements) {
    const mods = ts.canHaveModifiers(s) ? (ts.getModifiers(s) ?? []) : [];
    const exporte = mods.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isExportAssignment(s)) out.push("default");
    else if (ts.isExportDeclaration(s) && !s.isTypeOnly && s.exportClause && ts.isNamedExports(s.exportClause)) for (const e of s.exportClause.elements) { if (!e.isTypeOnly) out.push(e.name.text); }
    else if (exporte && mods.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) out.push("default");
    else if (exporte && ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) out.push(d.name.getText(sf));
    else if (exporte && (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) out.push(s.name.text);
  }
  return out;
}

const tete = (source: string) => source.replace(/^\uFEFF/, "").replace(/^(?:\s+|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, "").match(/^(?:['"]use strict['"];?\s*)?['"]use (client|server)['"]/)?.[1];
/** Fichiers d'actions (« use server ») charges : leurs fonctions peuvent etre confiees au navigateur. */
const actions = new Set<string>();

// Le remplacant d'un fichier « use client » est un vrai petit fichier : tsx lit
// lui-meme les fichiers, un contenu rendu en memoire ne serait pas pris.
const dossier = mkdtempSync(join(tmpdir(), "rendu-refs-"));
process.on("exit", () => rmSync(dossier, { recursive: true, force: true }));
const connus = new Map<string, string | null>();
/** Adresse du fichier de references, ou null si ce fichier tourne sur le serveur. */
function remplacant(chemin: string): string | null {
  const deja = connus.get(chemin);
  if (deja !== undefined) return deja;
  const source = readFileSync(chemin, "utf8");
  const t = tete(source);
  if (t === "server") actions.add(chemin);
  let url: string | null = null;
  if (t === "client") {
    const noms = exportsDe(source, chemin);
    if (!noms.length) throw new Error(`aucun export trouve dans ${chemin}`);
    const id = pathToFileURL(chemin).href;
    const f = join(dossier, `${connus.size}.cjs`);
    writeFileSync(f, `exports.__esModule = true;\n${noms.map((n) => `exports.${n} = globalThis.__rscReference(${JSON.stringify(id)}, ${JSON.stringify(n)});`).join("\n")}\n`);
    url = pathToFileURL(f).href;
  }
  connus.set(chemin, url);
  return url;
}

type Resolu = { url: string; format?: string; shortCircuit?: boolean };
const { registerHooks } = nodeModule as unknown as {
  registerHooks: (h: { resolve: (s: string, c: { parentURL?: string }, n: (s: string, c: unknown) => Resolu) => Resolu }) => void;
};
const doublure = pathToFileURL(join(import.meta.dirname, "stubs/next-intl-rsc.cjs")).href;
registerHooks({
  resolve(s, c, suite) {
    if (s === "next-intl" && !/next-intl-(rsc|server)\.cjs/.test(c.parentURL ?? "")) return { url: doublure, format: "commonjs", shortCircuit: true };
    if (s === "lucide-react") return { url: pathToFileURL(join(import.meta.dirname, "stubs/lucide-rsc.cjs")).href, format: "commonjs", shortCircuit: true };
    if (s === "next-intl/config") return { url: pathToFileURL(join(import.meta.dirname, "stubs/next-intl-config.cjs")).href, format: "commonjs", shortCircuit: true };
    const trouve = suite(s, c);
    const url = trouve.url;
    if (!url.startsWith("file:") || !/\.[cm]?[jt]sx?(\?|$)/.test(url) || /[\\/]stubs[\\/]|[\\/]rendu-refs-/.test(url)) return trouve;
    const remplace = remplacant(fileURLToPath(url.split("?")[0]));
    return remplace ? { url: remplace, format: "commonjs", shortCircuit: true } : trouve;
  },
});

/** Comme Next.js : chaque fonction d'un fichier « use server » devient une reference d'action. */
async function declarerActions() {
  for (const f of actions) {
    const m = (await import(pathToFileURL(f).href)) as Record<string, unknown>;
    for (const [nom, v] of Object.entries(m)) if (typeof v === "function" && !(v as Reference).$$id) S.registerServerReference(v as Reference, pathToFileURL(f).href, nom);
  }
}

const cites = new Set<string>();
const manifeste = new Proxy({}, {
  get: (_, cle) => {
    const [id, nom] = String(cle).split("#");
    if (nom === undefined) return undefined;
    cites.add(id);
    return { id, chunks: [], name: nom, async: false };
  },
});

/** Flux, fichiers du navigateur que la page demande, et erreurs du serveur. */
export type Flux = { flux: string; modules: string[]; erreurs: string[] };
/** Rend un composant de page en flux React, comme le serveur de Next.js. Chaque erreur est gardee. */
export async function rendreFlux(Composant: unknown, props: Record<string, unknown>, langue = "fr"): Promise<Flux> {
  await declarerActions();
  g.__rscLangue = langue;
  cites.clear();
  const erreurs: string[] = [];
  const onError = (e: unknown) => {
    const x = e as { digest?: string; message?: string; stack?: string };
    erreurs.push(x?.digest ?? `${x?.message ?? String(e)}\n${(x?.stack ?? "").split("\n").slice(1, 4).join("\n")}`);
    return x?.digest ?? "";
  };
  const sortie = new PassThrough();
  const morceaux: Buffer[] = [];
  sortie.on("data", (d: Buffer) => morceaux.push(d));
  const fini = new Promise<void>((ok, ko) => { sortie.on("end", ok); sortie.on("error", ko); });
  S.renderToPipeableStream(createElement(Composant as never, props), manifeste, { onError }).pipe(sortie);
  await fini;
  return { flux: Buffer.concat(morceaux).toString("base64"), modules: [...cites], erreurs };
}
