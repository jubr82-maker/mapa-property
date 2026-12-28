// Audit du 28 dec. 2026, lot 8 : I81 (avis de valeur calcule sans les reglages
// de Julien pendant une panne), I91 (lectures dont l'erreur etait ignoree),
// IA92 (reglages changes a moitie sans trace), delai de recordFormEvent.
// Fausse base, donnees inventees. Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-avis-donnees.mts
import { as, session } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
const db = installFakeSupabase({});
db.unique.estimation_avis = "estimation_id";
const journal: Record<string, unknown>[] = [];
db.rpc.security_journal_add = (a) => {
  journal.push(a);
  return null;
};
const panne = installerPanneLecture();
/** Ecriture refusee sur une table, a partir de la n-ieme. */
let refus: { table: string; apres: number } | null = null;
let bloque = false;
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (bloque && url.includes("/form_events")) {
    return new Promise((_, refuser) => init?.signal?.addEventListener("abort", () => refuser(init.signal!.reason)));
  }
  if (refus && init?.method === "POST" && url.includes(`/rest/v1/${refus.table}?`) && refus.apres-- <= 0) {
    return new Response(JSON.stringify({ code: "57014", message: "panne" }), { status: 500, headers: { "content-type": "application/json" } });
  }
  return suite(input, init);
}) as typeof fetch;

const D = await import("../lib/estimation/avis-donnees");
const S = await import("../lib/estimation/avis-serveur");
const { changerReglagesAction } = await import("../app/admin/reglages-prix/actions");
const Reglages = (await import("../app/admin/reglages-prix/page")).default;
const Fiche = (await import("../app/admin/estimations/[id]/page")).default;
const { supabaseService } = await import("../lib/supabase-service");
const { recordFormEvent } = await import("../lib/pilotage/form-events");
const { AvisDeValeur } = await import("../app/admin/estimations/[id]/AvisDeValeur");
as("admin");

type Element = { props: Record<string, unknown> };
const tousPar = (v: unknown, filtre: (type: unknown) => boolean, vus = new Set<unknown>()): Element[] => {
  if (!v || typeof v !== "object" || vus.has(v)) return [];
  vus.add(v);
  const ici = filtre((v as { type?: unknown }).type) ? [v as Element] : [];
  return [...ici, ...(Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).flatMap((x) => tousPar(x, filtre, vus))];
};
const illisibles = (v: unknown) => tousPar(v, (t) => typeof t === "function" && t.name === "LectureImpossible").length;

const ID = "00000000-0000-4000-8000-000000008810";
const bien = { type: "appartement", commune: "Steinfort", livingSurface: 85, condition: "good", lift: true, replyLang: "fr", delaiVente: "3_mois" };
const demande = { id: ID, created_at: "2026-11-06T10:00:00Z", contact_name: "Personne Inventee", contact_email: "exemple810@domaine-test.lu", consent: true, locale: "fr", inputs: bien, client_output: { price_low: 0, price_mid: 0, price_high: 0, confidence: "LOW" }, internal_output: null, status: "new" };
const vider = () => {
  panne.tables.clear();
  refus = null;
  db.missing.clear();
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  Object.assign(db.tables, { estimation_requests: [{ ...demande }], estimation_avis: [], reglages_prix: [{ genre: "commune", cle: "Steinfort", valeur: -7 }], reglages_prix_historique: [], prix_officiels_imports: [], prix_officiels_lignes: [] });
  session.revalidated.length = 0;
};
const sb = supabaseService();
const ranger = () => D.preparerEtRanger(sb, ID, bien, "fr", new Date(demande.created_at));

await test("I81 : base saine, l'avis est range avec l'ajustement de Julien", async () => {
  vider();
  assert.equal(await ranger(), true);
  assert.equal((db.tables.estimation_avis[0].avis as { ajustement: number }).ajustement, -7);
});
for (const table of ["reglages_prix", "prix_officiels_imports"]) {
  await test(`I81 : ${table} illisible, aucun avis range`, async () => {
    vider();
    panne.tables.add(table);
    assert.equal(await ranger(), false);
    assert.equal(db.tables.estimation_avis.length, 0);
  });
  await test(`I81 : ${table} illisible, aucun avis montre ni envoyable, la fiche le dit`, async () => {
    vider();
    panne.tables.add(table);
    assert.equal((await S.chargerDossier(sb, ID))?.avis, null);
    const p = await Fiche({ params: Promise.resolve({ id: ID }) });
    assert.equal(tousPar(p, (t) => t === AvisDeValeur).length, 0);
    assert.ok(illisibles(p) >= 1);
  });
}
await test("I81 : avis deja en base illisible : jamais remplace a l'ecran par un nouveau calcul", async () => {
  vider();
  await ranger();
  panne.tables.add("estimation_avis");
  assert.equal((await S.chargerDossier(sb, ID))?.avis, null);
});
await test("I81 : SQL 70 absent : reglages d'origine, comme avant", async () => {
  vider();
  for (const t of ["reglages_prix", "prix_officiels_imports", "estimation_avis"]) db.missing.add(t);
  const d = await S.chargerDossier(sb, ID);
  assert.ok(d?.avis);
  assert.equal(d.disponible, false);
});
await test("I91 : la page des reglages dit la panne au lieu des valeurs d'origine", async () => {
  const page = async (partie: string) => Reglages({ searchParams: Promise.resolve({ partie }) });
  vider();
  assert.equal(illisibles(await page("communes")), 0);
  for (const [table, partie] of [["reglages_prix", "criteres"], ["prix_officiels_imports", "communes"], ["prix_officiels_imports", "import"], ["reglages_prix_historique", "historique"], ["estimation_avis", "criteres"]]) {
    vider();
    panne.tables.add(table);
    assert.ok(illisibles(await page(partie)) >= 1, `${table} ${partie}`);
  }
});
await test("IA92 : echec au milieu : ce qui a change est au journal et l'ecran est rafraichi", async () => {
  vider();
  refus = { table: "reglages_prix", apres: 1 };
  const r = await changerReglagesAction([{ genre: "commune", cle: "Steinfort", valeur: 1 }, { genre: "commune", cle: "Mamer", valeur: 2 }], "essai");
  assert.deepEqual(r, { ok: false, erreur: "partiel" });
  assert.equal(journal.filter((l) => l.p_action === "settings").length, 1, JSON.stringify(journal));
  assert.ok(session.revalidated.length > 0);
});
await test("recordFormEvent : une base muette n'attend pas plus de 3 secondes", async () => {
  vider();
  bloque = true;
  const debut = Date.now();
  const fini = await Promise.race([recordFormEvent("contact", "ok", 200).then(() => true), new Promise((f) => setTimeout(() => f(false), 3000))]);
  bloque = false;
  assert.ok(fini, `toujours en attente apres ${Date.now() - debut} ms`);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
