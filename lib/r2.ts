// Sprint C11-bis — Helper Cloudflare R2 (S3-compatible API) pour migration
// des videos depuis Supabase Storage (egress 5 GB/mois Free) vers R2
// (egress illimite gratuit, 10 GB stockage). Consomme par :
//  - scripts/migrate-videos-supabase-to-r2.mjs (migration initiale)
//  - app/api/admin/upload-video/route.ts (uploads futurs depuis /admin)
//  - components/media/VideoR2.tsx (rendu cote client via getR2Url)
//
// Degradation gracieuse : si les env vars R2_* manquent (dev local sans
// .env.local R2), on log un warn et les fonctions throw a l'usage. Pas
// d'exception au module load -> next build reste vert meme sans creds.

import {
  S3Client,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID ?? "";
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID ?? "";
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY ?? "";
const R2_PUBLIC_URL = process.env.R2_PUBLIC_URL ?? "";
const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME ?? "";

const r2Configured = Boolean(
  R2_ACCOUNT_ID &&
    R2_ACCESS_KEY_ID &&
    R2_SECRET_ACCESS_KEY &&
    R2_PUBLIC_URL &&
    R2_BUCKET_NAME,
);

if (!r2Configured && typeof process !== "undefined") {
  // Warn une seule fois au module load. En prod Vercel, toutes les vars
  // sont presentes -> aucun warning. En dev sans creds, le warn signale
  // que R2 est desactive sans bloquer le build.
  console.warn(
    "[R2] Missing env vars — R2 features disabled (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_URL, R2_BUCKET_NAME)",
  );
}

// Client S3 toujours instancie (les credentials peuvent etre vides, les
// fonctions ci-dessous garderont contre l'usage non configure).
export const r2Client = new S3Client({
  region: "auto",
  endpoint: R2_ACCOUNT_ID
    ? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
    : "https://invalid.r2.cloudflarestorage.com",
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  },
});

export const R2_BUCKET = R2_BUCKET_NAME;
export const R2_PUBLIC_URL_BASE = R2_PUBLIC_URL.replace(/\/$/, "");

export function isR2Configured(): boolean {
  return r2Configured;
}

function requireR2(): void {
  if (!r2Configured) {
    throw new Error(
      "R2 not configured — set R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY/R2_PUBLIC_URL/R2_BUCKET_NAME",
    );
  }
}

/** URL publique d'un objet R2 (consommee par <video src=...>). */
export function getR2Url(filename: string): string {
  const key = filename.startsWith("/") ? filename.slice(1) : filename;
  return `${R2_PUBLIC_URL_BASE}/${key}`;
}

/** Upload multipart (resilient aux gros fichiers, retry interne SDK). */
export async function uploadToR2(
  file: Buffer | Uint8Array,
  filename: string,
  contentType: string,
): Promise<{ filename: string; publicUrl: string; size: number }> {
  requireR2();
  const upload = new Upload({
    client: r2Client,
    params: {
      Bucket: R2_BUCKET,
      Key: filename,
      Body: file,
      ContentType: contentType,
    },
  });
  await upload.done();
  return {
    filename,
    publicUrl: getR2Url(filename),
    size: file.byteLength,
  };
}

export async function deleteFromR2(filename: string): Promise<void> {
  requireR2();
  await r2Client.send(
    new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: filename }),
  );
}

/** Idempotence : true si l'objet existe deja dans R2 (skip migration). */
export async function checkR2Object(filename: string): Promise<boolean> {
  if (!r2Configured) return false;
  try {
    await r2Client.send(
      new HeadObjectCommand({ Bucket: R2_BUCKET, Key: filename }),
    );
    return true;
  } catch {
    return false;
  }
}

export type VideoMetadata = {
  filename: string;
  publicUrl: string;
  contentType: string;
  size: number;
};

// ============================================================================
// Sprint Backup Supabase -> R2 — instance dediee bucket privé "mapa-property-
// backups" avec credentials separees (R2_BACKUP_*). Aucune interference avec
// le pipeline videos ci-dessus.
//
// Credentials dediees (token R2 distinct) -> blast radius minimal : meme si
// les creds videos fuitent, les backups restent protegees, et vice-versa.
// L'endpoint est le meme compte Cloudflare (R2_ACCOUNT_ID partage).
// ============================================================================

const R2_BACKUP_ACCESS_KEY_ID = process.env.R2_BACKUP_ACCESS_KEY_ID ?? "";
const R2_BACKUP_SECRET_ACCESS_KEY =
  process.env.R2_BACKUP_SECRET_ACCESS_KEY ?? "";
const R2_BACKUP_BUCKET_NAME = process.env.R2_BACKUP_BUCKET ?? "";

const backupR2Configured = Boolean(
  R2_ACCOUNT_ID &&
    R2_BACKUP_ACCESS_KEY_ID &&
    R2_BACKUP_SECRET_ACCESS_KEY &&
    R2_BACKUP_BUCKET_NAME,
);

/**
 * Adresse du stockage des sauvegardes (etape 0, dec. 2026). Avec
 * R2_BACKUP_JURISDICTION=eu, le client parle a l'adresse europeenne de
 * Cloudflare (<compte>.eu.r2.cloudflarestorage.com) : un bucket cree avec
 * la juridiction EU n'est joignable que par elle, et ses donnees restent
 * dans l'Union europeenne. Sans la variable, rien ne change.
 * Marche a suivre : docs/sauvegarde.md.
 */
export function backupR2Endpoint(accountId: string, jurisdiction: string | undefined): string {
  if (!accountId) return "https://invalid.r2.cloudflarestorage.com";
  const j = String(jurisdiction ?? "").trim().toLowerCase();
  return j === "eu" ? `https://${accountId}.eu.r2.cloudflarestorage.com` : `https://${accountId}.r2.cloudflarestorage.com`;
}

export const R2_BACKUP_ENDPOINT = backupR2Endpoint(R2_ACCOUNT_ID, process.env.R2_BACKUP_JURISDICTION);

export const backupR2Client = new S3Client({
  region: "auto",
  endpoint: R2_BACKUP_ENDPOINT,
  credentials: {
    accessKeyId: R2_BACKUP_ACCESS_KEY_ID,
    secretAccessKey: R2_BACKUP_SECRET_ACCESS_KEY,
  },
});

export const R2_BACKUP_BUCKET = R2_BACKUP_BUCKET_NAME;

export function isBackupR2Configured(): boolean {
  return backupR2Configured;
}

function requireBackupR2(): void {
  if (!backupR2Configured) {
    throw new Error(
      "Backup R2 not configured — set R2_ACCOUNT_ID/R2_BACKUP_ACCESS_KEY_ID/R2_BACKUP_SECRET_ACCESS_KEY/R2_BACKUP_BUCKET",
    );
  }
}

/** Upload sur le bucket backups (privé). Pas d'URL publique exposee. */
export async function uploadBackupToR2(
  file: Buffer | Uint8Array,
  key: string,
  contentType: string,
): Promise<{ key: string; size: number }> {
  requireBackupR2();
  const upload = new Upload({
    client: backupR2Client,
    params: {
      Bucket: R2_BACKUP_BUCKET,
      Key: key,
      Body: file,
      ContentType: contentType,
    },
  });
  await upload.done();
  return { key, size: file.byteLength };
}

/** Liste les objets du bucket backups (utile pour la rotation). */
export async function listBackupR2Objects(prefix: string): Promise<
  Array<{ key: string; lastModified: Date | undefined; size: number | undefined }>
> {
  requireBackupR2();
  const results: Array<{
    key: string;
    lastModified: Date | undefined;
    size: number | undefined;
  }> = [];
  let continuationToken: string | undefined;
  do {
    const res = await backupR2Client.send(
      new ListObjectsV2Command({
        Bucket: R2_BACKUP_BUCKET,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );
    for (const obj of res.Contents ?? []) {
      if (!obj.Key) continue;
      results.push({
        key: obj.Key,
        lastModified: obj.LastModified,
        size: obj.Size,
      });
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);
  return results;
}

/** Lit un objet du bucket backups (resume de la sauvegarde, restauration). */
export async function getBackupFromR2(key: string): Promise<Buffer> {
  requireBackupR2();
  const res = await backupR2Client.send(new GetObjectCommand({ Bucket: R2_BACKUP_BUCKET, Key: key }));
  const bytes = await res.Body?.transformToByteArray();
  return Buffer.from(bytes ?? []);
}

export async function deleteBackupFromR2(key: string): Promise<void> {
  requireBackupR2();
  await backupR2Client.send(
    new DeleteObjectCommand({ Bucket: R2_BACKUP_BUCKET, Key: key }),
  );
}
