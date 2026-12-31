// Stockage et tables (31 dec. 2026), controle permanent : chaque « bucket » cite
// par le code ou les SQL est connu, et aucun bucket public ne recoit un document
// de client ; les SQL 86 et 87 ne creent rien qui existe deja dans le depot.
// Lecture des fichiers du depot seulement : ni reseau ni base.
// Lancement : pnpm test:stockage
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { compteur } from "./test-helpers/compteur";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const fichiers = (d: string, re: RegExp) => (readdirSync(join(root, d), { recursive: true }) as string[]).filter((f) => re.test(f)).map((f) => `${d}/${f}`).filter((f) => statSync(join(root, f)).isFile());
const { test, fin } = compteur();

const code = ["app", "components", "lib"].flatMap((d) => fichiers(d, /\.(tsx?|mjs)$/));
const sqls = fichiers("supabase", /\.sql$/);
const sansCommentaires = (s: string) => s.replace(/^\s*--.*$/gm, "");

/**
 * Buckets du depot, public ou prive selon les SQL (80e_limites_des_espaces_de_fichiers.sql,
 * 09_nettoyage.sql). « documents » (prive) et « Documents » (public) sont deux espaces differents.
 */
const BUCKETS: Record<string, "public" | "prive"> = {
  documents: "prive",
  conformite: "prive",
  "offmarket-photos": "prive",
  "property-images": "public",
  "blog-covers": "public",
  Documents: "public",
  Logo: "public",
  Videos: "public",
  photos: "public",
};

type Citation = { nom: string; ou: string };
/** Noms ecrits en toutes lettres, avec « fichier:ligne ». */
function noms(liste: string[], motifs: RegExp[]): Citation[] {
  return liste.flatMap((f) => {
    const s = lire(f);
    return motifs.flatMap((re) => [...s.matchAll(re)].map((m) => ({ nom: m[1], ou: `${f}:${s.slice(0, m.index).split("\n").length}` })));
  });
}
const duCode = noms(code, [
  /\.storage\s*\.from\(\s*["']([^"']+)["']/g,
  /\b(?:\w*BUCKET\w*|ESPACE_\w+)\s*(?::\s*string\s*)?=\s*["']([^"']+)["']/g,
  /object\/(?:public|sign)\/([A-Za-z][\w-]*)\//g,
]);
const duSql = noms(sqls, [/bucket_id\s*=\s*'([^'<]+)'/g, /INSERT INTO storage\.buckets[^;]*?VALUES\s*\(\s*'([^']+)'/g]);
const liste = (c: Citation[]) => c.map((x) => `${x.nom} : ${x.ou}`).join("\n");

await test("buckets cites par le code et par les SQL : tous connus, public ou prive selon le depot", () => {
  assert.ok(duCode.length >= 4 && duSql.length >= 3, `trop peu de citations trouvees\n${liste(duCode)}\n${liste(duSql)}`);
  const inconnus = [...duCode, ...duSql].filter((x) => !(x.nom in BUCKETS));
  assert.equal(inconnus.length, 0, `\n${liste(inconnus)}`);
});

await test("documents de clients : jamais dans un bucket public", () => {
  // Tout fichier qui range ou lit un document de l'admin ou de la conformite.
  const clients = duCode.filter((x) => /documents|conformite|kyc|contrat|mandat/i.test(x.ou));
  assert.ok(clients.length >= 5, liste(clients));
  const publics = clients.filter((x) => BUCKETS[x.nom] === "public");
  assert.equal(publics.length, 0, `\n${liste(publics)}`);
  // L'espace public « Documents » (majuscule) n'est cite par aucun fichier du site.
  assert.equal(duCode.filter((x) => x.nom === "Documents").length, 0);
});

await test("public ou prive : la table du test dit la meme chose que le SQL 80e", () => {
  const s = lire("supabase/manual/80e_limites_des_espaces_de_fichiers.sql");
  const sql = [...s.matchAll(/^\s*\('([^']+)', '[^']+', (true|false)\)/gm)];
  assert.equal(sql.length, 6);
  for (const [, nom, pub] of sql) assert.equal(BUCKETS[nom], pub === "true" ? "public" : "prive", nom);
});

await test("SQL 86 et 87 : aucune table ni fonction deja creee par un autre SQL du depot", () => {
  const cree = (s: string) => [...sansCommentaires(s).matchAll(/CREATE (?:OR REPLACE )?(?:TABLE|FUNCTION|VIEW)(?: IF NOT EXISTS)? (?:public\.)?(\w+)/gi)].map((m) => m[1]);
  for (const f of ["supabase/manual/86_donnees_officielles_marche.sql", "supabase/manual/87_barometre_demande.sql"]) {
    const crees = new Set(cree(lire(f)));
    assert.ok(crees.size > 0, f);
    assert.deepEqual(sqls.filter((x) => x !== f).flatMap((x) => cree(lire(x)).filter((n) => crees.has(n)).map((n) => `${n} : ${x}`)), [], f);
  }
});

await fin();
