// Etape 1, phase 7 (dec. 2026) : verification d'une sauvegarde (dechiffrement
// en memoire, comptage, comparaison), sans reseau et sans ecriture.
// Lancement : node --import tsx scripts/test-etape1-sauvegarde.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { decryptBackup, encryptBackup } from "../lib/backup/crypto";
import { mask, restoreSql } from "./restore-backup.mjs";
import { compareBackup, latestPair, verify } from "./restauration/verifier-sauvegarde.mjs";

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

const key = randomBytes(32);
const NOW = Date.parse("2026-12-07T08:00:00Z");
const payload = {
  format: "mapa-backup-v1",
  created_at: "2026-12-07T01:00:00.000Z",
  catalog: { tables: [{ name: "leads" }, { name: "vide" }] },
  data: { leads: [{ email: "exemple164@domaine-test.lu" }, { email: "exemple168@domaine-test.lu" }], vide: [] },
};
const FILE = "backups/nightly/2026-12-07T01-00-00Z.json.gz.enc";
const COUNTS = "backups/nightly/2026-12-07T01-00-00Z.counts.json";
const run = async (counts: unknown, o: { now?: number; keyUsed?: Buffer; files?: string[] } = {}) => {
  const out: string[] = [];
  const store = new Map<string, Buffer>([
    [FILE, encryptBackup(gzipSync(JSON.stringify(payload)), key)],
    [COUNTS, Buffer.from(JSON.stringify({ counts }))],
  ]);
  const code = await verify({ wanted: undefined, list: async () => o.files ?? ["backups/nightly/2026-12-06T01-00-00Z.json.gz.enc", FILE, COUNTS], read: async (k: string) => store.get(k)!, decrypt: (f: Buffer) => decryptBackup(f, o.keyUsed ?? key), now: o.now ?? NOW, print: (l: string) => out.push(l) });
  return { code, text: out.join("\n") };
};

await test("sauvegarde complete : derniere choisie, lignes comptees, reussite", async () => {
  const r = await run({ leads: 2, vide: 0 });
  assert.equal(r.code, 0, r.text);
  assert.ok(r.text.includes(FILE) && /2 tables, 2 lignes/.test(r.text));
  assert.ok(!r.text.includes("@"), "aucune donnee affichee");
});
await test("ecart de nombre, table manquante ou en trop : signales", async () => {
  for (const c of [{ leads: 3, vide: 0 }, { leads: 2 }, { leads: 2, vide: 0, disparue: 4 }, {}]) assert.equal((await run(c)).code, 1, JSON.stringify(c));
  assert.ok((await run({ leads: 2, vide: 0, disparue: 4 })).text.includes("disparue"));
});
await test("sauvegarde trop ancienne, resume absent, aucune sauvegarde : echec", async () => {
  assert.equal((await run({ leads: 2, vide: 0 }, { now: NOW + 3 * 86_400_000 })).code, 1);
  assert.equal((await run({ leads: 2, vide: 0 }, { files: [FILE] })).code, 1);
  assert.equal((await run({}, { files: [] })).code, 1);
  assert.equal(latestPair(["a.txt"]), null);
});
await test("mauvaise cle : dechiffrement refuse", async () => {
  await assert.rejects(run({ leads: 2, vide: 0 }, { keyUsed: randomBytes(32) }));
  assert.throws(() => compareBackup({ format: "autre" }, {}), /inconnu/);
});
await test("le script n'ecrit jamais sur le disque et n'affiche ni cle ni donnee", () => {
  const src = readFileSync(new URL("./restauration/verifier-sauvegarde.mjs", import.meta.url), "utf8");
  assert.ok(!/writeFile|createWriteStream|appendFile|mkdtemp|node:fs/.test(src));
  assert.ok(!/print\([^)]*(payload\.data|process\.env)/.test(src));
});
await test("sauvegarde manuelle : chiffree avant l'envoi, refusee sans cle", () => {
  const src = readFileSync(new URL("./backup-supabase-to-r2.mjs", import.meta.url), "utf8");
  const keyAt = src.indexOf("parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY)");
  assert.ok(keyAt > 0 && keyAt < src.indexOf("await runPgDump("), "cle verifiee avant l'export");
  assert.match(src, /uploadBackupToR2\(encryptBackup\(gzipped, encryptionKey\), key,/);
  assert.match(src, /backup-\$\{stamp\}\.sql\.gz\.enc/);
});
await test("restauration : le compteur des numeros automatiques repart apres le dernier numero", () => {
  const sql = restoreSql({
    format: "mapa-backup-v1",
    created_at: "2026-12-07T01:00:00.000Z",
    catalog: { sequences: [{ name: "journal_id_seq", last_value: 9 }], tables: [{ name: "journal", columns: [{ name: "id", type: "bigint", identity: "a", not_null: true }, { name: "x", type: "text" }] }] },
    data: { journal: [{ id: 9, x: "a" }] },
  }) as string;
  const line = `SELECT setval(pg_get_serial_sequence('public."journal"', 'id'), COALESCE((SELECT max("id") FROM public."journal"), 0) + 1, false);`;
  assert.ok(sql.includes(line), sql);
  assert.ok(sql.indexOf(line) > sql.indexOf("INSERT INTO") && sql.indexOf(line) < sql.indexOf("COMMIT;"));
});
await test("mot de passe de la base jamais affiche dans un message d'erreur", () => {
  const url = ["postgresql://postgres.test:", "faux-mot@de:passe", "@hote.invalid:5432/postgres"].join("");
  const out = mask(`Command failed: /bin/pg_dump ${url} --file x\nautre ${url}`);
  assert.ok(!/faux|passe/.test(out) && (out.match(/\*\*\*@hote\.invalid/g) ?? []).length === 2, out);
  const src = readFileSync(new URL("./backup-supabase-to-r2.mjs", import.meta.url), "utf8");
  assert.equal((src.match(/logErr\(`(pg_dump echec|ECHEC|stderr)[^\n]*maskDbUrl\(/g) ?? []).length, 3);
});

console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
