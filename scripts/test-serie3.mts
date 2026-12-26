// Serie 3 (26 dec. 2026) : preuves des corrections ciblees des controles en
// echec de test:security et test:seo, SANS lire aucun secret ni .env.local,
// sans reseau, avec une fausse base et de fausses sessions.
//   1. espace vendeur : garde admin en tete (controle statique rejoue) et
//      refus reel sans session admin : zero lecture, ecriture ou envoi ;
//   2. rappels d'alertes : secret separe verifie avant toute operation
//      (absent, vide, trop court, faux, bon) ;
//   3. durees de conservation (bloc F et alertes) ;
//   4. code de l'admin hors des pages publiques (chaine d'imports de la bulle) ;
//   5. textes de l'admin (« cliquez », prenom du relais, echec sans motif) ;
//   6. SEO : un seul etablissement sur les mentions legales, sitemap en
//      production simulee, mode beta coherent.
// Les controles statiques reprennent mot pour mot ceux de
// scripts/security/test-security.ts (memes expressions).
// Lancement : node --import tsx scripts/test-serie3.mts
import { as, session } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`); }
};
function walk(dir: string, filter: (p: string) => boolean, out: string[] = []): string[] {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (["node_modules", ".git"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, filter, out);
    else if (filter(p)) out.push(p);
  }
  return out;
}
// --- Repris de scripts/security/test-security.ts (sections B et C) ---
function exportedFunctions(src: string): { name: string; body: string }[] {
  const ms = [...src.matchAll(/export async function (\w+)\(/g)];
  return ms.map((m, i) => ({ name: m[1], body: src.slice(m.index!, ms[i + 1]?.index ?? src.length) }));
}
const SENSITIVE_OP = /\.from\(|\.storage\b|\.rpc\(|uploadToR2|sendMail|revalidate(Path|Tag)\(|createClient\(|req\.(json|formData)\(\)|request\.(json|formData)\(\)|fetch\(/;
const GUARD_ACTION = /assertAdminAction\(|requireAdmin\(|requireAdminPage\(|requireSalesAdmin\(/;
const firstIndex = (body: string, re: RegExp) => body.match(re)?.index ?? -1;

for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "ANTHROPIC_API_KEY", "ALERTES_CRON_SECRET", "CRON_SECRET", "MAPA_ALERTE_RELAIS_EMAIL"]) delete process.env[k];
const db = installFakeSupabase();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// =========================================================== 1. espace vendeur
const FICHIER_EV = "app/admin/properties/[id]/espace-vendeur/actions.ts";
const ACTIONS = ["choixAction", "creerAccesAction", "envoyerLienAction", "alerteVueAction", "revoquerAction", "visiteAction", "statutVisiteAction", "avisAction", "immotopAction", "etapeAction", "traiterAction"];

await test("1a. espace vendeur : les 11 actions, garde admin en tete (controle de test:security rejoue)", () => {
  const fns = exportedFunctions(read(FICHIER_EV));
  assert.deepEqual(fns.map((f) => f.name).sort(), [...ACTIONS].sort());
  for (const { name, body } of fns) {
    const g = firstIndex(body, GUARD_ACTION);
    const op = firstIndex(body, SENSITIVE_OP);
    assert.ok(g >= 0 && (op < 0 || g < op), `${name} : ${g < 0 ? "sans garde" : "operation avant la garde"}`);
    // Premiere instruction du corps : la garde, avant toute lecture de parametre.
    const premiere = body.slice(body.indexOf("{") + 1).trim().split("\n")[0];
    assert.equal(premiere, "const admin = await requireAdmin();", name);
  }
});

const ev = await import("@/app/admin/properties/[id]/espace-vendeur/actions");
const appels: Record<string, () => Promise<unknown>> = {
  choixAction: () => ev.choixAction(ID(1)),
  creerAccesAction: () => ev.creerAccesAction(ID(1), ID(2), ID(3)),
  envoyerLienAction: () => ev.envoyerLienAction(ID(1), "jeton-exemple", ID(2), ID(3), "exemple1@domaine-test.lu"),
  alerteVueAction: () => ev.alerteVueAction(ID(1), ID(4)),
  revoquerAction: () => ev.revoquerAction(ID(1), ID(4)),
  visiteAction: () => ev.visiteAction(ID(1), "2026-12-27T10:00"),
  statutVisiteAction: () => ev.statutVisiteAction(ID(1), ID(4), "faite"),
  avisAction: () => ev.avisAction(ID(1), ID(4), "Avis de Client Exemple 1", true),
  immotopAction: () => ev.immotopAction(ID(1), "2026-12-26", 12),
  etapeAction: () => ev.etapeAction(ID(1), "Visites en cours", "2026-12-27"),
  traiterAction: () => ev.traiterAction(ID(1), ID(4)),
};
const { requireAdmin } = await import("@/lib/admin/require-admin");
const vider = () => { for (const k of Object.keys(db.tables)) delete db.tables[k]; db.calls.length = 0; db.externalCalls.length = 0; session.revalidated.length = 0; };

for (const qui of ["anonymous", "stranger", "no_second_factor"] as const) {
  await test(`1b. espace vendeur, session ${qui} : 11 refus, zero lecture, zero ecriture, zero envoi`, async () => {
    as(qui);
    // Ce que fait la garde seule (session, inactivite) : la reference.
    vider();
    await requireAdmin();
    const garde = [...db.calls];
    for (const name of ACTIONS) {
      vider();
      const r = (await appels[name]()) as { ok: boolean };
      assert.equal(r.ok, false, `${name} : refus attendu`);
      assert.deepEqual(db.calls, garde, `${name} : operation de base en plus de la garde (${db.calls.join(", ")})`);
      assert.equal(db.externalCalls.length, 0, `${name} : envoi`);
      assert.equal(session.revalidated.length, 0, `${name} : page recalculee`);
    }
  });
}

await test("1c. espace vendeur, admin : la meme action lit bien la base (preuve que 1b n'est pas vide)", async () => {
  as("admin");
  vider();
  await requireAdmin();
  const garde = db.calls.length;
  vider();
  await ev.choixAction(ID(1));
  assert.ok(db.calls.length > garde, "aucune lecture pour l'admin");
  // Identifiant invalide, meme admin : aucune lecture.
  vider();
  await requireAdmin();
  const g2 = [...db.calls];
  vider();
  const r = await ev.creerAccesAction("pas-un-identifiant", ID(2), ID(3));
  assert.equal(r.ok, false);
  assert.deepEqual(db.calls, g2);
});

// ===================================================== 2. rappels d'alertes
const CRON_GUARD = (f: string) => (f === "app/api/cron/alertes/route.ts" ? /isAuthorizedAlertesCron\(req\)/ : /isAuthorizedCron\(req\)/);
await test("2a. taches planifiees : secret verifie avant toute operation (controle de test:security rejoue, alertes comprises)", () => {
  const routes = walk("app/api/cron", (p) => p.endsWith("route.ts")).sort();
  assert.ok(routes.includes("app/api/cron/alertes/route.ts"));
  for (const f of routes) {
    for (const { name, body } of exportedFunctions(read(f))) {
      const g = firstIndex(body, CRON_GUARD(f));
      const op = firstIndex(body, SENSITIVE_OP);
      assert.ok(g >= 0 && (op < 0 || g < op), `${f} ${name}`);
    }
  }
  // Premiere instruction du POST des alertes : la verification du secret.
  const body = exportedFunctions(read("app/api/cron/alertes/route.ts")).find((x) => x.name === "POST")!.body;
  assert.equal(body.slice(body.indexOf("{") + 1).trim().split("\n")[0], "if (!isAuthorizedAlertesCron(req)) {");
  // Le secret n'est jamais journalise.
  const src = read("lib/security/cron-auth.ts") + read("app/api/cron/alertes/route.ts");
  assert.ok(!/console\.[a-z]+\([^)]*(secret|ALERTES_CRON_SECRET)/i.test(src));
});

const { POST } = await import("@/app/api/cron/alertes/route");
const BON = "secret-alertes-de-test-0123456789abcdef";
const requete = (h?: string) => new Request("https://exemple.test/api/cron/alertes", { method: "POST", headers: h ? { authorization: h } : {} });
const cas: [string, string | undefined, string | undefined, number][] = [
  ["secret absent du serveur", undefined, `Bearer ${BON}`, 401],
  ["secret absent, 'Bearer undefined'", undefined, "Bearer undefined", 401],
  ["secret vide sur le serveur", "", "Bearer ", 401],
  ["secret trop court, meme exact", "court-0123456789", "Bearer court-0123456789", 401],
  ["faux secret", BON, `Bearer ${BON.slice(0, -1)}x`, 401],
  ["sans en-tete", BON, undefined, 401],
  ["CRON_SECRET de la sauvegarde", BON, "Bearer secret-de-test-sans-valeur", 401],
];
for (const [nom, serveur, entete, attendu] of cas) {
  await test(`2b. alertes, ${nom} : ${attendu}, aucune operation`, async () => {
    process.env.CRON_SECRET = "secret-de-test-sans-valeur";
    if (serveur === undefined) delete process.env.ALERTES_CRON_SECRET;
    else process.env.ALERTES_CRON_SECRET = serveur;
    vider();
    const r = await POST(requete(entete));
    assert.equal(r.status, attendu);
    assert.equal(db.calls.length, 0, db.calls.join(", "));
    assert.equal(db.externalCalls.length, 0);
  });
}
await test("2c. alertes, bon secret : accepte, et c'est seulement la que la base est lue", async () => {
  process.env.ALERTES_CRON_SECRET = BON;
  vider();
  const r = await POST(requete(`Bearer ${BON}`));
  assert.equal(r.status, 200);
  assert.ok(db.calls.length > 0);
  delete process.env.ALERTES_CRON_SECRET;
  delete process.env.CRON_SECRET;
});

// ===================================================== 3. conservation
await test("3. durees de conservation : bloc F identique (controle rejoue), alertes 12 mois dans la limite de 13", async () => {
  const { RETENTION_RULES } = await import("@/lib/pilotage/config");
  const f04 = read("supabase/manual/execution/04_bloc_F.sql");
  const sqlRules = [...f04.matchAll(/\(\d, '(\w+)', '(\w+)', '(\d+) months'\)/g)].map((m) => `${m[1]}.${m[2]}.${m[3]}`).sort().join(",");
  const HORS_BLOC_F = /^(controle_|seo_positions_daily|securite_alertes$)/;
  const codeRules = RETENTION_RULES.filter((r) => !HORS_BLOC_F.test(r.table)).map((r) => `${r.table}.${r.column}.${r.months}`).sort().join(",");
  assert.equal(codeRules, sqlRules);
  assert.equal(codeRules, "admin_auth_log.created_at.12,chatbot_logs.created_at.6,property_views.viewed_at.13,tracking_events.created_at.13");
  assert.equal(RETENTION_RULES.filter((r) => r.table === "securite_alertes").map((r) => `${r.column}.${r.months}`).join(), "ouverte_le.12");
  assert.ok(/logs techniques\s:\s13\smois maximum/.test(read("lib/legal/rgpd.ts")));
  // Bloc F et durees inchanges depuis la production (8d34d3a).
  const avant = execFileSync("git", ["show", "8d34d3a:lib/pilotage/config.ts"], { cwd: ROOT, encoding: "utf8" });
  for (const ligne of ['{ table: "admin_auth_log", column: "created_at", months: 12 }', '{ table: "property_views", column: "viewed_at", months: 13 }', '{ table: "tracking_events", column: "created_at", months: 13 }', '{ table: "chatbot_logs", column: "created_at", months: 6 }']) {
    assert.ok(avant.includes(ligne) && read("lib/pilotage/config.ts").includes(ligne), ligne);
  }
});

// ===================================================== 4. pages publiques
/** Imports statiques locaux (pas les import() differes), de proche en proche. */
function importsStatiques(depart: string): Set<string> {
  const vus = new Set<string>();
  const pile = [depart];
  const resoudre = (de: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith("@/")) base = spec.slice(2);
    else if (spec.startsWith(".")) base = path.join(path.dirname(de), spec);
    else return null;
    for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) if (fs.existsSync(path.join(ROOT, base + ext)) && fs.statSync(path.join(ROOT, base + ext)).isFile()) return base + ext;
    return null;
  };
  while (pile.length) {
    const f = pile.pop()!;
    if (vus.has(f)) continue;
    vus.add(f);
    if (!/\.(ts|tsx)$/.test(f)) continue;
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const m of src.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)) {
      const r = resoudre(f, m[1]);
      if (r) pile.push(r);
    }
  }
  return vus;
}
await test("4. bulle d'Elena (toutes les pages publiques) : ni textes complets, ni base de connaissance, ni module admin", () => {
  const atteints = [...importsStatiques("components/chatbot/ChatbotBubble.tsx")];
  const interdits = atteints.filter((f) => /^messages\/[a-z]+\.json$|chatbot-knowledge|locked-topics|^lib\/legal\/|^app\/admin\/|^lib\/admin\//.test(f));
  assert.deepEqual(interdits, []);
  assert.ok(atteints.includes("components/chatbot/page-context.ts"));
  // Le panneau (charge a l'ouverture) non plus.
  const panneau = [...importsStatiques("components/chatbot/ChatbotPanel.tsx")].filter((f) => /^messages\/[a-z]+\.json$|chatbot-knowledge|locked-topics/.test(f));
  assert.deepEqual(panneau, []);
  // Module leger : aucun import.
  assert.ok(!/^\s*import\s/m.test(read("components/chatbot/page-context.ts")));
  // Meme comportement qu'avant (fonctions deplacees, non modifiees).
  const avant = execFileSync("git", ["show", "8d34d3a:components/chatbot/chatbot-knowledge.ts"], { cwd: ROOT, encoding: "utf8" });
  const corps = (s: string, nom: string) => s.slice(s.indexOf(`export const ${nom}`), s.indexOf("\n};\n", s.indexOf(`export const ${nom}`)) + 3);
  for (const nom of ["derivePageContext", "getGreetingKey"]) assert.equal(corps(read("components/chatbot/page-context.ts"), nom), corps(avant, nom), nom);
});

// ===================================================== 5. textes de l'admin
await test("5a. admin : aucun « cliquez » (controle de test:security rejoue, trois langues)", () => {
  const trouves = (["fr", "en", "de"] as const).flatMap((l) => {
    const all = JSON.parse(read(`messages/${l}.json`));
    const out: string[] = [];
    const w = (o: unknown, p: string) => {
      if (typeof o === "string") { if (/\b(cliqu|clic\b|click|klick)/i.test(o) && !/col_clicks|admin_controle\.(clicks_chart|totals)$/.test(p)) out.push(`${l}:${p}`); return; }
      if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) w(v, p ? `${p}.${k}` : k);
    };
    for (const [ns, v] of Object.entries(all)) if (ns.startsWith("admin_")) w(v, ns);
    return out;
  });
  assert.deepEqual(trouves, []);
});
await test("5b. prenom du relais : absent du code et des libelles hors textes juridiques (controles rejoues)", async () => {
  const nameRe = /fr[eé]d[eé]ric|mannis/i;
  const codeFiles = [...walk("app", (x) => /\.(tsx?|css)$/.test(x)), ...walk("components", (x) => /\.(tsx?)$/.test(x)), ...walk("lib", (x) => /\.tsx?$/.test(x) && !x.startsWith("lib/legal/"))];
  const sansListeMapa = (f: string, src: string) => (f === "lib/crm/fiche.ts" ? src.replace(/^export const PERSONNES_MAPA = liste\(\["julien_brebion", "frederic_mannis"\]\);$/m, "") : src);
  assert.deepEqual(codeFiles.filter((f) => nameRe.test(sansListeMapa(f, read(f).replace(/^\s*\/\/.*$/gm, "")))), []);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`));
    if (m.admin_contact_complet?.listes?.personnes) delete m.admin_contact_complet.listes.personnes.frederic_mannis;
    assert.ok(!nameRe.test(JSON.stringify(m)), l);
  }
  // Adresse du relais toujours lue dans MAPA_ALERTE_RELAIS_EMAIL.
  assert.ok(/MAPA_ALERTE_RELAIS_EMAIL/.test(read("lib/security/alertes-suivi.ts")));
  // Masquage des noms avant l'IA : exactement le meme ensemble qu'avant.
  const avant = execFileSync("git", ["show", "89da16b:lib/ia/nettoyage.ts"], { cwd: ROOT, encoding: "utf8" });
  const liste = (s: string) => new Set(s.slice(s.indexOf("export const NOMS_FREQUENTS"), s.indexOf(").split(", s.indexOf("export const NOMS_FREQUENTS"))).match(/"([^"]*)"/g)!.join(" ").replace(/"/g, " ").split(/\s+/).filter(Boolean));
  const { NOMS_FREQUENTS } = await import("@/lib/ia/nettoyage");
  assert.deepEqual([...NOMS_FREQUENTS].filter(Boolean).sort(), [...liste(avant)].sort());
});
await test("5c. admin : aucun « a echoue, reessayez » sans motif (controle rejoue, trois langues)", () => {
  const vague = (["fr", "en", "de"] as const).flatMap((l) => {
    const all = JSON.parse(read(`messages/${l}.json`)) as Record<string, unknown>;
    const out: string[] = [];
    const w = (o: unknown, p: string) => {
      if (typeof o === "string") { if (/(a échoué|failed|fehlgeschlagen)\.?\s*(réessayez|veuillez réessayer|try again|versuchen sie es)/i.test(o) && !/\{/.test(o)) out.push(`${l}:${p}`); return; }
      if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) w(v, `${p}.${k}`);
    };
    for (const [ns, v] of Object.entries(all)) if (ns.startsWith("admin_")) w(v, ns);
    return out;
  });
  assert.deepEqual(vague, []);
  // Et plus de formule vague du tout dans les cinq ecrans de la nuit.
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`));
    for (const ns of ["admin_vendeurs", "admin_prix_annonces", "admin_reseaux", "admin_avant_premiere", "admin_espace_vendeur"]) {
      const t = m[ns].erreur_echec as string;
      assert.ok(!/(échoué|failed|fehlgeschlagen|n'a pas abouti)/i.test(t) && t.length > 60, `${l} ${ns}`);
      assert.ok(!/[\u2013\u2014]/.test(t));
    }
  }
});

// ===================================================== 6. SEO
await test("6e. mentions legales : un seul etablissement, complet, depuis la source centrale", async () => {
  const { legalNoticeGraph } = await import("@/lib/legal/notice-jsonld");
  const { realEstateAgent } = await import("@/lib/seo");
  for (const l of ["fr", "en", "de"]) {
    const g = legalNoticeGraph(l)["@graph"] as Record<string, unknown>[];
    const orgs = g.filter((n) => n["@type"] === "RealEstateAgent");
    assert.equal(orgs.length, 1);
    const o = orgs[0] as Record<string, unknown> & { address: Record<string, string> };
    assert.equal(o.legalName, "MAPA Synergy Sàrl");
    assert.equal(o.foundingDate, "2023-01");
    assert.deepEqual(o.address, { "@type": "PostalAddress", streetAddress: "26 Rue du Commerce", postalCode: "L-3450", addressLocality: "Dudelange", addressCountry: "LU" });
    const reste: Record<string, unknown> = { ...o };
    delete reste.vatID;
    delete reste.identifier;
    assert.deepEqual(reste, realEstateAgent(l));
  }
  assert.ok(read("app/[locale]/layout.tsx").includes("<EtablissementJsonLd html={serializeJsonLd(homepageGraph(locale))} />"));
  // Les numeros legaux restent dans lib/legal/ (jamais dans le composant client).
  assert.ok(!/LU31988923|B241974/.test(read("components/seo/EtablissementJsonLd.tsx")));
});

/** lib/sitemaps.ts et lib/robots-rules.ts dans un processus a part, adresse du site choisie. */
const simuler = (url: string) =>
  JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", [
      'const s = await import("./lib/sitemaps.ts");',
      'const r = await import("./lib/robots-rules.ts");',
      "const index = s.renderSitemapIndex();",
      "console.log(JSON.stringify({ n: (index.match(/<loc>/g) || []).length, beta: s.isBetaSite(), robots: r.robotsConfig(s.SITE_URL) }));",
    ].join("\n")], { cwd: ROOT, encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: url } as NodeJS.ProcessEnv }).trim().split("\n").pop()!,
  );
await test("6f. sitemap : production simulee (mapaproperty.lu) index rempli ; beta : index vide et robots bloque tout", () => {
  const prod = simuler("https://mapaproperty.lu");
  assert.equal(prod.beta, false);
  assert.ok(prod.n >= 5, `index de production : ${prod.n} fichiers`);
  assert.ok(JSON.stringify(prod.robots).includes('"allow"'));
  const beta = simuler("https://beta.mapaproperty.lu");
  assert.equal(beta.beta, true);
  assert.equal(beta.n, 0);
  assert.deepEqual(beta.robots, { rules: [{ userAgent: "*", disallow: "/" }] });
  // Le test du build lit le mode beta sur le robots.txt servi par ce build.
  assert.ok(read("tests/seo/redirects.spec.ts").includes('const robots = (await server.request("/robots.txt")).body ?? "";'));
});

console.log(`\n${ok} OK, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
