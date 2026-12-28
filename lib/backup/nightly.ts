// Sauvegarde nocturne de la base (oct. 2026), lancee par /api/cron/backup.
// Etapes : export complet du schema public (structure et lignes), gzip
// (niveau 6 : moitie moins de calcul que le 9 pour 2 a 3 % de taille en plus),
// chiffrement AES-256-GCM (BACKUP_ENCRYPTION_KEY), depot dans le bucket R2
// prive des sauvegardes sous backups/nightly/, resume des nombres de lignes
// a cote, relecture complete, puis rotation (30 jours gardes). Resultat dans cron_runs
// (tache "backup"). Dependances injectees : testable sans reseau.
import { gunzipSync, gzipSync } from "node:zlib";
import { decryptBackup, encryptBackup, parseBackupKey } from "@/lib/backup/crypto";
import { rowCounts, structureDe, type BackupPayload } from "@/lib/backup/export";
import { tablesEnBaisse } from "@/lib/backup/report";
import { NIGHTLY_PREFIX, keysToDelete, listStamps, stampOf, type StoredObject } from "@/lib/backup/rotation";
import { codeErreur } from "@/lib/security/safe-log";

export type NightlyDeps = {
  exportDb: () => Promise<BackupPayload>;
  put: (key: string, body: Buffer, contentType: string) => Promise<void>;
  /** Relit un objet du stockage des sauvegardes. */
  read: (key: string) => Promise<Buffer>;
  list: (prefix: string) => Promise<StoredObject[]>;
  remove: (key: string) => Promise<void>;
  record: (task: string, ok: boolean, detail: string) => Promise<void>;
  keyBase64: string | undefined;
  now?: () => Date;
};

export type NightlyResult = { ok: boolean; detail: string; key?: string; sizeBytes?: number; counts?: Record<string, number>; kept?: number; deleted?: number };

export type BackupSummary = { stamp: string; created_at: string; size_bytes: number; counts: Record<string, number> };

async function lireResume(deps: NightlyDeps, stamp: string): Promise<BackupSummary | null> {
  try {
    return JSON.parse((await deps.read(`${NIGHTLY_PREFIX}${stamp}.counts.json`)).toString("utf8")) as BackupSummary;
  } catch {
    return null;
  }
}

/** « non_lue » : le stockage n'a pas rendu le fichier, qui est peut-etre bon. */
async function relire(deps: NightlyDeps, fileKey: string, key: Buffer, creeLe: string, counts: Record<string, number>): Promise<"bonne" | "abimee" | "non_lue"> {
  const brut = await deps.read(fileKey).catch(() => null);
  if (!brut?.length) return "non_lue";
  try {
    const p = JSON.parse(gunzipSync(decryptBackup(brut, key)).toString("utf8")) as BackupPayload;
    const lus = rowCounts(p);
    return p.created_at === creeLe && Object.keys(lus).length === Object.keys(counts).length && Object.entries(counts).every(([t, n]) => lus[t] === n) ? "bonne" : "abimee";
  } catch {
    return "abimee";
  }
}

export async function runNightlyBackup(deps: NightlyDeps): Promise<NightlyResult> {
  const now = deps.now?.() ?? new Date();
  let result: NightlyResult;
  try {
    // Cle verifiee AVANT l'export : jamais de fichier non chiffre.
    const key = parseBackupKey(deps.keyBase64);
    const payload = await deps.exportDb();
    const counts = rowCounts(payload);
    const encrypted = encryptBackup(gzipSync(Buffer.from(JSON.stringify(payload)), { level: 6 }), key);
    const stamp = stampOf(now);
    const fileKey = `${NIGHTLY_PREFIX}${stamp}.json.gz.enc`;
    // Resume de la sauvegarde precedente, lu avant d'en ajouter une.
    const precedente = listStamps(await deps.list(NIGHTLY_PREFIX))[0];
    const veille = precedente ? await lireResume(deps, precedente) : null;
    await deps.put(fileKey, encrypted, "application/octet-stream");
    // E20 : relue dans le stockage et dechiffree. Un fichier abime est retire,
    // un fichier non relu reste sans resume : ni l'un ni l'autre ne compte comme
    // une sauvegarde (rotation.ts), et rien d'ancien n'est alors efface.
    const etat = await relire(deps, fileKey, key, payload.created_at, counts);
    if (etat === "abimee") await deps.remove(fileKey).catch(() => {});
    if (etat !== "bonne") throw new Error("relecture_impossible");
    const summary: BackupSummary = { stamp, created_at: now.toISOString(), size_bytes: encrypted.length, counts };
    await deps.put(`${NIGHTLY_PREFIX}${stamp}.counts.json`, Buffer.from(JSON.stringify(summary)), "application/json");
    const objects = await deps.list(NIGHTLY_PREFIX);
    const toDelete = keysToDelete(objects);
    for (const k of toDelete) await deps.remove(k);
    const kept = listStamps(objects.filter((o) => !toDelete.includes(o.key))).length;
    const rows = Object.values(counts).reduce((a, b) => a + b, 0);
    const baisses = tablesEnBaisse(counts, veille?.counts ?? null);
    result = { ok: true, key: fileKey, sizeBytes: encrypted.length, counts, kept, deleted: toDelete.length, detail: `ok taille=${encrypted.length} tables=${Object.keys(counts).length} lignes=${rows} gardees=${kept} supprimees=${toDelete.length} structure=${structureDe(payload.catalog)}${baisses.length ? ` baisses=${baisses.join(",")}` : ""}`.slice(0, 300) };
  } catch (e) {
    // D11 : un code, jamais le message brut du stockage ou du reseau.
    result = { ok: false, detail: `echec ${codeErreur(e)}`.slice(0, 300) };
  }
  await deps.record("backup", result.ok, result.detail);
  return result;
}
