// Fichiers de la page Documents de l'admin (audit du 28 dec. 2026, E6, E28) :
// chiffres avant le depot dans l'espace prive « documents », avec la meme cle
// et le meme format que les pieces de conformite. Le contexte de chiffrement
// contient l'espace : un fichier ne se relit qu'a sa place. Les fichiers
// deposes avant cette date se lisent encore ; scripts/chiffrer-documents.mts
// les reprend. Serveur seulement.
import { randomUUID } from "node:crypto";
import { chiffrerFichier, dechiffrerFichier } from "@/lib/conformite/fichiers";
import { processUploadedImage } from "@/lib/images/process-upload";
import { detectFileType, type DetectedFile } from "@/lib/security/file-type";

export const ESPACE_DOCUMENTS = "documents";
const contexte = (chemin: string) => `${ESPACE_DOCUMENTS}/${chemin}`;
const estChiffre = (b: Buffer) => b.subarray(0, 6).toString("latin1") === "MAPAF1";

/** Type accepte dans la page Documents (jamais une video), d'apres le contenu. */
export function typeDocument(contenu: Buffer, nom = ""): DetectedFile | null {
  const t = detectFileType(contenu, nom);
  return t && t.kind !== "mp4" && t.kind !== "webm" ? t : null;
}

/** Image refaite sans ses informations cachees (position GPS) ; autre fichier tel quel. */
export async function sansInfosCachees(contenu: Buffer, type: DetectedFile): Promise<{ contenu: Buffer; ext: string }> {
  if (type.kind !== "jpeg" && type.kind !== "png" && type.kind !== "webp") return { contenu, ext: type.ext };
  const image = await processUploadedImage(contenu);
  return { contenu: image.buffer, ext: image.extension };
}

/** Chemin sans aucun nom, et contenu chiffre. Leve une erreur sans cle de chiffrement. */
export function chiffrerDocument(contenu: Buffer, ext: string): { chemin: string; chiffre: Buffer } {
  const chemin = `${randomUUID()}.${ext}.enc`;
  return { chemin, chiffre: chiffrerFichier(contenu, contexte(chemin)) };
}

/** Contenu lisible d'un fichier du stockage, chiffre ou ancien. */
export function lireDocument(brut: Buffer, chemin: string): { contenu: Buffer; chiffre: boolean } {
  return estChiffre(brut) ? { contenu: dechiffrerFichier(brut, contexte(chemin)), chiffre: true } : { contenu: brut, chiffre: false };
}
