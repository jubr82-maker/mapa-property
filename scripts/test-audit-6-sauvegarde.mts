// Audit du 28 decembre 2026, lot 6 : sauvegarde des tables (E15, E16, I84,
// E20, E21, E22, E23, D11, D20). Fausse base et faux stockage en memoire,
// aucun reseau, aucun fichier de cles, donnees inventees.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-sauvegarde.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { exportDatabase, type BackupPayload } from "../lib/backup/export";
import { runNightlyBackup } from "../lib/backup/nightly";
import * as rotation from "../lib/backup/rotation";
import * as rapport from "../lib/backup/report";
import { TABLES_PRIVEES, TABLES_PUBLIQUES, tablesDesSql } from "../lib/security/tables-base.mjs";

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

type Ligne = Record<string, unknown>;
/**
 * Fausse base qui, comme Postgres, ne promet AUCUN ordre entre deux lignes
 * egales pour le tri demande : l'ordre change a chaque lecture.
 */
function fausseBase(tables: Record<string, { cle: string[] | null; types?: Record<string, string>; lignes: Ligne[] }>, plus: { max?: number; pendant?: (table: string, n: number) => void } = {}) {
  let lectures = 0;
  const from = (table: string) => {
    const tris: string[] = [];
    let bornes: [number, number] = [0, Infinity];
    let compte = false;
    let tete = false;
    const q = {
      select: (_: string, o?: { count?: string; head?: boolean }) => ((compte = o?.count === "exact"), (tete = o?.head === true), q),
      range: (a: number, b: number) => ((bornes = [a, b]), q),
      order: (c: string) => (tris.push(c), q),
      then: (ok: (v: unknown) => unknown) => {
        lectures++;
        plus.pendant?.(table, lectures);
        const n = lectures;
        const rang = (l: Ligne) => { const h = JSON.stringify(l); let x = n * 7919; for (const c of h) x = (x * 31 + c.charCodeAt(0)) % 1_000_003; return x; };
        const lignes = [...tables[table].lignes].sort((a, b) => {
          for (const t of tris) if (a[t] !== b[t]) return String(a[t]) < String(b[t]) ? -1 : 1;
          return rang(a) - rang(b);
        });
        const fin = Math.min(bornes[1] + 1, bornes[0] + (plus.max ?? 1000));
        return Promise.resolve({ data: tete ? null : lignes.slice(bornes[0], fin), count: compte ? lignes.length : null, error: null }).then(ok);
      },
    };
    return q;
  };
  const catalog = { generated_at: "x", sequences: [], tables: Object.entries(tables).map(([name, t]) => ({ name, rls: true, primary_key: t.cle, columns: Object.keys(t.lignes[0] ?? { id: 1 }).map((c) => ({ name: c, type: t.types?.[c] ?? "text", not_null: false, default: null, identity: null })), constraints: [], indexes: [], policies: [] })) };
  return { sb: { rpc: async () => ({ data: catalog, error: null }), from } as unknown as SupabaseClient, tables };
}
const clics = () => Array.from({ length: 2400 }, (_, i) => ({ code: `c${i % 3}`, jour: `j${String(i).padStart(5, "0")}` }));
const loin = { deadlineMs: Date.now() + 60_000 };
const cle = (l: Ligne) => `${l.code}|${l.jour}`;

await test("E16, I84 : cle a deux colonnes et 2 400 lignes, aucune ligne oubliee ni repetee", async () => {
  const b = fausseBase({ liens_clics: { cle: ["code", "jour"], lignes: clics() } });
  const p = await exportDatabase(b.sb, loin);
  assert.equal(p.data.liens_clics.length, 2400);
  assert.equal(new Set(p.data.liens_clics.map(cle)).size, 2400, "lignes repetees, donc d'autres oubliees");
});
await test("E16 : table sans cle, tri sur toutes les colonnes qui se trient", async () => {
  const b = fausseBase({ vieille: { cle: null, types: { x: "json" }, lignes: clics().map((l) => ({ ...l, x: "{}" })) } });
  const p = await exportDatabase(b.sb, loin);
  assert.equal(new Set(p.data.vieille.map(cle)).size, 2400);
});
await test("I84 : la base rend moins de lignes par page que demande : rien n'est perdu", async () => {
  const b = fausseBase({ liens_clics: { cle: ["code", "jour"], lignes: clics() } }, { max: 500 });
  assert.equal((await exportDatabase(b.sb, loin)).data.liens_clics.length, 2400);
});
await test("I84 : nombre different de celui de la base : la sauvegarde echoue, avec le nom de la table", async () => {
  const b = fausseBase({ liens_clics: { cle: ["code", "jour"], lignes: clics() } });
  const from = b.sb.from.bind(b.sb);
  // Compte de la base plus grand que ce qui est lu, a chaque essai.
  (b.sb as unknown as { from: unknown }).from = (t: string) => {
    const q = from(t) as unknown as { then: (ok: (v: unknown) => unknown) => Promise<unknown> };
    const suite = q.then.bind(q);
    q.then = (ok) => suite((v) => { const r = v as { count: number | null }; return ok({ ...r, count: r.count === null ? null : r.count + 5 }); });
    return q;
  };
  await assert.rejects(exportDatabase(b.sb, loin), /count_mismatch_liens_clics/);
});
await test("I84 : une ligne ajoutee pendant la lecture n'est pas une erreur", async () => {
  const lignes: Ligne[] = clics();
  const b = fausseBase({ liens_clics: { cle: ["code", "jour"], lignes } }, { pendant: (_, n) => { if (n === 2) lignes.push({ code: "c9", jour: "j99999" }); } });
  const p = await exportDatabase(b.sb, loin);
  assert.ok(p.data.liens_clics.length >= 2400);
});

// ---------------------------------------------------------------------------
// Tables creees par les SQL de l'audit (78 et suivants) : la copie de la nuit
// lit TOUTES les tables de la base et s'arrete si une seule est refusee.
// ---------------------------------------------------------------------------
/** Tables creees par un SQL, celles dont le nom est compose dans une boucle comprises. */
function tablesCreees(sql: string): string[] {
  const directes = tablesDesSql([sql]);
  if (!/CREATE TABLE public\.%I/.test(sql)) return directes;
  const suffixe = sql.match(/:= t \|\| '(_sauvegarde_\w+)'/)?.[1];
  const liste = sql.match(/FOREACH t IN ARRAY ARRAY\[([^\]]+)\]/)?.[1];
  assert.ok(suffixe && liste, "table au nom compose, non comprise par ce controle");
  return [...directes, ...[...liste.matchAll(/'(\w+)'/g)].map((m) => m[1] + suffixe)];
}
/** La cle du serveur garde-t-elle la lecture, apres le dernier retrait de droits ? */
function lisibleParLeServeur(sql: string, table: string): boolean {
  const propre = sql.replace(/--[^\n]*/g, " ");
  const objet = `(?:TABLE )?public\\.(?:${table}|%I)(?![\\w])`;
  const dernier = (re: string) => [...propre.matchAll(new RegExp(re, "g"))].at(-1)?.index ?? -1;
  return dernier(`GRANT (?:ALL|[A-Z, ]*SELECT[A-Z, ]*) ON ${objet} TO [^;']*service_role`) > dernier(`REVOKE (?:ALL|[A-Z, ]*SELECT[A-Z, ]*) ON ${objet} FROM [^;']*service_role`);
}
await test("SQL 78 et suivants : chaque table nouvelle, copies comprises, est classee, lisible par la cle du serveur et prise par la sauvegarde", async () => {
  const sqls = readdirSync(join(root, "supabase/manual")).filter((f) => /^(?:7[89]|[89]\d)[a-z]?_.*\.sql$/.test(f)).map((f) => read(`supabase/manual/${f}`));
  assert.ok(sqls.length >= 14, `${sqls.length} SQL lus`);
  const noms: string[] = [];
  for (const sql of sqls) for (const t of tablesCreees(sql)) {
    noms.push(t);
    // Publique : seulement les prix officiels du SQL 86, sans donnee de personne.
    assert.ok(t === "marche_officiel_valeurs" ? Object.hasOwn(TABLES_PUBLIQUES, t) : (TABLES_PRIVEES as string[]).includes(t), `${t} : non classee`);
    assert.ok(lisibleParLeServeur(sql, t), `${t} : la sauvegarde de la nuit ne pourrait pas la lire et s'arreterait`);
  }
  assert.deepEqual(noms.sort(), ["avis_prix_proprietaires", "effacements", "elena_textes_sauvegarde_83", "email_preferences_jetons", "email_preferences_sauvegarde_81", "email_preferences_sauvegarde_81b", "liens_proprietaires", "mandats_sauvegarde_78", "marche_officiel_valeurs", "offmarket_prix_sauvegarde_80f", "property_search_private_sauvegarde_78", "rendez_vous"]);
  const b = fausseBase(Object.fromEntries(noms.map((t) => [t, { cle: ["id"], lignes: [{ id: "1" }] }])));
  assert.deepEqual(Object.keys((await exportDatabase(b.sb, loin)).data).sort(), noms);
  // Le controle voit bien un droit oublie ou retire apres coup.
  const oubli = "CREATE TABLE public.essai (id int); REVOKE ALL ON TABLE public.essai FROM PUBLIC, service_role;";
  assert.equal(lisibleParLeServeur(oubli, "essai"), false);
  assert.equal(lisibleParLeServeur(`${oubli} GRANT SELECT ON TABLE public.essai TO service_role;`, "essai"), true);
  assert.equal(lisibleParLeServeur(`GRANT SELECT ON TABLE public.essai TO service_role; ${oubli}`, "essai"), false);
});

const cleB64 = randomBytes(32).toString("base64");
const contenu = (n: number): BackupPayload => ({ format: "mapa-backup-v1", created_at: "2026-12-28T01:00:00.000Z", catalog: { tables: [], sequences: [], generated_at: "x" }, data: { leads: Array.from({ length: n }, (_, i) => ({ id: i })), courte: [{ id: 1 }] } });
function nuit(o: { n?: number; abimer?: boolean; exporter?: () => Promise<BackupPayload>; deja?: Record<string, string>; heure?: string } = {}) {
  const store = new Map<string, Buffer>(Object.entries(o.deja ?? {}).map(([k, v]) => [k, Buffer.from(v)]));
  const notes: { ok: boolean; detail: string }[] = [];
  const deps = {
    exportDb: o.exporter ?? (async () => contenu(o.n ?? 40)),
    put: async (k: string, b: Buffer) => void store.set(k, o.abimer && k.endsWith(".enc") ? b.subarray(0, b.length - 3) : b),
    read: async (k: string) => store.get(k) ?? Buffer.alloc(0),
    list: async (p: string) => [...store.keys()].filter((k) => k.startsWith(p)).map((key) => ({ key })),
    remove: async (k: string) => void store.delete(k),
    record: async (_: string, ok: boolean, detail: string) => void notes.push({ ok, detail }),
    keyBase64: cleB64,
    now: () => new Date(o.heure ?? "2026-12-28T01:00:00Z"),
  };
  return { store, notes, lancer: () => runNightlyBackup(deps) };
}
await test("E20 : fichier abime a l'envoi : la relecture le voit, echec, et aucune ancienne sauvegarde n'est retiree", async () => {
  const deja = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`backups/nightly/2026-11-${String((i % 30) + 1).padStart(2, "0")}T0${i < 30 ? 1 : 2}-00-00Z.json.gz.enc`, "x"]));
  const s = nuit({ abimer: true, deja });
  const r = await s.lancer();
  assert.equal(r.ok, false, r.detail);
  assert.match(r.detail, /relecture/);
  assert.ok(Object.keys(deja).every((k) => s.store.has(k)), "anciennes sauvegardes gardees");
  assert.equal((await nuit().lancer()).ok, true);
});
await test("E20 : forte baisse du nombre de lignes depuis la veille : dite dans le resultat et en tete de l'e-mail", async () => {
  const deja = { "backups/nightly/2026-12-27T01-00-00Z.json.gz.enc": "x", "backups/nightly/2026-12-27T01-00-00Z.counts.json": JSON.stringify({ counts: { leads: 200, courte: 1, disparue: 30 } }) };
  const r = await nuit({ n: 40, deja }).lancer();
  assert.match(r.detail, /baisses=disparue,leads/);
  assert.doesNotMatch((await nuit({ n: 190, deja: { ...deja, "backups/nightly/2026-12-27T01-00-00Z.counts.json": JSON.stringify({ counts: { leads: 200, courte: 1 } }) } }).lancer()).detail, /baisses/);
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(read(`messages/${l}.json`)).backup_report as Record<string, string>;
    const t = (k: string, v: Record<string, string | number> = {}) => { assert.ok(m[k], `${l} ${k}`); return m[k].replace(/\{(\w+)\}/g, (_, x) => String(v[x] ?? "")); };
    const mail = rapport.buildBackupReport({ date: "28/12/2026", ok: true, sizeBytes: 1, counts: { leads: 40, courte: 1 }, previousCounts: { leads: 200, courte: 1, disparue: 30 }, kept: 3 }, t);
    assert.equal(mail.subject, t("subject_drop", { date: "28/12/2026" }));
    const tete = mail.text.split("\n").slice(0, 4).join("\n");
    assert.ok(tete.includes("leads") && tete.includes("disparue") && tete.includes("200") && tete.includes("40"), tete);
  }
});
await test("E21 : 40 sauvegardes a la main le meme jour ne chassent pas les 30 jours precedents", () => {
  const objets = Array.from({ length: 35 }, (_, i) => ({ key: `backups/nightly/${rotation.stampOf(new Date(Date.UTC(2026, 10, 1 + i, 1)))}.json.gz.enc` }));
  const main = Array.from({ length: 40 }, (_, i) => ({ key: `backups/nightly/${rotation.stampOf(new Date(Date.UTC(2026, 11, 5, 9, i)))}.json.gz.enc` }));
  const partis = new Set(rotation.keysToDelete([...objets, ...main]));
  const restent = [...objets, ...main].filter((o) => !partis.has(o.key)).map((o) => o.key);
  assert.equal(new Set(restent.map((k) => k.slice(16, 26))).size, 30, "30 jours differents");
  assert.ok(restent.includes(main[39].key) && restent.length <= 35, `${restent.length} gardees`);
});
await test("E22 : la sauvegarde manuelle ne retire que les siennes, et garde toujours les cinq dernieres", () => {
  const maintenant = Date.UTC(2026, 11, 28);
  const vieux = (j: number) => new Date(maintenant - j * 86_400_000);
  const objets = [
    { key: "backups/nightly/2026-01-01T01-00-00Z.json.gz.enc", lastModified: vieux(300) },
    { key: "backups/autre.txt", lastModified: vieux(300) },
    ...[31, 40, 50, 60, 70, 80, 90].map((j) => ({ key: `backups/backup-${j}.sql.gz.enc`, lastModified: vieux(j) })),
  ];
  assert.deepEqual(rotation.manuellesAEffacer(objets, maintenant).sort(), ["backups/backup-80.sql.gz.enc", "backups/backup-90.sql.gz.enc"]);
  assert.match(read("scripts/backup-supabase-to-r2.mjs"), /manuellesAEffacer\(/);
});
await test("D11 : un message brut du stockage n'est jamais garde ni rendu, seulement un code", async () => {
  const s = nuit({ exporter: async () => { throw Object.assign(new Error("connect ECONNREFUSED compte-invente.r2.example bucket privé"), { code: "ECONNREFUSED" }); } });
  const r = await s.lancer();
  assert.ok(!/invente|bucket|connect /.test(r.detail + s.notes[0].detail), r.detail);
  assert.match(r.detail, /ECONNREFUSED/);
  const gardes = await nuit({ exporter: async () => { throw new Error("read_failed_leads_42501"); } }).lancer();
  assert.match(gardes.detail, /read_failed_leads_42501/);
});

const outils = await import("./restauration/outils-pg.mjs").catch(() => null);
await test("D20, E23 : mot de passe hors de la ligne de commande, et aucune autre cle transmise au programme", () => {
  assert.ok(outils, "module absent");
  const secret = ["mot", "de:passe@bizarre"].join("-");
  process.env.CLE_INVENTEE_A_NE_PAS_TRANSMETTRE = "x";
  const env = outils.environnementPg(`postgresql://postgres.test:${secret}@hote.invalid:6543/base?sslmode=require`) as Record<string, string>;
  assert.deepEqual([env.PGHOST, env.PGPORT, env.PGUSER, env.PGPASSWORD, env.PGDATABASE, env.PGSSLMODE], ["hote.invalid", "6543", "postgres.test", secret, "base", "require"]);
  assert.ok(!("CLE_INVENTEE_A_NE_PAS_TRANSMETTRE" in env));
  assert.deepEqual(Object.keys(env).filter((k) => !/^(PG|PATH$|HOME$|LANG$|TMPDIR$)/.test(k)), []);
  assert.throws(() => outils.environnementPg("https://x"), /adresse/);
  for (const f of ["scripts/backup-supabase-to-r2.mjs", "scripts/restore-backup.mjs"]) {
    const src = read(f);
    const appels = [...src.matchAll(/execFileP\(([^;]*)\);/g)].map((m) => m[1]);
    assert.ok(appels.length > 0, f);
    for (const a of appels) assert.ok(/env(?::|\b)/.test(a) && !/\btarget\b|dbUrl|process\.env/.test(a), `${f} : ${a.slice(0, 80)}`);
    assert.match(src, /environnementPg\(/);
  }
});
await test("D20 : une adresse avec mot de passe tapee dans la commande de restauration est refusee", () => {
  assert.throws(() => outils!.lireCible(["postgresql://u:", "secret", "@h.invalid/b"].join(""), undefined), /RESTORE_DB_URL/);
  assert.equal(outils!.lireCible(undefined, "postgresql://u@h.invalid/b"), "postgresql://u@h.invalid/b");
  assert.equal(outils!.lireCible("postgresql://u@localhost/b", undefined), "postgresql://u@localhost/b");
  assert.equal(outils!.lireCible(undefined, undefined), undefined);
  assert.throws(() => outils!.lireCible("postgresql://a@h/b", "postgresql://c@h/b"), /deux cibles/);
});
await test("E15 : aucune donnee en clair ecrite dans un dossier de projet ; motifs exclus de git et de Vercel", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mapa-sortie-"));
  try {
    mkdirSync(join(dir, "projet/.git"), { recursive: true });
    mkdirSync(join(dir, "projet/docs"));
    await assert.rejects(outils!.refuserDansUnProjet(join(dir, "projet/docs/x.sql")), /dossier d'un projet/);
    await assert.rejects(outils!.refuserDansUnProjet(join(root, "restauration.sql")), /dossier d'un projet/);
    await outils!.refuserDansUnProjet(join(dir, "x.sql"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const src = read("scripts/restore-backup.mjs");
  assert.ok(src.indexOf("refuserDansUnProjet(sqlOut)") > 0 && src.indexOf("refuserDansUnProjet(sqlOut)") < src.indexOf("loadEncrypted(),"), "refus avant tout dechiffrement");
  for (const f of [".gitignore", ".vercelignore"]) for (const m of ["restauration*.sql", "*.sql.gz", "*.sql.gz.enc", "*.json.gz.enc"]) assert.ok(read(f).split("\n").includes(m), `${f} : ${m}`);
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
