// Page de connexion du back-office (nuit du 28 dec. 2026) : aucun texte interne
// (aide, menu, lexique, recherche) ne part vers un visiteur sans compte.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-connexion-sans-texte-interne.mts
// La vraie mise en page et la vraie page de connexion sont rendues sans session
// (fausse base, aucun reseau). Trois envois sont lus :
//   1. la page affichee ;
//   2. les donnees remises aux composants du navigateur (textes compris) ;
//   3. le code des composants du navigateur que la page charge d'office.
import { as, ADMIN } from "./test-helpers/fake-next";
import * as nodeModule from "node:module";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { cloneElement,createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import ts from "typescript";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

// Polices et feuilles de style : sans objet ici, remplacees par du vide.
type Hooks = { resolve: (s: string, c: unknown, n: (s: string, c: unknown) => unknown) => unknown };
const doublure = (nom: string) => ({ url: pathToFileURL(join(import.meta.dirname, "test-helpers/stubs", nom)).href, format: "commonjs", shortCircuit: true });
(nodeModule as unknown as { registerHooks: (h: Hooks) => void }).registerHooks({
  resolve(s, c, n) {
    if (s === "next/font/google") return doublure("next-font.cjs");
    if (s.endsWith(".css")) return doublure("empty.cjs");
    // La version de next/dynamic que Next.js emploie dans le dossier app.
    if (s === "next/dynamic") return n("next/dist/shared/lib/app-dynamic", c);
    return n(s, c);
  },
});

// Remarques propres au rendu hors serveur (cles de liste, fuseau horaire) : sans interet ici.
const erreurConsole = console.error;
console.error = (...a: unknown[]) => (/unique "key" prop|ENVIRONMENT_FALLBACK/.test(String(a[0])) ? undefined : erreurConsole(...a));

const RACINE = join(import.meta.dirname, "..");
let ok = 0;
let ko = 0;
const check = (nom: string, trouves: readonly string[]) => {
  if (trouves.length) ko++;
  else ok++;
  console.log(`${trouves.length ? "ECHEC" : "OK   "} ${nom}${trouves.length ? ` : ${trouves.length} trouve(s)` : ""}`);
  for (const t of trouves.slice(0, 6)) console.log(`        - ${t.slice(0, 150)}`);
  if (trouves.length > 6) console.log(`        (et ${trouves.length - 6} autres)`);
};
const net = (s: string) => s.replace(/[\s\u00a0\u202f]+/g, " ").trim();

// ------------------------------------------------------- textes interdits
const chaines = (v: unknown, out: string[] = []): string[] => {
  if (typeof v === "string") out.push(net(v));
  else if (v && typeof v === "object") for (const x of Object.values(v)) chaines(x, out);
  return out;
};

async function main() {
  const { PAGES_AIDE } = await import("../lib/admin/aide/pages");
  const { AIDE_RUBRIQUES } = await import("../lib/admin/aide/rubriques");
  const { STATUTS } = await import("../lib/admin/aide/statuts");
  const { FERMES } = await import("../lib/admin/aide/fermes");
  const { FERME_LIBELLE, FERMES_COMPTE } =await import("../lib/admin/aide/fermes/compte");
  const { VIDES } = await import("../lib/admin/aide/vides");
  const { ERREURS } = await import("../lib/admin/aide/erreurs");
  const { LEXIQUE } = await import("../lib/admin/aide/lexique");
  const { AIDE } = await import("../lib/admin/aide/libelles");
  const { entreesRecherche } = await import("../lib/admin/aide/recherche");
  const { LIENS_FIXES, RUBRIQUES } = await import("../components/admin/admin-rubriques");
  const fr = JSON.parse(readFileSync(join(RACINE, "messages/fr.json"), "utf8")) as Record<string, Record<string, unknown>>;

  // Seules phrases permises a un visiteur : celles des boutons de connexion, faites pour lui.
  const permis = new Set(chaines(FERMES_COMPTE));
  const phrase = (s: string) => s.length >= 25 && s.includes(" ") && !s.startsWith("/") && !permis.has(s);
  const FAMILLES: Record<string, string[]> = {
    aide: [...chaines([PAGES_AIDE, AIDE_RUBRIQUES, STATUTS, FERMES, VIDES, ERREURS]).filter(phrase), ...chaines(AIDE).filter((s) => s !== net(FERME_LIBELLE))],
    menu: [...RUBRIQUES.map((r) => r.nom), ...LIENS_FIXES.map((l) => l.nom), ...chaines(fr.admin_menu)],
    lexique: [...LEXIQUE.map((m) => m.mot), ...chaines(LEXIQUE).filter(phrase)].map(net),
    recherche: entreesRecherche(true).flatMap((e) => chaines(e)).filter((s) => !s.startsWith("/admin")),
  };
  // Mots que la page de connexion a le droit d'afficher pour elle-meme.
  const siens = new Set(chaines(fr.admin_security));
  const interdits = Object.fromEntries(Object.entries(FAMILLES).map(([f, l]) => [f, [...new Set(l.map(net))].filter((s) => s.length > 3 && !siens.has(s))]));
  const temoins = Object.entries(interdits).filter(([, l]) => l.length < 10).map(([f]) => `${f} : liste de textes trop courte, controle sans valeur`);

  /** Textes internes presents : un mot court doit etre seul, une phrase peut etre dans un texte plus long. */
  const presents = (morceaux: string[], famille: string) => {
    const seuls = new Set(morceaux.map(net));
    const tout = [...seuls].join("\n");
    return interdits[famille].filter((s) => seuls.has(s) || (phrase(s) && tout.includes(s)));
  };

  // ------------------------------------------------------------- rendu
  installFakeSupabase();
  const { default: AdminLayout } = await import("../app/admin/layout");
  const { default: PageConnexion } = await import("../app/admin/login/page");
  type Props = Record<string, unknown> & { children?: ReactNode };
  const resoudre = async (n: ReactNode): Promise<ReactNode> => {
    if (Array.isArray(n)) return Promise.all(n.map(resoudre)) as Promise<ReactNode>;
    if (!isValidElement(n)) return n;
    const e = n as ReactElement<Props>;
    if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction") return resoudre(await (e.type as unknown as (p: Props) => Promise<ReactNode>)(e.props));
    const c: Record<string, ReactNode> = {};
    for (const [k, v] of Object.entries(e.props)) if (isValidElement(v) || (Array.isArray(v) && v.some((x) => isValidElement(x)))) c[k] = await resoudre(v as ReactNode);
    return Object.keys(c).length ? cloneElement(e, c) : e;
  };
  /** Donnees de chaque element, textes de l'interface compris (messages du fournisseur next-intl). */
  const donnees = (n: unknown, out: { textes: string[]; espaces: Set<string> }) => {
    if (Array.isArray(n)) return void n.forEach((x) => donnees(x, out));
    if (!isValidElement(n)) return;
    for (const [k, v] of Object.entries((n as ReactElement<Props>).props)) {
      if (k === "messages" && v && typeof v === "object") Object.keys(v).forEach((x) => out.espaces.add(x));
      if (isValidElement(v) || Array.isArray(v)) donnees(v, out);
      if (!isValidElement(v) && !(v instanceof Promise)) chaines(Array.isArray(v) ? v.filter((x) => !isValidElement(x)) : v, out.textes);
    }
  };
  const rien = () => {};
  const routeur = { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien, hmrRefresh: rien } as never;
  const rendre = async (page: ReactNode, chemin: string) => {
    const arbre = await resoudre(await AdminLayout({ children: page }));
    const vu = { textes: [] as string[], espaces: new Set<string>() };
    donnees(arbre, vu);
    const erreurs: string[] = [];
    const { prelude } = await prerender(
      createElement(AppRouterContext.Provider, { value: routeur }, createElement(PathnameContext.Provider, { value: chemin }, createElement(SearchParamsContext.Provider, { value: new URLSearchParams() }, arbre))),
      { onError: (x) => void erreurs.push(x instanceof Error ? x.message : String(x)) },
    );
    const html = (await new Response(prelude).text()).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/<!-- -->/g, "");
    // Un mot compose est dans sa propre balise : les balises de texte sont retirees avant la lecture.
    const morceaux = html.replace(/<\/?(span|strong|em)\b[^>]*>/g, "").split(/<[^>]+>/).concat([...html.matchAll(/(?:aria-label|title|placeholder|alt)="([^"]+)"/g)].map((m) => m[1]));
    return { html, morceaux, vu, erreurs };
  };

  as("anonymous");
  const connexion = await rendre(await PageConnexion({ searchParams: Promise.resolve({}) }), "/admin/login");
  check("le controle a de quoi comparer, et la page de connexion s'affiche", [...temoins, ...connexion.erreurs, ...(/type="password"/.test(connexion.html) ? [] : ["formulaire de connexion absent"])]);
  for (const f of Object.keys(interdits)) check(`page affichee : aucun texte de la famille « ${f} »`, presents(connexion.morceaux, f));
  for (const f of Object.keys(interdits)) check(`donnees envoyees au navigateur : aucun texte de la famille « ${f} »`, presents(connexion.vu.textes, f));
  check("textes de l'interface envoyes : seulement ceux des pages de connexion", [...connexion.vu.espaces].filter((e) => e !== "admin_security"));

  // Audit C23 : les deux autres pages ouvertes sans compte, memes interdits.
  const { default: PageOubli } = await import("../app/admin/forgot-password/page");
  const { default: PageNouveau } = await import("../app/admin/reset-password/page");
  for (const [nom, chemin, page] of [
    ["mot de passe oublie", "/admin/forgot-password", await PageOubli()],
    ["nouveau mot de passe", "/admin/reset-password", await PageNouveau({ searchParams: Promise.resolve({}) })],
  ] as const) {
    const r = await rendre(page, chemin);
    check(`${nom} : la page s'affiche, sans aucun texte interne`, [...r.erreurs, ...(/<h1/.test(r.html) ? [] : ["titre absent"]), ...[...r.vu.espaces].filter((e) => e !== "admin_security"), ...Object.keys(interdits).flatMap((f) => [...presents(r.morceaux, f), ...presents(r.vu.textes, f)].map((x) => `${f} : ${x}`))]);
  }

  // ---------------------------------------- code charge d'office par la page
  const lire = (f: string) => readFileSync(f, "utf8");
  const directive = (f: string, d: string) => new RegExp(`^(?:\\s|//[^\\n]*\\n|/\\*[\\s\\S]*?\\*/)*["']${d}["']`).test(lire(f));
  const cible = (depuis: string, s: string) => {
    const base = s.startsWith("@/") ? join(RACINE, s.slice(2)) : s.startsWith(".") ? join(depuis, "..", s) : null;
    return base ? [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((x) => existsSync(x) && statSync(x).isFile()) : undefined;
  };
  /** Fichiers importes par un import ordinaire (jamais les import() a la demande, ni les types). */
  const importes = (f: string) =>
    ts.createSourceFile(f, lire(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX).statements.flatMap((s) => {
      if (!(ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) || !s.moduleSpecifier || !ts.isStringLiteral(s.moduleSpecifier)) return [];
      if (ts.isImportDeclaration(s) ? s.importClause?.isTypeOnly : s.isTypeOnly) return [];
      const c = cible(f, s.moduleSpecifier.text);
      return c && /\.tsx?$/.test(c) ? [c] : [];
    });
  const vusServeur = new Set<string>();
  const navigateur = new Set<string>();
  const suivre = (f: string, client: boolean) => {
    if (directive(f, "use server")) return;
    const ici = client || directive(f, "use client");
    const vus = ici ? navigateur : vusServeur;
    if (vus.has(f)) return;
    vus.add(f);
    for (const x of importes(f)) suivre(x, ici);
  };
  for (const f of ["app/admin/layout.tsx", "app/admin/login/page.tsx"]) suivre(join(RACINE, f), false);
  const textesDuCode = [...navigateur].flatMap((f) => {
    const out: string[] = [];
    const visiter = (n: ts.Node): void => {
      if (ts.isStringLiteralLike(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) out.push(n.text);
      n.forEachChild(visiter);
    };
    visiter(ts.createSourceFile(f, lire(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
    return out;
  });
  const noms = [...navigateur].map((f) => relative(RACINE, f)).sort();
  check("code du navigateur : le formulaire de connexion est bien suivi", noms.includes("components/admin/AdminLoginForm.tsx") ? [] : ["AdminLoginForm.tsx absent : controle sans valeur"]);
  for (const f of Object.keys(interdits)) check(`code du navigateur : aucun texte de la famille « ${f} »`, presents(textesDuCode, f));
  check("code du navigateur : aucun fichier du menu, de l'aide ou de la recherche", noms.filter((f) => (/^lib\/admin\/(aide|menu-)/.test(f) && !/\/(types|fermes\/compte)\.ts$/.test(f)) || /^components\/admin\/(menu\/|admin-(menu|rubriques|nav)\.ts|AdminSidebar|AdminMobileNav|AdminNavProvider|aide\/(?!BoutonFerme(Compte|Vue)\.tsx))/.test(f)));

  // ---------------------- la coque reste complete pour l'administrateur connecte
  as("no_second_factor");
  const code = await rendre(createElement("p", null, "contenu"), "/admin/mfa");
  check("mot de passe donne mais code pas encore donne : ni menu, ni textes internes", [...code.erreurs, ...[...code.vu.espaces].filter((e) => e !== "admin_security"), ...Object.keys(interdits).flatMap((f) => [...presents(code.vu.textes, f), ...presents(code.morceaux, f)])]);
  as("admin");
  const complet = await rendre(createElement("p", null, "contenu de la page"), "/admin");
  check(`administrateur connecte (${ADMIN.email.split("@")[1]}) : menu complet, contenu et textes presents`, [
    ...complet.erreurs,
    ...RUBRIQUES.filter((r) => !complet.morceaux.map(net).includes(net(r.nom))).map((r) => `rubrique absente : ${r.nom}`),
    ...["data-admin-sidebar", "data-admin-main", "contenu de la page"].filter((x) => !complet.html.includes(x)).map((x) => `absent : ${x}`),
    ...["admin_menu", "admin_nav", "status_banner", "common"].filter((e) => !complet.vu.espaces.has(e)).map((e) => `textes absents : ${e}`),
  ]);

  console.log(`\n${ok} controles reussis, ${ko} echec(s).`);
  process.exit(ko ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
