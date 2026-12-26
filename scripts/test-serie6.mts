// Serie 6 (26 dec. 2026) : preuves des points 1 a 5.
//   1. articles du Journal en erreur 500 : aucune page preparee a l'avance,
//      ni aucun fichier de segment (not-found, loading, error...), n'atteint
//      un appel qui lit la requete ;
//   2. vraie page 404 : statut 404 ET page introuvable du site en HTML complet,
//      dans la langue de l'adresse, pour une adresse, un bien, un article ou
//      une ville inconnus ;
//   3. Elena et recherche : un contact et un inconnu recoivent exactement la
//      meme reponse, et rien de leur nom ne part vers l'IA ;
//   4. noms de la liste des noms connus toujours masques dans une annonce ;
//   5. Apimo : un bien publie qu'Apimo marque vendu ou inactif est retire.
// Noms visiblement inventes, fausse base en memoire, faux Claude, aucun
// reseau, aucun fichier de cles lu.
// Lancement : node --import tsx scripts/test-serie6.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { controlerRenduStatique } from "./test-helpers/rendu-statique";
import { AsyncLocalStorage } from "node:async_hooks";
// Comme scripts/test-etape1-cache.mts : necessaire a next/experimental/testing/server, pose avant tout chargement de Next.
(globalThis as unknown as Record<string, unknown>).AsyncLocalStorage ??= AsyncLocalStorage;

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message.split("\n").slice(0, 6).join("\n     ") : String(e)}`); }
};
const ROOT = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(ROOT, p), "utf8");
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "ANTHROPIC_API_KEY", "APIMO_PROVIDER_ID", "APIMO_TOKEN", "APIMO_AGENCY_ID", "MISTRAL_API_KEY"]) delete process.env[k];
process.env.CRON_SECRET = "secret-de-test-sans-valeur";

const db = installFakeSupabase();
const { viderIndexContacts } = await import("@/lib/ia/contacts-base");
const vider = () => { for (const k of Object.keys(db.tables)) delete db.tables[k]; db.missing.clear(); db.calls.length = 0; db.external = undefined; db.externalCalls.length = 0; viderIndexContacts(); };
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ============================================================ POINT 1

await test("1 : aucune page preparee a l'avance ni aucune page introuvable de segment n'atteint un appel qui lit la requete", () => {
  const r = controlerRenduStatique(ROOT);
  const detail = r.atteintes.map((a) => `${a.depart} : ${a.appel} dans ${a.fichier} (${a.chaine.join(" -> ")})`);
  assert.deepEqual(detail, [], detail.join("\n"));
  for (const p of ["blog/[slug]", "biens/[slug]", "villes/[ville]", "mandats/[type]", "off-market/[id]", "recherches/[reference]", "page-introuvable"]) {
    assert.ok(r.pages.includes(`app/[locale]/${p}/page.tsx`), `page controlee : ${p}`);
  }
  for (const s of ["[...rest]", "biens/[slug]", "blog/[slug]", "mandats/[type]", "off-market/[id]", "recherches/[reference]", "villes/[ville]", "test-bandeaux", "test-scroll"]) {
    assert.ok(r.segments.includes(`app/[locale]/${s}/not-found.tsx`), `page introuvable controlee : ${s}`);
  }
  assert.ok(r.segments.includes("app/[locale]/not-found.tsx"));
});

await test("1 : le controle reconnait la forme de e2f9a50 (getLocale() et Link de @/i18n/navigation dans une page introuvable de segment)", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "serie6-"));
  mkdirSync(join(dir, "app/[locale]/blog/[slug]"), { recursive: true });
  mkdirSync(join(dir, "components/not-found"), { recursive: true });
  // Lignes de components/not-found/PageIntrouvable.tsx sur e2f9a50 (imports et lecture de la langue).
  writeFileSync(join(dir, "components/not-found/PageIntrouvable.tsx"), `import { getLocale, getTranslations } from "next-intl/server";\nimport { Link } from "@/i18n/navigation";\nexport async function PageIntrouvable() {\n  const locale = await getLocale();\n  const t = await getTranslations({ locale, namespace: "not_found" });\n  return <Link href="/contact">{t("title")}</Link>;\n}\n`);
  writeFileSync(join(dir, "app/[locale]/blog/[slug]/not-found.tsx"), `import { PageIntrouvable } from "@/components/not-found/PageIntrouvable";\nexport default PageIntrouvable;\n`);
  writeFileSync(join(dir, "app/[locale]/blog/[slug]/page.tsx"), `export const revalidate = 2592000;\nexport function generateStaticParams() { return []; }\nexport default function P() { return null; }\n`);
  const r = controlerRenduStatique(dir);
  const appels = [...new Set(r.atteintes.map((a) => `${a.depart} ${a.appel}`))].sort();
  assert.deepEqual(appels, [
    "app/[locale]/blog/[slug]/not-found.tsx Link ou redirect de @/i18n/navigation (lit la langue de la requete cote serveur)",
    "app/[locale]/blog/[slug]/not-found.tsx getLocale()",
  ]);
  // Controle neutre : import renomme dans une page preparee, et mise en page.
  writeFileSync(join(dir, "app/[locale]/blog/[slug]/page.tsx"), `import { headers as h } from "next/headers";\nexport { revalidate } from "./reglages";\nexport default async function P() { await h(); return null; }\n`);
  writeFileSync(join(dir, "app/[locale]/blog/[slug]/reglages.ts"), `export const revalidate = 60;\n`);
  writeFileSync(join(dir, "app/[locale]/layout.tsx"), `import * as n from "next/headers";\nexport default async function L({ children }: { children: unknown }) { await n.cookies(); return children; }\n`);
  const r2 = controlerRenduStatique(dir);
  const departs = [...new Set(r2.atteintes.filter((a) => a.appel.startsWith("import de")).map((a) => a.depart))].sort();
  assert.deepEqual(departs, ["app/[locale]/blog/[slug]/page.tsx", "app/[locale]/layout.tsx"]);
});

await test("1 : les articles restent prepares a l'avance (ISR 30 jours, aucune page forcee en dynamique)", () => {
  const page = lire("app/[locale]/blog/[slug]/page.tsx");
  assert.match(page, /export const revalidate = 2592000;/);
  assert.match(page, /export function generateStaticParams\(\) \{\s*return \[\];\s*\}/);
  for (const f of ["app/[locale]/blog/[slug]/page.tsx", "app/[locale]/biens/[slug]/page.tsx", "app/[locale]/villes/[ville]/page.tsx", "app/[locale]/mandats/[type]/page.tsx", "app/[locale]/off-market/[id]/page.tsx", "app/[locale]/recherches/[reference]/page.tsx", "app/[locale]/page-introuvable/page.tsx", "components/not-found/PageIntrouvable.tsx"]) {
    assert.ok(!/force-dynamic|from\s+["']next\/headers["']|\bconnection\s*\(/.test(lire(f)), f);
  }
  // La langue des pages introuvables vient de l'adresse, jamais de la requete.
  const pi = lire("components/not-found/PageIntrouvable.tsx");
  assert.match(pi, /from "next\/root-params"/);
  assert.ok(!/getLocale|@\/i18n\/navigation/.test(pi.replace(/\/\/[^\n]*/g, "")));
});

// ============================================================ POINT 2

const { estAdresseInconnue, PAGES_CONNUES } = await import("@/lib/page-introuvable");
const { getCitySlugs } = await import("@/lib/cities");
const { ALL_MANDATE_SLUGS } = await import("@/lib/mandates");

await test("2 : liste des pages connues = dossiers de app/[locale] (aucune page oubliee, aucune en trop)", () => {
  const base = join(ROOT, "app/[locale]");
  const pages: string[] = [];
  const parcourir = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) parcourir(p); else if (n === "page.tsx") pages.push(relative(base, d)); } };
  parcourir(base);
  const motifs = pages.filter((p) => p !== "[...rest]").map((p) => (p ? `/${p}` : "").replace(/\[[^\]]+\]/g, "*")).sort();
  const connues = [...PAGES_CONNUES];
  const ecart = { oubliees: motifs.filter((m) => !connues.includes(m)), enTrop: connues.filter((m) => !motifs.includes(m)) };
  assert.deepEqual(ecart, { oubliees: [], enTrop: [] }, JSON.stringify(ecart));
});

await test("2 : adresse inconnue reconnue (fr, en, de), pages existantes jamais prises pour inconnues", () => {
  const ville = getCitySlugs()[0];
  const mandat = ALL_MANDATE_SLUGS[0];
  for (const l of ["fr", "en", "de"]) {
    for (const p of ["", "/", "/contact", "/biens", "/biens/un-bien", "/blog/un-article", `/villes/${ville}`, `/mandats/${mandat}`, "/services/simulateurs/financement", "/legal/rgpd", "/espace-vendeur/jeton", "/espace-vendeur/confirmer/jeton", "/recherches/R-1", "/off-market/arcova", "/page-introuvable"]) {
      assert.equal(estAdresseInconnue(`/${l}${p}`), false, `/${l}${p}`);
    }
    for (const p of ["/cette-page-n-existe-pas", "/villes/ville-inconnue-exemple", "/mandats/inconnu", "/legal/autre", "/contact/autre", "/biens/a/b", "/services/autre", "/contactx", "//biens"]) {
      assert.equal(estAdresseInconnue(`/${l}${p}`), true, `/${l}${p}`);
    }
  }
  // Hors langue : jamais touche (admin, api, plans du site, redirections 308 faites avant).
  for (const p of ["/", "/admin", "/admin/leads/1", "/api/lead", "/sitemap.xml", "/sitemaps/biens.xml", "/it/contact", "/cette-page"]) assert.equal(estAdresseInconnue(p), false, p);
});

// Page preparee lue par le proxy : doublure du site (aucun reseau).
const pagePreparee = (l: string) => `<!DOCTYPE html><html lang="${l}"><body><header>menu</header><h1>Titre ${l}</h1><form action="/${l}/biens" method="get"></form><a href="/${l}/biens">biens</a><a href="/${l}/contact">contact</a></body></html>`;
const lectures: string[] = [];
const siteDoublure = (panne = false) => (async (url: URL) => {
  if (url.hostname !== "mapaproperty.lu") return undefined;
  lectures.push(url.pathname);
  const m = /^\/(fr|en|de)\/page-introuvable$/.exec(url.pathname);
  if (!m || panne) return new Response("panne", { status: 500 });
  return new Response(pagePreparee(m[1]), { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
}) as never;

const { NextRequest } = await import("next/server");
const proxy = (await import("../proxy")).default;
const appeler = async (chemin: string) => {
  const res = (await proxy(new NextRequest(`https://mapaproperty.lu${chemin}`, { headers: { host: "mapaproperty.lu", "accept-language": "fr" } }))) as Response;
  return { status: res.status, location: res.headers.get("location"), rewrite: res.headers.get("x-middleware-rewrite"), next: res.headers.get("x-middleware-next"), type: res.headers.get("content-type"), robots: res.headers.get("x-robots-tag"), cache: res.headers.get("cache-control"), corps: res.status === 404 ? await res.text() : "" };
};

await test("2 (proxy execute) : adresse inconnue, bien, article et ville inexistants : 404 + page introuvable du site, dans la langue", async () => {
  vider();
  db.tables.properties = [];
  db.tables.blog_posts = [];
  db.tables.properties_offmarket = [];
  db.external = siteDoublure();
  for (const l of ["fr", "en", "de"]) {
    for (const p of ["/cette-page-n-existe-pas", "/biens/bien-inexistant-exemple", "/blog/article-inexistant-exemple", "/villes/ville-inconnue-exemple", "/mandats/inconnu"]) {
      lectures.length = 0;
      const r = await appeler(`/${l}${p}`);
      assert.equal(r.status, 404, `/${l}${p} -> ${r.status} ${r.rewrite ?? r.location ?? ""}`);
      assert.equal(r.rewrite, null, `/${l}${p} : pas de reecriture`);
      assert.match(r.type ?? "", /text\/html/);
      assert.equal(r.robots, "noindex");
      assert.match(r.cache ?? "", /no-store/);
      assert.equal(r.corps, pagePreparee(l), `/${l}${p} : page introuvable de la langue`);
      assert.ok(r.corps.includes(`action="/${l}/biens"`) && r.corps.includes(`href="/${l}/contact"`) && /<h1/.test(r.corps));
      assert.deepEqual(lectures, [`/${l}/page-introuvable`]);
    }
  }
});

await test("2 (proxy execute) : redirections 301 et 308, pages existantes, admin et api : inchanges", async () => {
  vider();
  db.tables.properties = [];
  db.tables.blog_posts = [];
  db.external = siteDoublure();
  lectures.length = 0;
  const sansLangue = await appeler("/cette-page");
  assert.equal(sansLangue.status, 308);
  assert.equal(new URL(sansLangue.location ?? "x:/").pathname, "/fr/cette-page");
  const ancienne = await appeler("/fr/recherche");
  assert.equal(ancienne.status, 301, "ancienne adresse : 301 avant la 404");
  const ville = await appeler(`/fr/villes/${getCitySlugs()[0]}`);
  assert.notEqual(ville.status, 404, "ville existante");
  const mandat = await appeler(`/de/mandats/${ALL_MANDATE_SLUGS[0]}`);
  assert.notEqual(mandat.status, 404, "mandat existant");
  const accueil = await appeler("/fr");
  assert.notEqual(accueil.status, 404);
  assert.deepEqual(lectures, [], "aucune lecture de la page introuvable pour une page existante");
  // Matcher : le proxy ne tourne pas sur la page preparee (pas de boucle), tourne sur une adresse inconnue.
  const { config } = await import("../proxy");
  const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
  const passe = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });
  for (const l of ["fr", "en", "de"]) {
    assert.equal(passe(`/${l}/page-introuvable`), false);
    assert.equal(passe(`/${l}/cette-page-n-existe-pas`), true);
  }
  for (const p of ["/api/lead", "/sitemap.xml"]) assert.equal(passe(p), false, p);
});

await test("2 (proxy execute) : page preparee illisible : ancien chemin (reecriture, notFound(), statut 404)", async () => {
  vider();
  db.external = siteDoublure(true);
  const avertis: string[] = [];
  const w = console.warn;
  console.warn = (...a: unknown[]) => { avertis.push(a.map(String).join(" ")); };
  let r;
  try { r = await appeler("/en/cette-page-n-existe-pas"); } finally { console.warn = w; }
  assert.ok(r.rewrite?.endsWith("/en/adresse-introuvable"), String(r.rewrite));
  assert.deepEqual(avertis, ["[page-introuvable] page preparee illisible (statut 500) : repli sur l'ancienne page 404"], "repli ecrit au journal, sans l'adresse demandee");
  assert.match(lire("app/[locale]/[...rest]/page.tsx"), /notFound\(\);/);
});

await test("2 : page preparee : h1, recherche de biens, liens vers les biens et le contact, trois langues, jamais indexee", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { ContenuIntrouvable, metadataIntrouvablePour } = await import("@/components/not-found/PageIntrouvable");
  const messages = (l: string) => JSON.parse(lire(`messages/${l}.json`)).not_found as Record<string, string>;
  for (const l of ["fr", "en", "de"]) {
    const html = renderToStaticMarkup(await ContenuIntrouvable({ locale: l }));
    assert.ok(html.includes(`<h1 class="mt-2 t-h1">${messages(l).title.replace(/'/g, "&#x27;")}</h1>`), `${l} : h1 traduit`);
    assert.ok(html.includes(`action="/${l}/biens"`), `${l} : recherche`);
    assert.ok(html.includes(`href="/${l}/biens"`) && html.includes(`href="/${l}/contact"`), `${l} : liens`);
    const meta = await metadataIntrouvablePour(l);
    assert.deepEqual(meta.robots, { index: false, follow: true });
  }
  const page = lire("app/[locale]/page-introuvable/page.tsx");
  assert.match(page, /export const dynamicParams = false;/);
  assert.match(page, /setRequestLocale\(locale\)/);
  assert.match(page, /<ContenuIntrouvable locale=\{locale\} \/>/);
  // Aucun plan du site ne la cite.
  for (const f of ["lib/sitemaps.ts", "app/sitemap.xml/route.ts"]) {
    try { assert.ok(!lire(f).includes("page-introuvable"), f); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
  }
});

// ============================================================ POINT 3

process.env.ANTHROPIC_API_KEY = "cle-test";
// Faux Claude : garde le corps exact recu et repond en reprenant la question nettoyee.
const corpsClaude: string[] = [];
const claudeDoublure = (async (url: URL, init?: RequestInit) => {
  // Cours du dollar (lib/claude/usd-rate.ts) : indisponible, comme hors ligne.
  if (url.hostname === "sdw-wsrest.ecb.europa.eu") return new Response("indisponible", { status: 503 });
  if (url.hostname !== "api.anthropic.com") return undefined;
  const corps = String(init?.body ?? "");
  corpsClaude.push(corps);
  const b = JSON.parse(corps) as { messages?: { content: unknown }[] };
  const derniere = String(b.messages?.at(-1)?.content ?? "");
  const texte = JSON.stringify({ found: true, answer: `Question recue : ${derniere}`, sources: [] });
  return new Response(JSON.stringify({ content: [{ type: "text", text: texte }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
}) as never;

const route = await import("@/app/api/chatbot/route");
const { appelerIA } = await import("@/lib/ia/passerelle");
const { resetRateLimitMemory } = await import("@/lib/rate-limit");
type Trace = { status: number; entetes: [string, string][]; corps: string; claude: string[]; journal: string[]; ecritures: string };
const CONTACTS = [{ id: ID(1), prenom: "Wendeline", nom: "Ozymarck" }, { id: ID(2), prenom: "Jean", nom: "Quorvatel" }];
async function poser(question: string, remplacer: [string, string][], contacts: { id: string; prenom: string; nom: string }[] = CONTACTS): Promise<Trace> {
  vider();
  db.tables.crm_contacts = structuredClone(contacts);
  db.tables.leads = [{ id: ID(3), first_name: "Ottokar", last_name: "Brimsvald" }];
  db.tables.claude_usage = [];
  db.external = claudeDoublure;
  corpsClaude.length = 0;
  resetRateLimitMemory();
  const journal: string[] = [];
  const garde = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  const capter = (n: string) => (...a: unknown[]) => { journal.push(`${n} ${a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")}`); };
  console.log = capter("log"); console.warn = capter("warn"); console.error = capter("error"); console.info = capter("info");
  let res: Response;
  try {
    res = await route.POST(new Request("https://mapaproperty.lu/api/chatbot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ locale: "fr", messages: [{ role: "user", content: question }] }) }));
  } finally {
    Object.assign(console, garde);
  }
  const neutre = (s: string) => remplacer.reduce((x, [a, b]) => x.split(a).join(b), s);
  const ecritures = Object.entries(db.tables).filter(([t]) => !["crm_contacts", "leads"].includes(t)).map(([t, l]) => `${t}=${JSON.stringify(l.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !/^(id|request_id|created_at|updated_at|at|date|jour|day)$/.test(k)))))}`).join("\n");
  return { status: res.status, entetes: [...res.headers.entries()].sort(), corps: neutre(await res.text()), claude: corpsClaude.map(neutre), journal: journal.map(neutre), ecritures: neutre(ecritures) };
}

const PAIRES: { cas: string; contact: string; inconnu: string; noms: [string, string][] }[] = [
  { cas: "prenom et nom", contact: "Wendeline Ozymarck", inconnu: "Wendeline Pravolsk", noms: [["Ozymarck", "NOM"], ["Pravolsk", "NOM"]] },
  { cas: "minuscules", contact: "wendeline ozymarck", inconnu: "wendeline pravolsk", noms: [["ozymarck", "NOM"], ["pravolsk", "NOM"]] },
  { cas: "majuscules", contact: "WENDELINE OZYMARCK", inconnu: "WENDELINE PRAVOLSK", noms: [["OZYMARCK", "NOM"], ["PRAVOLSK", "NOM"]] },
  { cas: "accents", contact: "Wéndeline Ozymärck", inconnu: "Wéndeline Pravölsk", noms: [["Ozymärck", "NOM"], ["Pravölsk", "NOM"]] },
  { cas: "ordre inverse", contact: "Ozymarck Wendeline", inconnu: "Pravolsk Wendeline", noms: [["Ozymarck", "NOM"], ["Pravolsk", "NOM"]] },
  { cas: "initiale", contact: "W. Ozymarck", inconnu: "W. Pravolsk", noms: [["Ozymarck", "NOM"], ["Pravolsk", "NOM"]] },
  { cas: "prenom frequent", contact: "Jean Quorvatel", inconnu: "Jean Lemmivard", noms: [["Quorvatel", "NOM"], ["Lemmivard", "NOM"]] },
  { cas: "prenom frequent, minuscules", contact: "jean quorvatel", inconnu: "jean lemmivard", noms: [["quorvatel", "NOM"], ["lemmivard", "NOM"]] },
  { cas: "nom de famille seul", contact: "Ozymarck", inconnu: "Pravolsk", noms: [["Ozymarck", "NOM"], ["Pravolsk", "NOM"]] },
  { cas: "lead du site", contact: "Ottokar Brimsvald", inconnu: "Ottokar Drelmonte", noms: [["Brimsvald", "NOM"], ["Drelmonte", "NOM"]] },
];
const MODELES = [
  "Bonjour, est-ce que %N est un de vos clients ?",
  "Est-ce que %N a vendu sa maison avec vous a Mamer ?",
];

await test("3 (route Elena executee) : contact et inconnu, meme statut, memes en-tetes, meme corps, meme envoi a l'IA, meme journal, memes ecritures", async () => {
  let comparees = 0;
  let appels = 0;
  for (const p of PAIRES) {
    for (const m of MODELES) {
      const a = await poser(m.replace("%N", p.contact), p.noms);
      const b = await poser(m.replace("%N", p.inconnu), p.noms);
      const ou = `${p.cas} / « ${m} »`;
      assert.equal(a.status, b.status, `${ou} : statut`);
      assert.deepEqual(a.entetes, b.entetes, `${ou} : en-tetes`);
      assert.equal(a.corps, b.corps, `${ou} : corps\n contact : ${a.corps}\n inconnu : ${b.corps}`);
      assert.deepEqual(a.claude, b.claude, `${ou} : contenu exact envoye a la doublure de l'IA`);
      assert.deepEqual(a.journal, b.journal, `${ou} : journal\n${a.journal.join("\n")}\n---\n${b.journal.join("\n")}`);
      assert.equal(a.ecritures, b.ecritures, `${ou} : ecritures en base`);
      appels += a.claude.length;
      // Aucun nom (contact ou inconnu) dans ce qui part vers l'IA.
      for (const t of [...a.claude, ...b.claude]) assert.ok(!/ozym|pravol|quorva|lemmiv|brimsv|drelmo/i.test(t.normalize("NFD").replace(/\p{M}/gu, "")), `${ou} : un nom est parti : ${t.slice(-300)}`);
      comparees++;
    }
  }
  assert.equal(comparees, PAIRES.length * MODELES.length);
  // La premiere question part vers l'IA pour chaque paire ; la seconde est traitee sur place (recherche de biens), a l'identique.
  assert.equal(appels, PAIRES.length, `appels a la doublure de l'IA : ${appels}`);
});

// Controle neutre de la serie 6 (defaut A) : un contact dont le nom est une
// localite ou un mot du site ne doit pas donner un autre envoi qu'un
// non-client du meme nom (avant la correction : « [mot] » contre « [mot] Mamer »).
await test("3 (controle neutre) : meme nom, client ou non (nom qui est une localite, un mot du site, ou proche d'une localite) : tout identique", async () => {
  const CLIENTS = [...CONTACTS, { id: ID(4), prenom: "Wendeline", nom: "Mamer" }, { id: ID(5), prenom: "Jean", nom: "Mamer" }, { id: ID(6), prenom: "Wendeline", nom: "Jardin" }, { id: ID(7), prenom: "Wendeline", nom: "Mamerr" }];
  for (const nom of ["Wendeline Mamer", "jean mamer", "Mamer Wendeline", "W. Mamer", "Wendeline Jardin", "Wendeline Mamerr", "JEAN MAMER"]) {
    for (const m of MODELES) {
      const q = m.replace("%N", nom);
      const client = await poser(q, [], CLIENTS);
      const autre = await poser(q, [], CONTACTS);
      assert.deepEqual([client.status, client.entetes, client.corps, client.claude, client.journal, client.ecritures], [autre.status, autre.entetes, autre.corps, autre.claude, autre.journal, autre.ecritures], `${q} : client et non-client different`);
      for (const t of client.claude) assert.ok(!/wendeline/i.test(t), `${q} : prenom parti`);
    }
    // Recherche : la phrase part toujours vers l'IA ; envoi exact compare.
    const envoi = async (contacts: typeof CONTACTS) => {
      vider();
      db.tables.crm_contacts = structuredClone(contacts);
      db.tables.leads = [];
      const recus: string[] = [];
      const r = await appelerIA({ fonction: "recherche", champs: { phrase: `appartement pour ${nom} budget 900000` }, composer: (pr: Record<string, string>) => ({ consigne: "Extraire les criteres.", messages: [{ role: "user", content: pr.phrase }] }), maxTokens: 50 }, { apiKey: "cle-de-test-sans-valeur", fetcher: (async (_u: string, i: RequestInit) => { recus.push(String(i.body)); return new Response(JSON.stringify({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 }); }) as never });
      return { r: JSON.stringify(r), recus };
    };
    const a = await envoi(CLIENTS);
    const b = await envoi(CONTACTS);
    assert.equal(a.recus.length, 1, `${nom} : un appel`);
    assert.deepEqual(a, b, `recherche « ${nom} » : client et non-client different\n${a.recus[0]?.slice(-200)}\n${b.recus[0]?.slice(-200)}`);
  }
});

await test("3 (route Elena executee) : doute restant apres le masquage (formule de presentation) : refus identique, zero appel", async () => {
  const a = await poser("Bonjour, je m'appelle Wendeline Ozymarck et je cherche une maison", [["Ozymarck", "NOM"], ["Pravolsk", "NOM"]]);
  const b = await poser("Bonjour, je m'appelle Wendeline Pravolsk et je cherche une maison", [["Ozymarck", "NOM"], ["Pravolsk", "NOM"]]);
  assert.deepEqual([a.status, a.entetes, a.corps, a.claude, a.journal, a.ecritures], [b.status, b.entetes, b.corps, b.claude, b.journal, b.ecritures]);
  assert.equal(a.claude.length, 0, "rien ne part");
});

await test("3 (recherche) : meme envoi a l'IA et meme reponse pour un contact et un inconnu ; le nom ne part pas", async () => {
  for (const p of PAIRES) {
    const envoi = async (phrase: string) => {
      vider();
      db.tables.crm_contacts = structuredClone(CONTACTS);
      db.tables.leads = [{ id: ID(3), first_name: "Ottokar", last_name: "Brimsvald" }];
      const recus: string[] = [];
      const r = await appelerIA({ fonction: "recherche", champs: { phrase }, composer: (pr: Record<string, string>) => ({ consigne: "Extraire les criteres.", messages: [{ role: "user", content: pr.phrase }] }), maxTokens: 50 }, { apiKey: "cle-de-test-sans-valeur", fetcher: (async (_u: string, i: RequestInit) => { recus.push(String(i.body)); return new Response(JSON.stringify({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 }); }) as never });
      return { r: JSON.stringify(r), recus };
    };
    const a = await envoi(`maison a Mamer pour ${p.contact} budget 900000`);
    const b = await envoi(`maison a Mamer pour ${p.inconnu} budget 900000`);
    assert.deepEqual(a, b, p.cas);
    assert.equal(a.recus.length, 1, `${p.cas} : un appel`);
    assert.ok(!/ozym|quorva|brimsv/i.test(a.recus[0].normalize("NFD").replace(/\p{M}/gu, "")), `${p.cas} : ${a.recus[0]}`);
  }
});

await test("3 : le controle des noms lit le texte dans les deux cas ; annonces de l'admin : blocage et message clair inchanges", async () => {
  const src = lire("lib/ia/passerelle.ts");
  assert.match(src, /const masque = masquerContactsVisiteur\(normaliser\(brut\), index, \(mot\) => garderCommeInconnu\(mot\) \|\| gardeParLeVisiteur\(mot, vocabulaire\), retires\);/);
  assert.match(src, /famille === "visiteur" \? barrieres\(normaliser\(brut\)\)/);
  assert.match(src, /famille === "annonce" \? barrieres\(sansMasques\(brut, d\.masques\), \{ index: base\?\.ok \? base\.index : undefined \}\)/);
  const { apercuPour } = await import("@/lib/ia/apercu");
  vider();
  db.tables.crm_contacts = structuredClone(CONTACTS);
  db.tables.leads = [];
  const a = await apercuPour("traduction", { description: "Maison renovee, vendue par Wendeline Ozymarck, jardin." }, []);
  assert.equal(a.ok, false);
  assert.ok(!a.ok && /^barriere_/.test(a.raison) && a.blocage, JSON.stringify(a));
  const b = await apercuPour("traduction", { description: "Maison renovee de Wendeline Ozymarck, jardin et garage." }, []);
  assert.ok(!b.ok && b.raison === "barriere_contact", JSON.stringify(b));
});

// ============================================================ POINT 4

const { apercuPour, accordPour } = await import("@/lib/ia/apercu");
const echo: string[] = [];
const fetcherEcho = (async (_u: string, init: RequestInit) => {
  echo.push(String(init.body));
  const b = JSON.parse(String(init.body)) as { messages?: { content: unknown }[] };
  const texte = (b.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
  return new Response(JSON.stringify({ content: [{ type: "text", text: texte }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
}) as never;
async function traduire(description: string, masques: string[]) {
  const champs = { description };
  const a = await apercuPour("traduction", champs, masques);
  if (!a.ok) return { apercu: a, appel: null };
  const acc = await accordPour("traduction", champs, masques, a.empreinte);
  assert.ok(acc.ok, "accord donne");
  echo.length = 0;
  const appel = await appelerIA({ fonction: "traduction", champs, masques, accord: (acc as { accord: string }).accord, composer: (p: Record<string, string>) => ({ consigne: "Traduire.", messages: [{ role: "user" as const, content: p.description }] }), maxTokens: 200 } as never, { apiKey: "cle-de-test-sans-valeur", fetcher: fetcherEcho });
  return { apercu: a, appel };
}

await test("4 : nom de la liste des noms connus masque avec ou sans majuscule, sans « C'est un mot normal », fr, en, de ; reprend sa place exacte au retour", async () => {
  vider();
  db.tables.crm_contacts = [];
  db.tables.leads = [];
  const cas: [string, string, string][] = [
    ["fr", "Belle villa, ancienne propriete Dupont, avec jardin et garage.", "Dupont"],
    ["fr", "Belle villa, ancienne propriete dupont, avec jardin et garage.", "dupont"],
    ["en", "Charming cottage, formerly the Smith estate, with garden and garage.", "Smith"],
    ["de", "Schönes Haus, lange im Besitz von Schmidt, mit Garten und Garage.", "Schmidt"],
  ];
  for (const [l, texte, nom] of cas) {
    for (const masques of [[], [`=${nom}`]]) {
      const { apercu, appel } = await traduire(texte, masques);
      assert.ok(apercu.ok && appel?.ok, `${l} ${nom} ${JSON.stringify(apercu)}`);
      assert.ok(!apercu.champs[0].texte.includes(nom), `${l} ${nom} masque (${masques.join(",")}) : ${apercu.champs[0].texte}`);
      const s = apercu.signales.find((x) => x.mot === nom);
      assert.deepEqual(s && { raison: s.raison, masque: s.masque }, { raison: "nom_frequent", masque: true }, `${l} ${nom}`);
      assert.ok(!echo.join("").includes(nom), `${l} : ${nom} n'est pas parti`);
      assert.equal(appel.text, texte, `${l} : chaque mot reprend sa place exacte`);
    }
  }
});

await test("4 : exception, mot courant de la langue (« klein », « Klein », « petit », « Petit », « blanc », « long », « Zimmer ») : regles normales, jamais masque d'office", async () => {
  vider();
  db.tables.crm_contacts = [];
  db.tables.leads = [];
  for (const texte of ["Das Haus ist klein aber hell, mit Garten.", "Klein aber fein: Wohnung mit 3 Zimmer und Balkon.", "Un petit jardin et une cave.", "Petit jardin, mur blanc, long couloir et garage."]) {
    const { apercu, appel } = await traduire(texte, []);
    assert.ok(apercu.ok && appel?.ok, texte);
    assert.equal(apercu.champs[0].texte, texte, `rien de masque : ${apercu.champs[0].texte}`);
    assert.ok(!apercu.signales.some((s) => s.masque), JSON.stringify(apercu.signales));
  }
  // Localite et vocabulaire du site : regle actuelle (non masques).
  const { apercu } = await traduire("Maison a Bertrange, proche de Strassen, avec jardin.", []);
  assert.ok(apercu.ok && apercu.champs[0].texte === "Maison a Bertrange, proche de Strassen, avec jardin.", JSON.stringify(apercu));
});

await test("4 : un nom de contact ne passe jamais, avec ou sans « C'est un mot normal »", async () => {
  vider();
  db.tables.crm_contacts = structuredClone(CONTACTS);
  db.tables.leads = [];
  for (const masques of [[], ["=Ozymarck"]]) {
    echo.length = 0;
    const { apercu, appel } = await traduire("Villa Ozymarck renovee avec jardin.", masques);
    assert.ok(!apercu.ok && apercu.raison === "barriere_contact", JSON.stringify(apercu));
    assert.equal(appel, null);
    assert.equal(echo.length, 0, "zero appel");
  }
});

await test("4 : ecran d'apercu, nom connu : pas de bouton « C'est un mot normal », court message, trois langues", () => {
  const c = lire("components/admin/ApercuEnvoiIA.tsx");
  const bloc = c.slice(c.indexOf('s.raison === "nom_frequent"'), c.indexOf('s.raison === "nom_frequent"') + 300);
  assert.match(bloc, /t\("nom_frequent_aide"\)/);
  assert.ok(!bloc.includes("mot_normal"));
  // Le bouton « C'est un mot normal » ne sert qu'a la raison « inconnu ».
  assert.match(c, /s\.raison === "inconnu" \? \(\s*s\.masque \? \(\s*<button[^>]*onClick=\{\(\) => normal\(s\.mot, true\)\}/);
  for (const l of ["fr", "en", "de"]) {
    const t = JSON.parse(lire(`messages/${l}.json`)).admin_ia_apercu as Record<string, string>;
    assert.ok(t.nom_frequent_aide && t.nom_frequent_aide.length < 140, l);
    assert.ok(!/[\u2013\u2014]/.test(t.nom_frequent_aide), `${l} : aucun tiret long ou moyen`);
  }
});

// ============================================================ POINT 5

await test("5 (doublure, route executee) : bien publie qu'Apimo marque vendu ou inactif : retire du site", async () => {
  process.env.APIMO_PROVIDER_ID = "0";
  process.env.APIMO_TOKEN = "jeton-faux";
  process.env.APIMO_AGENCY_ID = "0";
  const apimo = await import("@/app/api/cron/apimo-sync/route");
  try {
    for (const [cas, etat] of [["vendu (etape 4)", { step: { id: 4 }, status: { active: true } }], ["compromis (etape 3)", { step: { id: 3 }, status: { active: true } }], ["inactif", { step: { id: 1 }, status: { active: false } }]] as const) {
      vider();
      db.tables.properties = [{ id: ID(501), apimo_id: 5151, slug: "bien-exemple", is_published: true, updated_at: "2026-12-20T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z" }];
      db.tables.bien_avant_premiere = [];
      let page = 0;
      db.external = (async (url: URL) => {
        if (!url.hostname.includes("apimo")) return undefined;
        page++;
        return new Response(JSON.stringify({ response: page === 1 ? [{ id: 5151, ...etat, city: { name: "Mamer" }, price: { value: 900000 }, comments: [{ language: "fr", title: "Maison exemple", comment: "Texte" }], pictures: [] }] : [] }), { status: 200, headers: { "content-type": "application/json" } });
      }) as never;
      const r = await apimo.GET(new Request("http://test/api/cron/apimo-sync", { headers: { authorization: "Bearer secret-de-test-sans-valeur" } }));
      const j = (await r.json()) as { synced?: number };
      assert.equal(j.synced, 1, `${cas} : ${JSON.stringify(j)}`);
      assert.equal(db.tables.properties[0].is_published, false, `${cas} : retire du site`);
    }
  } finally {
    for (const k of ["APIMO_PROVIDER_ID", "APIMO_TOKEN", "APIMO_AGENCY_ID"]) delete process.env[k];
    db.external = undefined;
  }
});

await test("5 : memoire des noms d'Elena inchangee (5 minutes, aucune mise a jour en arriere-plan)", () => {
  const src = lire("lib/ia/contacts-base.ts");
  assert.match(src, /const DUREE_CACHE_MS = 5 \* 60_000;/);
  assert.ok(!/setInterval|setTimeout|waitUntil|after\(/.test(src.replace(/\/\/[^\n]*/g, "")));
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
