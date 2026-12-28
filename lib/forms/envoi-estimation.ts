// Envoi d'une demande d'estimation depuis le navigateur, commun au questionnaire
// et a la page « immeuble de rapport » (audit du 28 dec. 2026, F1 et A23).

import { poster } from "@/lib/forms/envoi-formulaire";

/** Au-dela, le visiteur lit un message au lieu d'attendre. La route repond avant. */
const DELAI_MS = 90_000;

/** Reponse de la route, ou null si elle n'est jamais arrivee (coupure, delai). Jeton anti-robots renouvele dans tous les cas. */
export const posterEstimation = (corps: object, renouvelerJeton: () => void, delaiMs = DELAI_MS): Promise<Response | null> =>
  poster("/api/estimate", corps, renouvelerJeton, delaiMs);

/**
 * Demande non confirmee par le serveur : panne ou aucune reponse. null : le
 * serveur a repondu normalement (succes ou saisie refusee). `message` : texte
 * de la route, dans la langue de reponse choisie.
 */
export async function panneServeur(res: Response | null): Promise<{ message: string | null } | null> {
  if (res && res.status < 500) return null;
  const json = (await res?.json().catch(() => null)) as { message?: unknown } | null | undefined;
  return { message: typeof json?.message === "string" && json.message ? json.message : null };
}
