// Envoi d'une demande d'estimation depuis le navigateur, commun au questionnaire
// et a la page « immeuble de rapport » (audit du 28 dec. 2026, F1 et A23).

/** Au-dela, le visiteur lit un message au lieu d'attendre. La route repond avant. */
const DELAI_MS = 90_000;

/**
 * Reponse de la route, ou null si elle n'est jamais arrivee (coupure, delai).
 * Le jeton anti-robots ne sert qu'une fois : il est renouvele dans tous les
 * cas, l'essai suivant est donc toujours possible.
 */
export async function posterEstimation(corps: unknown, renouvelerJeton: () => void, delaiMs = DELAI_MS): Promise<Response | null> {
  const arret = new AbortController();
  const minuterie = setTimeout(() => arret.abort(), delaiMs);
  try {
    return await fetch("/api/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps), signal: arret.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(minuterie);
    renouvelerJeton();
  }
}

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
