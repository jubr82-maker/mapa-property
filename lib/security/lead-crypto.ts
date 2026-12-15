// Chiffrement des demandes (table leads), etape 1 puis barriere IA
// (15 dec. 2026) : nom, prenom, e-mail, telephone, message et notes de
// l'admin (lib/security/formulaires-crypto.ts, CHAMPS_FORMULAIRES.leads).
//   - sealLead : avant chaque ecriture dans la table leads. Sans
//     FIELD_ENCRYPTION_KEY, la ligne est rendue telle quelle : rien ne change.
//   - openLead : apres chaque lecture. Une ancienne ligne en clair et une
//     nouvelle ligne chiffree s'affichent pareil dans l'admin.
// Toujours dechiffrer AVANT de chercher ou de filtrer sur ces champs.
// Ordre de mise en route : docs/bilan-etape1.md. Serveur seulement.
import { CHAMPS_FORMULAIRES, DONNEE_ILLISIBLE, ouvrirFormulaire, ouvrirFormulaires, scellerFormulaire } from "@/lib/security/formulaires-crypto";

export const LEAD_ENCRYPTED_FIELDS = CHAMPS_FORMULAIRES.leads;

/** Texte affiche si la cle manque ou a change : jamais le texte chiffre. */
export const LEAD_LOCKED = DONNEE_ILLISIBLE;

export function sealLead<T extends object>(row: T): T {
  return scellerFormulaire("leads", row);
}

export function openLead<T extends object>(row: T): T {
  return ouvrirFormulaire("leads", row);
}

export function openLeads<T extends object>(rows: T[]): T[] {
  return ouvrirFormulaires("leads", rows);
}
