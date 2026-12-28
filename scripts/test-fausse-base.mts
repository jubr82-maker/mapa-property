// La fausse base des controles filtre et trie comme la vraie (audit du 28 dec.
// 2026, H12) : un filtre ignore rendait vert un code qui lisait trop de lignes.
// Vrai client Supabase, base en memoire, donnees inventees, aucun reseau.
// Lancement : node --import tsx scripts/test-fausse-base.mts
import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { colonneAcceptee, colonnesDuDepot, EXCEPTIONS, HORS_DEPOT, lireColonnes } from "./test-helpers/colonnes-sql";
import { colonnesRefusees, FAKE_SUPABASE_URL, filtresRefuses, installFakeSupabase } from "./test-helpers/fake-supabase";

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
await test("colonnes : lues dans les fichiers SQL du depot ; aucune liste pour les tables creees hors du depot", async () => {
  const lues = lireColonnes([
    "CREATE TABLE IF NOT EXISTS public.a (\n  id uuid PRIMARY KEY, -- cle, unique\n  n numeric(10,2) DEFAULT 0,\n  CONSTRAINT x CHECK (n > 0),\n  UNIQUE (id, n)\n);\nCREATE TABLE b (LIKE public.a);\nCREATE TABLE leads (id uuid);",
    "ALTER TABLE public.a ADD COLUMN IF NOT EXISTS c text, ADD COLUMN d int;\nALTER TABLE public.inconnue ADD COLUMN z text;\nDO $$ BEGIN FOREACH t IN ARRAY ARRAY['a','b'] LOOP EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS e text', t); END LOOP; END $$;",
  ]);
  assert.deepEqual([...lues].map(([t, c]) => [t, [...c]]), [["a", ["id", "n", "c", "d", "e"]]]);
  const depot = colonnesDuDepot();
  assert.ok(depot.size >= 60, `${depot.size} tables`);
  assert.deepEqual(HORS_DEPOT.filter((t) => depot.has(t)), []);
  const racine = join(import.meta.dirname, "..");
  for (const [f, { colonnes, raison }] of Object.entries(EXCEPTIONS)) {
    assert.ok(existsSync(join(racine, f)) && raison.length > 20, f);
    // Une exception devenue inutile (colonne creee depuis) est a retirer.
    for (const c of colonnes) assert.ok(depot.has(c.split(".")[0]) && !depot.get(c.split(".")[0])!.has(c.split(".")[1]), `${f} : ${c}`);
    assert.ok(colonneAcceptee(...(colonnes[0].split(".") as [string, string]), join(racine, f)) && !colonneAcceptee("crm_contacts", "colonne_fausse", join(racine, f)), f);
  }
  console.log(`     ${depot.size} tables verifiees ; non verifiees : ${HORS_DEPOT.join(", ")} ; exceptions : ${Object.entries(EXCEPTIONS).map(([f, e]) => `${f} (${e.colonnes.join(", ")})`).join(", ")}`);
});
await test("colonne inconnue : refusee partout ou elle est citee, meme code que la vraie base, et le controle entier le sait", async () => {
  const C = () => sb.from("crm_contacts");
  const lectures = [C().select("id,colonne_fausse"), C().select("*").eq("colonne_fausse", 1), C().select("id").order("colonne_fausse"), C().select("id").or("id.eq.1,and(colonne_fausse.is.null,id.eq.2)"), C().select("autre:colonne_fausse"), sb.from("crm_affaires").select("id,crm_contacts!inner(colonne_fausse)"), C().delete().eq("colonne_fausse", 1)];
  for (const [i, q] of lectures.entries()) assert.equal((await q).error?.code, "42703", `lecture ${i + 1}`);
  assert.equal((await C().insert({ colonne_fausse: 1 })).error?.code, "PGRST204");
  assert.equal((await C().update({ colonne_fausse: 1 }).eq("id", "1")).error?.code, "PGRST204");
  assert.equal(db.tables.crm_contacts?.length ?? 0, 0);
  assert.deepEqual([...new Set(colonnesRefusees())], ["crm_contacts.colonne_fausse"]);
  await C().insert({ type_contact: "societe" });
  assert.deepEqual(Object.keys(db.tables.crm_contacts[0]).sort(), ["id", "type_contact"], "la fausse base n'ajoute pas created_at a une table qui ne l'a pas");
  assert.equal((await C().select("id,ref:reference,crm_affaires(id)").or("email.is.null,id.eq.1").order("id")).error, null);
  assert.equal((await sb.from("leads").select("colonne_fausse")).error, null, "table hors du depot : non verifiee");
  assert.deepEqual(colonnesRefusees(), []);
});
await test("1 000 lignes au plus par lecture, avec ou sans limite ; le compte reste entier ; les pages lisent tout", async () => {
  db.tables.gros = Array.from({ length: 1203 }, (_, i) => ({ id: i }));
  const G = () => sb.from("gros").select("*", { count: "exact" });
  assert.deepEqual([(await G()).data?.length, (await G()).count, (await G().limit(5000)).data?.length, (await G().range(1000, 1999)).data?.length, (await G().limit(3)).data?.length], [1000, 1203, 1000, 203, 3]);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
