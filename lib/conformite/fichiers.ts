// Chantier 2A (dec. 2026) : chiffrement des fichiers de conformite (pieces,
// preuves de filtrage, preuves PPE) AVANT depot dans l'espace prive
// « conformite ». AES-256-GCM avec la cle FIELD_ENCRYPTION_KEY, contexte lie
// au chemin du fichier : un fichier deplace ou renomme ne se dechiffre plus.
// Format : "MAPAF1" (6 octets) | vecteur (12) | etiquette (16) | contenu.
// Serveur seulement.
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { fieldKey } from "@/lib/security/field-crypto";

const MAGIC = Buffer.from("MAPAF1", "ascii");
const IV_LEN = 12;
const TAG_LEN = 16;

export const BUCKET_CONFORMITE = "conformite";

/** Chemin d'un fichier chiffre : <dossier>/<categorie>/<uuid>.enc (aucun nom de client). */
export function cheminFichier(dossierReference: string, categorie: "piece" | "filtrage" | "ppe"): string {
  if (!/^KYC-\d{4}-\d{4,}$/.test(dossierReference)) throw new Error("reference_invalide");
  return `${dossierReference}/${categorie}/${randomUUID()}.enc`;
}

/**
 * Espace conformite (dec. 2026) : chemin d'un document signe par le gerant
 * (nomination, politique, evaluation des risques) : organisation/<document>/<uuid>.enc.
 */
export function cheminDocumentSigne(document: string): string {
  if (!/^(nomination|politique|evaluation)$/.test(document)) throw new Error("document_invalide");
  return `organisation/${document}/${randomUUID()}.enc`;
}

export function chiffrerFichier(contenu: Buffer, chemin: string, opts: { key?: Buffer } = {}): Buffer {
  const key = opts.key ?? fieldKey();
  const iv = randomBytes(IV_LEN);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(`fichier:${chemin}`, "utf8"));
  const corps = Buffer.concat([c.update(contenu), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), corps]);
}

export function dechiffrerFichier(chiffre: Buffer, chemin: string, opts: { key?: Buffer } = {}): Buffer {
  if (chiffre.length < MAGIC.length + IV_LEN + TAG_LEN || !chiffre.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("format_invalide");
  const key = opts.key ?? fieldKey();
  const iv = chiffre.subarray(MAGIC.length, MAGIC.length + IV_LEN);
  const tag = chiffre.subarray(MAGIC.length + IV_LEN, MAGIC.length + IV_LEN + TAG_LEN);
  const d = createDecipheriv("aes-256-gcm", key, iv);
  d.setAAD(Buffer.from(`fichier:${chemin}`, "utf8"));
  d.setAuthTag(tag);
  return Buffer.concat([d.update(chiffre.subarray(MAGIC.length + IV_LEN + TAG_LEN)), d.final()]);
}
