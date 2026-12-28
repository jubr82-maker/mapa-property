// Lecture d'un fichier .zip de photos (nov. 2026), dans le navigateur, sans
// paquet : repertoire central du zip, fichiers "stockes" ou "compresses"
// (deflate, decompresse par DecompressionStream, natif des navigateurs et
// de Node). Seules les images sont gardees, dans l'ordre alphabetique des
// noms (cf. sortByName). Zip64 et zips chiffres non pris en charge : le
// fichier est refuse avec un message clair.
import { MAX_PHOTO_BYTES } from "@/lib/images/limits";

export type ZipImage = { name: string; data: Uint8Array };

const IMAGE_NAME = /\.(jpe?g|png|webp|heic|heif|tiff?|avif|gif)$/i;

/** Fichier image a garder (dossiers systeme et fichiers caches exclus). */
export function isImageName(path: string): boolean {
  const parts = path.split("/");
  const base = parts[parts.length - 1] ?? "";
  if (!base || base.startsWith(".") || parts.some((p) => p === "__MACOSX" || p.startsWith("."))) return false;
  return IMAGE_NAME.test(base);
}

const collator = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

/** Ordre alphabetique des noms de fichiers ("photo-2" avant "photo-10"), puis du chemin. */
export function sortByName<T>(items: T[], name: (x: T) => string): T[] {
  const base = (x: T) => name(x).split("/").pop() ?? "";
  return [...items].sort((a, b) => collator.compare(base(a), base(b)) || collator.compare(name(a), name(b)));
}

/** Decompresse au plus `max` octets : une photo qui gonfle ne remplit pas la memoire (E31). */
async function inflateRaw(data: Uint8Array, max: number): Promise<Uint8Array> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const morceaux: Uint8Array[] = [];
  let taille = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    morceaux.push(value.subarray(0, max - taille));
    taille += Math.min(value.length, max - taille);
    if (taille < max) continue;
    await reader.cancel().catch(() => {});
    break;
  }
  const out = new Uint8Array(taille);
  let p = 0;
  for (const m of morceaux) {
    out.set(m, p);
    p += m.length;
  }
  return out;
}

/** Total decompresse accepte : des photos sont deja compressees, elles ne gonflent presque pas. */
const TOTAL_MIN = 200 * 1024 * 1024;
const GONFLEMENT_MAX = 10;

export class ZipError extends Error {}

/**
 * Images d'un zip, triees par nom. Lance ZipError si le fichier n'est pas
 * lisible. Une image de plus de MAX_PHOTO_BYTES est coupee un octet au-dela :
 * l'ecran la refuse ensuite pour sa taille, comme une photo deposee seule.
 */
export async function readZipImages(buffer: ArrayBuffer, maxFiles = 200): Promise<ZipImage[]> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // Fin du repertoire central (signature 0x06054b50), cherchee depuis la fin.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError("not_zip");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  if (count === 0xffff || p === 0xffffffff) throw new ZipError("zip64");
  const decoder = new TextDecoder("utf-8");
  const entrees: { name: string; method: number; raw: Uint8Array }[] = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) throw new ZipError("corrupt");
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/") || !isImageName(name)) continue;
    if (flags & 0x1) throw new ZipError("encrypted");
    if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw new ZipError("corrupt");
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (method !== 0 && method !== 8) throw new ZipError("method");
    entrees.push({ name, method, raw: bytes.subarray(start, start + compSize) });
  }
  const totalMax = Math.max(TOTAL_MIN, GONFLEMENT_MAX * bytes.length);
  let total = 0;
  const out: ZipImage[] = [];
  for (const { name, method, raw } of sortByName(entrees, (x) => x.name).slice(0, maxFiles)) {
    const data = method === 0 ? raw.slice(0, MAX_PHOTO_BYTES + 1) : await inflateRaw(raw, MAX_PHOTO_BYTES + 1);
    total += data.length;
    if (total > totalMax) throw new ZipError("corrupt");
    out.push({ name, data });
  }
  return out;
}
