// Audit du 28 decembre 2026, lot 6 : controle de fuite de chaque jour (A24,
// A43, A50, E4, I145, I146, D10) et scripts/test-fuites.mjs (A13, H10, C19,
// D9). Sans reseau, sans base, sans fichier de cles : fausses reponses.
// test-fuites.mjs est importe pour prouver sa logique, jamais lance.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-fuites.mts
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import * as base from "../lib/security/tables-base.mjs";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const walk = (dir: string): string[] => readdirSync(join(root, dir)).flatMap((e) => (statSync(join(root, dir, e)).isDirectory() ? walk(`${dir}/${e}`) : [`${dir}/${e}`]));

const cf = await import("../lib/security/controle-fuite");
const acces = { url: "https://base-inventee.supabase.co", cle: randomUUID() };
const json = (statut: number, corps: unknown) => new Response(JSON.stringify(corps), { status: statut, headers: { "content-type": "application/json" } });
const adresse = (u: string | URL | Request) => (typeof u === "string" || u instanceof URL ? String(u) : u.url);
const partout = (rendre: (url: string) => Response) => (async (u: string | URL | Request) => rendre(adresse(u))) as typeof fetch;
const REFUS = { code: "42501", message: "refus" };

// ---------------------------------------------------------------------------
// A13, A24, A50 : une seule liste, complete
// ---------------------------------------------------------------------------
await test("A13 : chaque table creee par un SQL est classee, privee ou publique avec sa raison", () => {
  const noms = base.tablesDesSql(walk("supabase").filter((f) => f.endsWith(".sql")).map(read));
  assert.ok(noms.length > 80, `${noms.length} tables lues seulement`);
  assert.deepEqual(base.tablesNonClassees(noms), []);
  assert.equal(new Set(base.TABLES_PRIVEES).size, base.TABLES_PRIVEES.length, "doublon");
  for (const [t, raison] of Object.entries(base.TABLES_PUBLIQUES)) assert.ok(String(raison).length > 10, `${t} : raison absente`);
});
await test("A13 : une table nouvelle, non classee, est signalee (commentaires et tables temporaires ignores)", () => {
  const noms = base.tablesDesSql(["-- CREATE TABLE en_commentaire (id int);\nCREATE TABLE IF NOT EXISTS public.table_oubliee (id int); CREATE TEMP TABLE passage (id int); CREATE TABLE storage.autre (id int); create table \"leads\" (id int);"]);
  assert.deepEqual(noms, ["leads", "table_oubliee"]);
  assert.deepEqual(base.tablesNonClassees(noms), ["table_oubliee"]);
});
await test("A13, A24 : les deux controles utilisent la meme liste ; salaires, ventes, effacements et copies compris", () => {
  assert.deepEqual([...cf.TABLES_SENSIBLES], [...base.TABLES_PRIVEES]);
  assert.match(read("scripts/test-fuites.mjs"), /import \{[^}]*\bTABLES_PRIVEES\b[^}]*\} from "\.\.\/lib\/security\/tables-base\.mjs"/);
  for (const t of ["mapa_sales_agents", "mapa_historical_sales", "properties_offmarket", "effacements", "mandats_sauvegarde_78", "property_search_private_sauvegarde_78", "crm_fusions", "kyc_pieces", "vendeur_acces", "leads_notifications_backup_20261002"]) {
    assert.ok((base.TABLES_PRIVEES as string[]).includes(t), t);
  }
});

// ---------------------------------------------------------------------------
// A43 : le vert demande une vraie reponse de la base
// ---------------------------------------------------------------------------
await test("A43 : base injoignable, erreur 500 ou cle refusee = orange, jamais vert", async () => {
  const pannes: [string, typeof fetch][] = [
    ["fetch failed", (async () => { throw new TypeError("fetch failed"); }) as typeof fetch],
    ["500", partout(() => json(500, { message: "panne" }))],
    ["cle refusee", partout(() => json(401, { message: "Invalid API key" }))],
  ];
  for (const [nom, fetcher] of pannes) {
    const t = await cf.controleTablesPubliques({ ...acces, fetcher });
    assert.equal(t.etat, "orange", `tables, ${nom}`);
    assert.equal(t.detail.injoignables, base.TABLES_PRIVEES.length, nom);
    const e = await cf.controleEspaceConformite({ ...acces, fetcher });
    assert.equal(e.etat, "orange", `espaces, ${nom}`);
  }
});
await test("A43 : une seule table sans reponse claire = orange, avec son nom", async () => {
  const r = await cf.controleTablesPubliques({ ...acces, fetcher: partout((u) => (u.includes("/kyc_pieces?") ? json(500, {}) : json(401, REFUS))) });
  assert.equal(r.etat, "orange");
  assert.deepEqual(r.objets, ["kyc_pieces"]);
});
await test("A43 : refus 42501 ou liste vide = vert ; table absente comptee a part", async () => {
  assert.equal((await cf.controleTablesPubliques({ ...acces, fetcher: partout(() => json(401, REFUS)) })).etat, "vert");
  assert.equal((await cf.controleTablesPubliques({ ...acces, fetcher: partout(() => json(200, [])) })).etat, "vert");
  const r = await cf.controleTablesPubliques({ ...acces, fetcher: partout((u) => (u.includes("/effacements?") ? json(404, { code: "PGRST205" }) : json(401, REFUS))) });
  assert.deepEqual([r.etat, r.detail.absentes, r.detail.injoignables], ["vert", 1, 0]);
  // Toutes absentes : rien n'a ete verifie.
  assert.equal((await cf.controleTablesPubliques({ ...acces, fetcher: partout(() => json(404, { code: "PGRST205" })) })).etat, "orange");
});
await test("A24 : une ligne lue dans une table qui etait oubliee = rouge, meme si une autre est en panne", async () => {
  const r = await cf.controleTablesPubliques({ ...acces, fetcher: partout((u) => (u.includes("/mapa_sales_agents?") ? json(200, [{ id: 1 }]) : u.includes("/leads?") ? json(500, {}) : json(200, []))) });
  assert.equal(r.etat, "rouge");
  assert.deepEqual(r.objets, ["mapa_sales_agents"]);
});
await test("E4 : espace prive refuse = vert, espace sans reponse = orange", async () => {
  assert.equal((await cf.controleEspaceConformite({ ...acces, fetcher: partout(() => json(400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" })) })).etat, "vert");
  assert.equal((await cf.controleEspaceConformite({ ...acces, fetcher: partout((u) => (u.includes("/documents") ? json(500, {}) : json(200, []))) })).etat, "orange");
});

// ---------------------------------------------------------------------------
// I145, I146, D10 : pages et scripts non lus
// ---------------------------------------------------------------------------
const site = (pages: Record<string, () => Response>) => partout((u) => {
  const p = u.replace("https://site.test", "");
  if (p === "/robots.txt") return new Response("Sitemap: https://site.test/sitemap.xml", { status: 200 });
  if (p === "/sitemap.xml") return new Response(`<urlset>${["/fr", "/fr/contact"].map((x) => `<url><loc>https://site.test${x}</loc></url>`).join("")}</urlset>`, { status: 200, headers: { "content-type": "application/xml" } });
  return (pages[p] ?? (() => new Response("", { status: 404 })))();
});
const html = (corps: string) => () => new Response(corps, { status: 200, headers: { "content-type": "text/html" } });
await test("I145 : une page du plan de site qui n'a pas pu etre lue = orange, avec son adresse", async () => {
  const bon = await cf.controlePagesPubliques({ base: "https://site.test", fetcher: site({ "/fr": html("<p>ok</p>"), "/fr/contact": html("<p>ok</p>") }) });
  assert.equal(bon.etat, "vert", JSON.stringify(bon));
  const r = await cf.controlePagesPubliques({ base: "https://site.test", fetcher: site({ "/fr": html("<p>ok</p>") }) });
  assert.deepEqual([r.etat, r.detail.lues, r.detail.pages], ["orange", 1, 2]);
  assert.deepEqual(r.objets, ["/fr/contact"]);
});
await test("D10 : cles cherchees aussi dans les scripts du contact et de la connexion ; script illisible = orange", async () => {
  const cle = ["sk", "ant", randomUUID().replaceAll("-", "")].join("-");
  const pages = {
    "/fr": html('<script src="/_next/static/a.js"></script>'),
    "/fr/contact": html('<script src="/_next/static/b.js"></script>'),
    "/fr/services/estimer": html("<p></p>"),
    "/admin/login": html('<script src="/_next/static/c.js"></script>'),
    "/_next/static/a.js": () => new Response("a()", { status: 200 }),
    "/_next/static/b.js": () => new Response("b()", { status: 200 }),
    "/_next/static/c.js": () => new Response("c()", { status: 200 }),
  };
  assert.equal((await cf.controleClesPubliques({ base: "https://site.test", fetcher: site(pages) })).etat, "vert");
  const r = await cf.controleClesPubliques({ base: "https://site.test", fetcher: site({ ...pages, "/_next/static/c.js": () => new Response(`k="${cle}"`, { status: 200 }) }) });
  assert.equal(r.etat, "rouge");
  assert.ok(!JSON.stringify(r).includes(cle));
  assert.equal((await cf.controleClesPubliques({ base: "https://site.test", fetcher: site({ ...pages, "/_next/static/b.js": () => new Response("", { status: 500 }) }) })).etat, "orange");
});
await test("I146 : une seule adresse sensible sans reponse = orange", async () => {
  const f = (async (u: string | URL | Request) => { if (adresse(u).endsWith("/.env")) throw new TypeError("fetch failed"); return new Response("", { status: 404 }); }) as typeof fetch;
  assert.equal((await cf.controleFichiersSensibles({ base: "https://site.test", fetcher: f })).etat, "orange");
});
await test("Les objets notes ne coupent jamais un nom en deux", async () => {
  const notes: { detail: { objets: string } }[] = [];
  const svc = { from: () => ({ insert: async (l: { detail: { objets: string } }) => { notes.push(l); return { error: null }; } }) };
  const noms = [...base.TABLES_PRIVEES];
  await cf.noterControle(svc as never, { controle: "tables_publiques", etat: "orange", detail: {}, objets: noms }, "manuel");
  const ecrits = notes[0].detail.objets.split(",");
  assert.ok(notes[0].detail.objets.length <= 200);
  assert.ok(ecrits.slice(0, -1).every((n) => noms.includes(n)), notes[0].detail.objets);
  assert.match(ecrits.at(-1)!, /^\+\d+$/);
});

// ---------------------------------------------------------------------------
// test-fuites.mjs : logique seulement, jamais lance
// ---------------------------------------------------------------------------
const tf = await import("./test-fuites.mjs").catch(() => null) as null | Record<string, (...a: never[]) => unknown> & { NOMS_SECRETS: string[]; VARIABLES_SECRETES: string[] };
await test("test-fuites : importable sans rien lancer", () => {
  assert.match(read("scripts/test-fuites.mjs"), /const lanceDirectement = /);
  assert.ok(tf?.jugerTable, "logique non exportee");
});
await test("A13, H10 : une 404 n'est plus une reussite ; refus et zero ligne le sont ; panne et cle fausse non", () => {
  const juger = tf!.jugerTable as unknown as (r: { statut: number; plage?: string }) => { etat: string };
  assert.equal(juger({ statut: 404 }).etat, "absente");
  assert.equal(juger({ statut: 200, plage: "*/0" }).etat, "OK");
  assert.equal(juger({ statut: 206, plage: "0-0/12" }).etat, "KO");
  assert.equal(juger({ statut: 200, plage: "" }).etat, "KO");
  assert.equal(juger({ statut: 500 }).etat, "KO");
  assert.equal(juger({ statut: 401 }).etat, "a_lire", "401 : refus de droit ou cle fausse, a lire par un GET");
  const refus = tf!.refusDeDroit as unknown as (corps: string) => boolean;
  assert.equal(refus(JSON.stringify({ code: "42501" })), true);
  assert.equal(refus(JSON.stringify({ message: "Invalid API key" })), false);
  assert.equal(refus("pas du json"), false);
});
await test("A13 : bilan des tables : absentes nommees, echec si toutes sont absentes ou si une table du SQL n'est pas classee", () => {
  const src = read("scripts/test-fuites.mjs");
  assert.match(src, /tablesNonClassees\(/);
  assert.match(src, /absentes\.length < TABLES_PRIVEES\.length/);
});
await test("C19 : methodes reconnues sous toutes leurs formes, pages a jeton et liens courts essayes", () => {
  const m = tf!.methodesExportees as unknown as (src: string) => string[];
  assert.deepEqual(m("export async function GET() {}\nexport const POST = f;\nexport { a as PUT, DELETE };\nexport { PATCH } from './x';").sort(), ["DELETE", "GET", "PATCH", "POST", "PUT"]);
  const pages = (tf!.adressesAJeton as unknown as () => string[])();
  for (const p of ["/fr/espace-vendeur/", "/fr/espace-proprietaire/", "/fr/preferences-email", "/fr/garder-contact", "/l/"]) assert.ok(pages.filter((x) => x.startsWith(p)).length >= 2, `${p} : jeton faux et jeton mal forme`);
});
await test("D9 : noms et valeurs de tous les secrets du projet, meme liste que la recherche de cles", async () => {
  const { NOMS_CLES_SECRETES } = await import("../lib/security/motifs-cles.mjs") as unknown as { NOMS_CLES_SECRETES: string[] };
  for (const n of ["SMTP_PASSWORD", "IONOS_IMAP_PASSWORD", "R2_SECRET_ACCESS_KEY", "R2_BACKUP_SECRET_ACCESS_KEY", "ANTHROPIC_API_KEY", "TURNSTILE_SECRET_KEY", "REVALIDATE_SECRET", "SUPABASE_DB_URL"]) {
    assert.ok(NOMS_CLES_SECRETES.includes(n), n);
    assert.ok(tf!.VARIABLES_SECRETES.includes(n), n);
    assert.ok(tf!.NOMS_SECRETS.includes(n), n);
  }
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
