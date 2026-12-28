// Boutons fermes des pages de connexion (28 dec. 2026). Ces pages s'ouvrent
// sans etre connecte : elles ne chargent que ce fichier, jamais les raisons du
// reste du back-office. Aucun detail interne ici.
import type { FermeAide } from "../types";

/** Debut de chaque raison, ici pour que la connexion ne charge pas libelles.ts. */
export const FERME_LIBELLE = "Fermé pour l'instant :";

export const FERMES_COMPTE = {
  /** Une action est partie, la reponse n'est pas encore la. */
  "commun.en_cours": { raison: "l'action est en cours.", ouvrir: "Patiente quelques secondes, il se rouvre tout seul." },
  "compte.appareil_absent": { raison: "aucun appareil ne peut donner le code.", ouvrir: "Demande à la personne qui t'a donné l'accès." },
} as const satisfies Record<string, FermeAide>;
