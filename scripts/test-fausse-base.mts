// La fausse base des controles filtre et trie comme la vraie (audit du 28 dec.
// 2026, H12) : un filtre ignore rendait vert un code qui lisait trop de lignes.
// Vrai client Supabase, base en memoire, donnees inventees, aucun reseau.
// Lancement : node --import tsx scripts/test-fausse-base.mts
import { strict as assert } from "node:assert";
import { createClient } from "@supabase/supabase-js";
import { FAKE_SUPABASE_URL, filtresRefuses, installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const db = installFakeSupabase({
  t: [
    { id: 1, nom: "Un", n: 9, le: "2026-12-01T10:00:00Z", vu: true, mots: ["a", "b"], x: { k: "v" }, s: "o1" },
    { id: 2, nom: "Deux", n: 10, le: "2026-12-01T10:30:00+01:00", vu: false, mots: ["b"], x: { k: "w" }, s: null },
    { id: 3, nom: "a,b", n: null, le: null, vu: null, mots: null, x: null, s: "o3" },
  ],
  p: [{ id: 1, e: [{ id: 8, r: 2 }, { id: 9, r: 1 }] }, { id: 2, e: [{ id: 7, r: 3 }] }],
});
const sb = createClient(FAKE_SUPABASE_URL, "cle-fictive", { auth: { persistSession: false } });
const T = () => sb.from("t").select("*");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- toutes les formes de requete du client
const ids = async (q: any): Promise<unknown[]> => {
  const { data, error } = await q;
  assert.equal(error, null, JSON.stringify(error));
  return (data as { id: number }[]).map((l) => l.id);
};
const vaut = async (cas: [unknown, number[]][]) => {
  for (const [i, [q, attendu]] of cas.entries()) assert.deepEqual(await ids(q), attendu, `cas ${i + 1}`);
};

await test("comparaisons : nombres par leur valeur (9 avant 10), dates par l'instant, valeur absente jamais rendue", () =>
  vaut([
    [T().eq("n", 10), [2]], [T().gt("n", 9), [2]], [T().gte("n", 9), [1, 2]], [T().lt("n", 10), [1]], [T().lte("n", 10), [1, 2]],
    [T().neq("n", 9), [2]], [T().not("n", "eq", 9), [2]], [T().lt("le", "2026-12-01T10:00:00Z"), [2]], [T().gte("le", "2026-12-01T09:45:00Z"), [1]],
  ]));
await test("is, in, like, ilike, tableaux et champs json", () =>
  vaut([
    [T().is("n", null), [3]], [T().not("n", "is", null), [1, 2]], [T().is("vu", true), [1]], [T().in("nom", ["a,b", "Un"]), [1, 3]], [T().not("id", "in", "(1,2)"), [3]],
    [T().like("nom", "U%"), [1]], [T().like("nom", "u%"), []], [T().ilike("nom", "u%"), [1]],
    [T().contains("mots", ["a"]), [1]], [T().overlaps("mots", ["b", "z"]), [1, 2]], [T().containedBy("mots", ["b"]), [2]], [T().contains("x", { k: "w" }), [2]], [T().eq("x->>k", "v"), [1]],
  ]));
await test("or et and, imbriques, avec un autre filtre : toujours appliques", () =>
  vaut([
    [T().or("n.eq.9,n.is.null"), [1, 3]], [T().or("and(n.gte.9,vu.is.false),nom.eq.\"a,b\""), [2, 3]], [T().or("n.eq.9,n.eq.10").eq("vu", false), [2]], [T().or("not.and(n.eq.9,vu.is.true),id.eq.1").is("s", null), [2]],
  ]));
await test("tri : plusieurs colonnes, valeurs absentes a la fin en montant et au debut en descendant ; pages", () =>
  vaut([
    [T().order("n"), [1, 2, 3]], [T().order("n", { ascending: false }), [3, 2, 1]], [T().order("n", { ascending: false, nullsFirst: false }), [2, 1, 3]],
    [T().order("vu", { nullsFirst: false }).order("id", { ascending: false }), [2, 1, 3]], [T().order("id").range(1, 1), [2]], [T().order("id", { ascending: false }).limit(1), [3]],
  ]));
await test("lignes jointes : tri et filtre sur la jointure ; « !inner » retire la ligne mere", async () => {
  const { data } = await sb.from("p").select("id,e(id,r)").order("r", { referencedTable: "e" });
  assert.deepEqual((data as unknown as { e: { id: number }[] }[]).map((l) => l.e.map((x) => x.id)), [[9, 8], [7]]);
  assert.deepEqual(await ids(sb.from("p").select("id,e(id)").eq("e.id", 7)), [1, 2]);
  assert.deepEqual(await ids(sb.from("p").select("id,e!inner(id)").eq("e.id", 7)), [2]);
});
await test("modification et effacement : seulement les lignes du filtre", async () => {
  await sb.from("t").update({ s: "modifie" }).or("n.eq.9,n.eq.11");
  assert.deepEqual(db.tables.t.map((l) => l.s), ["modifie", null, "o3"]);
  await sb.from("t").delete().lt("n", 10);
  assert.deepEqual(db.tables.t.map((l) => l.id), [2, 3]);
});
await test("filtre inconnu : la requete echoue et le controle le sait, meme si le code avale l'erreur", async () => {
  const { data, error } = await T().filter("nom", "fts", "deux");
  assert.ok(error && !data);
  await T().or("nom.fts.deux");
  // Le client Supabase reessaie plusieurs fois : chaque filtre compte une fois.
  assert.deepEqual([...new Set(filtresRefuses())],["fts", "or(nom.fts.deux)"]);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
