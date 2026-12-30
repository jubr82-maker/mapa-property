// Audit du 28 dec. 2026, lot 6, routes de l'admin et tache Apimo : C10, I75
// (corps trop gros), C11 (action sans effet), C13 (ligne au journal), D13, I78
// (codes seulement, lecture en panne), D22 (essais du secret limites).
// Fausse base, ventes et biens inventes, aucun reseau.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-routes.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let reussis = 0;
let rates = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    rates++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};

type Ligne = Record<string, unknown>;
const db = installFakeSupabase({});
const panne = installerPanneLecture();
const journal: Ligne[] = [];
db.rpc.security_journal_add = (a) => {
  journal.push(a);
  return 1;
};
const SECRET = `essai-${randomUUID()}`;
process.env.CRON_SECRET = SECRET;
process.env.REVALIDATE_SECRET = `purge-${randomUUID()}`;

const ID = "00000000-0000-4000-8000-000000000611";
const ABSENT = "00000000-0000-4000-8000-000000000699";
const ventes = await import("../app/api/admin/ventes-realisees/route");
const vente = await import("../app/api/admin/ventes-realisees/[id]/route");
const contenu = await import("../app/api/admin/cms/content/route");
const reglage = await import("../app/api/admin/cms/tokens/route");
const actualiser = await import("../app/api/admin/cms/revalidate/route");
const photos = await import("../app/api/admin/properties/[id]/photos/route");
const estimations = await import("../app/api/admin/estimations/route");
const estimation = await import("../app/api/admin/estimations/[id]/route");
const purge = await import("../app/api/admin/revalidate/route");
const apimo = await import("../app/api/cron/apimo-sync/route");
as("admin");

const req = (body: unknown, h: Record<string, string> = {}, method = "POST") => new Request("http://site.test/api/x", { method, headers: { "content-type": "application/json", ...h }, body: typeof body === "string" ? body : JSON.stringify(body) });
const params = <T extends object>(p: T) => ({ params: Promise.resolve(p) });
const VENTE = { property_type: "maison", surface_habitable: 120, adresse: "1 rue Exemple", commune: "Dudelange", prix_vente: 500000, date_acte: "2026-05-04", agent: "julien" };
const semer = () => {
  journal.length = 0;
  panne.tables.clear();
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.tables.mapa_historical_sales = [{ id: ID, ...VENTE, comparable_override: null }];
  db.tables.properties = [{ id: ID, slug: "bien-exemple", title_fr: "Maison exemple", transaction: "sale", is_published: false, status: "draft" }];
  db.tables.property_images = [];
  db.tables.estimation_requests = [{ id: ID, status: "new", inputs: {}, client_output: {}, internal_output: {} }];
};
const notees = () => journal.map((l) => [l.p_action, l.p_detail, l.p_target_type, l.p_target_id]);

await test("C10, I75 : un corps trop gros est refuse avec le code 413, rien n'est ecrit", async () => {
  semer();
  const gros = (o: object, n: number) => ({ ...o, remplissage: "x".repeat(n) });
  assert.equal((await ventes.POST(req(gros(VENTE, 100_000)))).status, 413, "vente");
  assert.equal((await contenu.PATCH(req(gros({ key: "k", locale: "fr", content: "c" }, 200_000), {}, "PATCH"))).status, 413, "texte");
  assert.equal((await reglage.PATCH(req(gros({ category: "font", token_key: "k", token_value: "v" }, 100_000), {}, "PATCH"))).status, 413, "reglage");
  assert.equal((await photos.POST(req(gros({ photos: [] }, 1_200_000)), params({ id: ID }))).status, 413, "photos");
  assert.equal(db.tables.mapa_historical_sales.length, 1);
  assert.equal((db.tables.site_content ?? []).length + (db.tables.site_design_tokens ?? []).length, 0);
});
await test("C10 : un long texte permis passe toujours, un corps illisible est refuse en clair", async () => {
  semer();
  const r = await contenu.PATCH(req({ key: "essai", locale: "fr", content: "é".repeat(20_000) }, {}, "PATCH"));
  assert.equal(r.status, 200);
  assert.equal(String(db.tables.site_content[0].content).length, 20_000);
  for (const x of [contenu, reglage]) assert.equal((await x.PATCH(req("{pas du json", {}, "PATCH"))).status, 400);
  assert.equal((await ventes.POST(req("{pas du json"))).status, 400);
});
await test("C11 : modifier ou supprimer une vente qui n'existe plus : 404, jamais « enregistre »", async () => {
  semer();
  const p = params({ id: ABSENT });
  assert.equal((await vente.PATCH(req({ comparable_override: true }, {}, "PATCH"), p)).status, 404, "bascule");
  assert.equal((await vente.PATCH(req(VENTE, {}, "PATCH"), p)).status, 404, "fiche");
  assert.equal((await vente.DELETE(req({}, {}, "DELETE"), p)).status, 404, "suppression");
  assert.deepEqual(notees(), [], "aucune ligne au journal pour une action sans effet");
});
await test("C13 : chaque vente creee, modifiee ou supprimee laisse une ligne, sans son contenu", async () => {
  semer();
  const p = params({ id: ID });
  const r = (await (await ventes.POST(req(VENTE))).json()) as { ok: boolean; id: string };
  assert.equal(r.ok, true);
  assert.equal((await vente.PATCH(req({ comparable_override: true }, {}, "PATCH"), p)).status, 200);
  assert.equal((await vente.PATCH(req({ ...VENTE, prix_vente: 510000 }, {}, "PATCH"), p)).status, 200);
  assert.equal(db.tables.mapa_historical_sales[0].prix_vente, 510000);
  assert.equal((await vente.DELETE(req({}, {}, "DELETE"), p)).status, 200);
  const t = "mapa_historical_sales";
  assert.deepEqual(notees(), [["property", "historical_sale_saved", t, String(r.id)], ["property", "historical_sale_saved", t, ID], ["property", "historical_sale_saved", t, ID], ["delete", null, t, ID]]);
  assert.doesNotMatch(JSON.stringify(journal), /Exemple|510000|Dudelange/);
});
await test("C13 : estimation creee ou modifiee, photos enregistrees, site actualise : une ligne chacun", async () => {
  semer();
  assert.equal((await estimation.PATCH(req({ status: "in_progress" }, {}, "PATCH"), params({ id: ID }))).status, 200);
  assert.equal((await photos.POST(req({ photos: [] }), params({ id: ID }))).status, 200);
  assert.equal((await actualiser.POST(req({}))).status, 200);
  assert.deepEqual(notees(), [["property", "estimation_updated", "estimation_requests", ID], ["property", "photos_saved", "properties", ID], ["settings", "site_refreshed", "settings", null]]);
  // 30 dec. 2026 : la ligne est aussi au journal des actions ; une autre origine est refusee, sans ligne.
  const lignes = () => (db.tables.bo_audit_log ?? []).filter((l) => l.action === "site_refreshed").length;
  assert.equal(lignes(), 1);
  assert.equal((await actualiser.POST(req({}, { origin: "http://autre.test" }))).status, 403);
  assert.equal(lignes(), 1);
});
await test("C13 : une estimation saisie a la main laisse une ligne", async () => {
  semer();
  const { RAISONS } = await import("../lib/estimation/tarifs-visite");
  assert.equal((await estimations.POST(req({ delaiVente: RAISONS[0], price_mid: 500000 }))).status, 200);
  assert.deepEqual(notees().map((l) => l.slice(0, 3)), [["property", "estimation_updated", "estimation_requests"]]);
});

const synchro = async (biens: Ligne[]) => {
  let page = 0;
  db.external = ((url: URL) => (url.hostname.includes("apimo") ? Response.json({ response: ++page === 1 ? biens : [] }) : undefined)) as never;
  const r = await apimo.GET(new Request("http://site.test/api/cron/apimo-sync", { headers: { authorization: `Bearer ${SECRET}` } }));
  return { statut: r.status, texte: await r.text(), appels: page };
};
const BIEN_APIMO = { id: 1, step: { id: 1 }, status: { active: true }, city: { name: "Mamer" }, price: { value: 1 }, comments: [{ language: "fr", title: "Maison", comment: "Texte" }], pictures: [] };
await test("D13, I78 : la liste des biens archives illisible arrete la synchronisation avant toute ecriture", async () => {
  Object.assign(process.env, { APIMO_PROVIDER_ID: "0", APIMO_TOKEN: "x", APIMO_AGENCY_ID: "0" });
  semer();
  panne.tables.add("properties");
  const r = await synchro([BIEN_APIMO]);
  assert.equal(r.statut, 503);
  assert.equal(r.appels, 0);
  assert.equal(db.tables.properties.length, 1);
});
await test("D13 : une erreur de la base n'est jamais recopiee dans la reponse", async () => {
  semer();
  const suite = globalThis.fetch;
  globalThis.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
    if (String(i).includes("/rest/v1/properties") && init?.method === "POST") return Response.json({ code: "23505", message: "Key (title)=(Texte de Paul Exemple) already exists" }, { status: 409 });
    return suite(i, init);
  }) as typeof fetch;
  try {
    const r = await synchro([BIEN_APIMO]);
    assert.doesNotMatch(r.texte, /Paul Exemple/);
    assert.match(r.texte, /23505/);
  } finally {
    globalThis.fetch = suite;
  }
  db.external = ((url: URL) => (url.hostname.includes("apimo") ? new Response("<p>Paul Exemple</p>", { status: 500 }) : undefined)) as never;
  const r = await apimo.GET(new Request("http://site.test/api/cron/apimo-sync", { headers: { authorization: `Bearer ${SECRET}` } }));
  assert.equal(r.status, 502);
  assert.doesNotMatch(await r.text(), /Paul Exemple/);
});
await test("D22 : les essais d'un faux secret de purge sont limites ; le bon secret passe toujours", async () => {
  as("anonymous");
  const appel = (s: string) => purge.POST(req({ path: "/fr/x" }, { "x-revalidate-secret": s, "x-forwarded-for": "203.0.113.61" }));
  const codes: number[] = [];
  for (let i = 0; i < 40; i++) codes.push((await appel(`faux-${i}`)).status);
  assert.equal(codes[0], 403);
  assert.equal(codes.at(-1), 429);
  assert.equal((await appel(process.env.REVALIDATE_SECRET!)).status, 200);
  as("admin");
});
await test("C9, I22 : plus de route desactivee dans le depot", () => {
  assert.equal(existsSync(join(import.meta.dirname, "..", "app/api/admin/performance/bundle/route.ts.disabled")), false);
});

console.log(`\n${reussis} reussis, ${rates} echoues`);
process.exit(rates ? 1 : 0);
