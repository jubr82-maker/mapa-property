// Frontiere serveur et navigateur (2 janv. 2027). Un fichier « use client » ne
// rend au serveur que des composants a poser dans une page : appeler une de ses
// fonctions, ou lire une de ses constantes, arrete la page en production
// (« Attempted to call dureeTexte() from the server »), et les tests qui
// chargent les deux cotes dans le meme programme ne le voient pas.
// Ce controle part des pages, routes et actions, suit tous les imports, et
// refuse tout ce qui n'est pas un composant pose dans une page.
// Lancement : pnpm test:frontiere-client
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";
import { compteur } from "./test-helpers/compteur";

const { test, fin } = compteur();
const RACINE = join(import.meta.dirname, "..");

const parcourir = (dossier: string): string[] =>
  readdirSync(join(RACINE, dossier), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? parcourir(`${dossier}/${f.name}`) : /\.tsx?$/.test(f.name) && !/\.d\.ts$/.test(f.name) ? [`${dossier}/${f.name}`] : []));

type Lire = (fichier: string) => string;
const surDisque: Lire = (f) => readFileSync(join(RACINE, f), "utf8");
const existe = (f: string) => existsSync(join(RACINE, f)) && statSync(join(RACINE, f)).isFile();

/** Consigne en tete de fichier : « use client », « use server » ou rien. */
function consigne(sf: ts.SourceFile): string | null {
  for (const s of sf.statements) {
    if (!ts.isExpressionStatement(s) || !ts.isStringLiteral(s.expression)) return null;
    if (/^use (client|server)$/.test(s.expression.text)) return s.expression.text;
  }
  return null;
}

/** Fichier du projet vise par un import, ou null (paquet installe, feuille de style). */
function viser(depuis: string, nom: string, la: (f: string) => boolean): string | null {
  const base = nom.startsWith("@/") ? nom.slice(2) : nom.startsWith(".") ? join(dirname(depuis), nom) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((f) => /\.tsx?$/.test(f) && la(f)) ?? null;
}

type Lien = { cible: string; /** Nom exporte ; « * » pour tout le module. */ nom: string; /** Nom local ; null si reexporte. */ local: string | null; noeud: ts.Node };

/** Tous les imports et reexports d'un fichier qui existent a l'execution. */
function liens(f: string, sf: ts.SourceFile, la: (f: string) => boolean): Lien[] {
  const out: Lien[] = [];
  const visiter = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
      const c = n.importClause;
      const cible = viser(f, n.moduleSpecifier.text, la);
      if (cible && !c?.isTypeOnly) {
        if (!c) out.push({ cible, nom: "", local: "", noeud: n });
        if (c?.name) out.push({ cible, nom: "default", local: c.name.text, noeud: n });
        const b = c?.namedBindings;
        if (b && ts.isNamespaceImport(b)) out.push({ cible, nom: "*", local: b.name.text, noeud: n });
        if (b && ts.isNamedImports(b)) for (const e of b.elements) if (!e.isTypeOnly) out.push({ cible, nom: (e.propertyName ?? e.name).text, local: e.name.text, noeud: e });
      }
      return;
    }
    if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) && !n.isTypeOnly) {
      const cible = viser(f, n.moduleSpecifier.text, la);
      if (cible) {
        if (n.exportClause && ts.isNamedExports(n.exportClause)) for (const e of n.exportClause.elements) { if (!e.isTypeOnly) out.push({ cible, nom: (e.propertyName ?? e.name).text, local: null, noeud: e }); }
        else out.push({ cible, nom: "*", local: null, noeud: n });
      }
      return;
    }
    // Chargement a la demande : import("...").then((m) => m.Nom), ou sans suite (export par defaut).
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {
      const cible = viser(f, n.arguments[0].text, la);
      if (cible) {
        const suite = n.parent.getText(sf).slice(n.getText(sf).length) + (n.parent.parent?.getText(sf).slice(n.parent.getText(sf).length) ?? "");
        const nom = suite.match(/^\.then\(\s*\(?(\w+)\)?\s*=>\s*\(?\{?\s*(?:default:\s*)?\1\.(\w+)/)?.[2];
        const dansDynamic = (p: ts.Node | undefined): boolean => Boolean(p) && ((ts.isCallExpression(p!) && /^(dynamic|lazy)$/.test(p!.expression.getText(sf))) || dansDynamic(p!.parent));
        out.push({ cible, nom: dansDynamic(n) ? (nom ?? "default") : "*", local: dansDynamic(n) ? "" : null, noeud: n });
      }
    }
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  return out;
}

const dansUnType = (n: ts.Node): boolean => {
  for (let p: ts.Node | undefined = n; p; p = p.parent) {
    if (ts.isTypeNode(p) && !ts.isExpressionWithTypeArguments(p)) return true;
    if (ts.isTypeAliasDeclaration(p) || ts.isInterfaceDeclaration(p)) return true;
    if (ts.isStatement(p)) return false;
  }
  return false;
};

/** Usages d'un nom importe qui ne sont pas « pose comme balise » (ni dans un type). */
function usagesInterdits(sf: ts.SourceFile, local: string): ts.Node[] {
  const out: ts.Node[] = [];
  const visiter = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n)) return;
    if (ts.isIdentifier(n) && n.text === local) {
      const p = n.parent;
      const nomDeCle = (ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isPropertyAssignment(p) && p.name === n) || (ts.isJsxAttribute(p) && p.name === n) || (ts.isPropertySignature(p) && p.name === n);
      const balise = (ts.isJsxOpeningElement(p) || ts.isJsxSelfClosingElement(p) || ts.isJsxClosingElement(p)) && p.tagName === n;
      if (!nomDeCle && !balise && !dansUnType(n)) out.push(n);
    }
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  return out;
}

type Defaut = { ou: string; quoi: string };
/** Suit les imports depuis les entrees du serveur ; s'arrete a chaque fichier « use client ». */
function controler(entrees: string[], lire: Lire, la: (f: string) => boolean) {
  const defauts: Defaut[] = [];
  const serveur = new Set<string>();
  const client = new Set<string>();
  const lus = new Map<string, ts.SourceFile>();
  const ouvrir = (f: string) => {
    const deja = lus.get(f);
    if (deja) return deja;
    const sf = ts.createSourceFile(f, lire(f), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    lus.set(f, sf);
    return sf;
  };
  const file = [...entrees];
  while (file.length) {
    const f = file.pop()!;
    if (serveur.has(f)) continue;
    const sf = ouvrir(f);
    if (consigne(sf) === "use client") { client.add(f); continue; }
    serveur.add(f);
    const ligne = (n: ts.Node) => `${f}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
    for (const l of liens(f, sf, la)) {
      if (consigne(ouvrir(l.cible)) !== "use client") { file.push(l.cible); continue; }
      client.add(l.cible);
      const dire = (n: ts.Node, pourquoi: string) => defauts.push({ ou: ligne(n), quoi: `${l.nom} de ${l.cible} : ${pourquoi}` });
      if (l.nom === "") continue;
      if (l.nom === "*") { dire(l.noeud, "tout le fichier importe d'un coup, impossible a verifier"); continue; }
      const nom = l.nom === "default" ? (l.local || "Defaut") : l.nom;
      // Un composant commence par une majuscule et n'est pas une constante EN_MAJUSCULES.
      const composant = /^[A-Z]/.test(nom) && !/^[A-Z][A-Z0-9_]+$/.test(nom);
      const usages = l.local ? usagesInterdits(sf, l.local) : [];
      const seulementType = l.local && !usages.length && !new RegExp(`<${l.local}\\b`).test(sf.text);
      if (!composant && !seulementType) dire(l.noeud, "ce n'est pas un composant");
      else for (const u of usages) dire(u, "appele ou lu sur le serveur, au lieu d'etre pose comme une balise");
    }
  }
  return { defauts, serveur, client };
}

const SPECIAUX = /\/(page|layout|template|loading|not-found|default|route|error|global-error|global-not-found|forbidden|unauthorized|sitemap|robots|manifest|opengraph-image|twitter-image|icon|apple-icon)\.tsx?$/;
const tous = ["app", "components", "lib"].flatMap(parcourir);
const actions = tous.filter((f) => /^\s*["']use server["']/m.test(surDisque(f)));
const entrees = [...new Set([...tous.filter((f) => f.startsWith("app/") && SPECIAUX.test(f)), ...actions, ...["proxy.ts", "instrumentation.ts", "next.config.ts"].filter(existe)])];

await test("le controle voit l'erreur de l'agenda, et les autres formes du meme defaut", () => {
  const faux: Record<string, string> = {
    "app/page.tsx": 'import { Agenda } from "@/c/Agenda";\nexport default function Page() { return <Agenda />; }',
    "c/Agenda.tsx": 'import { Form, duree, LISTE, type Depart } from "./Form";\nexport const Agenda = () => <p>{duree(3)}{LISTE.length}<Form /></p>;\nexport type D = Depart;',
    "c/Form.tsx": '// commentaire\n"use client";\nexport const duree = (n: number) => `${n}`;\nexport const LISTE = [1];\nexport type Depart = number;\nexport function Form() { return null; }',
    "app/b/page.tsx": 'import { Form } from "@/c/Form";\nimport * as M from "@/c/Form";\nexport { duree } from "@/c/Form";\nexport default function P() { Form(); return <Form />; }',
    "app/c/page.tsx": 'import dynamic from "next/dynamic";\nimport { Autre } from "@/c/Autre";\nconst F = dynamic(() => import("@/c/Form").then((m) => m.Form));\nexport default function P() { return <><F /><Autre /></>; }',
    "c/Autre.tsx": '"use client";\nimport { duree } from "./Form";\nexport const Autre = () => <p>{duree(2)}</p>;',
  };
  const voir = (f: string) => controler([f], (x) => faux[x], (x) => x in faux).defauts.map((d) => `${d.ou} ${d.quoi.split(" ")[0]}`).sort();
  assert.deepEqual(voir("app/page.tsx"), ["c/Agenda.tsx:1 LISTE", "c/Agenda.tsx:1 duree"]);
  assert.deepEqual(voir("app/b/page.tsx"), ["app/b/page.tsx:2 *", "app/b/page.tsx:3 duree", "app/b/page.tsx:4 Form"]);
  assert.deepEqual(voir("app/c/page.tsx"), [], "composants poses, et appel entre deux fichiers du navigateur : permis");
});

await test("aucun fichier du serveur n'importe autre chose qu'un composant d'un fichier « use client »", () => {
  const { defauts, serveur, client } = controler(entrees, surDisque, existe);
  // Une recherche cassee ne passe pas pour un succes.
  assert.ok(entrees.length > 100 && serveur.size > 400 && client.size > 100, `trop peu de fichiers suivis : ${entrees.length} entrees, ${serveur.size} serveur, ${client.size} navigateur`);
  for (const f of ["components/admin/a27/Agenda.tsx", "app/admin/agenda/page.tsx", "lib/crm/rendez-vous-donnees.ts"]) assert.ok(serveur.has(f), `${f} n'est pas suivi`);
  assert.ok(client.has("components/admin/a27/FormulaireRdv.tsx"));
  assert.deepEqual(defauts.map((d) => `${d.ou} : ${d.quoi}`), []);
  console.log(`     ${entrees.length} entrees, ${serveur.size} fichiers du serveur, ${client.size} fichiers du navigateur relies`);
});

await fin();
