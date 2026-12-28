// Audit du 28 decembre 2026, lot 6 : espaces de stockage prives (E1, E4, E5, E8).
// Sans reseau, sans base, sans fichier de cles : les SQL du projet sont relus
// dans l'ordre et rejoues sur un petit modele en memoire des espaces
// (storage.buckets) et des regles (storage.objects).
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-stockage.mts
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};

// ---------------------------------------------------------------------------
// Modele en memoire
// ---------------------------------------------------------------------------
type Regle = { commande: string; texte: string };
type Etat = { espaces: Map<string, boolean>; regles: Map<string, Regle> };

/** Retire les commentaires SQL sans toucher aux textes entre apostrophes. */
function sansCommentaires(sql: string): string {
  let out = "";
  for (let i = 0; i < sql.length; ) {
    if (sql[i] === "'") {
      let j = i + 1;
      while (j < sql.length && (sql[j] !== "'" || sql[j + 1] === "'")) j += sql[j] === "'" ? 2 : 1;
      out += sql.slice(i, j + 1);
      i = j + 1;
    } else if (sql.startsWith("--", i)) {
      const j = sql.indexOf("\n", i);
      i = j === -1 ? sql.length : j;
    } else if (sql.startsWith("/*", i)) {
      const j = sql.indexOf("*/", i);
      i = j === -1 ? sql.length : j + 2;
    } else out += sql[i++];
  }
  return out;
}

const NOM = String.raw`("[^"]+"|[a-z_][\w]*)`;
const ORDRES = new RegExp(
  [
    String.raw`(?<creer>CREATE POLICY ${NOM}\s+ON storage\.objects\b[^;]*;)`,
    String.raw`(?<changer>ALTER POLICY ${NOM}\s+ON storage\.objects\b[^;]*;)`,
    String.raw`(?<retirer>DROP POLICY (?:IF EXISTS )?${NOM}\s+ON storage\.objects\b)`,
    String.raw`(?<retirerA>bloc_a_drop\('storage',\s*'objects',\s*'[^']+'\))`,
    String.raw`(?<espace>INSERT INTO storage\.buckets\b[^;]*;)`,
    String.raw`(?<regler>UPDATE storage\.buckets SET public = (?:true|false) WHERE id = '[^']+')`,
  ].join("|"),
  "gi",
);

function rejouer(etat: Etat, sql: string): void {
  for (const m of sansCommentaires(sql).matchAll(ORDRES)) {
    const g = m.groups!;
    const nom = (/POLICY (?:IF EXISTS )?("[^"]+"|\w+)/i.exec(m[0])?.[1] ?? "").replaceAll('"', "");
    if (g.creer) {
      assert.ok(!etat.regles.has(nom), `regle ${nom} creee deux fois sans etre retiree`);
      etat.regles.set(nom, { commande: (/\bFOR (ALL|SELECT|INSERT|UPDATE|DELETE)\b/i.exec(m[0])?.[1] ?? "ALL").toUpperCase(), texte: m[0].slice(m[0].indexOf("storage.objects") + 15) });
    } else if (g.changer) {
      const r = etat.regles.get(nom);
      if (r) r.texte = m[0].slice(m[0].indexOf("storage.objects") + 15);
    } else if (g.retirer) etat.regles.delete(nom);
    else if (g.retirerA) etat.regles.delete(/'([^']+)'\)$/.exec(m[0])![1]);
    else if (g.espace) {
      const colonnes = /\(([^)]*)\)/.exec(m[0])![1].split(",").map((c) => c.trim());
      const maj = /DO UPDATE SET[^;]*public\s*=\s*(true|false|excluded\.public)/i.exec(m[0]);
      for (const t of m[0].slice(m[0].search(/VALUES|SELECT/i)).matchAll(/\(\s*('[^)]*)\)/g)) {
        const v = t[1].split(",").map((x) => x.trim());
        const id = v[colonnes.indexOf("id")].replaceAll("'", "");
        const ouvert = /^true$/i.test(v[colonnes.indexOf("public")] ?? "false");
        if (!etat.espaces.has(id) || maj) etat.espaces.set(id, maj && !/excluded/i.test(maj[1]) ? /^true$/i.test(maj[1]) : ouvert);
      }
    } else if (g.regler) etat.espaces.set(/id = '([^']+)'/i.exec(m[0])![1], /public = true/i.test(m[0]));
  }
}

/** Fichiers SQL dans l'ordre ou Julien les a lances (retours arriere exclus). */
function fichiersSql(): string[] {
  const liste = (d: string) => readdirSync(join(root, d)).filter((f) => f.endsWith(".sql") && !/ROLLBACK/i.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((f) => `${d}/${f}`);
  const manuel = liste("supabase/manual");
  return [
    ...liste("supabase/migrations"),
    ...manuel.filter((f) => /\/2026/.test(f)),
    ...liste("supabase/manual/execution"),
    ...liste("supabase/sql"),
    ...manuel.filter((f) => !/\/2026/.test(f)),
  ];
}

const ADMIN = /is_mapa_admin\(\)/i;

/** Regles qui laissent lire un espace prive a quelqu'un d'autre qu'un admin. */
function lecturesOuvertes(e: Etat): string[] {
  const out: string[] = [];
  for (const [nom, r] of e.regles) {
    if (r.commande !== "SELECT" && r.commande !== "ALL") continue;
    const cites = [...r.texte.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const prives = cites.filter((c) => e.espaces.get(c) === false);
    if (!/bucket_id/i.test(r.texte)) out.push(`${nom} : aucun espace precise`);
    else if (prives.length && !ADMIN.test(r.texte)) out.push(`${nom} : ${prives.join(", ")}`);
  }
  return out;
}

const etatApres = (fichiers: string[]): Etat => {
  const e: Etat = { espaces: new Map(), regles: new Map() };
  for (const f of fichiers) {
    try {
      rejouer(e, read(f));
    } catch (err) {
      throw new Error(`${f} : ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return e;
};

const SQL80 = "supabase/manual/80_fermer_lecture_documents.sql";
const PRIVES = ["conformite", "documents", "offmarket-photos"];

// ---------------------------------------------------------------------------
// E1 : aucune lecture publique d'un espace prive
// ---------------------------------------------------------------------------
await test("E1 : tous les SQL rejoues dans l'ordre, aucune lecture publique d'un espace prive", () => {
  const e = etatApres(fichiersSql());
  for (const p of PRIVES) assert.equal(e.espaces.get(p), false, `espace ${p} attendu, et prive`);
  assert.deepEqual(lecturesOuvertes(e), []);
});
await test("E1 : le controle voit bien la faille quand le SQL 80 est retire", () => {
  const e = etatApres(fichiersSql().filter((f) => f !== SQL80));
  assert.deepEqual(lecturesOuvertes(e), ["documents_storage_public_read : documents"]);
});
await test("E1 : le controle voit une regle sans espace, une regle pour tous et un espace rendu prive", () => {
  const e: Etat = { espaces: new Map(), regles: new Map() };
  rejouer(e, "INSERT INTO storage.buckets (id, name, public) VALUES ('a', 'a', true), ('b', 'b', false) ON CONFLICT (id) DO NOTHING; CREATE POLICY lire_a ON storage.objects FOR SELECT USING (bucket_id = 'a');");
  assert.deepEqual(lecturesOuvertes(e), []);
  rejouer(e, "UPDATE storage.buckets SET public = false WHERE id = 'a'; CREATE POLICY \"tout\" ON storage.objects FOR SELECT USING (true); CREATE POLICY b_connectes ON storage.objects FOR ALL USING (bucket_id = 'b' AND auth.role() = 'authenticated');");
  assert.deepEqual(lecturesOuvertes(e), ["lire_a : a", "tout : aucun espace precise", "b_connectes : b"]);
});
await test("E1 : l'admin garde l'ajout, la lecture et l'effacement dans « documents »", () => {
  const r = etatApres(fichiersSql()).regles.get("documents_storage_admin_write");
  assert.ok(r, "regle admin absente");
  assert.equal(r.commande, "ALL");
  assert.match(r.texte, /TO authenticated\s+USING \(bucket_id = 'documents' AND public\.is_mapa_admin\(\)\)\s+WITH CHECK \(bucket_id = 'documents' AND public\.is_mapa_admin\(\)\)/);
});
await test("E1 : SQL 80 en une transaction, relancable, avec verification et sans toucher l'espace public « Documents »", () => {
  const brut = read(SQL80);
  const sql = sansCommentaires(brut);
  assert.equal((sql.match(/^BEGIN;$/gm) ?? []).length, 1);
  assert.equal((sql.match(/^COMMIT;$/gm) ?? []).length, 1);
  assert.ok(sql.indexOf("SELECT controle") > sql.indexOf("COMMIT;"), "verification apres la transaction");
  assert.match(sql, /to_regprocedure\('public\.is_mapa_admin\(\)'\) IS NULL/);
  assert.match(sql, /to_regclass\('storage\.objects'\) IS NULL/);
  assert.ok(!/'Documents'/.test(sql), "l'espace public Documents ne doit pas etre cite");
  assert.ok(!/DELETE FROM|TRUNCATE|DROP TABLE/i.test(sql), "aucune donnee effacee");
  assert.match(brut, /RETOUR EN ARRIERE/);
  assert.ok(!/^\s*(--)?\s*CREATE POLICY[^;]*public_read/im.test(brut), "aucun retour arriere qui rouvre la lecture");
  const e = etatApres([...fichiersSql(), SQL80]);
  assert.deepEqual(lecturesOuvertes(e), [], "relancable");
});

// ---------------------------------------------------------------------------
// E1 : preuve par le code qu'aucun ecran ne lit « documents » sans cle serveur
// ---------------------------------------------------------------------------
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(join(root, dir))) {
    const p = join(dir, e);
    if (statSync(join(root, p)).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mjs|mts)$/.test(p)) out.push(p);
  }
  return out;
}
const code = [...walk("app"), ...walk("components"), ...walk("lib"), "proxy.ts", "next.config.ts"];
await test("E1 : seuls trois fichiers utilisent l'espace « documents », aucun par un lien public", () => {
  const usage = code.filter((f) => /storage\s*\.from\(\s*["']documents["']|(?:toSignedUrl|createSignedFileUrl|extractStoragePath|sbUrl)\(\s*["']documents["']/.test(read(f))).sort();
  assert.deepEqual(usage, ["app/admin/documents/actions.ts", "app/admin/documents/page.tsx", "lib/documents/remove-document-file.ts"]);
  const liens = code.filter((f) => /object\/public\/documents\//.test(read(f)));
  assert.deepEqual(liens, []);
  // Page admin : lien signe par la cle du serveur, jamais l'adresse enregistree.
  assert.match(read("app/admin/documents/page.tsx"), /signed_url: await toSignedUrl\("documents", doc\.file_url\)/);
  assert.ok(!/\.file_url|\{[^}]*\bfile_url\b[^}]*\}\s*[=:)]/.test(read("components/admin/DocumentsManager.tsx").replace(/^\s*\/\/.*$/gm, "")), "l'ecran n'affiche pas file_url");
  // Effacement : cle du serveur. Ajout : session de l'admin (regle gardee).
  assert.match(read("lib/documents/remove-document-file.ts"), /const service = supabaseService\(\)/);
  const actions = read("app/admin/documents/actions.ts");
  assert.deepEqual([...actions.matchAll(/\.from\("documents"\)\s*\.(upload|download|list|createSignedUrl|getPublicUrl)\(/g)].map((m) => m[1]), ["upload", "getPublicUrl"]);
});

// ---------------------------------------------------------------------------
// E8 : un lien signe refuse ne rend jamais l'adresse permanente
// ---------------------------------------------------------------------------
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://base-inventee.supabase.co";
// Valeurs tirees au hasard a chaque passage : aucune cle dans ce fichier.
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = randomUUID();
process.env.SUPABASE_SERVICE_ROLE_KEY = randomUUID();
const adresse = "https://base-inventee.supabase.co/storage/v1/object/public/documents/exemple.pdf";
const vraiFetch = globalThis.fetch;
await test("E8 : signature en echec ou adresse inattendue, aucun lien rendu", async () => {
  const { toSignedUrl } = await import("../lib/storage-signed-url");
  try {
    globalThis.fetch = (async () => new Response(JSON.stringify({ message: "refus" }), { status: 400, headers: { "content-type": "application/json" } })) as typeof fetch;
    assert.equal(await toSignedUrl("documents", adresse), null, "signature refusee");
    assert.equal(await toSignedUrl("documents", "https://ailleurs.invalid/x.pdf"), null, "adresse hors de l'espace");
    assert.equal(await toSignedUrl("documents", null), null);
    globalThis.fetch = (async () => new Response(JSON.stringify({ signedURL: "/object/sign/documents/exemple.pdf?token=t" }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
    assert.match(String(await toSignedUrl("documents", adresse)), /\/object\/sign\/documents\/exemple\.pdf/);
  } finally {
    globalThis.fetch = vraiFetch;
  }
});

// ---------------------------------------------------------------------------
// E4 : le controle de fuite de chaque jour regarde tous les espaces prives
// ---------------------------------------------------------------------------
await test("E4 : un fichier visible dans un des trois espaces prives met le controle au rouge", async () => {
  const { controleEspaceConformite } = await import("../lib/security/controle-fuite");
  const opts = { url: "https://base-inventee.supabase.co", cle: randomUUID() };
  const faux = (ouvert: string | null) => (async (input: string | URL | Request) => {
    const u = typeof input === "string" || input instanceof URL ? String(input) : input.url;
    const espace = decodeURIComponent(u.split("/object/list/")[1] ?? "");
    vus.add(espace);
    return new Response(JSON.stringify(espace === ouvert ? [{ name: "exemple.pdf", id: "x" }] : []), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const vus = new Set<string>();
  const vert = await controleEspaceConformite({ ...opts, fetcher: faux(null) });
  assert.equal(vert.etat, "vert");
  assert.deepEqual([...vus].sort(), PRIVES);
  for (const p of PRIVES) {
    const r = await controleEspaceConformite({ ...opts, fetcher: faux(p) });
    assert.equal(r.etat, "rouge", p);
    assert.deepEqual(r.objets, [p]);
  }
});

// ---------------------------------------------------------------------------
// E5 : le tableau du SQL 02 ne presente plus une lecture ouverte comme voulue
// ---------------------------------------------------------------------------
await test("E5 : SQL 02, lecture ouverte d'un espace prive ou sans espace = A FAIRE, avant la ligne INFO", () => {
  const sql = sansCommentaires(read("supabase/manual/execution/02_bloc_A.sql")).replace(/\s+/g, " ");
  const stricte = sql.indexOf("WHEN p.cmd = 'SELECT' AND p.schemaname = 'storage' AND p.cond NOT ILIKE '%is_mapa_admin%' AND (EXISTS (SELECT 1 FROM storage.buckets sb WHERE NOT sb.public AND p.cond LIKE '%' || quote_literal(sb.id) || '%') OR NOT EXISTS (SELECT 1 FROM storage.buckets sb WHERE p.cond LIKE '%' || quote_literal(sb.id) || '%')) THEN 'A FAIRE dans Storage, Policies'");
  assert.ok(stricte > 0, "regle stricte absente");
  assert.ok(stricte < sql.indexOf("WHEN p.cmd = 'SELECT' THEN 'INFO'"));
});

console.log(`\n${reussis} reussis, ${echecs} en echec.`);
process.exit(echecs ? 1 : 0);
