// Messages d'erreur : ce qui s'est passe et quoi faire.
import type { ErreurAide } from "../types";
import { ERREURS_PILOTAGE } from "./pilotage";
import { ERREURS_BIENS_SITE } from "./biens-site";
import { ERREURS_CLIENTS } from "./clients";
import { ERREURS_ESTIMATIONS } from "./estimations";
import { ERREURS_CONFORMITE } from "./conformite";

export const ERREURS = {
  "commun.lecture": { passe: "La liste n'a pas pu être lue.", faire: "Recharge la page. Si le message revient, ouvre « Santé du site » pour voir si la base répond, puis préviens Julien." },
  "commun.page": { passe: "Cette page n'a pas pu être lue. Rien n'est perdu : la base n'a pas répondu à temps.", faire: "Recharge la page dans un instant. Si le message revient, ouvre « Santé du site » pour voir si la base répond, puis préviens Julien." },
  "commun.enregistrement": { passe: "Ton changement n'a pas été enregistré.", faire: "Garde la page ouverte et réessaie. Si le message revient, recharge la page et reconnecte-toi avant de recommencer." },
  ...ERREURS_PILOTAGE,
  ...ERREURS_BIENS_SITE,
  ...ERREURS_CLIENTS,
  ...ERREURS_ESTIMATIONS,
  ...ERREURS_CONFORMITE,
} as const satisfies Record<string, ErreurAide>;

export type CleErreur = keyof typeof ERREURS;
