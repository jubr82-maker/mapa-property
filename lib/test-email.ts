// lib/test-email.ts : adresses de nos propres essais (BUG T7), jamais
// enregistrees en ligne (réponse { ok:true } sans INSERT). En local, elles le
// sont : les scripts proof-*.mjs en dépendent.
//
// 28 dec. 2026 (F18) : une vraie personne n'est jamais prise pour un essai.
// Avant, tout « scan@... », « e2e.dupont@... » ou « ...@example.lu » recevait
// « envoyé » alors que rien n'était gardé. Sont reconnus seulement :
//   - les domaines réservés aux essais (RFC 2606 et 6761), où personne ne peut
//     avoir d'adresse ;
//   - « e2e... » et « scan... » sur les domaines de l'agence.

const RESERVE = /@([\w-]+\.)*(example\.(com|net|org)|[\w-]+\.(example|invalid|test|localhost))$/i;
const AGENCE = /^(e2e|scan)([.+_-][\w.+-]*)?@(mapaproperty\.lu|mapagroup\.org)$/i;

export function isTestEmail(email: unknown): boolean {
  return typeof email === "string" && (RESERVE.test(email.trim()) || AGENCE.test(email.trim()));
}

export const IS_PROD = process.env.NODE_ENV === "production";

/** true => l'endpoint doit répondre OK sans persister (prod + email test). */
export function shouldDropTestLead(email: unknown): boolean {
  return IS_PROD && isTestEmail(email);
}
