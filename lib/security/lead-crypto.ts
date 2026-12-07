// Chiffrement du telephone et du message des leads (etape 1, dec. 2026).
//   - sealLead : avant chaque ecriture dans la table leads. Sans
//     FIELD_ENCRYPTION_KEY, la ligne est rendue telle quelle : rien ne change.
//   - openLead : apres chaque lecture. Une ancienne ligne en clair et une
//     nouvelle ligne chiffree s'affichent pareil dans l'admin.
// Toujours dechiffrer AVANT de chercher ou de filtrer sur ces champs.
// Ordre de mise en route : docs/bilan-etape1.md. Serveur seulement.
import { decryptField, encryptField, FieldCryptoError, isEncryptedField, isFieldCryptoConfigured } from "@/lib/security/field-crypto";

export const LEAD_ENCRYPTED_FIELDS = ["phone", "message"] as const;

/** Texte affiche si la cle manque ou a change : jamais le texte chiffre. */
export const LEAD_LOCKED = "Donnée chiffrée illisible : vérifier la variable FIELD_ENCRYPTION_KEY";

export function sealLead<T extends object>(row: T): T {
  if (!isFieldCryptoConfigured()) return row;
  const out = { ...row } as Record<string, unknown>;
  for (const f of LEAD_ENCRYPTED_FIELDS) {
    const v = out[f];
    if (typeof v === "string" && v) out[f] = encryptField(v, { context: `leads.${f}` });
  }
  return out as T;
}

export function openLead<T extends object>(row: T): T {
  let out: Record<string, unknown> | null = null;
  for (const f of LEAD_ENCRYPTED_FIELDS) {
    const v = (row as Record<string, unknown>)[f];
    if (!isEncryptedField(v)) continue;
    out ??= { ...row } as Record<string, unknown>;
    try {
      out[f] = decryptField(v, { context: `leads.${f}` });
    } catch (e) {
      // "f1:" tape par un visiteur dans une ligne en clair : texte rendu tel quel.
      out[f] = e instanceof FieldCryptoError && e.message === "format_invalid" ? v : LEAD_LOCKED;
    }
  }
  return (out ?? row) as T;
}

export function openLeads<T extends object>(rows: T[]): T[] {
  return rows.map(openLead);
}
