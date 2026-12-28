// Audit du 28 decembre 2026, lot 6 : espaces de stockage prives (E1, E4, E5,
// E8) et copie de nuit des fichiers (E2).
// Sans reseau, sans base, sans fichier de cles : les SQL du projet sont relus
// dans l'ordre et rejoues sur un petit modele en memoire des espaces
// (storage.buckets) et des regles (storage.objects).
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-stockage.mts
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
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

// ---------------------------------------------------------------------------
// E2 : copie de nuit des fichiers, et leur remise en place
// ---------------------------------------------------------------------------
const f2 = await import("../lib/backup/fichiers").catch(() => null);
const r2 = await import("./restauration/restaurer-fichiers.mjs").catch(() => null);
const cleTest = randomBytes(32);
const JOUR = 86_400_000;
type Fichier = { contenu: Buffer; marque: string };

/** Faux site (espaces et fichiers inventes) et faux stockage des sauvegardes. */
function fauxStockage(espaces: Record<string, { public: boolean; fichiers: Record<string, string> }>) {
  const e = {
    heure: Date.UTC(2026, 11, 29, 1, 0, 0),
    dureeLecture: 0,
    lectures: 0,
    refuser: null as string | null,
    espaces: new Map(Object.entries(espaces).map(([id, v]) => [id, { public: v.public, fichiers: new Map<string, Fichier>(Object.entries(v.fichiers).map(([c, t]) => [c, { contenu: Buffer.from(t), marque: t }])) }])),
    r2: new Map<string, { corps: Buffer; depuis: number }>(),
    notes: [] as { tache: string; ok: boolean; detail: string }[],
  };
  const nuit = (budgetMs = 180_000, plus: Record<string, unknown> = {}) => f2!.copierFichiers({
    configure: true,
    cleBase64: cleTest.toString("base64"),
    finMs: e.heure + budgetMs,
    maintenant: () => e.heure,
    espaces: async () => [...e.espaces].map(([id, v]) => ({ id, public: v.public })),
    lister: async (espace, dossier, debut, limite) => {
      const base = dossier ? `${dossier}/` : "";
      const vus = new Map<string, { name: string; id: string | null; metadata: Record<string, unknown> | null }>();
      for (const [chemin, f] of e.espaces.get(espace)!.fichiers) {
        if (!chemin.startsWith(base)) continue;
        const [nom, ...reste] = chemin.slice(base.length).split("/");
        vus.set(nom, reste.length ? { name: nom, id: null, metadata: null } : { name: nom, id: chemin, metadata: { size: f.contenu.length, eTag: f.marque, mimetype: "application/pdf" } });
      }
      return [...vus.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(debut, debut + limite);
    },
    lire: async (espace, chemin) => {
      e.lectures++;
      e.heure += e.dureeLecture;
      if (chemin === e.refuser) throw new Error("refus");
      return e.espaces.get(espace)!.fichiers.get(chemin)!.contenu;
    },
    deposer: async (k, corps) => void e.r2.set(k, { corps, depuis: e.heure }),
    inventorier: async (p) => [...e.r2].filter(([k]) => k.startsWith(p)).map(([key, v]) => ({ key, lastModified: new Date(v.depuis) })),
    relire: async (k) => e.r2.get(k)!.corps,
    effacer: async (k) => void e.r2.delete(k),
    noter: async (tache, ok, detail) => void e.notes.push({ tache, ok, detail }),
    ...plus,
  });
  const inventaire = () => f2!.lireInventaire(e.r2.get(f2!.dernierInventaire([...e.r2.keys()].map((key) => ({ key })))!)!.corps, cleTest);
  const objets = () => [...e.r2.keys()].filter((k) => k.startsWith("fichiers/objets/"));
  return Object.assign(e, { nuit, inventaire, objets });
}
const site = () => fauxStockage({
  documents: { public: false, fichiers: { "a.pdf": "mandat invente", "sous/dossier/b.pdf": "piece inventee" } },
  conformite: { public: false, fichiers: { "pieces/x/c.bin": "deja chiffre" } },
  "property-images": { public: true, fichiers: { "p1/1.webp": "photo 1", "p1/2.webp": "photo 2" } },
  Documents: { public: true, fichiers: { "cgv.pdf": "conditions" } },
});

await test("E2 : premiere nuit, tous les fichiers copies, rien en clair, jamais sous « backups/ »", async () => {
  const s = site();
  const r = await s.nuit();
  assert.deepEqual([r.ok, r.complet, r.fichiers, r.copies], [true, true, 6, 6], r.detail);
  assert.equal(s.notes.length, 1);
  assert.equal(s.notes[0].tache, "backup_fichiers");
  for (const [k, { corps }] of s.r2) {
    assert.match(k, /^fichiers\/(objets\/[0-9a-f]{64}\.enc|inventaires\/[\dTZ-]+\.json\.gz\.enc)$/, "aucun nom de fichier dans l'adresse");
    for (const clair of ["mandat", "piece", "photo", "a.pdf", "property-images"]) assert.ok(!corps.includes(clair), `${clair} en clair`);
  }
  assert.deepEqual(s.inventaire().espaces.map((x) => x.id), ["conformite", "documents", "Documents", "property-images"], "espaces prives d'abord");
});
await test("E2 : nuits suivantes, seulement les fichiers nouveaux ou changes ; un objet perdu est recopie", async () => {
  const s = site();
  await s.nuit();
  s.lectures = 0;
  s.heure += JOUR;
  assert.equal((await s.nuit()).copies, 0);
  assert.equal(s.lectures, 0);
  s.espaces.get("documents")!.fichiers.set("a.pdf", { contenu: Buffer.from("mandat corrige"), marque: "v2" });
  s.r2.delete(s.inventaire().fichiers.find((l) => l.chemin === "p1/1.webp")!.cle);
  s.heure += JOUR;
  const r = await s.nuit();
  assert.deepEqual([r.ok, r.copies, r.fichiers], [true, 2, 6], r.detail);
  // L'ancienne version reste 30 jours, sans compter parmi les fichiers actifs.
  assert.deepEqual(s.inventaire().fichiers.filter((l) => l.chemin === "a.pdf").map((l) => Boolean(l.disparu_le)).sort(), [false, true]);
});
await test("E2 : temps ecoule, arret propre puis reprise la nuit suivante, sans rien recommencer", async () => {
  const s = site();
  s.dureeLecture = 60_000;
  const un = await s.nuit(100_000);
  assert.ok(un.ok && !un.complet && un.copies > 0 && un.copies < 6, un.detail);
  assert.equal(s.inventaire().fichiers.filter((l) => l.disparu_le).length, 0, "un fichier non lu n'est pas « disparu »");
  let nuits = 1;
  let r = un;
  while (!r.complet && nuits < 6) {
    s.heure += JOUR;
    r = await s.nuit(100_000);
    nuits++;
  }
  assert.ok(r.complet && r.ok, r.detail);
  assert.equal(s.lectures, 6, "chaque fichier lu une seule fois");
  assert.equal(s.inventaire().dernier_complet?.slice(0, 10), new Date(s.heure).toISOString().slice(0, 10));
});
await test("E2 : un fichier illisible ne bloque pas les autres, l'echec est dit et l'ancienne copie gardee", async () => {
  const s = site();
  await s.nuit();
  s.espaces.get("documents")!.fichiers.set("a.pdf", { contenu: Buffer.from("nouveau"), marque: "v2" });
  s.espaces.get("documents")!.fichiers.set("z.pdf", { contenu: Buffer.from("autre"), marque: "z" });
  s.refuser = "a.pdf";
  s.heure += JOUR;
  const r = await s.nuit();
  assert.deepEqual([r.ok, r.complet, r.copies, r.cause], [false, false, 1, "copie"], r.detail);
  assert.equal(s.inventaire().fichiers.find((l) => l.chemin === "a.pdf")!.disparu_le, null);
});
await test("E2 : variable manquante, aucune lecture ni copie, cause claire, jamais d'exception", async () => {
  for (const [plus, cause] of [[{ cleBase64: undefined }, "cle_absente"], [{ cleBase64: "trop-court" }, "cle_invalide"], [{ configure: false }, "r2_absent"]] as const) {
    const s = site();
    const r = await s.nuit(180_000, plus);
    assert.deepEqual([r.ok, r.cause, s.lectures, s.r2.size, s.notes[0].ok], [false, cause, 0, 0, false], r.detail);
    for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(read(`messages/${l}.json`)).admin_alerts[`backup_cause_${cause}`], `${l} ${cause}`);
  }
  for (const cause of ["inventaire", "copie", "disparition", "retard", "autre"]) for (const l of ["fr", "en", "de"]) assert.ok(JSON.parse(read(`messages/${l}.json`)).admin_alerts[`backup_cause_${cause}`], `${l} ${cause}`);
});
await test("E2 : inventaire illisible (autre cle), rien n'est ecrase", async () => {
  const s = site();
  await s.nuit();
  const avant = [...s.r2.keys()].sort();
  s.heure += JOUR;
  const r = await s.nuit(180_000, { cleBase64: randomBytes(32).toString("base64") });
  assert.deepEqual([r.ok, r.cause], [false, "inventaire"]);
  assert.deepEqual([...s.r2.keys()].sort(), avant);
});
await test("E2 : fichier efface du site, garde 30 jours puis vraiment efface ; revenu entre-temps, garde", async () => {
  const s = site();
  await s.nuit();
  const cle = s.inventaire().fichiers.find((l) => l.chemin === "a.pdf")!.cle;
  const f = s.espaces.get("documents")!.fichiers.get("a.pdf")!;
  s.espaces.get("documents")!.fichiers.delete("a.pdf");
  s.heure += JOUR;
  assert.equal((await s.nuit()).fichiers, 5);
  s.espaces.get("documents")!.fichiers.set("a.pdf", f);
  s.heure += JOUR;
  assert.equal((await s.nuit()).fichiers, 6);
  s.espaces.get("documents")!.fichiers.delete("a.pdf");
  s.heure += JOUR;
  await s.nuit();
  s.heure += 30 * JOUR;
  await s.nuit();
  assert.ok(s.r2.has(cle), "30 jours : encore la");
  s.heure += JOUR;
  await s.nuit();
  assert.ok(!s.r2.has(cle), "31 jours : efface");
  assert.ok(!s.inventaire().fichiers.some((l) => l.chemin === "a.pdf"));
  assert.ok([...s.r2.keys()].filter((k) => k.startsWith("fichiers/inventaires/")).length <= 30);
});
await test("E2 : disparition massive, espace supprime ou copie en retard = echec, donc alerte", async () => {
  const s = fauxStockage({ photos: { public: true, fichiers: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`${i}.webp`, `photo ${i}`])) } });
  await s.nuit();
  for (let i = 0; i < 12; i++) s.espaces.get("photos")!.fichiers.delete(`${i}.webp`);
  s.heure += JOUR;
  const r = await s.nuit();
  assert.deepEqual([r.ok, r.cause], [false, "disparition"], r.detail);
  assert.equal(s.objets().length, 20, "les copies restent");
  const t = site();
  await t.nuit();
  t.espaces.delete("documents");
  t.heure += JOUR;
  assert.equal((await t.nuit()).cause, "disparition");
  const u = site();
  await u.nuit();
  u.heure += 9 * JOUR;
  assert.equal((await u.nuit(5_000)).cause, "retard", "toutes les nuits reportees faute de temps");
});
await test("E2 : la tache de nuit lance la copie apres la base, avec un budget sous 300 s, alerte et surveillance", () => {
  const route = read("app/api/cron/backup/route.ts");
  const ordre = ['runBackupNow("nuit")', "runFilesBackup(startedAt)", "runNightControls(startedAt"].map((x) => route.indexOf(x));
  assert.ok(ordre.every((x) => x > 0) && ordre[0] < ordre[1] && ordre[1] < ordre[2]);
  const run = read("lib/backup/run.ts");
  const budget = Number(/FICHIERS_BUDGET_MS = ([\d_]+)/.exec(run)![1].replaceAll("_", ""));
  assert.ok(budget + 60_000 <= 270_000);
  assert.match(run, /if \(!resultat\.ok\) await sendAdminAlert\("backup_failed", \{ backup_part: "t:backup_part_fichiers"/);
  assert.match(read("lib/security/alertes-suivi.ts"), /verifier\("backup_failed", TACHE_FICHIERS/);
  assert.ok(!/BACKUP|R2_/.test(read("lib/backup/fichiers.ts").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "").replace(/R2 not configured/g, "").match(/process\.env[^\n]*/)?.[0] ?? ""), "aucune variable lue ici");
});

/** Fausse cible : espaces et fichiers en memoire. */
function fausseCible(limite = Infinity) {
  const espaces = new Map<string, { public: boolean; fichiers: Map<string, string> }>();
  let n = 0;
  return {
    espaces,
    deps: {
      espaces: async () => [...espaces].map(([id, v]) => ({ id, public: v.public })),
      creer: async (e: { id: string; public: boolean }) => void espaces.set(e.id, { public: e.public, fichiers: new Map() }),
      deposer: async (espace: string, chemin: string, contenu: Buffer) => {
        if (++n > limite) throw new Error("coupure");
        const f = espaces.get(espace)!.fichiers;
        if (f.has(chemin)) return "present" as const;
        f.set(chemin, contenu.toString("utf8"));
        return "depose" as const;
      },
    },
  };
}
await test("E2 : remise en place, relancable apres une coupure, sans rien remplacer, espaces prives gardes prives", async () => {
  const s = site();
  s.espaces.get("documents")!.fichiers.set("efface.pdf", { contenu: Buffer.from("efface"), marque: "e" });
  await s.nuit();
  s.espaces.get("documents")!.fichiers.delete("efface.pdf");
  s.heure += JOUR;
  await s.nuit();
  const copie = { lister: async (p: string) => [...s.r2.keys()].filter((k) => k.startsWith(p)).map((key) => ({ key })), lire: async (k: string) => s.r2.get(k)!.corps };
  const lignes: string[] = [];
  const base = { copie, cle: cleTest, afficher: (m: string) => void lignes.push(m) };
  assert.equal(await r2!.restaurerFichiers({ ...base, cible: null }), 0, "relecture seule");
  const coupee = fausseCible(3);
  assert.equal(await r2!.restaurerFichiers({ ...base, cible: coupee.deps }), 1);
  const cible = { ...fausseCible(), espaces: coupee.espaces };
  const deps = fausseCible();
  for (const [k, v] of cible.espaces) deps.espaces.set(k, v);
  deps.espaces.get("documents")!.fichiers.set("a.pdf", "deja la, plus recent");
  assert.equal(await r2!.restaurerFichiers({ ...base, cible: deps.deps }), 0);
  assert.deepEqual(Object.fromEntries([...deps.espaces].map(([k, v]) => [k, v.public])), { conformite: false, documents: false, Documents: true, "property-images": true });
  assert.deepEqual(Object.fromEntries(deps.espaces.get("documents")!.fichiers), { "a.pdf": "deja la, plus recent", "sous/dossier/b.pdf": "piece inventee" });
  assert.equal(deps.espaces.get("property-images")!.fichiers.size, 2);
  assert.ok(!lignes.some((l) => /a\.pdf|webp/.test(l)), "aucun nom de fichier affiche");
  // Espace prive ouvert dans la cible : refus avant tout envoi.
  const ouverte = fausseCible();
  ouverte.espaces.set("documents", { public: true, fichiers: new Map() });
  assert.equal(await r2!.restaurerFichiers({ ...base, cible: ouverte.deps }), 1);
  assert.equal(ouverte.espaces.get("documents")!.fichiers.size, 0);
  // Objet abime : dit, jamais envoye.
  const abime = s.inventaire().fichiers.find((l) => l.chemin === "p1/1.webp")!.cle;
  const corps = Buffer.from(s.r2.get(abime)!.corps);
  corps[corps.length - 1] ^= 1;
  s.r2.set(abime, { corps, depuis: 0 });
  assert.equal(await r2!.restaurerFichiers({ ...base, cible: null }), 1);
});
await test("E2 : le script de remise en place ne charge aucun fichier de cles a l'import et protege le site en ligne", () => {
  const src = read("scripts/restauration/restaurer-fichiers.mts");
  const avant = src.slice(0, src.indexOf("async function main"));
  assert.ok(!/dotenv|process\.env|lib\/r2/.test(avant.replace(/^\/\/.*$/gm, "")));
  assert.match(src, /if \(url\.includes\(PRODUCTION_REF\)\)/);
  assert.match(src, /upsert: false/);
});

console.log(`\n${reussis} reussis, ${echecs} en echec.`);
process.exit(echecs ? 1 : 0);
