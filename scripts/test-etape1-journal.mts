// Etape 1, phase 5 (dec. 2026) : journal des actions sensibles, sans contenu,
// non modifiable, alerte au-dela de 50 fiches en une heure.
// Sans reseau. Lancement : node --import tsx scripts/test-etape1-journal.mts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ADMIN, as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const load = (f: string) => import(pathToFileURL(join(root, f)).href) as Promise<Record<string, (...a: never[]) => Promise<unknown>>>;
let pass = 0;
let fail = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};
function walk(dir: string, keep: (p: string) => boolean, out: string[] = []): string[] {
  for (const e of readdirSync(join(root, dir))) {
    const p = join(dir, e);
    if (statSync(join(root, p)).isDirectory()) walk(p, keep, out);
    else if (keep(p)) out.push(p);
  }
  return out;
}

const ID = "11111111-1111-4111-8111-111111111111";
const lead = (id: string) => ({ id, created_at: "2026-12-01T10:00:00.000Z", first_name: "Clientine", last_name: "Fictive", email: "exemple165@domaine-test.lu", phone: "+352 000 000", message: "Message secret de test", type: "contact", source: "test", workflow_status: "new", workflow_history: [] });
const db = installFakeSupabase({
  leads: [lead(ID)],
  mandats: [{ id: ID, client_name: "Client Fictif", client_email: "exemple166@domaine-test.lu", type_transaction: "vente", status: "actif", workflow_history: [], created_at: "2026-12-01T10:00:00.000Z" }],
  properties: [{ id: ID, slug: "bien-fictif", is_published: false, status: "draft", title_fr: "Bien fictif", price: 100 }],
  security_journal: [],
  admin_alerts: [],
});
db.unique.admin_alerts = "key";
const journal = () => db.tables.security_journal;
const installRpc = () => {
  db.rpc.security_journal_add = (a) => {
    journal().push({ id: journal().length + 1, created_at: new Date().toISOString(), actor: a.p_actor, action: a.p_action, detail: a.p_detail, target_type: a.p_target_type, target_id: a.p_target_id, item_count: a.p_count });
    return null;
  };
};
const J = await import("../lib/security/journal");
const fresh = () => {
  db.tables.security_journal = [];
  db.tables.admin_alerts = [];
  J.resetJournalMemory();
  installRpc();
  as("admin");
};
const openPage = async (f: string, searchParams: Record<string, string> = {}) => (await load(f)).default({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve(searchParams) } as never);
const call = async (f: string, method = "GET", query = "") => (await load(f))[method](new Request(`https://site.test/x${query}`, { method }) as never, { params: Promise.resolve({ id: ID }) } as never) as Promise<Response>;

await test("fiche de lead : ecrite une fois avec le compte et la reference, sans aucune donnee", async () => {
  fresh();
  await openPage("app/admin/leads/[id]/page.tsx");
  await openPage("app/admin/leads/[id]/page.tsx");
  assert.equal(journal().length, 1, "une fiche rafraichie n'ajoute pas de ligne");
  const r = journal()[0];
  assert.deepEqual([r.actor, r.action, r.target_type, r.target_id, r.item_count], [ADMIN.email, "view", "leads", ID, 1]);
  assert.ok(!/Clientine|Fictive|352|secret|exemple16[56]@/i.test(JSON.stringify({ ...r, actor: "", created_at: "" })));
});
await test("liste, export Excel, fiche PDF, export complet et suppression : chacun ecrit", async () => {
  fresh();
  await openPage("app/admin/leads/page.tsx");
  assert.equal((await call("app/api/admin/exports/leads/route.ts")).status, 200);
  assert.equal((await call("app/api/admin/exports/leads/[id]/route.ts")).status, 200);
  const a = await load("app/admin/leads/actions.ts");
  assert.equal(((await a.exportLead(ID as never)) as { ok: boolean }).ok, true);
  await assert.rejects(a.deleteLead(ID as never) as Promise<unknown>);
  db.tables.leads = [lead(ID)];
  assert.deepEqual(journal().map((r) => [r.action, r.detail]), [["list", null], ["export", "list_excel"], ["export", "file_pdf"], ["export", "file_json"], ["delete", null]]);
  assert.ok(!/Clientine|secret|exemple165@/.test(JSON.stringify(journal())));
});
await test("statut d'un bien change depuis la fiche : ecrit, et rien si le statut ne change pas", async () => {
  fresh();
  const { updateProperty } = await load("app/admin/properties/actions.ts");
  // IA64 (28 dec. 2026) : la fiche dit aussi le statut montre a l'ouverture ; sans choix de Julien, rien ne change et rien n'est ecrit.
  assert.equal(((await updateProperty(ID as never, { status: "published" } as never)) as { status?: string }).status, "draft");
  assert.deepEqual([db.tables.properties[0].is_published, journal().length], [false, 0]);
  assert.deepEqual(await updateProperty(ID as never, { status: "published", status_from: "draft" } as never), { ok: true });
  assert.equal(db.tables.properties[0].is_published, true);
  assert.deepEqual(await updateProperty(ID as never, { status: "published", status_from: "published" } as never), { ok: true });
  assert.deepEqual(journal().map((r) => [r.action, r.detail, r.target_id]), [["property", "property_published", ID]]);
});
await test("reglage et compte : ecrits sans l'ancienne ni la nouvelle valeur", async () => {
  fresh();
  const { saveClaudeBudget } = await load("app/admin/properties/claude-actions.ts");
  assert.deepEqual(await saveClaudeBudget(123 as never), { ok: true });
  const { logAdminAuthEvent } = await load("lib/admin/auth-log.ts");
  await logAdminAuthEvent({ event: "password_change", success: true, email: ADMIN.email } as never);
  await logAdminAuthEvent({ event: "password_change", success: false, email: ADMIN.email } as never);
  assert.deepEqual(journal().map((r) => [r.action, r.detail, r.target_type]), [["settings", "claude_budget", "settings"], ["settings", "password_change", "account"]]);
  // Sans la date : ses millisecondes peuvent contenir 123.
  assert.ok(!JSON.stringify(journal().map((r) => ({ ...r, created_at: "" }))).includes("123"));
});
await test("texte glisse dans un identifiant : seuls les caracteres d'une reference passent", async () => {
  fresh();
  await J.logSensitive({ actor: ADMIN.email, action: "delete", detail: "x y <b>", target: "leads", id: "Clientine Fictive, exemple165@domaine-test.lu" });
  assert.ok(!/[ ,@<>]/.test(`${journal()[0].detail}${journal()[0].target_id}`));
});

// ------------------------------------------------------------------ alerte
await test("50 fiches en une heure : pas d'alerte ; la 51e : une alerte, une seule", async () => {
  fresh();
  for (let i = 0; i < 50; i++) await J.logSensitive({ actor: ADMIN.email, action: "view", target: "leads", id: `fiche-${i}` });
  assert.equal((await J.loadMassAccessAlerts()).length, 0);
  for (let i = 50; i < 55; i++) await J.logSensitive({ actor: ADMIN.email, action: "view", target: "leads", id: `fiche-${i}` });
  const alerts = await J.loadMassAccessAlerts();
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].total, 51);
});
await test("alerte : nouvelle alerte a chaque palier de 50, meme apres « C'etait moi »", async () => {
  fresh();
  const out = (count: number) => J.logSensitive({ actor: ADMIN.email, action: "export", target: "leads", count });
  await out(60);
  const { acknowledgeMassAccessAction } = await load("app/admin/journal-securite/actions.ts");
  await acknowledgeMassAccessAction((await J.loadMassAccessAlerts())[0].key as never);
  await out(30);
  assert.equal((await J.loadMassAccessAlerts()).length, 0, "90 fiches : meme palier");
  await out(400);
  const alerts = await J.loadMassAccessAlerts();
  assert.deepEqual(alerts.map((a) => a.total), [490]);
  assert.deepEqual(await acknowledgeMassAccessAction(alerts[0].key as never), { ok: true });
});
await test("journal en panne : aucun export ne sort sans trace, le reste de l'admin continue", async () => {
  fresh();
  db.rpc.security_journal_add = () => {
    throw new Error("panne");
  };
  await assert.rejects(call("app/api/admin/exports/leads/route.ts"), /journal_unavailable/);
  await openPage("app/admin/leads/[id]/page.tsx");
});
await test("alerte : un seul export de 51 fiches suffit ; une longue liste affichee ne suffit pas", async () => {
  fresh();
  await J.logSensitive({ actor: ADMIN.email, action: "list", target: "leads", count: 400 });
  assert.equal((await J.loadMassAccessAlerts()).length, 0);
  await J.logSensitive({ actor: ADMIN.email, action: "export", target: "leads", count: 51 });
  assert.equal((await J.loadMassAccessAlerts()).length, 1);
});
await test("alerte : les fiches vues il y a plus d'une heure ne comptent pas", async () => {
  fresh();
  for (let i = 0; i < 50; i++) journal().push({ id: i, created_at: new Date(Date.now() - 61 * 60_000).toISOString(), actor: "x", action: "view", target_type: "leads", target_id: `f${i}`, item_count: 1 });
  await J.logSensitive({ actor: ADMIN.email, action: "view", target: "leads", id: "a" });
  assert.equal((await J.loadMassAccessAlerts()).length, 0);
});
await test("alerte : effacee de l'accueil par un admin complet seulement, le journal garde tout", async () => {
  fresh();
  await J.logSensitive({ actor: ADMIN.email, action: "export", target: "leads", count: 60 });
  const key = (await J.loadMassAccessAlerts())[0].key;
  const { acknowledgeMassAccessAction } = await load("app/admin/journal-securite/actions.ts");
  as("no_second_factor");
  await assert.rejects(acknowledgeMassAccessAction(key as never), /forbidden/);
  as("admin");
  assert.deepEqual(await acknowledgeMassAccessAction("connexion:1" as never), { ok: false });
  assert.deepEqual(await acknowledgeMassAccessAction(key as never), { ok: true });
  assert.equal((await J.loadMassAccessAlerts()).length, 0);
  assert.equal(journal().length, 1);
});

// ----------------------------------------------------------- page, exports
await test("page et exports : filtres, Excel et PDF valides, export lui-meme ecrit", async () => {
  fresh();
  await J.logSensitive({ actor: ADMIN.email, action: "delete", target: "leads", id: "a" });
  await J.logSensitive({ actor: ADMIN.email, action: "settings", target: "settings" });
  const f = J.parseJournalFilters((n) => ({ action: "delete", days: "7" })[n] ?? null);
  assert.deepEqual((await J.loadSecurityJournal(f, 100)).rows.map((r) => r.action), ["delete"]);
  assert.deepEqual(J.parseJournalFilters(() => "x' or 1=1 --"), { action: null, actor: "x' or 1=1 --", target: "xor11--", days: 30 });
  await openPage("app/admin/journal-securite/page.tsx", { action: "delete" });
  const xlsx = await call("app/api/admin/exports/journal-securite/route.ts", "GET", "?format=excel");
  assert.equal(Buffer.from(await xlsx.arrayBuffer()).subarray(0, 2).toString(), "PK");
  const pdf = await call("app/api/admin/exports/journal-securite/route.ts", "GET", "?format=pdf&action=delete");
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
  assert.ok(/\.pdf"/.test(pdf.headers.get("content-disposition") ?? ""));
  assert.deepEqual(journal().slice(2).map((r) => r.detail), ["journal_excel", "journal_pdf"]);
});
await test("SQL 45 absent : l'admin fonctionne, la page le dit, aucun export ne sort sans trace (A31)", async () => {
  fresh();
  delete db.rpc.security_journal_add;
  db.missing.add("security_journal");
  await openPage("app/admin/leads/[id]/page.tsx");
  await assert.rejects(call("app/api/admin/exports/leads/route.ts"), /journal_unavailable/);
  await openPage("app/admin/journal-securite/page.tsx");
  assert.equal((await call("app/api/admin/exports/journal-securite/route.ts")).status, 503);
  db.missing.clear();
});

// ------------------------------------------------- aucune action oubliee
const LOGGED = /logSensitive\(|logAdminAction\(/;
await test("code : chaque page qui lit des contacts ecrit dans le journal", () => {
  const contact = /from\("(leads|arcova_waitlist|mandats|estimation_requests|offmarket_requests|property_search_private)"\)|\bloadSearch\(|\bsearchFromMandate\(/;
  const bad = walk("app/admin", (p) => p.endsWith("/page.tsx")).filter((f) => contact.test(read(f)) && !/logSensitive\(/.test(read(f)));
  assert.deepEqual(bad, []);
});
await test("code : chaque export ecrit dans le journal", () => {
  const files = walk("app/api/admin", (p) => p.endsWith("/route.ts")).filter((f) => /excelResponse\(|pdfResponse\(/.test(read(f)));
  assert.ok(files.length >= 11, String(files.length));
  assert.deepEqual(files.filter((f) => !LOGGED.test(read(f))), []);
  for (const f of ["leads", "mandats"]) assert.ok(/detail: "file_json"/.test(read(`app/admin/${f}/actions.ts`)));
});
await test("code : chaque fichier admin qui supprime ecrit une suppression dans le journal", () => {
  const files = [...walk("app/admin", (p) => p.endsWith(".ts")), ...walk("app/api/admin", (p) => p.endsWith("/route.ts"))].filter((f) => /\.delete\(\{?|\.remove\(|status: "deleted"/.test(read(f)) && !/^app\/admin\/(auth|passkey)-actions/.test(f));
  assert.ok(files.length >= 9, files.join(", "));
  // La conformite a son propre journal (journal_acces_conformite, inalterable) :
  // chaque retrait de fichier y laisse « fichier_retire: ». Seul ce dossier peut s'en servir.
  const conformite = (f: string) => {
    const s = read(f);
    return f.startsWith("app/admin/conformite/") && !/\.delete\(/.test(s) && (s.match(/\.remove\(/g) ?? []).length === (s.match(/await journaliser\([^\n]*detail: `fichier_retire:\$\{chemin\}`/g) ?? []).length;
  };
  // Deux fichiers ne retirent que le fichier qu'ils viennent d'envoyer eux-memes
  // (nom tire au sort dans la meme fonction), quand l'enregistrement echoue :
  // rien d'existant n'est supprime. Un seul retrait chacun, forme exacte.
  const retour: Record<string, RegExp> = {
    "app/admin/contacts/controles-actions.ts":
      /const ch = `contacts\/\$\{ref\}\/rbe\/\$\{randomUUID\(\)\}\.enc`;(?:(?!\nexport )[\s\S])*\n  if \(error\) \{\n[^\n]*\n    const retire = !\(await svc\.storage\.from\(BUCKET_CONFORMITE\)\.remove\(\[ch\]\)\)\.error;\n[^\n]*\n    await journaliser\([^\n]*detail: `\$\{retire \? "fichier_retire" : "fichier_non_retire"\}:\$\{ch\}`/,
    "app/admin/pages-villes/actions.ts":
      /const path = `villes\/\$\{city\.slug\}\/\$\{randomUUID\(\)\}\.\$\{image\.extension\}`;(?:(?!\nexport )[\s\S])*\n    if \(error\) \{\n[^\n]*\n      const \{ error: reste \} = await supabase\.storage\.from\(BUCKET\)\.remove\(\[path\]\);/,
  };
  const retourArriere = (f: string) => {
    const s = read(f);
    return !!retour[f]?.test(s) && (s.match(/\.(remove|delete)\(/g) ?? []).length === 1;
  };
  assert.deepEqual(files.filter((f) => !conformite(f) && !retourArriere(f) && !/action: "delete"|_deleted"|"offmarket\.delete"|listing_template_changed/.test(read(f))), []);
});
await test("code : le journal n'est jamais modifie ni ecrit autrement que par sa fonction", () => {
  const all = [...walk("app", (p) => /\.tsx?$/.test(p)), ...walk("lib", (p) => /\.tsx?$/.test(p)), ...walk("components", (p) => /\.tsx?$/.test(p))];
  for (const f of all) assert.ok(!/from\("security_journal"\)\s*\.(insert|update|upsert|delete)/.test(read(f)), f);
  assert.deepEqual(all.filter((f) => /"security_journal_add"/.test(read(f))), ["lib/security/journal.ts"]);
});
await test("libelles : chaque action et chaque precision ecrite a un texte en trois langues", () => {
  const { details, targets } = { details: new Set<string>(), targets: new Set<string>() };
  for (const f of [...walk("app", (p) => /\.tsx?$/.test(p))]) for (const m of read(f).matchAll(/logSensitive\(\{[^\n]*/g)) {
    for (const d of m[0].matchAll(/detail: (?:\w+ \? )?"(\w+)"(?: : "(\w+)")?/g)) [d[1], d[2]].forEach((x) => x && details.add(x));
    const tg = m[0].match(/target: "(\w+)"/);
    if (tg) targets.add(tg[1]);
  }
  assert.ok(details.size >= 12 && targets.size >= 12);
  for (const l of ["fr", "en", "de"]) {
    const ns = JSON.parse(read(`messages/${l}.json`)).admin_security_journal as Record<string, string>;
    assert.deepEqual([...details].filter((d) => !ns[`detail_${d}`]), [], l);
    assert.deepEqual([...targets].filter((d) => !ns[`target_${d}`]), [], l);
    for (const a of J.JOURNAL_ACTIONS) assert.ok(ns[`action_${a}`], a);
    assert.ok(!/[–—]/.test(Object.values(ns).join("")), l);
  }
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
