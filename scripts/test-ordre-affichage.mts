// Ordre d'affichage des biens (21 dec. 2026), sans reseau, donnees fictives :
// regle de tri, lecture du site (accueil, « Nos biens », off-market), table
// absente, action serveur de l'admin (refus, controle des entrees, ecriture).
// Lancement : TESTS_SANS_RESEAU=1 node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-ordre-affichage.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { LIMITE_ACCUEIL, MAX_ORDRE, appliquerOrdre, lignesValides, type ElementOrdre, type LigneOrdre } from "../lib/ordre-affichage";

const root = join(import.meta.dirname, "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");
let pass = 0;
const test = async (nom: string, fn: () => unknown) => {
  await fn();
  pass++;
  console.log(`PASS ${nom}`);
};

type Bien = ElementOrdre & Record<string, unknown>;
const jour = (n: number) => `2026-01-${String(n).padStart(2, "0")}T00:00:00Z`;
const b = (n: number, o: Partial<Bien> = {}): Bien => ({ id: `b${n}`, source: "bien", created_at: jour(n), transaction: "sale", ...o });
const pos = (...cles: string[]): LigneOrdre[] => cles.map((c, i) => ({ source: c.startsWith("o") ? "offmarket" : "bien", item_id: c, position: i + 1 }));
const ids = (l: { id: string }[]) => l.map((e) => e.id);

// ------------------------------------------------------------- regle de tri
await test("sans positions : les plus recents en premier", () => {
  assert.deepEqual(ids(appliquerOrdre([], [b(1), b(3), b(2)])), ["b3", "b2", "b1"]);
});
await test("positions partielles : non places d'abord (recents), puis les places", () => {
  assert.deepEqual(ids(appliquerOrdre(pos("b1", "b3"), [b(1), b(2), b(3), b(4)])), ["b4", "b2", "b1", "b3"]);
});
await test("nouveau bien : en tete d'une liste entierement placee", () => {
  assert.deepEqual(ids(appliquerOrdre(pos("b2", "b1"), [b(1), b(2), b(9)])), ["b9", "b2", "b1"]);
});
await test("vendus et loues apres les disponibles, meme places en tete", () => {
  const l = [b(1, { status_banner: "sold" }), b(2), b(3, { transaction: "rent", status_banner: "rented" }), b(4, { status_banner: "under_compromise" })];
  assert.deepEqual(ids(appliquerOrdre(pos("b1", "b3", "b2", "b4"), l)), ["b2", "b4", "b1", "b3"]);
  assert.deepEqual(ids(appliquerOrdre(pos("b1", "b2"), [b(1, { banner: { kind: "sold" } }), b(2)])), ["b2", "b1"], "bandeau deja calcule (accueil)");
});
await test("fusion bien et off-market : meme identifiant, deux sources distinctes", () => {
  const l = [b(1, { id: "x" }), b(2, { id: "x", source: "offmarket" })];
  const r = appliquerOrdre([{ source: "bien", item_id: "x", position: 1 }, { source: "offmarket", item_id: "x", position: 2 }], l);
  assert.deepEqual(r.map((e) => e.source), ["bien", "offmarket"]);
});
await test("off-market : biens places, puis champ « ordre » de la fiche, puis date", () => {
  const o = (n: number, display_order: number | null) => b(n, { id: `o${n}`, source: "offmarket", display_order });
  const l = [o(1, 100), o(2, 5), o(3, 100), o(4, null), o(5, 1), o(6, 200)];
  assert.deepEqual(ids(appliquerOrdre(pos("o6", "o1"), l, "offmarket")), ["o6", "o1", "o5", "o2", "o3", "o4"]);
  assert.deepEqual(ids(appliquerOrdre([], l, "offmarket")), ["o5", "o2", "o3", "o1", "o6", "o4"], "aucune position : champ « ordre », puis date");
});
await test("table absente : liste rendue a l'identique", () => {
  const l = [b(1, { status_banner: "sold" }), b(3), b(2)];
  assert.deepEqual(appliquerOrdre(null, l), l);
});
await test("date absente ou illisible : aucun plantage, place apres les dates connues", () => {
  assert.deepEqual(ids(appliquerOrdre([], [b(1, { created_at: null }), b(2, { created_at: "?" }), b(3)])), ["b3", "b1", "b2"]);
});

// --------------------------------------------------------- lecture du site
const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const bien = (n: number, o: Record<string, unknown> = {}) => ({
  id: UUID(n), slug: `bien-exemple-${n}`, title_fr: `Bien Exemple ${n}`, city: "Ville Exemple", country: "Luxembourg", transaction: "sale", property_type: "maison",
  price: null, is_published: true, is_featured: true, created_at: jour(n), property_images: [], ...o,
});
const offm = (n: number, o: Record<string, unknown> = {}) => ({
  id: UUID(n), reference: `OFF-EXEMPLE-${n}`, title: `Bien Exemple ${n}`, city_label: "Ville Exemple", city_anonymized: "Ville Exemple", is_published: true, status: "published",
  is_coup_de_coeur: true, display_order: n, created_at: jour(n), ...o,
});
const db = installFakeSupabase({
  properties: [1, 2, 3, 4, 5, 6, 7].map((n) => bien(n)),
  properties_offmarket: [offm(11), offm(12)],
  properties_offmarket_public: [offm(11), offm(12)],
  ordre_affichage: [],
});
const data = await import("../lib/data");
const { enregistrerOrdre, reinitialiserOrdre } = await import("../app/admin/properties/ordre/actions");
const { chargerOrdre } = await import("../lib/admin/ordre-affichage");
const { runSearch } = await import("../lib/search/engine");
const { searchFromParams } = await import("../lib/search/url");
const { createSupabaseServerClient } = await import("@/lib/supabase-ssr-server");
const n = (l: { id: string }[]) => l.map((e) => Number(e.id.slice(-2)));
const ligne = (source: "bien" | "offmarket", num: number, position: number): LigneOrdre => ({ source, item_id: UUID(num), position });
const placer = (liste: string, l: LigneOrdre[]) => (db.tables.ordre_affichage = [...(db.tables.ordre_affichage ?? []).filter((r) => r.liste !== liste), ...l.map((x) => ({ liste, ...x }))]);

await test("table absente : accueil, « Nos biens » et off-market gardent l'ordre actuel, sans erreur affichee", async () => {
  db.missing.add("ordre_affichage");
  const journal: unknown[] = [];
  const origine = console.error;
  console.error = (...a: unknown[]) => void journal.push(a);
  try {
    assert.deepEqual(n(await data.fetchHomeFeatured()), [12, 11, 7, 6, 5, 4]);
    const l = await data.fetchPropertiesForListing();
    assert.deepEqual([n(l.properties), l.manuel], [n(await data.fetchAllPropertiesWithCover()), false]);
    assert.deepEqual(n(await data.fetchPublishedProperties()), [7, 6, 5, 4, 3, 2, 1]);
    assert.deepEqual(n(await data.fetchOffmarketListOrdonnee()), [11, 12], "display_order, comme avant");
  } finally {
    console.error = origine;
    db.missing.delete("ordre_affichage");
  }
  assert.deepEqual(journal, []);
});
await test("accueil : fusion bien et off-market, limite de 6, bien ancien place en tete", async () => {
  placer("accueil", [ligne("bien", 1, 1), ligne("offmarket", 11, 2), ligne("bien", 2, 3), ligne("bien", 3, 4), ligne("bien", 4, 5), ligne("bien", 5, 6), ligne("bien", 6, 7), ligne("bien", 7, 8)]);
  const r = await data.fetchHomeFeatured();
  assert.equal(r.length, LIMITE_ACCUEIL);
  assert.deepEqual(n(r), [12, 1, 11, 2, 3, 4], "12 jamais place : en premier");
  assert.ok(!("source" in r[0]), "aucun champ interne envoye a la page");
});
await test("accueil : un bien vendu place en tete passe apres les disponibles", async () => {
  Object.assign(db.tables.properties[0], { status_banner: "sold" });
  const r = await data.fetchHomeFeatured(20);
  assert.equal(n(r).at(-1), 1);
  Object.assign(db.tables.properties[0], { status_banner: null });
});
await test("« Nos biens » : ordre choisi garde tel quel, meme etranger ou location en tete ; une recherche garde ses regles", async () => {
  Object.assign(db.tables.properties[2], { country: "France", transaction: "rent" });
  placer("biens", [ligne("bien", 3, 1), ...[1, 2, 4, 5, 6, 7].map((x, i) => ligne("bien", x, i + 2))]);
  const { properties, manuel } = await data.fetchPropertiesForListing();
  assert.equal(manuel, true);
  const c = searchFromParams({}).criteria;
  assert.deepEqual(n(runSearch(properties, c, { ordreManuel: true }).main), [3, 1, 2, 4, 5, 6, 7]);
  assert.equal(n(runSearch(properties, c).main).at(-1), 3, "sans ordre choisi : Luxembourg et ventes d'abord");
  const tx = searchFromParams({ transaction: "sale" }).criteria;
  assert.deepEqual(n(runSearch(properties, tx, { ordreManuel: true }).main), [1, 2, 4, 5, 6, 7], "filtre toujours applique");
});
await test("page off-market triee avec sa liste", async () => {
  // Champ « ordre » : 13 avant 11 et 12 ; 14 et 15 a egalite, le plus recent d'abord.
  const extra = [offm(13, { display_order: 1 }), offm(14, { display_order: 50 }), offm(15, { display_order: 50 })].map((r) => ({ ...r, is_coup_de_coeur: false }));
  for (const t of ["properties_offmarket", "properties_offmarket_public"]) db.tables[t].push(...extra);
  as("admin");
  const sb = (await createSupabaseServerClient()) as never;
  const memeOrdre = async (attendu: number[]) => {
    assert.deepEqual(n(await data.fetchOffmarketListOrdonnee()), attendu);
    const a = await chargerOrdre(sb, "offmarket");
    assert.ok(a.etat === "pret");
    assert.deepEqual(n(a.biens), attendu, "ecran admin : meme ordre que la page");
    assert.deepEqual(a.automatique.map((c) => Number(c.slice(-2))), [13, 11, 12, 15, 14]);
  };
  await memeOrdre([13, 11, 12, 15, 14]);
  placer("offmarket", [ligne("offmarket", 14, 1)]);
  await memeOrdre([14, 13, 11, 12, 15]);
  for (const t of ["properties_offmarket", "properties_offmarket_public"]) db.tables[t].splice(2);
  placer("offmarket", [ligne("offmarket", 12, 1), ligne("offmarket", 11, 2)]);
  assert.deepEqual(n(await data.fetchOffmarketListOrdonnee()), [12, 11]);
  assert.deepEqual(n(await data.fetchOffmarketList()), [11, 12], "les autres pages gardent leur liste");
});
await test("ecran admin : meme ordre que le site, bien depublie ignore, table absente signalee", async () => {
  as("admin");
  const sb = (await createSupabaseServerClient()) as never;
  const o = await chargerOrdre(sb, "accueil");
  assert.ok(o.etat === "pret");
  assert.deepEqual(n(o.biens), n(await data.fetchHomeFeatured(20)));
  placer("offmarket", [ligne("offmarket", 99, 1)]);
  const f = await chargerOrdre(sb, "offmarket");
  assert.ok(f.etat === "pret" && f.positions.length === 0);
  db.missing.add("ordre_affichage");
  assert.deepEqual(await chargerOrdre(sb, "biens"), { etat: "inactif" });
  db.missing.delete("ordre_affichage");
});

// ----------------------------------------------------------- action serveur
const lignes = [ligne("offmarket", 12, 1), ligne("bien", 7, 2)];
await test("refus : anonyme, compte hors liste, admin sans second facteur ; aucune lecture ni ecriture", async () => {
  for (const qui of ["anonymous", "stranger", "no_second_factor"] as const) {
    as(qui);
    db.calls.length = 0;
    const avant = JSON.stringify(db.tables.ordre_affichage);
    assert.equal((await enregistrerOrdre("accueil", lignes)).ok, false, qui);
    assert.equal((await reinitialiserOrdre("accueil")).ok, false, qui);
    assert.deepEqual(db.calls, [], qui);
    assert.equal(JSON.stringify(db.tables.ordre_affichage), avant, qui);
  }
});
await test("refus des entrees invalides, rien n'est ecrit", async () => {
  as("admin");
  const l = ligne("bien", 7, 1);
  const mauvaises: [string, unknown, unknown][] = [
    ["liste inconnue", "vedette", lignes],
    ["pas un tableau", "accueil", "tout"],
    ["liste vide", "accueil", []],
    ["position decimale", "accueil", [{ ...l, position: 1.5 }]],
    ["position en texte", "accueil", [{ ...l, position: "1" }]],
    ["position nulle", "accueil", [{ ...l, position: 0 }]],
    ["source inconnue", "accueil", [{ ...l, source: "autre" }]],
    ["off-market dans « Nos biens »", "biens", [ligne("offmarket", 12, 1)]],
    ["bien dans off-market", "offmarket", [l]],
    ["doublon", "accueil", [l, { ...l, position: 2 }]],
    ["identifiant suspect", "accueil", [{ ...l, item_id: "x,y)" }]],
    ["trop de lignes", "accueil", Array.from({ length: MAX_ORDRE + 1 }, (_, i) => ligne("bien", i + 1, i + 1))],
    ["identifiant inconnu", "accueil", [ligne("bien", 77, 1)]],
  ];
  const avant = JSON.stringify(db.tables.ordre_affichage);
  for (const [nom, liste, v] of mauvaises) assert.equal((await enregistrerOrdre(liste, v)).ok, false, nom);
  assert.equal((await reinitialiserOrdre("vedette")).ok, false);
  Object.assign(db.tables.properties[6], { is_published: false });
  assert.equal((await enregistrerOrdre("biens", [l])).ok, false, "bien non publie");
  Object.assign(db.tables.properties[6], { is_published: true, is_featured: false });
  assert.equal((await enregistrerOrdre("accueil", [l])).ok, false, "bien qui n'est pas a la une");
  Object.assign(db.tables.properties[6], { is_featured: true });
  assert.equal(JSON.stringify(db.tables.ordre_affichage), avant);
  assert.equal(lignesValides("accueil", [null]), null);
});
await test("admin : ordre remplace, lignes en trop retirees, autres listes intactes, journal ecrit, seules les pages concernees", async () => {
  as("admin");
  const biensAvant = JSON.stringify(db.tables.ordre_affichage.filter((r) => r.liste === "biens"));
  session.revalidated.length = 0;
  db.tables.bo_audit_log = [];
  assert.deepEqual(await enregistrerOrdre("accueil", lignes), { ok: true });
  assert.deepEqual(db.tables.ordre_affichage.filter((r) => r.liste === "accueil").map((r) => [r.source, r.item_id, r.position]).sort(), [["bien", UUID(7), 2], ["offmarket", UUID(12), 1]]);
  assert.equal(JSON.stringify(db.tables.ordre_affichage.filter((r) => r.liste === "biens")), biensAvant);
  assert.deepEqual(session.revalidated, ["/fr", "/en", "/de", "/admin/properties/ordre"]);
  assert.deepEqual(db.tables.bo_audit_log.map((r) => [r.action, r.target_id]), [["display_order_changed", "accueil"]]);
  session.revalidated.length = 0;
  assert.deepEqual(await enregistrerOrdre("biens", [ligne("bien", 7, 1)]), { ok: true });
  assert.deepEqual(session.revalidated, [`tag:${data.ORDRE_BIENS_TAG}`, "/admin/properties/ordre"]);
  session.revalidated.length = 0;
  assert.deepEqual(await enregistrerOrdre("offmarket", [ligne("offmarket", 11, 1)]), { ok: true });
  assert.deepEqual(session.revalidated, ["/fr/off-market", "/en/off-market", "/de/off-market", "/admin/properties/ordre"]);
});
await test("ordre automatique : positions de la liste effacees, et elle seule", async () => {
  assert.deepEqual(await reinitialiserOrdre("accueil"), { ok: true });
  assert.deepEqual([...new Set(db.tables.ordre_affichage.map((r) => r.liste))].sort(), ["biens", "offmarket"]);
  assert.equal(db.tables.bo_audit_log.at(-1)?.action, "display_order_deleted");
});
await test("table absente : l'action le dit en clair", async () => {
  db.missing.add("ordre_affichage");
  const r = await enregistrerOrdre("accueil", lignes);
  assert.ok(!r.ok && r.error === "Le tri n'est pas encore activé : la mise à jour de la base doit être appliquée.");
  db.missing.delete("ordre_affichage");
});

// ------------------------------------------------------- fichiers du projet
await test("SQL : rejouable, RLS, lecture publique, ecriture admin seule, aucune autre table touchee", () => {
  const sql = read("supabase/migrations/20261221_ordre_affichage.sql").replace(/--.*$/gm, "");
  for (const x of ["CREATE TABLE IF NOT EXISTS public.ordre_affichage", "ENABLE ROW LEVEL SECURITY", "PRIMARY KEY (liste, source, item_id)", "WITH CHECK (public.is_mapa_admin())", "GRANT SELECT ON public.ordre_affichage TO anon;"]) assert.ok(sql.includes(x), x);
  assert.ok(!/properties/.test(sql));
  assert.match(read("supabase/migrations/20261221_ordre_affichage_ROLLBACK.sql"), /DROP TABLE IF EXISTS public\.ordre_affichage;/);
});
await test("textes : memes cles en trois langues, sans tiret long", () => {
  const [fr, en, de] = ["fr", "en", "de"].map((l) => JSON.parse(read(`messages/${l}.json`)).admin_ordre as Record<string, string>);
  assert.deepEqual(Object.keys(en), Object.keys(fr));
  assert.deepEqual(Object.keys(de), Object.keys(fr));
  assert.ok(!/[–—]/.test(JSON.stringify([fr, en, de])));
  assert.equal(fr.limite_accueil, "Au-dessus : visibles sur l'accueil");
  assert.equal(fr.note_vendus, "Les biens vendus ou loués passent automatiquement après les biens disponibles.");
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`\n${pass} tests reussis`);
