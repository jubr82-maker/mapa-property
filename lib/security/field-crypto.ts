// Chiffrement des donnees sensibles champ par champ (etape 0, dec. 2026).
// Utilise pour le telephone et le message des leads (lib/security/lead-crypto.ts,
// etape 1, seulement si la cle existe) ; pret pour les futures fiches
// anti-blanchiment (KYC) et les documents du CRM.
//
//   - AES-256-GCM cote serveur (node:crypto), cle FIELD_ENCRYPTION_KEY :
//     32 octets en base64 (memes formats acceptes que la cle des
//     sauvegardes, lib/backup/crypto.ts) ;
//   - vecteur aleatoire de 12 octets par valeur, etiquette de 16 octets :
//     un texte modifie ou une mauvaise cle font echouer le dechiffrement ;
//   - contexte facultatif (par exemple "kyc.piece_identite") lie au texte
//     chiffre : une valeur copiee dans un autre champ ne se dechiffre pas ;
//   - format stocke : "f1:" + base64url(vecteur | etiquette | texte chiffre).
// Serveur seulement. Ne jamais journaliser ni la cle ni la valeur en clair.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { parseBackupKey } from "@/lib/backup/crypto";

const PREFIX = "f1:";
const IV_LEN = 12;
const TAG_LEN = 16;

export class FieldCryptoError extends Error {
  constructor(code: "key_missing" | "key_invalid" | "format_invalid" | "decrypt_failed") {
    super(code);
    this.name = "FieldCryptoError";
  }
}

/** Cle de 32 octets ; leve key_missing ou key_invalid (sans jamais citer la cle). */
export function fieldKey(raw: string | undefined | null = process.env.FIELD_ENCRYPTION_KEY): Buffer {
  if (!raw || !String(raw).trim()) throw new FieldCryptoError("key_missing");
  try {
    return parseBackupKey(raw);
  } catch {
    throw new FieldCryptoError("key_invalid");
  }
}

export function isFieldCryptoConfigured(): boolean {
  try {
    fieldKey();
    return true;
  } catch {
    return false;
  }
}

export function isEncryptedField(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function encryptField(plain: string, opts: { key?: Buffer; context?: string } = {}): string {
  const key = opts.key ?? fieldKey();
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  if (opts.context) cipher.setAAD(Buffer.from(opts.context, "utf8"));
  const body = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function decryptField(stored: string, opts: { key?: Buffer; context?: string } = {}): string {
  if (!isEncryptedField(stored)) throw new FieldCryptoError("format_invalid");
  const raw = Buffer.from(stored.slice(PREFIX.length), "base64url");
  if (raw.length < IV_LEN + TAG_LEN) throw new FieldCryptoError("format_invalid");
  const key = opts.key ?? fieldKey();
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, IV_LEN));
    decipher.setAuthTag(raw.subarray(IV_LEN, IV_LEN + TAG_LEN));
    if (opts.context) decipher.setAAD(Buffer.from(opts.context, "utf8"));
    return Buffer.concat([decipher.update(raw.subarray(IV_LEN + TAG_LEN)), decipher.final()]).toString("utf8");
  } catch {
    throw new FieldCryptoError("decrypt_failed");
  }
}
