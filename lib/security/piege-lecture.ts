// Barriere IA (15 dec. 2026) : lecture de la fiche piege. Seule la page de
// controle prevue (controle de fuite, page Securite de l'admin) la lit, dans
// lirePiegeAutorise(). Toute autre lecture dechiffree (lib/conformite/
// chiffrement.ts, ouvrir) envoie tout de suite une alerte rouge.
// Serveur seulement.
import { AsyncLocalStorage } from "node:async_hooks";
import { after } from "next/server";

const autorisation = new AsyncLocalStorage<true>();

/** Execute fn en autorisant la lecture de la fiche piege (page de controle seulement). */
export function lirePiegeAutorise<T>(fn: () => T): T {
  return autorisation.run(true, fn);
}

export function lecturePiegeAutorisee(): boolean {
  return autorisation.getStore() === true;
}

/**
 * Lecture de la fiche piege hors de la page de controle : alerte, sans
 * bloquer la reponse. Dans une requete, after() garde la fonction en vie
 * jusqu'a l'envoi (controle neutre du 15 dec. 2026) ; hors requete
 * (script, test), envoi direct.
 */
export function notifierLecturePiege(ou: string): void {
  if (lecturePiegeAutorisee()) return;
  const envoyer = () =>
    import("@/lib/security/alertes-securite")
      .then((m) => m.signalerPiege("piege_lu", ou))
      .catch(() => console.warn("[securite] alerte fiche piege impossible"));
  try {
    after(envoyer);
  } catch {
    void envoyer();
  }
}
