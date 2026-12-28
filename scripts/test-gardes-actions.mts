// Gardes des actions serveur, 27 dec. 2026 : memes regles que les sections B
// et L de scripts/security/test-security.ts (que Julien lance lui-meme), sans
// reseau ni fichier de cles, plus un appel reel de chaque action sans session.
// Fausse session, fausse base, donnees fictives ; aucun fichier n'est ecrit.
// Lancement : node --import tsx scripts/test-gardes-actions.mts
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? (e.message || String(e.stack)).slice(0, 2500) : e}`);
  }
};
function parcourir(dossier: string, out: string[] = []): string[] {
  if (!existsSync(join(root, dossier))) return out;
  for (const e of readdirSync(join(root, dossier), { withFileTypes: true })) {
    const p = join(dossier, e.name);
    if (e.isDirectory()) parcourir(p, out);
    else if (/\.tsx?$/.test(p)) out.push(p);
  }
  return out;
}
const fichiers = ["app", "lib", "components"].flatMap((d) => parcourir(d)).sort();

// --- Copie des regles de la section B -------------------------------------------------
function exportedFunctions(src: string): { name: string; body: string }[] {
  const ms = [...src.matchAll(/export async function (\w+)\(/g)];
  return ms.map((m, i) => ({ name: m[1], body: src.slice(m.index!, ms[i + 1]?.index ?? src.length) }));
}
const SENSITIVE_OP = /\.from\(|\.storage\b|\.rpc\(|uploadToR2|sendMail|revalidate(Path|Tag)\(|createClient\(|req\.(json|formData)\(\)|request\.(json|formData)\(\)|fetch\(/;
const GUARD_ACTION = /assertAdminAction\(|requireAdmin\(|requireAdminPage\(|requireSalesAdmin\(/;
const GUARD_ROUTE = /requireAdminRoute\(|requireSalesAdmin\(|requireAdmin\(/;
const place = (corps: string, re: RegExp) => corps.match(re)?.index ?? -1;
const actions = fichiers.filter((f) => /^\s*["']use server["']/.test(lire(f).slice(0, 60)));
/** Parcours de connexion : publics par nature, verifies par la suite de securite. */
const CONNEXION = /app\/admin\/(auth|passkey)-actions\.ts$/;

await test("B. toutes les actions serveur du site : garde presente, avant toute operation", () => {
  const defauts: string[] = [];
  let n = 0;
  for (const f of actions.filter((x) => !CONNEXION.test(x))) for (const { name, body } of exportedFunctions(lire(f))) {
    n++;
    const [g, op] = [place(body, GUARD_ACTION), place(body, SENSITIVE_OP)];
    if (g < 0 || (op >= 0 && op < g)) defauts.push(`${f} ${name}`);
  }
  assert.ok(actions.length > 10 && n > 50, `${actions.length} fichiers, ${n} actions`);
  assert.deepEqual(defauts, []);
  console.log(`     ${actions.length} fichiers « use server », ${n} actions hors connexion`);
});
await test("B. routes de l'admin : garde presente, avant toute operation", () => {
  const defauts: string[] = [];
  for (const f of fichiers.filter((x) => /^app\/api\/admin\/.*route\.ts$/.test(x))) for (const { name, body } of exportedFunctions(lire(f))) {
    if (!/^(GET|POST|PUT|PATCH|DELETE)$/.test(name) || /hasValidSecret/.test(body)) continue;
    // Gestionnaire qui delegue tout : la garde est dans la fonction locale.
    const cible = body.match(/^[^{]*\{\s*return (\w+)\(req\);\s*\}/)?.[1];
    const i = cible ? lire(f).search(new RegExp(`\\n(?:async )?function ${cible}\\(`)) : -1;
    const corps = i < 0 ? body : lire(f).slice(i);
    const [g, op] = [place(corps, GUARD_ROUTE), place(corps, SENSITIVE_OP)];
    if (g < 0 || (op >= 0 && op < g)) defauts.push(`${f} ${name}`);
  }
  assert.deepEqual(defauts, []);
});

// --- Regle plus stricte pour les fichiers de la nuit : la garde est la premiere ligne ------
const NUIT = [
  "app/admin/emails/outlook-actions.ts", "app/admin/estimations/actions.ts", "app/admin/estimations/avis-actions.ts", "app/admin/estimations/envoi-actions.ts", "app/admin/estimations/visite-actions.ts",
  "app/admin/journee-actions.ts", "app/admin/reglages-prix/actions.ts", "app/admin/reseaux/quiz/actions.ts", "app/admin/reseaux/semaine/actions.ts", "app/admin/vendeurs/actions.ts",
];
await test("actions de la nuit : requireAdmin() est la toute premiere instruction de chacune", () => {
  const defauts: string[] = [];
  let n = 0;
  for (const f of NUIT) for (const { name, body } of exportedFunctions(lire(f))) {
    n++;
    if (!/^export async function \w+\([\s\S]*?\): Promise<[^\n]*> \{\n {2}const admin = await requireAdmin\(\);\n {2}if \(!admin\.ok\) return \{ ok: false, (?:erreur|reason): "(?:session|interdit|unauthorized)" \};\n/.test(body)) defauts.push(`${f} ${name}`);
  }
  assert.deepEqual(defauts, []);
  console.log(`     ${n} actions dans ${NUIT.length} fichiers`);
});

// --- Regles de la section L : ecritures directes ----------------------------------------
await test("L. ecritures directes : cle du serveur prise dans le fichier, jamais dans le navigateur", () => {
  const DIRECT = ["leads", "estimation_requests", "estimations", "offmarket_requests", "arcova_waitlist", "property_views", "tracking_events"];
  const client = (src: string) => /^\s*["']use client["']/.test(src);
  const defauts: string[] = [];
  let n = 0;
  for (const t of DIRECT) for (const f of fichiers) {
    const src = lire(f);
    if (!new RegExp(`from\\(["']${t}["']\\)\\s*\\.(insert|upsert|update|delete)\\(`).test(src)) continue;
    n++;
    // Plus strict que la suite de securite, qui accepte aussi le nom de la variable.
    if (!/supabaseService\(\)/.test(src) || client(src)) defauts.push(`${t} : ${f}`);
  }
  for (const f of fichiers.filter((x) => x !== "lib/lead-insert.ts" && /insertLeadWithConsent\(\s*\w/.test(lire(x)))) {
    // Chaque appel compte : cle du serveur prise sur place, ou dans une constante du meme fichier.
    const s = lire(f);
    for (const m of s.matchAll(/insertLeadWithConsent\(\s*([\w.]+(?:\(\))?)/g)) {
      if (m[1] !== "supabaseService()" && !new RegExp(`const ${m[1].replace(/\W/g, "\\$&")} = supabaseService\\(\\)`).test(s)) defauts.push(`leads : ${f} (${m[1]})`);
    }
  }
  for (const f of fichiers) if (client(lire(f)) && /\.from\(["'][\w-]+["']\)\s*\.(insert|upsert|update|delete|upload|remove)\(/.test(lire(f))) defauts.push(`navigateur : ${f}`);
  assert.deepEqual(defauts, []);
  assert.ok(n > 3, String(n));
  console.log(`     ${n} fichiers qui ecrivent sur ces tables`);
});
await test("2. noterAvisParti prend la cle du serveur dans son fichier, et ne recoit plus de client", () => {
  assert.match(lire("lib/estimation/avis-serveur.ts"), /export async function noterAvisParti\(d: DossierAvis\): Promise<boolean> \{\n {2}const sb = supabaseService\(\);/);
});
await test("avis-serveur.ts : jamais charge par un composant du navigateur", () => {
  for (const f of fichiers.filter((x) => /^\s*["']use client["']/.test(lire(x)))) assert.ok(!/^import (?!type\b)[^;]*avis-serveur"/m.test(lire(f)), f);
});

// --- Appels reels ----------------------------------------------------------------------
const db = installFakeSupabase({});
await test("appel reel sans session, sans second facteur, puis hors liste :« session », meme avec des valeurs fausses, et rien n'est ecrit", async () => {
  const visees: [string, string[]][] = [
    ["../app/admin/emails/outlook-actions", ["copierModeleAction", "deposerModeleAction"]],
    ["../app/admin/estimations/avis-actions", ["enregistrerAvisAction", "envoyerAvisAction", "brouillonAvisAction", "emailAvisAction", "marquerEnvoyeAction", "abandonnerBrouillonAction"]],
    ["../app/admin/estimations/visite-actions", ["choisirRaisonAction", "changerFacturationAction", "devisEnvoyeAction", "changerVisiteAction", "confirmerTarifAction", "envoyerRapportAction"]],
    ["../app/admin/reseaux/semaine/actions", ["ajouterPublicationAction", "etapeAction", "resultatAction", "retirerPublicationAction"]],
  ];
  const avant = JSON.stringify(db.tables);
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    for (const [module, noms] of visees) {
      const m = (await import(module)) as Record<string, (...a: unknown[]) => Promise<{ ok: boolean; erreur?: string }>>;
      for (const nom of noms) assert.deepEqual(await m[nom]("faux", "faux", "faux", "faux"), { ok: false, erreur: "session" }, `${qui} ${nom}`);
    }
  }
  assert.equal(JSON.stringify(db.tables), avant);
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
