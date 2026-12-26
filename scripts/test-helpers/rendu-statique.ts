// Controle statique (serie 6, 26 dec. 2026) : une page preparee a l'avance
// (statique ou ISR) et les pages introuvables, de chargement ou d'erreur de
// ses segments ne doivent atteindre aucun appel qui lit la requete.
//
// Pourquoi les fichiers de segment sont controles a part : Next.js 16 rend
// l'element not-found.tsx (et loading.tsx, error.tsx...) d'un segment AVEC la
// page, dans un morceau du flux independant de la mise en page. Ce rendu peut
// donc passer avant setRequestLocale() de la mise en page : next-intl lit
// alors la langue dans les en-tetes de la requete (headers()), et une page
// ISR echoue au premier rendu (DYNAMIC_SERVER_USAGE, erreur 500).
//
// Lecture du code seulement : imports suivis depuis chaque fichier, sans
// entrer dans les composants client ("use client") ni les actions serveur
// ("use server"), qui ne s'executent pas pendant le rendu de la page.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

export type Atteinte = { depart: string; fichier: string; appel: string; chaine: string[] };

const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.tsx"];

/** Appels interdits partout : ils lisent la requete. */
const LECTURES_REQUETE: { nom: string; re: RegExp; si?: RegExp }[] = [
  { nom: "headers()", re: /\bheaders\s*\(\s*\)/, si: /from\s+["']next\/headers["']/ },
  { nom: "cookies()", re: /\bcookies\s*\(\s*\)/, si: /from\s+["']next\/headers["']/ },
  { nom: "draftMode()", re: /\bdraftMode\s*\(\s*\)/, si: /from\s+["']next\/headers["']/ },
  { nom: "connection()", re: /\bconnection\s*\(\s*\)/, si: /from\s+["']next\/server["']/ },
  // Controle neutre (serie 6) : import renomme (« headers as h ») ou espace de noms.
  { nom: "import de headers, cookies ou draftMode (next/headers)", re: /import\s*(?:\{[^}]*\b(?:headers|cookies|draftMode)\b[^}]*\}|\*\s*as\s+\w+)\s*from\s*["']next\/headers["']/ },
  { nom: "import de connection (next/server)", re: /import\s*\{[^}]*\bconnection\b[^}]*\}\s*from\s*["']next\/server["']/ },
];

/**
 * En plus, pour les fichiers de segment (not-found, loading, error...) :
 * tout ce qui demande la langue a next-intl sans la recevoir lit la requete
 * quand setRequestLocale() n'a pas encore ete appele.
 */
const LANGUE_LUE_DANS_LA_REQUETE: { nom: string; re: RegExp; si?: RegExp }[] = [
  { nom: "getLocale()", re: /\bgetLocale\s*\(/, si: /from\s+["']next-intl\/server["']/ },
  { nom: "getTranslations() sans langue", re: /\bgetTranslations\s*\(\s*(?!\{[^}]*\blocale\b)/, si: /from\s+["']next-intl\/server["']/ },
  { nom: "getMessages() sans langue", re: /\bgetMessages\s*\(\s*(?!\{[^}]*\blocale\b)/, si: /from\s+["']next-intl\/server["']/ },
  { nom: "getFormatter() sans langue", re: /\bgetFormatter\s*\(\s*(?!\{[^}]*\blocale\b)/, si: /from\s+["']next-intl\/server["']/ },
  { nom: "Link ou redirect de @/i18n/navigation (lit la langue de la requete cote serveur)", re: /from\s+["']@\/i18n\/navigation["']/ },
  { nom: "useLocale() ou useTranslations() cote serveur", re: /\buse(?:Locale|Translations)\s*\(/, si: /from\s+["']next-intl["']/ },
];

function resoudre(racine: string, depuis: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(racine, spec.slice(2));
  else if (spec.startsWith(".")) base = join(dirname(depuis), spec);
  else return null;
  for (const e of EXTENSIONS) {
    const f = base + e;
    if (existsSync(f) && statSync(f).isFile()) return f;
  }
  return null;
}

/** Directive en tete de fichier ("use client"), apres les commentaires eventuels. */
function directive(src: string, d: string): boolean {
  let s = src;
  for (;;) {
    s = s.trimStart();
    if (s.startsWith("//")) s = s.slice(s.indexOf("\n") + 1 || s.length);
    else if (s.startsWith("/*")) s = s.slice(s.indexOf("*/") + 2 || s.length);
    else break;
  }
  return s.startsWith(`"${d}"`) || s.startsWith(`'${d}'`);
}
const sansCommentaires = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

type Lu = { client: boolean; code: string; imports: string[] };
const memo = new Map<string, Lu>();
function lire(racine: string, f: string): Lu {
  const deja = memo.get(f);
  if (deja) return deja;
  const src = readFileSync(f, "utf8");
  const code = sansCommentaires(src);
  const imports: string[] = [];
  for (const m of code.matchAll(/(?:^|[;\n])\s*(?:import|export)\s+(?!type\s)[^"';]*?from\s+["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|(?:^|[;\n])\s*import\s+["']([^"']+)["']/g)) {
    const cible = resoudre(racine, f, m[1] ?? m[2] ?? m[3]);
    if (cible) imports.push(cible);
  }
  const lu = { client: directive(src, "use client") || directive(src, "use server"), code, imports };
  memo.set(f, lu);
  return lu;
}

/** Fichiers serveur atteints depuis `depart`, avec la chaine d'imports. */
function parcourir(racine: string, depart: string, regles: typeof LECTURES_REQUETE): Atteinte[] {
  const vus = new Set<string>();
  const out: Atteinte[] = [];
  const pile: { f: string; chaine: string[] }[] = [{ f: depart, chaine: [relative(racine, depart)] }];
  while (pile.length) {
    const { f, chaine } = pile.pop()!;
    if (vus.has(f)) continue;
    vus.add(f);
    if (!/\.(tsx?|m?js)$/.test(f)) continue;
    const lu = lire(racine, f);
    if (f !== depart && lu.client) continue;
    for (const r of regles) {
      if (r.si && !r.si.test(lu.code)) continue;
      if (r.re.test(lu.code)) out.push({ depart: relative(racine, depart), fichier: relative(racine, f), appel: r.nom, chaine });
    }
    for (const cible of lu.imports) if (!vus.has(cible)) pile.push({ f: cible, chaine: [...chaine, relative(racine, cible)] });
  }
  return out;
}

function fichiers(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) fichiers(p, out);
    else out.push(p);
  }
  return out;
}

const SEGMENT = /(?:^|\/)(?:not-found|loading|error|template|default)\.tsx$/;
/** Page preparee a l'avance : revalidate, generateStaticParams, dynamicParams = false ou force-static, sans force-dynamic. */
export function estPreparee(src: string): boolean {
  if (/export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/.test(src)) return false;
  return /export\s+const\s+revalidate\s*=/.test(src) || /export\s*\{[^}]*\b(?:revalidate|generateStaticParams)\b[^}]*\}/.test(src) || /export\s+(?:async\s+)?function\s+generateStaticParams/.test(src) || /export\s+const\s+dynamic\s*=\s*["']force-static["']/.test(src) || /export\s+const\s+dynamicParams\s*=\s*false/.test(src);
}

/**
 * Pages preparees de app/[locale] et fichiers de segment (not-found,
 * loading, error, template, default) : appels interdits atteints.
 */
export function controlerRenduStatique(racine: string): { atteintes: Atteinte[]; pages: string[]; segments: string[] } {
  memo.clear();
  const tous = fichiers(join(racine, "app/[locale]")).map((f) => relative(racine, f));
  const segments = tous.filter((f) => SEGMENT.test(f)).sort();
  const pages = tous.filter((f) => /(?:^|\/)page\.tsx$/.test(f) && estPreparee(readFileSync(join(racine, f), "utf8"))).sort();
  // Controle neutre (serie 6) : les mises en page s'affichent avec chaque page preparee.
  pages.push(...tous.filter((f) => /(?:^|\/)layout\.tsx$/.test(f)).sort());
  const atteintes: Atteinte[] = [];
  for (const s of segments) atteintes.push(...parcourir(racine, join(racine, s), [...LECTURES_REQUETE, ...LANGUE_LUE_DANS_LA_REQUETE]));
  for (const p of pages) atteintes.push(...parcourir(racine, join(racine, p), LECTURES_REQUETE));
  return { atteintes, pages, segments };
}
