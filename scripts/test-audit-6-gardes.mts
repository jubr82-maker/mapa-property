// Audit du 28 decembre 2026, lot 6 : l'inventaire de securite (C4) et le
// controle des actions serveur (C7) cherchent vraiment la garde dans chaque
// fichier. Lecture du code seulement : audit-inventory.mjs et
// test-security.ts ne sont pas lances.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-gardes.mts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import * as g from "./security/gardes.mjs";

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

await test("C4 : une page, une route ou une action sans garde est vue, meme si le mot est en commentaire", () => {
  assert.equal(g.gardePage("app/admin/x/page.tsx", 'import { a } from "b";\n// requireAdminPage()\nexport default async function P() { await supabaseService().from("leads").select(); }').ok, false);
  assert.equal(g.gardePage("app/admin/x/page.tsx", "export default function P() { return <p>texte</p>; }").ok, false);
  assert.equal(g.gardePage("app/admin/x/page.tsx", "export default async function P() { await requireAdminPage(); }").ok, true);
  assert.equal(g.gardePage("app/admin/x/layout.tsx", "export default async function L() { await loadLeads(); }").ok, false);
  assert.equal(g.gardeRouteAdmin("app/admin/x/route.ts", "export async function GET() { return new Response(); }").ok, false);
  assert.equal(g.gardeRouteAdmin("app/admin/auth/callback/route.ts", "export async function GET() {}").ok, false);
  assert.equal(g.gardeRouteAdmin("app/admin/sw.js/route.ts", 'export const dynamic = "force-static"; export function GET() { supabaseService(); }').ok, false);
  assert.equal(g.gardePage("app/admin/layout.tsx", "export default async function L() { await loadPendingCounts(); }").ok, false);
  assert.equal(g.gardeAction("app/admin/leads/actions.ts", "loginAction", "export async function loginAction() { captchaOk(); }").ok, false, "le nom seul ne suffit pas");
  assert.equal(g.gardeAction("app/admin/passkey-actions.ts", "passkeyLoginStartAction", "export async function passkeyLoginStartAction() {}").ok, false);
});
await test("C4 : chaque page et chaque route sous app/admin a sa garde dans le fichier", () => {
  const fichiers = walk("app/admin");
  const pages = fichiers.filter((f) => /\/(page|layout)\.tsx$/.test(f));
  const routes = fichiers.filter((f) => /\/route\.tsx?$/.test(f));
  assert.ok(pages.length > 100 && routes.length >= 4, `${pages.length} ${routes.length}`);
  assert.deepEqual([...pages.map((f) => [f, g.gardePage(f, read(f))] as const), ...routes.map((f) => [f, g.gardeRouteAdmin(f, read(f))] as const)].filter(([, r]) => !r.ok).map(([f, r]) => `${f} : ${r.raison}`), []);
  for (const f of [...Object.keys(g.PAGES_CONNEXION), ...Object.keys(g.ROUTES_CONNEXION), ...Object.keys(g.ACTIONS_CONNEXION)]) assert.ok(fichiers.includes(f), `exception sans fichier : ${f}`);
});
await test("C7 : toute forme d'export non reconnue est signalee", () => {
  const r = g.exportsDActions('"use server";\nexport async function a() {}\nexport const b = async () => {};\nexport { c };\nexport { d } from "./d";\nexport default async function e() {}\nexport type T = string;\nexport async function f<X>(x: X) {}');
  assert.deepEqual(r.fonctions.map((x) => x.nom), ["a", "f"]);
  assert.equal(r.inconnues.length, 4, r.inconnues.join(" | "));
  assert.equal(g.usageUseServer('// commentaire\n// plus long que soixante caracteres, pour l\'ancien controle\n"use server";'), "fichier");
  assert.equal(g.usageUseServer('export function C() {\n  async function x() {\n    "use server";\n  }\n}'), "fonction");
  assert.equal(g.usageUseServer('// "use server" en commentaire\nexport const x = 1;'), null);
});
await test("C7 : chaque action du projet est lue et gardee ; aucun « use server » hors d'un fichier d'actions", () => {
  const code = ["app", "components", "lib", "i18n"].flatMap(walk).filter((f) => /\.tsx?$/.test(f));
  const defauts: string[] = [];
  let n = 0;
  for (const f of code) {
    const usage = g.usageUseServer(read(f));
    if (usage === "fonction") defauts.push(`${f} : « use server » dans une fonction`);
    if (usage !== "fichier") continue;
    const { fonctions, inconnues } = g.exportsDActions(read(f));
    for (const i of inconnues) defauts.push(`${f} : forme non reconnue : ${i}`);
    for (const { nom, corps } of fonctions) {
      n++;
      const r = g.gardeAction(f, nom, corps);
      if (!r.ok) defauts.push(`${f} ${nom} : ${r.raison}`);
    }
  }
  assert.ok(n > 200, `${n} actions`);
  assert.deepEqual(defauts, []);
});
await test("C4, C7 : l'inventaire et le controle de Julien utilisent ces regles ; une garde manquante fait echouer", () => {
  const inv = read("scripts/security/audit-inventory.mjs");
  for (const f of ["gardePage(", "gardeRouteAdmin(", "gardeAction(", "exportsDActions("]) assert.ok(inv.includes(f), f);
  assert.match(inv, /if \(matrixRows !== total \|\| gardesManquantes\.length\) process\.exit\(1\)/);
  assert.ok(!/Mistral/.test(inv), "service retire");
  // 28 dec. 2026 : ces controles sont dans la partie sans cle, que la suite de Julien appelle.
  const suite = read("scripts/security/test-security.ts");
  assert.ok(suite.includes('import("./controles-statiques")') && suite.includes(".controlesStatiques(m)"), "la suite de Julien lance la partie sans cle");
  const sec = read("scripts/security/controles-statiques.ts");
  for (const f of ["exportsDActions(", "usageUseServer(", "ACTIONS_CONNEXION", "methodesExportees(", "envoisComptes("]) assert.ok(sec.includes(f), f);
  assert.ok(!/use server["'\\\]\/)]+\.test\(read\(f\)\.slice/.test(sec), "plus de recherche dans les premiers caracteres");
});
await test("H13 : un gestionnaire POST de forme inconnue n'est plus remplace par tout le fichier", () => {
  assert.match(String(g.corpsDuPost('export async function POST(req: Request) {\n  a();\n}\nexport async function GET() {\n  verifyTurnstile();\n}\n')), /a\(\)/);
  assert.doesNotMatch(String(g.corpsDuPost('export async function POST(req: Request) {\n  a();\n}\nexport async function GET() {\n  verifyTurnstile();\n}\n')), /verifyTurnstile/);
  assert.match(String(g.corpsDuPost('async function handlePost(req: Request) {\n  b();\n}\nexport const POST = withFormEvents("x", handlePost);\n')), /b\(\)/);
  assert.equal(g.corpsDuPost('import { verifyTurnstile } from "x";\nexport { POST } from "./autre";'), null);
});
await test("N1 : chaque facon d'exporter une methode est lue, ou signalee", () => {
  const lire = (s: string) => g.methodesExportees(s);
  const noms = (s: string) => lire(s).methodes.map((m: { nom: string }) => m.nom);
  assert.deepEqual(noms("export function POST(req: Request) {\n  return handlePost(req);\n}\n\nasync function handlePost(req: Request) {\n  verifyTurnstile();\n}\n"), ["POST"]);
  assert.match(String(g.corpsDuPost("export function POST(req: Request) {\n  return handlePost(req);\n}\n\nasync function handlePost(req: Request) {\n  verifyTurnstile();\n}\n\nfunction autre() {\n  sendMail();\n}\n")), /^(?![\s\S]*sendMail)[\s\S]*verifyTurnstile/);
  assert.deepEqual(noms('export const dynamic = "force-dynamic";\nexport async function GET() {}\nexport const DELETE = envelopper("x", handleDelete);\nasync function handleDelete() {}\n'), ["GET", "DELETE"]);
  for (const forme of ["export { x as POST };", "export {\n  GET,\n  POST,\n};", 'export { POST } from "./autre";', 'export * from "./autre";', "export const { GET, POST } = f();", "export const {\n  POST,\n} = f();", "export const POST = async () => {};", "export const POST: H = f;", "export let PUT = f;", 'export const POST = withFormEvents("x", absente);']) {
    assert.equal(lire(`${forme}\n`).inconnues.length, 1, forme);
  }
  assert.deepEqual(lire('// export { x as POST }\nexport const runtime = "nodejs";\nexport type POST = string;\n'), { methodes: [], inconnues: [] });
});
await test("N1 : un envoi non compte est vu, dans les deux formes acceptees", () => {
  const directe = 'async function handlePost(r: Request) {}\nexport const POST = withFormEvents("x", handlePost);\n';
  assert.equal(g.envoisComptes(directe), true);
  assert.equal(g.envoisComptes("async function handlePost(r: Request) {}\nexport function POST(r: Request) {\n  return handlePost(r);\n}\n"), false);
  const vraie = read("app/api/estimate/route.ts");
  assert.equal(g.envoisComptes(vraie), true, "app/api/estimate");
  assert.equal(g.envoisComptes(vraie.replace(/withFormEvents\("estimate", /, "(")), false, "compteur retire");
  assert.equal(g.envoisComptes(vraie.replace(/(export function POST\([^\n]*\n)/, "$1  if (rapide) return handlePost(req);\n")), false, "envoi hors du compteur");
});
await test("H13 : les nombres minimaux du controle de Julien collent au vrai depot, sans marge trop large", () => {
  const sec = read("scripts/security/controles-statiques.ts");
  const min = Object.fromEntries([...(sec.match(/const MINIMUMS = \{([^}]*)\}/)?.[1] ?? "").matchAll(/(\w+): (\d+)/g)].map((m) => [m[1], Number(m[2])]));
  const publiques = walk("app/api").filter((f) => f.endsWith("route.ts") && !/app\/api\/(admin|cron)\//.test(f) && g.methodesExportees(read(f)).methodes.some((m: { nom: string }) => m.nom !== "GET"));
  assert.ok(publiques.includes("app/api/estimate/route.ts"), "N1 : /api/estimate est verifiee");
  assert.deepEqual(walk("app/api").filter((f) => f.endsWith("route.ts") && (g.methodesExportees(read(f)).inconnues.length > 0 || g.methodesExportees(read(f)).methodes.length === 0)), [], "forme d'export non lue");
  const client = [...walk("components"), ...walk("app")].filter((f) => f.endsWith(".tsx") && !f.includes("admin"));
  const exemptees = new Set([...(sec.match(/const CAPTCHA_EXEMPT[\s\S]*?\n\};/)?.[0] ?? "").matchAll(/"(app\/api\/[^"]+)":/g)].map((m) => m[1]));
  const protegees = publiques.filter((f) => !exemptees.has(f));
  const formulaires = new Set(protegees.flatMap((f) => client.filter((c) => new RegExp(`["'\`]/api/${f.replace(/^app\/api\//, "").replace(/\/route\.ts$/, "")}["'\`?/]`).test(read(c)))));
  const reels: Record<string, number> = {
    routesAdmin: walk("app/api/admin").filter((f) => f.endsWith("route.ts")).length,
    taches: walk("app/api/cron").filter((f) => f.endsWith("route.ts")).length,
    routesPubliques: publiques.length,
    formulaires: formulaires.size,
    actionsAdmin: [...walk("app/admin"), ...walk("lib/admin")].filter((f) => f.endsWith(".ts") && g.usageUseServer(read(f)) === "fichier").length,
  };
  console.log(`     ${JSON.stringify(reels)}`);
  assert.deepEqual(Object.keys(min).sort(), Object.keys(reels).sort());
  for (const [k, n] of Object.entries(reels)) assert.ok(n >= min[k] && min[k] >= Math.floor(n * 0.6), `${k} : ${n} trouves, minimum ${min[k]}`);
  // Chaque route protegee a un gestionnaire POST que le controle sait lire.
  assert.deepEqual(protegees.filter((f) => !f.endsWith("chatbot/route.ts") && g.corpsDuPost(read(f)) === null), []);
});
await test("C5, H13 : toutes les pages de l'admin sont demandees, et une partie non faite est un echec, pas une note", () => {
  const sec = read("scripts/security/test-security.ts");
  assert.match(sec, /for \(const p of pagesAdmin\.map\(fill\)\)/);
  assert.match(sec, /unverified\.length === 0/);
  // 28 dec. 2026 : la lecture du fichier de cles est dans cles-comparees.ts.
  assert.match(sec, /import \{[^}]*\bchargerCles\b[^}]*\} from "\.\/cles-comparees";/);
  assert.match(sec, /nonComparees, probleme \} = chargerCles\(\);/);
  assert.ok(read("scripts/security/cles-comparees.ts").includes("const secrete = NOMS_CLES_SECRETES.includes(nom) ||"));
  assert.ok(!/NOTE : \.env\.local absent|requetes en memoire non lancees/.test(sec));
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
