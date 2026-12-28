// lib/images/process-upload.ts — mission "saisie et affichage des biens"
// (point 4) puis "conversion HEIC fonctionnelle" (correction).
//
// CORRECTIF PROUVÉ : la version precedente pretendait que sharp decodait
// le HEIC nativement, sur la seule foi de l'introspection locale de
// sharp.format.heif — jamais teste sur un vrai fichier. Test reel effectue
// (cf. rapport de mission) : sharp echoue systematiquement sur tout
// fichier HEIC encode en HEVC (le format des photos iPhone), y compris en
// local sur macOS, avec l'erreur :
//   "heif: Error while loading plugin: Support for this compression
//   format has not been built in: HEVC (a suitable decoder plugin is
//   libde265)"
// Confirme par la documentation officielle de sharp (sharp.pixelplumbing.com
// /install) : les binaires precompiles supportent "JPEG, PNG, Ultra HDR,
// WebP, AVIF, TIFF, GIF and SVG" en entree — le HEIC (codec HEVC) est
// absent de cette liste sur TOUTE plateforme, pas seulement Vercel. sharp
// lit le CONTENEUR HEIF (metadonnees) mais pas le codec HEVC qu'il
// contient : d'ou la confusion initiale.
//
// SOLUTION : heic-convert (via libheif-js, compilation WebAssembly
// Emscripten de libheif incluant son propre decodeur HEVC, independante
// du binaire natif de sharp) decode le HEIC en PNG. Le reste du pipeline
// (orientation, redimensionnement, metadonnees, encodage WebP) reste geré
// par sharp, deja valide pour tous les autres formats.
//
// Traite TOUTE photo envoyee depuis l'admin, quel que soit son format
// d'origine (HEIC/HEIF pris directement par un iPhone, JPEG, PNG, WebP,
// TIFF), server-side :
//
//   1. Detection — lecture des 12 premiers octets (boite ISOBMFF "ftyp" +
//      marque) pour distinguer HEIC/HEIF de tout le reste, sans dependre
//      de l'extension du fichier.
//   2. Decodage — heic-convert (HEIC/HEIF) ou sharp directement (tous les
//      autres formats, deja decodables nativement — JPEG/PNG/WebP/TIFF).
//   3. Orientation — pour le chemin HEIC, le tag EXIF Orientation est lu
//      depuis le conteneur d'origine (sharp sait le faire meme sans
//      decoder les pixels) et applique manuellement, puisque le PNG
//      intermediaire ne le porte pas. Pour les autres formats, .rotate()
//      sans argument de sharp applique directement le tag EXIF.
//   4. Redimensionnement — largeur max raisonnable pour le plus grand
//      usage du site (fiche detail / lightbox), jamais d'agrandissement.
//   5. Confidentialite — sharp NE conserve PAS les metadonnees EXIF/GPS
//      par defaut (il faudrait appeler .withMetadata() explicitement
//      pour les garder, ce que ce module ne fait jamais).
//   6. Encodage — WebP qualite elevee.

import sharp, { type Sharp } from "sharp";
import heicConvert from "heic-convert";
import { detectPhotoType } from "@/lib/security/file-type";

const MAX_WIDTH = 2400;
const WEBP_QUALITY = 85;

export interface ProcessedImage {
  buffer: Buffer;
  contentType: "image/webp";
  extension: "webp";
  width: number;
  height: number;
}

// Etape 1 (dec. 2026) : surface maximale decodee, contre une petite image
// qui se deplie en plusieurs milliards de points (memoire saturee).
export const MAX_PIXELS = 120_000_000;

/** Fichier refuse : son contenu n'est pas une photo d'un format accepte. */
export class NotAPhotoError extends Error {
  constructor() {
    super("not_a_photo");
    this.name = "NotAPhotoError";
  }
}

/** Photo dont la surface annoncee depasse MAX_PIXELS. */
export class ImageTooLargeError extends Error {
  constructor() {
    super("image_too_large");
    this.name = "ImageTooLargeError";
  }
}

/**
 * Plus grande surface annoncee par une photo HEIC : blocs « ispe », toujours
 * presents dans ce format. Lue AVANT la conversion, qui deplie toute l'image en
 * memoire (audit du 28 dec. 2026, E31). 0 : aucune taille, fichier abime.
 */
function pixelsHeif(b: Buffer): number {
  let max = 0;
  for (let i = b.indexOf("ispe"); i !== -1 && i + 16 <= b.length; i = b.indexOf("ispe", i + 4)) max = Math.max(max, b.readUInt32BE(i + 8) * b.readUInt32BE(i + 12));
  return max;
}

// Table standard EXIF Orientation (1-8) -> transformation sharp
// equivalente. Necessaire uniquement pour le chemin HEIC : le PNG produit
// par heic-convert ne porte pas ce tag, contrairement a un JPEG/TIFF que
// sharp sait auto-orienter directement via .rotate().
function applyExifOrientation(
  image: Sharp,
  orientation: number | undefined,
): Sharp {
  switch (orientation) {
    case 2:
      return image.flop();
    case 3:
      return image.rotate(180);
    case 4:
      return image.flip();
    case 5:
      return image.rotate(90).flop();
    case 6:
      return image.rotate(90);
    case 7:
      return image.rotate(270).flop();
    case 8:
      return image.rotate(270);
    default:
      return image;
  }
}

/**
 * Convertit une image quelconque (HEIC/HEIF/JPEG/PNG/WebP/TIFF) en WebP
 * haute qualite, oriente correctement, sans metadonnees EXIF/GPS,
 * redimensionnee au maximum utile pour le site. Lance une erreur
 * explicite si le fichier n'est pas une image decodable (ex. fichier
 * corrompu ou format non supporte) — a la charge de l'appelant de
 * retourner un message clair au visiteur/admin.
 */
export async function processUploadedImage(
  input: Buffer,
): Promise<ProcessedImage> {
  let pipeline: Sharp;

  // Type lu dans le contenu (jamais le nom ni la declaration du
  // navigateur) : SVG, PDF et tout autre fichier refuses avant sharp.
  const kind = detectPhotoType(input);
  if (!kind) throw new NotAPhotoError();

  if (kind === "heif") {
    const pixels = pixelsHeif(input);
    if (!pixels) throw new NotAPhotoError();
    if (pixels > MAX_PIXELS) throw new ImageTooLargeError();
    // Orientation lue depuis le conteneur HEIF d'origine AVANT decodage
    // (sharp lit les metadonnees du conteneur meme s'il ne sait pas
    // decoder les pixels HEVC — verifie). Best-effort : une image sans
    // tag orientation, ou un echec de lecture de metadonnees, ne bloque
    // jamais la conversion.
    let orientation: number | undefined;
    try {
      const meta = await sharp(input, { failOn: "none" }).metadata();
      orientation = meta.orientation;
    } catch {
      orientation = undefined;
    }

    const pngBuffer = await heicConvert({
      buffer: input,
      format: "PNG",
    });
    pipeline = applyExifOrientation(sharp(pngBuffer, { limitInputPixels: MAX_PIXELS }), orientation);
  } else {
    // JPEG/PNG/WebP/TIFF : deja decodables nativement par sharp/libvips
    // (verifie pour TIFF et WebP ; JPEG/PNG sont le cas courant de
    // l'ecosysteme sharp). .rotate() sans argument applique directement
    // le tag EXIF Orientation s'il existe.
    pipeline = sharp(input, { failOn: "none", limitInputPixels: MAX_PIXELS }).rotate();
  }

  const { data, info } = await pipeline
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: data,
    contentType: "image/webp",
    extension: "webp",
    width: info.width,
    height: info.height,
  };
}
