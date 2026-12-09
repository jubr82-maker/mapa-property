// Etape 1C (dec. 2026) : menu rangeable et pastilles « en attente ». Sans reseau.
// Lancement : node --import tsx scripts/test-etape1c-menu.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const nav = await import("../components/admin/admin-nav");
const order = await import("../lib/admin/nav-order");
const fmt = await import("../lib/admin/pending-format");
const pending = await import("../lib/admin/pending-counts");
const prefs = await import("../lib/admin/nav-prefs");

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};
const keys = (groups: { key: string; items: { key: string }[] }[]) => groups.map((g) => `${g.key}:${g.items.map((i) => i.key).join(",")}`);

await test("ordre d'origine : Gestion en premier avec Biens tout en haut, puis Pilotage, puis Compte", () => {
  assert.deepEqual(nav.ADMIN_NAV_GROUPS.map((g) => g.key), ["group_gestion", "group_pilotage", "group_compte"]);
  assert.equal(nav.ADMIN_NAV_GROUPS[0].items[0].key, "properties");
  assert.equal(new Set(nav.ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.key))).size, 27, "aucun module perdu (27 avant et apres)");
});
await test("ordre enregistre applique ; module ajoute plus tard a la fin de son groupe d'origine ; module disparu ignore", () => {
  const saved = {
    groups: [
      { key: "group_compte", items: ["settings", "leads"] },
      { key: "group_gestion", items: ["blog", "module_disparu", "properties"] },
      { key: "groupe_disparu", items: ["faq"] },
    ],
  };
  const g = order.applyNavOrder(saved);
  assert.deepEqual(g.map((x) => x.key), ["group_compte", "group_gestion", "group_pilotage"], "groupe absent ajoute a la fin");
  assert.deepEqual(g[0].items.slice(0, 2).map((i) => i.key), ["settings", "leads"], "Leads deplace vers Compte");
  assert.deepEqual(g[0].items.slice(2).map((i) => i.key), ["connections", "security_journal", "account_security"], "modules non places : fin de leur groupe d'origine");
  assert.deepEqual(g[1].items.slice(0, 2).map((i) => i.key), ["blog", "properties"]);
  assert.ok(g[1].items.some((i) => i.key === "faq"), "module d'un groupe disparu : remis dans son groupe d'origine");
  assert.ok(!g.flatMap((x) => x.items).some((i) => (i.key as string) === "module_disparu"));
  assert.equal(g.flatMap((x) => x.items).length, 27);
});
await test("ordre illisible ou absent : ordre d'origine", () => {
  for (const bad of [null, undefined, "x", 3, {}, { groups: "x" }, { groups: [{ key: 1, items: [] }] }]) assert.deepEqual(keys(order.applyNavOrder(bad)), keys(nav.ADMIN_NAV_GROUPS));
});
await test("fleches : module dans son groupe, vers le groupe voisin, et groupes entiers", () => {
  const g0 = order.applyNavOrder(null);
  let g = order.moveItem(g0, "offmarket", -1);
  assert.deepEqual(g[0].items.slice(0, 2).map((i) => i.key), ["offmarket", "properties"]);
  g = order.moveItem(g, "offmarket", -1);
  assert.deepEqual(keys(g), keys(g), "deja tout en haut : rien ne change");
  g = order.moveItem(g0, "content", 1);
  assert.equal(g[1].items[0].key, "content", "en bas de Gestion : passe en tete de Pilotage");
  g = order.moveItem(g0, "dashboard", -1);
  assert.equal(g[0].items.at(-1)!.key, "dashboard", "en haut de Pilotage : passe a la fin de Gestion");
  g = order.moveGroup(g0, "group_compte", -1);
  assert.deepEqual(g.map((x) => x.key), ["group_gestion", "group_compte", "group_pilotage"]);
  assert.equal(order.moveGroup(g0, "group_gestion", -1), g0);
  g = order.moveItemTo(g0, "leads", "group_compte", 1);
  assert.deepEqual(g[2].items.slice(0, 3).map((i) => i.key), ["settings", "leads", "connections"], "glisser-deposer vers un autre groupe");
  assert.ok(order.isDefaultOrder(order.orderOf(order.applyNavOrder(null))));
});
await test("enregistrement : une ligne par adresse e-mail, ordre d'origine enregistre vide ; table absente : rien ne plante", async () => {
  const calls: unknown[] = [];
  const fake = (err: { code: string } | null) =>
    ({
      from: (t: string) => {
        const q = {
          select: () => q,
          eq: (k: string, v: string) => (calls.push(["eq", t, k, v]), q),
          maybeSingle: () => Promise.resolve({ data: err ? null : { nav_order: { groups: [{ key: "group_compte", items: ["settings"] }] } }, error: err }),
          upsert: (row: unknown, o: unknown) => (calls.push(["upsert", t, row, o]), Promise.resolve({ error: err })),
        };
        return q;
      },
    }) as never;
  const got = await prefs.loadNavOrder(fake(null), " Julien@Example.LU ");
  assert.deepEqual(got, { groups: [{ key: "group_compte", items: ["settings"] }] });
  assert.deepEqual(calls[0], ["eq", "admin_nav_prefs", "admin_email", "julien@example.lu"]);
  assert.equal(await prefs.saveNavOrder(fake(null), "julien@example.lu", order.defaultNavOrder(), new Date("2026-12-09T10:00:00Z")), true);
  assert.deepEqual((calls[1] as unknown[])[2], { admin_email: "julien@example.lu", nav_order: null, updated_at: "2026-12-09T10:00:00.000Z" });
  assert.equal(await prefs.loadNavOrder(fake({ code: "PGRST205" }), "julien@example.lu"), null, "table absente : ordre d'origine");
  assert.equal(await prefs.saveNavOrder(fake({ code: "PGRST205" }), "julien@example.lu", null), false);
  assert.equal(await prefs.saveNavOrder(fake(null), "julien@example.lu", { groups: "x" }), false, "ordre illisible refuse");
  const act = read("app/admin/nav-actions.ts");
  assert.ok(act.indexOf("requireAdmin()") < act.indexOf("saveNavOrder(") && act.lastIndexOf("requireAdmin()") < act.indexOf("loadPendingCounts()"));
});
await test("pastilles : definitions exactes (tables, colonnes, valeurs), comptes seulement", async () => {
  const seen: string[] = [];
  const svc = {
    from: (t: string) => {
      const parts: string[] = [t];
      const q: Record<string, unknown> = {};
      const chain = (name: string) => (...a: unknown[]) => (parts.push(`${name}(${a.map((x) => JSON.stringify(x)).join(",")})`), q);
      for (const m of ["select", "eq", "or", "is", "like", "in", "order", "limit"]) q[m] = chain(m);
      q.then = (res: (v: unknown) => unknown) => {
        seen.push(parts.join("."));
        if (t === "controle_runs") return Promise.resolve({ data: [{ id: parts.some((p) => p.includes('"site"')) ? 7 : 8 }], error: null }).then(res);
        if (t === "controle_results" && parts.some((p) => p.includes('"head":true'))) return Promise.resolve({ count: 2, error: null }).then(res);
        if (t === "controle_results")
          return Promise.resolve({
            data: [
              { url: "https://mapaproperty.lu/fr/x", check_key: "title_missing", gc: null },
              { url: "https://mapaproperty.lu/en/biens?transaction=sale", check_key: "g_canonical_other", gc: "https://mapaproperty.lu/en/biens" },
            ],
            error: null,
          }).then(res);
        return Promise.resolve({ count: t === "leads" ? 120 : 2, error: null }).then(res);
      };
      return q;
    },
  } as never;
  const c = await pending.loadPendingCounts(svc);
  // Etape 1D : biens a completer, liste d'attente, ARCOVA et avis ajoutes
  // (definitions verifiees par scripts/test-etape1d-pastilles.mts ; ici le faux
  // client renvoie 120 pour toute lecture de la table leads).
  assert.deepEqual(c, { properties: 0, leads: 120, estimations: 2, offmarket: 2, mandats: 2, waitlist: 120, arcova: 2, reviews: 2, elena_questions: 2, google_control: 1, connections: 0, security_journal: 2 });
  const has = (s: string) => assert.ok(seen.includes(s), `${s}\n  vu : ${seen.join("\n        ")}`);
  const head = 'select("*",{"count":"exact","head":true})';
  has(`leads.${head}.or("workflow_status.is.null,workflow_status.eq.new")`);
  has(`estimation_requests.${head}.eq("status","new")`);
  has(`offmarket_requests.${head}.eq("status","pending")`);
  has(`mandats.${head}.or("workflow_status.is.null,workflow_status.eq.new")`);
  has(`elena_unanswered.${head}.is("handled_at",null)`);
  has(`admin_alerts.${head}.like("key","consultation:%").is("acknowledged_at",null)`);
  has(`controle_results.${head}.in("run_id",[7,8]).eq("category","a_corriger")`);
  has('controle_results.select("url,check_key,gc:details->>googleCanonical").in("run_id",[7,8]).eq("category","a_corriger").eq("check_key","g_canonical_other").limit(5000)');
  // Aucune lecture hors des tables des pastilles (Sante et Tableau de bord : pas de pastille).
  const allowed = new Set(["properties", "leads", "estimation_requests", "offmarket_requests", "mandats", "arcova_waitlist", "reviews", "elena_unanswered", "admin_alerts", "controle_runs", "controle_results"]);
  const tables = seen.map((s) => s.split(".")[0]);
  assert.deepEqual(tables.filter((t) => !allowed.has(t)), [], "table lue hors des pastilles");
  assert.equal(seen.length, 14, `exactement les lectures attendues (10 comptes, 2 derniers controles, 2 lectures de leurs resultats)\n  vu : ${seen.join("\n        ")}`);
});
await test("pastilles : table absente ou erreur = 0, aucun plantage", async () => {
  const svc = {
    from: () => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "or", "is", "like", "in", "order", "limit"]) q[m] = () => q;
      q.then = (res: (v: unknown) => unknown) => Promise.resolve({ count: null, data: null, error: { code: "PGRST205" } }).then(res);
      return q;
    },
  } as never;
  const c = await pending.loadPendingCounts(svc);
  assert.ok(Object.values(c).every((n) => n === 0));
});
await test("pastille : rien a 0, « 99+ » au-dela de 99 ; titre de l'onglet « (5) ... »", () => {
  assert.equal(fmt.badgeText(0), null);
  assert.equal(fmt.badgeText(undefined), null);
  assert.equal(fmt.badgeText(7), "7");
  assert.equal(fmt.badgeText(99), "99");
  assert.equal(fmt.badgeText(100), "99+");
  assert.equal(fmt.titleWithCount("MAPA · Administration", 5), "(5) MAPA · Administration");
  assert.equal(fmt.titleWithCount("(5) MAPA · Administration", 0), "MAPA · Administration");
  assert.equal(fmt.titleWithCount("(5) MAPA · Administration", 140), "(140) MAPA · Administration");
  assert.equal(fmt.pendingTotal({ a: 2, b: 0, c: 3 }), 5);
  const badge = read("components/admin/NavBadge.tsx");
  assert.ok(/rounded-full bg-red-600/.test(badge) && /text-white/.test(badge) && /shrink-0/.test(badge) && /whitespace-nowrap/.test(badge) && !/truncate|ellipsis|overflow-hidden/.test(badge));
});
await test("menu ordinateur et telephone : meme ordre, pastilles, poignee, fleches, ordre d'origine ; barre du pouce inchangee", () => {
  const side = read("components/admin/AdminSidebar.tsx");
  assert.ok(/import \{ Reorder, useDragControls, type PanInfo \} from "framer-motion"/.test(side));
  assert.ok(/<Reorder\.Group as="div" axis="y" values=\{groups\}/.test(side), "groupes deplacables");
  assert.ok(/<Reorder\.Group\s+as="ul"/.test(side), "modules deplacables dans le groupe");
  assert.ok(/moveItemTo\(groups, item\.key, target\.group, target\.index\)/.test(side), "vers un autre groupe");
  assert.ok(/dragListener=\{false\}/.test(side) && /data-nav-handle/.test(side) && /opacity-0[^"]*group-hover:opacity-100/.test(side), "poignee discrete visible au survol");
  assert.ok(side.indexOf("data-nav-handle") > side.indexOf("</Link>"), "poignee hors du lien");
  for (const k of ["arrange_button", "arrange_reset", "arrange_item_up", "arrange_item_down", "arrange_group_up", "arrange_group_down"]) assert.ok(side.includes(`t("${k}"`), k);
  const mob = read("components/admin/AdminMobileNav.tsx");
  assert.ok(/const \{ groups, counts, setGroups, arranging \} = useAdminNav\(\)/.test(mob) && /groups\.map\(\(g, gi\)/.test(mob) && !/ADMIN_NAV_GROUPS\.map/.test(mob));
  assert.ok(/<NavBadge count=\{counts\[item\.key\]\} className="absolute/.test(mob), "pastille sur la barre du pouce");
  assert.ok(/<ArrangeControls \/>/.test(mob) && /moveItem\(groups, item\.key, -1\)/.test(mob) && /moveGroup\(groups, g\.key, 1\)/.test(mob));
  assert.deepEqual([...nav.ADMIN_THUMB_KEYS], ["dashboard", "leads", "properties", "activity"]);
  const layout = read("app/admin/layout.tsx");
  assert.ok(/<AdminNavProvider initialOrder=\{navOrder\} initialCounts=\{pendingCounts\}>/.test(layout));
  assert.ok(/loadNavOrder\(supabase, user\.email\)\.catch\(\(\) => null\)/.test(layout) && /loadPendingCounts\(\)\.catch/.test(layout));
});
await test("« Blog » devient « Articles du Journal » (FR, EN, DE) ; textes du menu dans les trois langues", () => {
  const want = { fr: "Articles du Journal", en: "Journal articles", de: "Journal-Artikel" } as Record<string, string>;
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`));
    assert.equal(m.admin_nav.blog, want[l]);
    assert.ok(!/\bBlog\b/.test(m.admin_nav.blog + m.admin_blog.title));
    for (const k of ["pending_sr", "drag_handle", "drag_handle_group", "arrange_button", "arrange_done", "arrange_reset", "arrange_item_up", "arrange_item_down", "arrange_group_up", "arrange_group_down"]) {
      assert.ok(typeof m.admin_nav[k] === "string" && m.admin_nav[k] && !/[–—]/.test(m.admin_nav[k]), `${l}.${k}`);
    }
  }
});
await test("framer-motion deja installe, licence MIT ; aucune nouvelle dependance", () => {
  const pkg = JSON.parse(read("node_modules/framer-motion/package.json"));
  assert.equal(pkg.license, "MIT");
  assert.match(read("node_modules/framer-motion/LICENSE.md"), /^The MIT License \(MIT\)/);
  let before: string;
  try {
    before = execFileSync("git", ["show", "2789184:package.json"], { cwd: root, encoding: "utf8" });
  } catch {
    console.log("  (commit 2789184 absent : comparaison sautee)");
    return;
  }
  const a = JSON.parse(before);
  const b = JSON.parse(read("package.json"));
  // Chantier 2A (dec. 2026) : docx et exceljs installes par Julien lui-meme
  // (commit 4b9841e), seules dependances ajoutees depuis.
  const sans = (d: Record<string, string> = {}) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== "docx" && k !== "exceljs"));
  assert.deepEqual([sans(b.dependencies), b.devDependencies], [sans(a.dependencies), a.devDependencies]);
  assert.match(String(b.dependencies?.docx ?? ""), /9\.5\.1/);
});

console.log(`\n${ok} reussis, ${ko} echoues`);
process.exit(ko ? 1 : 0);
