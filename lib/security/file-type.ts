// Detection du type de fichier par sa signature binaire (oct. 2026) :
// OWASP ASVS 12.2.1 (verifier le type par le contenu, pas par l'extension
// ni par le type MIME declare par le navigateur).

export type DetectedFile =
  | { kind: "pdf"; mime: "application/pdf"; ext: "pdf" }
  | { kind: "png"; mime: "image/png"; ext: "png" }
  | { kind: "jpeg"; mime: "image/jpeg"; ext: "jpg" }
  | { kind: "webp"; mime: "image/webp"; ext: "webp" }
  | { kind: "ooxml"; mime: string; ext: "docx" | "xlsx" | "pptx" }
  | { kind: "ole"; mime: string; ext: "doc" | "xls" | "ppt" }
  | { kind: "mp4"; mime: "video/mp4"; ext: "mp4" }
  | { kind: "webm"; mime: "video/webm"; ext: "webm" };

const startsWith = (b: Uint8Array, sig: number[], offset = 0) =>
  sig.every((v, i) => b[offset + i] === v);

const OOXML: Record<string, { ext: "docx" | "xlsx" | "pptx"; mime: string }> = {
  docx: { ext: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  xlsx: { ext: "xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  pptx: { ext: "pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
};

const OLE: Record<string, { ext: "doc" | "xls" | "ppt"; mime: string }> = {
  doc: { ext: "doc", mime: "application/msword" },
  xls: { ext: "xls", mime: "application/vnd.ms-excel" },
  ppt: { ext: "ppt", mime: "application/vnd.ms-powerpoint" },
};

/** Marques ISOBMFF des photos HEIC / HEIF (iPhone) et AVIF. */
const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

function isoBrand(b: Uint8Array): string | null {
  if (b.length < 12 || !startsWith(b, [0x66, 0x74, 0x79, 0x70], 4)) return null;
  return String.fromCharCode(...b.slice(8, 12)).toLowerCase();
}

export type PhotoKind = "jpeg" | "png" | "webp" | "gif" | "tiff" | "heif" | "avif";

/**
 * Format d'une PHOTO d'apres son contenu, sinon null (etape 1, dec. 2026) :
 * liste fermee de formats en points. Un SVG (texte, scripts possibles), un
 * PDF ou tout autre fichier renomme en .jpg est refuse avant tout traitement.
 */
export function detectPhotoType(b: Uint8Array): PhotoKind | null {
  if (b.length < 12) return null;
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return "gif";
  if (startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a])) return "tiff";
  const brand = isoBrand(b);
  if (brand && HEIF_BRANDS.has(brand)) return "heif";
  if (brand && AVIF_BRANDS.has(brand)) return "avif";
  return null;
}

/** Extension et type d'une VIDEO d'apres son contenu (mp4, mov, webm), sinon null. */
export function detectVideoType(b: Uint8Array): { ext: "mp4" | "mov" | "webm"; mime: string } | null {
  if (startsWith(b, [0x1a, 0x45, 0xdf, 0xa3])) return { ext: "webm", mime: "video/webm" };
  const brand = isoBrand(b);
  if (!brand || HEIF_BRANDS.has(brand) || AVIF_BRANDS.has(brand)) return null;
  return brand === "qt  " ? { ext: "mov", mime: "video/quicktime" } : { ext: "mp4", mime: "video/mp4" };
}

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (u16(b, i) | (u16(b, i + 2) << 16)) >>> 0;

/** Word, Excel ou PowerPoint d'apres la liste interne du fichier ZIP, sinon null. */
function typeOoxml(b: Uint8Array): "docx" | "xlsx" | "pptx" | null {
  let fin = b.length - 22;
  while (fin >= 0 && u32(b, fin) !== 0x06054b50) fin--;
  if (fin < 0) return null;
  let p = u32(b, fin + 16);
  const noms = new Set<string>();
  for (let n = u16(b, fin + 10); n > 0 && p + 46 <= b.length && u32(b, p) === 0x02014b50; n--) {
    const long = u16(b, p + 28);
    noms.add(String.fromCharCode(...b.subarray(p + 46, p + 46 + Math.min(long, 200))));
    p += 46 + long + u16(b, p + 30) + u16(b, p + 32);
  }
  if (!noms.has("[Content_Types].xml")) return null;
  return noms.has("word/document.xml") ? "docx" : noms.has("xl/workbook.xml") ? "xlsx" : noms.has("ppt/presentation.xml") ? "pptx" : null;
}

/** Anciens fichiers Office : nom du flux principal, ecrit sur deux octets par lettre. */
function typeOle(b: Uint8Array): "doc" | "xls" | "ppt" | null {
  const contenu = Buffer.from(b.buffer, b.byteOffset, b.byteLength);
  const a = (flux: string) => contenu.includes(Buffer.from(flux, "utf16le"));
  return a("WordDocument") ? "doc" : a("PowerPoint Document") ? "ppt" : a("Workbook") ? "xls" : null;
}

/** Au-dela, on considere avoir recu le fichier entier et non son seul debut. */
const DEBUT_SEUL = 64;

/**
 * @param bytes fichier ENTIER pour reconnaitre Word et Excel par leur contenu
 *   (audit du 28 dec. 2026, E29), ou seulement son debut (16 octets).
 * @param originalName nom d'origine : sert UNIQUEMENT, quand seul le debut est
 *   donne, a distinguer docx / xlsx / pptx. Jamais a decider du type.
 */
export function detectFileType(bytes: Uint8Array, originalName = ""): DetectedFile | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { kind: "pdf", mime: "application/pdf", ext: "pdf" };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { kind: "png", mime: "image/png", ext: "png" };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { kind: "jpeg", mime: "image/jpeg", ext: "jpg" };
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return { kind: "webp", mime: "image/webp", ext: "webp" };
  }
  if (startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4)) return { kind: "mp4", mime: "video/mp4", ext: "mp4" };
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return { kind: "webm", mime: "video/webm", ext: "webm" };
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    const ext = bytes.length > DEBUT_SEUL ? typeOle(bytes) : (originalName.toLowerCase().split(".").pop() ?? "");
    const o = ext ? OLE[ext] : undefined;
    return o ? { kind: "ole", mime: o.mime, ext: o.ext } : null;
  }
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const ext = bytes.length > DEBUT_SEUL ? typeOoxml(bytes) : (originalName.toLowerCase().split(".").pop() ?? "");
    const o = ext ? OOXML[ext] : undefined;
    return o ? { kind: "ooxml", mime: o.mime, ext: o.ext } : null;
  }
  return null;
}
