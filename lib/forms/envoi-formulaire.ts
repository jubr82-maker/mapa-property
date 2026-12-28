// Envoi d'un formulaire du site depuis le navigateur, commun a tous (audit du
// 28 dec. 2026, F8, F32, J26). « Envoye » seulement si la route le dit ; apres un
// echec, jeton anti-robots neuf et raison exacte.

/** Pourquoi l'envoi n'a pas abouti : un texte different pour chacune. */
export type ErreurEnvoi = "captcha" | "limite" | "saisie" | "panne";
export type ResultatEnvoi = { ok: true } | { ok: false; erreur: ErreurEnvoi; statut: number };

/** Dernier envoi sans succes. Le meme contenu renvoye garde son numero : la base ne l'enregistre qu'une fois (SQL 85). */
let dernier: { cle: string; id: string } | null = null;

function numeroEnvoi(cle: string): string | undefined {
  if (dernier?.cle === cle) return dernier.id;
  try {
    return crypto.randomUUID();
  } catch {
    return undefined; // Page sans https : envoi sans numero, comme avant.
  }
}

/**
 * Poste le corps en JSON. Rend la reponse, ou null si elle n'est jamais arrivee
 * (coupure, delai depasse). Le jeton anti-robots ne sert qu'une fois : il est
 * renouvele dans tous les cas, l'essai suivant est donc toujours possible.
 */
export async function poster(url: string, corps: object, renouvelerJeton: () => void, delaiMs: number): Promise<Response | null> {
  const cle = url + JSON.stringify({ ...corps, turnstile_token: undefined, captchaToken: undefined });
  const id = numeroEnvoi(cle);
  const arret = new AbortController();
  const minuterie = setTimeout(() => arret.abort(), delaiMs);
  let res: Response | null = null;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...corps, envoi_id: id }), signal: arret.signal });
  } catch {
    // Coupure ou delai depasse : aucune reponse.
  } finally {
    clearTimeout(minuterie);
    renouvelerJeton();
  }
  dernier = res?.ok || !id ? null : { cle, id };
  return res;
}

const ERREURS: Record<number, ErreurEnvoi> = { 400: "saisie", 403: "captcha", 413: "saisie", 422: "saisie", 429: "limite" };

/** Envoi d'un formulaire simple. Ne throw jamais. */
export async function posterFormulaire(url: string, corps: object, renouvelerJeton: () => void, delaiMs = 60_000): Promise<ResultatEnvoi> {
  const res = await poster(url, corps, renouvelerJeton, delaiMs);
  if (!res) return { ok: false, erreur: "panne", statut: 0 };
  if (!res.ok) return { ok: false, erreur: ERREURS[res.status] ?? "panne", statut: res.status };
  const json = (await res.json().catch(() => null)) as { ok?: unknown; resultat?: unknown } | null;
  return json?.ok === true || json?.resultat === "ok" ? { ok: true } : { ok: false, erreur: "panne", statut: res.status };
}
