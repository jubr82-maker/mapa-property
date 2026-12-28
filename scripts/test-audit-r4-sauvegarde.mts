// Audit du 28 dec. 2026, controle neutre DE, N5 : une sauvegarde de nuit abimee,
// ou jamais relue, ne compte pas, ne chasse jamais une bonne sauvegarde et n'est
// jamais prise par « --latest ». Faux stockage en memoire, cle tiree au hasard
// ici, aucun reseau, aucun fichier de cles. Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-r4-sauvegarde.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BackupPayload } from "../lib/backup/export";
import { runNightlyBackup } from "../lib/backup/nightly";
import * as rotation from "../lib/backup/rotation";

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
const cle = randomBytes(32).toString("base64");
const contenu: BackupPayload = { format: "mapa-backup-v1", created_at: "x", catalog: { tables: [], sequences: [], generated_at: "x" }, data: { leads: [{ id: 1 }] } };
const nom = (d: string, fin: "json.gz.enc" | "counts.json" = "json.gz.enc") => `backups/nightly/${d}.${fin}`;
const store = new Map<string, Buffer>();
const notes: string[] = [];
type Panne = "abime" | "lecture" | "resume" | "effacement";
const lancer = (heure: string, pannes: Panne[] = []) =>
  runNightlyBackup({
    exportDb: async () => contenu,
    put: async (k, b) => {
      if (pannes.includes("resume") && k.endsWith(".counts.json")) throw new Error("depot_refuse");
      store.set(k, pannes.includes("abime") && k.endsWith(".enc") ? b.subarray(0, b.length - 3) : b);
    },
    read: async (k) => {
      if (pannes.includes("lecture") && k.endsWith(".enc")) throw new Error("coupure");
      return store.get(k) ?? Buffer.alloc(0);
    },
    list: async (p) => [...store.keys()].filter((k) => k.startsWith(p)).map((key) => ({ key })),
    remove: async (k) => {
      if (pannes.includes("effacement")) throw new Error("effacement_refuse");
      store.delete(k);
    },
    record: async (_t, _ok, d) => void notes.push(d),
    keyBase64: cle,
    now: () => new Date(heure),
  });
/** Une bonne sauvegarde par nuit, du 1er au 27 decembre. */
const semer = () => {
  store.clear();
  for (let j = 1; j <= 27; j++) for (const f of ["json.gz.enc", "counts.json"] as const) store.set(nom(`2026-12-${String(j).padStart(2, "0")}T01-00-00Z`, f), Buffer.from("x"));
};
const objets = () => [...store.keys()].map((key) => ({ key }));

await test("N5 : fichier abime : retire du stockage, echec note, aucune ancienne touchee", async () => {
  semer();
  const avant = [...store.keys()].sort();
  const r = await lancer("2026-12-28T01:00:00Z", ["abime"]);
  assert.equal(r.ok, false);
  assert.match(r.detail, /relecture/);
  assert.deepEqual([...store.keys()].sort(), avant);
});
await test("N5 : fichier non relu (stockage coupe) : garde, mais ne compte pas comme sauvegarde", async () => {
  semer();
  assert.equal((await lancer("2026-12-28T01:00:00Z", ["lecture"])).ok, false);
  assert.ok(store.has(nom("2026-12-28T01-00-00Z")), "peut-etre bon : pas efface");
  assert.equal(rotation.listStamps(objets())[0], "2026-12-27T01-00-00Z");
});
await test("N5 : fichier abime que le stockage refuse d'effacer : meme cause dite, la bonne du jour reste", async () => {
  semer();
  assert.equal((await lancer("2026-12-28T01:00:00Z")).ok, true);
  const r = await lancer("2026-12-28T09:00:00Z", ["abime", "effacement"]);
  assert.match(r.detail, /relecture/);
  assert.ok(store.has(nom("2026-12-28T09-00-00Z")));
  assert.equal((await lancer("2026-12-29T01:00:00Z")).ok, true);
  assert.ok(store.has(nom("2026-12-28T01-00-00Z")) && store.has(nom("2026-12-28T01-00-00Z", "counts.json")));
});
await test("N5 : des fichiers sans resume, meme nombreux et plus recents, ne chassent aucune bonne sauvegarde, puis partent a leur tour", async () => {
  const bonnes = Array.from({ length: 30 }, (_, i) => rotation.stampOf(new Date(Date.UTC(2026, 10, 1 + i, 1))));
  const abimees = [...Array.from({ length: 30 }, (_, i) => rotation.stampOf(new Date(Date.UTC(2026, 10, 1 + i, 9)))), ...Array.from({ length: 40 }, (_, i) => rotation.stampOf(new Date(Date.UTC(2026, 11, 1 + i, 1))))];
  const tout = [...bonnes.flatMap((d) => [{ key: nom(d) }, { key: nom(d, "counts.json") }]), ...abimees.map((d) => ({ key: nom(d) }))];
  const partis = rotation.keysToDelete(tout);
  assert.deepEqual(partis.filter((k) => bonnes.some((d) => k.includes(d))), []);
  assert.equal(abimees.length - partis.length, rotation.KEEP_BACKUPS, "les fichiers sans resume ne s'accumulent pas");
  assert.equal(rotation.listStamps(tout).length, 30);
});
await test("N5 : resume non depose : echec, et la sauvegarde ne passe pas devant une bonne", async () => {
  semer();
  assert.equal((await lancer("2026-12-28T01:00:00Z", ["resume"])).ok, false);
  assert.equal(rotation.listStamps(objets())[0], "2026-12-27T01-00-00Z");
});
await test("N5 : « --latest » de la restauration et la reprise des effacements prennent la derniere bonne", async () => {
  const { derniereBonne } = rotation as unknown as { derniereBonne: (o: { key: string }[]) => { cle: string | null; ignorees: number } };
  semer();
  store.set(nom("2026-12-28T01-00-00Z"), Buffer.from("abime"));
  assert.deepEqual(derniereBonne(objets()), { cle: nom("2026-12-27T01-00-00Z"), ignorees: 1 });
  assert.deepEqual(derniereBonne([{ key: nom("2026-12-28T01-00-00Z") }]), { cle: null, ignorees: 1 });
  for (const f of ["restore-backup.mjs", "restauration/rejouer-effacements.mts"]) {
    const src = readFileSync(join(import.meta.dirname, f), "utf8");
    assert.match(src, /derniereBonne\(/, f);
    assert.ok(!/\.endsWith\("\.json\.gz\.enc"\)\)\.sort\(\)\.pop\(\)/.test(src), f);
  }
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
