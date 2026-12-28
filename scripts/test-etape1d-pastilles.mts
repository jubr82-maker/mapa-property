// Etape 1D (dec. 2026) : nouvelles pastilles (Biens, Avis, Liste d'attente,
// ARCOVA), filtre « A completer », avis relus, inscriptions vues. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1d-pastilles.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
// Base configuree et joignable : la pastille Connexions lit la sienne, hors du faux client.
const db = installFakeSupabase({});
db.rpc.security_journal_add = () => null;

type Element = { type?: unknown; props?: Record<string, unknown> };
/** Tous les elements rendus par une page (sans executer ses composants). */
function elements(n: unknown, out: Element[] = []): Element[] {
  if (Array.isArray(n)) n.forEach((x) => elements(x, out));
  else if (n && typeof n === "object" && "props" in n) {
    out.push(n as Element);
    elements((n as Element).props?.children, out);
  }
  return out;
}
/** Page de l'admin ouverte par Julien : ses elements, retrouves par leur propriete. */
async function ouvrir(route: string, searchParams: Record<string, string>) {
  as("admin");
  const Page = (await import(`../app/admin/${route}/page`)).default as (p: unknown) => Promise<unknown>;
  const tous = elements(await Page({ searchParams: Promise.resolve(searchParams) }));
  return (prop: string) => tous.find((e) => e.props && prop in e.props)?.props?.[prop];
}
const inscriptions = (n: number, plus: Record<string, unknown> = {}) =>
  Array.from({ length: n }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(), email: "exemple171@domaine-test.lu", first_name: i % 2 ? "Fictive" : "Autre", last_name: null, message: null, workflow_status: "new", seen_at: null, ...plus }));
const gapsMod = await import("../lib/admin/property-gaps");
const marks = await import("../lib/admin/seen-marks");
const pending = await import("../lib/admin/pending-counts");
const { PROPERTY_TYPE_SLUGS } = await import("../lib/taxonomy/property-types");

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

/** Faux client Supabase : note chaque requete, reponse choisie par `answer`. */
function fakeClient(answer: (table: string, parts: string[]) => unknown) {
  const seen: string[] = [];
  const client = {
    from: (t: string) => {
      const parts: string[] = [t];
      const q: Record<string, unknown> = {};
      const chain = (name: string) => (...a: unknown[]) => (parts.push(`${name}(${a.map((x) => JSON.stringify(x)).join(",")})`), q);
      for (const m of ["select", "eq", "or", "is", "like", "in", "order", "limit", "range", "update", "maybeSingle", "lt", "lte"]) q[m] = chain(m);
      q.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
        seen.push(parts.join("."));
        return Promise.resolve(answer(t, parts)).then(res, rej);
      };
      return q;
    },
  } as never;
  return { client, seen };
}

/** Console.error compte pendant fn (aucun message attendu quand la colonne manque). */
async function errorsDuring(fn: () => Promise<unknown>): Promise<number> {
  const orig = console.error;
  let n = 0;
  console.error = () => void n++;
  try {
    await fn();
  } finally {
    console.error = orig;
  }
  return n;
}

const TYPE_OK = PROPERTY_TYPE_SLUGS[0];
const photo = [{ url: "https://cdn.mapaproperty.lu/a.jpg", sort: 0 }];

await test("biens : manques exacts (photo, prix sans prix sur demande, type hors liste)", () => {
  const g = gapsMod.propertyGaps;
  assert.deepEqual(g({ property_type: TYPE_OK, price: 500000, price_on_demand: false, property_images: photo }), []);
  assert.deepEqual(g({ property_type: TYPE_OK, price: 500000, property_images: [] }), ["no_photo"]);
  assert.deepEqual(g({ property_type: TYPE_OK, price: 500000, property_images: [{ url: " ", sort: 0 }] }), ["no_photo"], "adresse vide : pas une photo");
  assert.deepEqual(g({ property_type: TYPE_OK, price: 500000, property_images: [{ url: "https://media.apimo.pro/x.jpg" }] }), [], "photo importee affichee par le site");
  assert.deepEqual(g({ property_type: TYPE_OK, price: null, price_on_demand: false, property_images: photo }), ["no_price"]);
  assert.deepEqual(g({ property_type: TYPE_OK, price: 0, price_on_demand: null, property_images: photo }), ["no_price"], "0 : pas de prix affiche");
  assert.deepEqual(g({ property_type: TYPE_OK, price: null, price_on_demand: true, property_images: photo }), [], "prix sur demande coche");
  assert.deepEqual(g({ property_type: "Maison de maitre", price: 1, property_images: photo }), ["type_unclassified"]);
  assert.deepEqual(g({ property_type: "", price: 1, property_images: photo }), [], "type vide : pas « Type actuel non classe »");
  assert.deepEqual(g({ property_type: "ancien", price: null, property_images: null }), ["no_photo", "no_price", "type_unclassified"]);
});
await test("biens : seuls les biens publies comptent ; meme regle que « Type actuel non classe » de la fiche", () => {
  assert.equal(gapsMod.isPropertyToComplete({ is_published: false, property_type: "x", price: null, property_images: [] }), false);
  assert.equal(gapsMod.isPropertyToComplete({ is_published: true, property_type: TYPE_OK, price: 1, property_images: photo }), false);
  assert.equal(gapsMod.isPropertyToComplete({ is_published: true, property_type: TYPE_OK, price: 1, property_images: [] }), true);
  const form = read("components/admin/PropertyEditForm.tsx");
  assert.ok(form.includes('const legacyType = rawForm.property_type !== "" && !typeFamily ? rawForm.property_type : null;'));
  assert.ok(form.includes("const typeFamily = familyOf(rawForm.property_type);"));
  assert.ok(read("lib/admin/property-gaps.ts").includes('if (type !== "" && !familyOf(type)) gaps.push("type_unclassified");'));
});

await test("pastilles : definitions exactes des quatre nouvelles", async () => {
  const { client, seen } = fakeClient((t) => {
    if (t === "properties")
      return {
        data: [
          { id: "a", property_type: TYPE_OK, price: 1, price_on_demand: false, property_images: photo },
          { id: "b", property_type: TYPE_OK, price: 1, price_on_demand: false, property_images: [] },
          { id: "c", property_type: "inconnu", price: 1, price_on_demand: false, property_images: photo },
          { id: "d", property_type: TYPE_OK, price: null, price_on_demand: true, property_images: photo },
        ],
        error: null,
      };
    if (t === "controle_runs") return { data: [], error: null };
    return { count: t === "reviews" ? 3 : t === "arcova_waitlist" ? 4 : t === "leads" ? 5 : 0, error: null };
  });
  const c = await pending.loadPendingCounts(client);
  assert.equal(c.properties, 2);
  assert.equal(c.reviews, 3);
  assert.equal(c.arcova, 4);
  assert.equal(c.waitlist, 5);
  const head = 'select("*",{"count":"exact","head":true})';
  for (const s of [
    'properties.select("id,property_type,price,price_on_demand,property_images(url,sort)").eq("is_published",true).is("archived_at",null).order("id").range(0,999)',
    `reviews.${head}.is("reviewed_at",null)`,
    `leads.${head}.eq("type","waitlist").is("seen_at",null)`,
    `arcova_waitlist.${head}.is("seen_at",null)`,
  ])
    assert.ok(seen.includes(s), `${s}\n  vu : ${seen.join("\n        ")}`);
  for (const k of ["properties", "reviews", "waitlist", "arcova"]) assert.ok((pending.PENDING_KEYS as readonly string[]).includes(k), k);
  const nav = read("components/admin/admin-nav.ts");
  for (const [href, key] of [["/admin/properties", "properties"], ["/admin/reviews", "reviews"], ["/admin/liste-attente", "waitlist"], ["/admin/arcova", "arcova"]]) {
    assert.ok(nav.includes(`{ href: "${href}", key: "${key}"`), key);
  }
});
await test("pastille Biens : au-dela de 1 000 biens publies, tous sont comptes (la base rend 1 000 lignes au plus)", async () => {
  // Chaque lecture rend une page : 1 000 biens complets, puis 300 dont 7 incomplets.
  const lignes = Array.from({ length: 1300 }, (_, i) => ({ id: String(i), property_type: TYPE_OK, price: 1, price_on_demand: false, property_images: i >= 1293 ? [] : photo }));
  const { client, seen } = fakeClient((_t, parts) => {
    const m = /range\((\d+),(\d+)\)/.exec(parts.join("."));
    const de = m ? Number(m[1]) : 0;
    return { data: lignes.slice(de, Math.min(m ? Number(m[2]) + 1 : 1000, de + 1000)), error: null };
  });
  assert.equal(await pending.propertiesToComplete(client), 7);
  assert.equal(seen.length, 2);
});
await test("pastille Controle Google : au-dela de 1 000 canoniques differentes, toutes les listes filtrees sont retirees", async () => {
  // 1 300 points a corriger, tous « canonique differente », dont 1 293 listes filtrees : 7 restent.
  const lignes = Array.from({ length: 1300 }, (_, i) => ({ url: i >= 1293 ? `https://mapaproperty.lu/en/x${i}` : "https://mapaproperty.lu/en/biens?transaction=sale", check_key: "g_canonical_other", gc: "https://mapaproperty.lu/en/biens" }));
  const { client, seen } = fakeClient((t, parts) => {
    if (t === "controle_runs") return { data: [{ id: 7 }], error: null };
    const requete = parts.join(".");
    if (requete.includes('"head":true')) return { count: 1300, error: null };
    const m = /range\((\d+),(\d+)\)/.exec(requete);
    const de = m ? Number(m[1]) : 0;
    return { data: lignes.slice(de, Math.min(m ? Number(m[2]) + 1 : 1000, de + 1000)), error: null };
  });
  assert.equal(await pending.googleToFix(client), 7);
  const pages = seen.filter((s) => s.includes("googleCanonical"));
  assert.deepEqual(pages.map((s) => s.slice(s.indexOf(".order("))), ['.order("id").range(0,999)', '.order("id").range(1000,1999)']);
});
await test("pastille Controle Google : lecture en panne = 0, jamais un nombre faux", async () => {
  const { client } = fakeClient((t, parts) => {
    if (t === "controle_runs") return { data: [{ id: 7 }], error: null };
    return parts.join(".").includes('"head":true') ? { count: 1300, error: null } : { data: null, error: { code: "57014" } };
  });
  assert.equal(await errorsDuring(async () => assert.equal(await pending.googleToFix(client), 0)), 1);
});
await test("pastilles : colonne absente (SQL 48 pas execute) = pas de pastille, aucun message", async () => {
  const { client } = fakeClient((t) => (t === "reviews" || t === "arcova_waitlist" || t === "leads" ? { count: null, error: { code: "42703" } } : t === "properties" ? { data: [], error: null } : t === "controle_runs" ? { data: [], error: null } : { count: 0, error: null }));
  let c: Record<string, number> = {};
  const errors = await errorsDuring(async () => {
    c = await pending.loadPendingCounts(client);
  });
  assert.equal(c.reviews, 0);
  assert.equal(c.waitlist, 0);
  assert.equal(c.arcova, 0);
  assert.equal(errors, 0, "aucun console.error");
  assert.ok(marks.isMissingColumn("PGRST204") && marks.isMissingColumn("42703") && !marks.isMissingColumn("42501"));
});
await test("pastille Biens : memes biens que le filtre « A completer » de la page", async () => {
  // Vraie page, 1 300 biens : 520 publies a completer, dont 500 affiches ; les autres publies,
  // les brouillons et les archives incomplets n'y sont pas.
  const bien = (i: number, plus: Record<string, unknown>) => ({ id: `b${String(i).padStart(4, "0")}`, slug: `bien-${i}`, title_fr: "Bien fictif", created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(), property_type: TYPE_OK, price: 1, price_on_demand: false, is_published: true, archived_at: null, property_images: photo, ...plus });
  db.tables.properties = Array.from({ length: 1300 }, (_, i) =>
    bien(i, i < 520 ? (i % 2 ? { property_images: [] } : { price: null }) : i < 900 ? {} : i < 1100 ? { is_published: false, price: null } : { archived_at: "2026-02-01T00:00:00Z", price: null }));
  const { supabaseService } = await import("../lib/supabase-service");
  const vu = await ouvrir("properties", { todo: "1" });
  assert.equal(await pending.propertiesToComplete(supabaseService()), 520);
  assert.equal(vu("total"), 520, "meme nombre que la pastille");
  const rows = vu("rows") as { id: string; gaps_label: string | null }[];
  assert.deepEqual(rows.map((r) => r.id), Array.from({ length: 500 }, (_, i) => `b${String(519 - i).padStart(4, "0")}`));
  assert.ok(rows.every((r) => r.gaps_label));
  db.tables.properties = [];
  const page = read("app/admin/properties/page.tsx");
  assert.ok(page.includes('todo: raw.todo === "1"'));
  assert.ok(page.includes("if (sp.todo && !isPropertyToComplete(p)) return false;"));
  assert.ok(page.includes('if (sp.todo) q = q.eq("is_published", true);'));
  assert.match(page, /SELECT_BASE =\s*"[^"]*property_images\(url,sort\),property_type,price_on_demand"/);
  assert.ok(page.includes('tArchive("gaps_label", { list: propertyGaps(p).map((g) => tArchive(`gap_${g}`)).join(", ") })'), "manques ecrits en clair");
  assert.ok(page.includes('href="/admin/properties?todo=1"') && page.includes('tArchive("filter_to_complete")'));
  assert.ok(page.includes('const archivedTab = sp.tab === "archived" && !sp.todo;'));
  const table = read("components/admin/PropertiesTable.tsx");
  assert.ok(table.includes("note={row.gaps_label}") && table.includes("data-property-gaps"), "manques visibles sur ordinateur et telephone");
  assert.ok(read("components/admin/AdminListCard.tsx").includes("break-words text-[14px] font-semibold text-gold-text"), "jamais coupe : retour a la ligne");
});

await test("inscriptions vues : seules les lignes affichees, jamais deja vues, type waitlist ; par paquets de 100", async () => {
  const { client, seen } = fakeClient(() => ({ count: 2, error: null }));
  const ids = Array.from({ length: 150 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
  const now = new Date("2026-12-09T10:00:00Z");
  const n = await marks.markWaitlistSeen(client, ids, now);
  assert.equal(n, 4);
  assert.equal(seen.length, 2);
  assert.ok(seen[0].startsWith('leads.update({"seen_at":"2026-12-09T10:00:00.000Z"},{"count":"exact"}).in("id",['));
  assert.ok(seen[0].endsWith('.is("seen_at",null).eq("type","waitlist")'));
  assert.equal((seen[0].match(/"0000/g) ?? []).length, 100);
  assert.equal((seen[1].match(/"0000/g) ?? []).length, 50);
  const a = fakeClient(() => ({ count: 1, error: null }));
  await marks.markArcovaSeen(a.client, [7, 8], now);
  assert.deepEqual(a.seen, ['arcova_waitlist.update({"seen_at":"2026-12-09T10:00:00.000Z"},{"count":"exact"}).in("id",["7","8"]).is("seen_at",null)']);
  const none = fakeClient(() => ({ count: 0, error: null }));
  assert.equal(await marks.markArcovaSeen(none.client, []), 0);
  assert.equal(none.seen.length, 0, "rien d'affiche : rien de marque");
});
await test("inscriptions vues : colonne absente = rien, aucun message, aucune exception", async () => {
  const { client } = fakeClient(() => ({ count: null, error: { code: "PGRST204" } }));
  let n = -1;
  const errors = await errorsDuring(async () => {
    n = await marks.markWaitlistSeen(client, ["a1"]);
  });
  assert.equal(n, 0);
  assert.equal(errors, 0);
  const boom = { from: () => { throw new Error("x"); } } as never;
  assert.equal(await errorsDuring(async () => assert.equal(await marks.markArcovaSeen(boom, ["a"]), 0)), 1);
});
await test("pages Liste d'attente et ARCOVA : marquent exactement les lignes affichees a l'ouverture", async () => {
  const w = read("app/admin/liste-attente/page.tsx");
  const vus = (t: string) => db.tables[t].filter((r) => r.seen_at).map((r) => String(r.id)).sort();
  // Vraies pages, 1 100 inscriptions dont 550 trouvees par la recherche : les 500 plus recentes
  // sont affichees et marquees, les 50 suivantes et les autres restent a voir.
  db.tables.leads = [...inscriptions(1100, { type: "waitlist" }), { ...inscriptions(1)[0], id: "contact", first_name: "Fictive", type: "contact" }];
  db.tables.arcova_waitlist = inscriptions(1100);
  const attendus = inscriptions(1100).filter((r) => r.first_name === "Fictive").reverse().slice(0, 500).map((r) => r.id);
  const affichees = (await ouvrir("liste-attente", { q: "fictive" }))("items") as { id: string }[];
  assert.deepEqual(affichees.map((r) => r.id), attendus);
  assert.deepEqual(vus("leads"), [...attendus].sort());
  as("admin");
  const Arcova = (await import("../app/admin/arcova/page")).default as (p: unknown) => Promise<unknown>;
  const lignes = elements(await Arcova({ searchParams: Promise.resolve({ q: "fictive" }) })).map((e) => String((e as { key?: unknown }).key ?? "")).filter((k) => k.startsWith("arcova-"));
  assert.deepEqual(lignes, attendus.map((id) => `arcova-${id}`));
  assert.deepEqual(vus("arcova_waitlist"), [...attendus].sort());
  // Rien de trouve : rien de marque.
  db.tables.leads = inscriptions(3, { type: "waitlist" });
  await ouvrir("liste-attente", { q: "introuvable" });
  assert.deepEqual(vus("leads"), []);
  assert.ok(!/slice\(/.test(read("components/admin/WaitlistTable.tsx")), "la table affiche toutes les lignes recues");
  assert.ok(w.includes('.eq("type", "waitlist")'), "la liste d'attente lit la table leads (type waitlist)");
  const a = read("app/admin/arcova/page.tsx");
  assert.ok(a.includes('.from("arcova_waitlist")'));
  for (const p of [w, a]) assert.ok(p.includes("{markedSeen > 0 && <PendingCountsRefresh />}"), "pastille relue tout de suite");
  // Avant le SQL 48 : lecture inchangee (aucune colonne seen_at lue).
  assert.ok(!/select\([^)]*seen_at/.test(w) && !/select\([^)]*seen_at/.test(a));
});

await test("avis relus : un avis ou tous, date jamais remplacee ; colonne absente = motif clair", async () => {
  const one = fakeClient(() => ({ error: null }));
  const now = new Date("2026-12-09T10:00:00Z");
  assert.equal(await marks.markReviewsReviewed(one.client, "12", now), "ok");
  assert.deepEqual(one.seen, ['reviews.update({"reviewed_at":"2026-12-09T10:00:00.000Z"}).is("reviewed_at",null).eq("id","12")']);
  const all = fakeClient(() => ({ error: null }));
  assert.equal(await marks.markReviewsReviewed(all.client, "all", now), "ok");
  assert.deepEqual(all.seen, ['reviews.update({"reviewed_at":"2026-12-09T10:00:00.000Z"}).is("reviewed_at",null)']);
  const missing = fakeClient(() => ({ error: { code: "PGRST204" } }));
  assert.equal(await errorsDuring(async () => assert.equal(await marks.markReviewsReviewed(missing.client, "all"), "missing")), 0);
  const ids = fakeClient(() => ({ data: [{ id: 1 }, { id: "u" }], error: null }));
  assert.deepEqual([...((await marks.loadUnreviewedIds(ids.client)) ?? [])], ["1", "u"]);
  assert.deepEqual(ids.seen, ['reviews.select("id").is("reviewed_at",null).limit(5000)']);
  const absent = fakeClient(() => ({ data: null, error: { code: "42703" } }));
  assert.equal(await errorsDuring(async () => assert.equal(await marks.loadUnreviewedIds(absent.client), null)), 0);
});
await test("page Avis : bouton par avis jamais relu, « Tout marquer comme relu », page inchangee avant le SQL 48", () => {
  const p = read("app/admin/reviews/page.tsx");
  assert.ok(p.includes('.select("id,name,rating,comment,comment_en,comment_de,source_lang,review_date,is_published")'), "lecture de la liste inchangee");
  assert.ok(p.includes("loadUnreviewedIds(supabase)"));
  assert.ok(p.includes("const toReview = (id: string | number) => unreviewed?.has(String(id)) === true;"), "null : aucun bouton");
  assert.equal((p.match(/\{toReview\(r\.id\) && <MarkReviewedButton id=\{String\(r\.id\)\} \/>\}/g) ?? []).length, 2, "ordinateur et telephone");
  assert.ok(p.includes("{toReviewCount > 0 && <MarkReviewedButton all />}"));
  const b = read("components/admin/MarkReviewedButton.tsx");
  assert.ok(b.includes("markAllReviewsReviewedAction()") && b.includes('markReviewReviewedAction(id ?? "")') && b.includes("refreshCounts();"));
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(b) && !/whitespace-nowrap/.test(b), "couleurs du theme ; texte jamais coupe");
});
await test("actions Avis : garde admin ; publier ou depublier marque relu ; donnees envoyees inchangees", () => {
  const a = read("app/admin/reviews/actions.ts");
  for (const fn of ["markReviewReviewedAction(id: string)", "markAllReviewsReviewedAction()"]) {
    assert.match(a, new RegExp(`export async function ${fn.replace(/[()]/g, "\\$&")}: Promise<ReviewActionResult> \\{\\s*// [^\\n]*\\n\\s*const admin = await requireAdmin\\(\\);\\s*if \\(!admin\\.ok\\)`), fn);
  }
  assert.ok(a.includes("if (!isRowId(id)) return { ok: false, error: await inputMessage(\"id\") };\n  return reviewedResult(await markReviewsReviewed(admin.supabase, id));"));
  assert.ok(a.includes("export async function markReviewReviewedAction(id: string)") && a.includes("export async function markAllReviewsReviewedAction()"));
  assert.ok(a.includes('const before = await supabase.from("reviews").select("is_published").eq("id", id).maybeSingle();'));
  assert.ok(a.includes("if (!before.error && before.data && wasPublished !== (built.data.is_published === true)) {"));
  assert.ok(a.indexOf("const { count, error } = await supabase.from(\"reviews\").update(built.data") < a.indexOf("await markReviewsReviewed(supabase, id);"), "apres l'enregistrement reussi");
  assert.ok(a.includes('.update(built.data, { count: "exact" })') && a.includes('.insert({ ...built.data, source: "manuel" })'), "memes donnees qu'avant");
});

await test("textes : trois langues, sans tiret long ni moyen", () => {
  const keys: Record<string, string[]> = {
    admin_reviews: ["mark_reviewed", "mark_all_reviewed", "to_review_count", "reviewed_unavailable", "reviewed_failed"],
    admin_properties: ["filter_to_complete", "to_complete_hint", "empty_to_complete", "gaps_label", "gap_no_photo", "gap_no_price", "gap_type_unclassified"],
  };
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`));
    for (const [ns, ks] of Object.entries(keys))
      for (const k of ks) {
        assert.ok(typeof m[ns][k] === "string" && m[ns][k].length > 0, `${l} ${ns}.${k}`);
        assert.ok(!/[–—]/.test(m[ns][k]), `${l} ${ns}.${k}`);
      }
    assert.ok(m.admin_properties.gaps_label.includes("{list}"));
  }
  const fr = JSON.parse(read("messages/fr.json"));
  assert.equal(fr.admin_reviews.mark_reviewed, "Marquer comme relu");
  assert.equal(fr.admin_reviews.mark_all_reviewed, "Tout marquer comme relu");
  assert.equal(fr.admin_properties.filter_to_complete, "À compléter");
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
