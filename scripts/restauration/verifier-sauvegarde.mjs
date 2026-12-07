// Verification de la derniere sauvegarde (etape 1, dec. 2026). A lancer par
// Julien dans Terminal.app, une fois par mois (reseau necessaire) :
//   cd ~/Projects-Claude/mapa-property-nextjs
//   node --import tsx scripts/restauration/verifier-sauvegarde.mjs
// Une autre sauvegarde : ajouter --key backups/nightly/<date>.json.gz.enc
//
// Le script telecharge le fichier chiffre, le dechiffre EN MEMOIRE, compte les
// lignes de chaque table et compare avec le resume .counts.json depose la meme
// nuit. Il n'ecrit RIEN sur le disque et n'affiche que des noms de tables et
// des nombres. Variables lues dans .env.local : BACKUP_ENCRYPTION_KEY,
// R2_ACCOUNT_ID, R2_BACKUP_ACCESS_KEY_ID, R2_BACKUP_SECRET_ACCESS_KEY,
// R2_BACKUP_BUCKET et, si utilisee, R2_BACKUP_JURISDICTION.
import { gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Au-dela, la sauvegarde de la nuit n'a pas tourne. */
const MAX_AGE_HOURS = 36;

/** Lignes par table, trois sources comparees : contenu, structure, resume. */
export function compareBackup(payload, summary) {
  if (payload?.format !== "mapa-backup-v1" || !payload.data || !Array.isArray(payload.catalog?.tables)) throw new Error("format de sauvegarde inconnu");
  const counted = Object.fromEntries(Object.entries(payload.data).map(([name, rows]) => [name, Array.isArray(rows) ? rows.length : -1]));
  const names = [...new Set([...payload.catalog.tables.map((t) => t.name), ...Object.keys(counted), ...Object.keys(summary?.counts ?? {})])].sort();
  const lines = names.map((name) => {
    const found = counted[name] ?? null;
    const expected = summary?.counts?.[name] ?? null;
    return { name, found, expected, ok: found !== null && found >= 0 && found === expected };
  });
  return { lines, ok: lines.length > 0 && lines.every((l) => l.ok), rows: lines.reduce((n, l) => n + Math.max(0, l.found ?? 0), 0) };
}

/** Derniere sauvegarde et son resume. */
export function latestPair(keys, wanted) {
  const file = wanted ?? keys.filter((k) => k.endsWith(".json.gz.enc")).sort().pop();
  if (!file || !file.endsWith(".json.gz.enc")) return null;
  const summary = file.replace(/\.json\.gz\.enc$/, ".counts.json");
  return { file, summary: keys.includes(summary) ? summary : null };
}

/** Verification complete, lecture injectee (testee sans reseau). Rend le code de sortie. */
export async function verify({ list, read, decrypt, wanted, now = Date.now(), print = console.log }) {
  const pair = latestPair(await list(), wanted);
  if (!pair) {
    print("ECHEC : aucune sauvegarde trouvee dans R2.");
    return 1;
  }
  print(`Sauvegarde : ${pair.file}`);
  if (!pair.summary) {
    print("ECHEC : le resume .counts.json de cette sauvegarde manque.");
    return 1;
  }
  const summary = JSON.parse((await read(pair.summary)).toString("utf8"));
  const payload = JSON.parse(gunzipSync(decrypt(await read(pair.file))).toString("utf8"));
  const r = compareBackup(payload, summary);
  const width = Math.max(...r.lines.map((l) => l.name.length), 5);
  for (const l of r.lines) print(`${l.ok ? "OK    " : "ECART "} ${l.name.padEnd(width)} ${l.found ?? "absente"}${l.ok ? "" : ` (resume : ${l.expected ?? "absente"})`}`);
  const ageHours = Math.round((now - Date.parse(payload.created_at)) / 3_600_000);
  const old = !wanted && !(ageHours <= MAX_AGE_HOURS);
  print(`\n${r.lines.length} tables, ${r.rows} lignes, sauvegarde faite il y a ${ageHours} heures.`);
  if (old) print(`ATTENTION : la derniere sauvegarde a plus de ${MAX_AGE_HOURS} heures. Regarder Sante du site dans l'admin.`);
  print(r.ok && !old ? "RESULTAT : la sauvegarde se dechiffre et elle est complete." : "RESULTAT : sauvegarde A VERIFIER, voir les lignes ci-dessus.");
  return r.ok && !old ? 0 : 1;
}

async function main() {
  const { config } = await import("dotenv");
  config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".env.local"), quiet: true });
  const { decryptBackup, parseBackupKey } = await import("../../lib/backup/crypto.ts");
  const { NIGHTLY_PREFIX } = await import("../../lib/backup/rotation.ts");
  const { getBackupFromR2, isBackupR2Configured, listBackupR2Objects } = await import("../../lib/r2.ts");
  if (!isBackupR2Configured()) throw new Error("R2 non configure dans .env.local (R2_ACCOUNT_ID, R2_BACKUP_...)");
  const key = parseBackupKey(process.env.BACKUP_ENCRYPTION_KEY);
  const i = process.argv.indexOf("--key");
  return verify({
    list: async () => (await listBackupR2Objects(NIGHTLY_PREFIX)).map((o) => o.key),
    read: getBackupFromR2,
    decrypt: (file) => decryptBackup(file, key),
    wanted: i > 0 ? process.argv[i + 1] : undefined,
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      const m = e instanceof Error ? e.message : String(e);
      console.error(`ECHEC : ${/unable to authenticate/i.test(m) ? "mauvaise cle ou fichier modifie, le dechiffrement est refuse" : m}`);
      process.exit(1);
    });
}
