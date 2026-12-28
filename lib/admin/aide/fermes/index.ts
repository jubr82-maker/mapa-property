// « Ferme pour l'instant » : toutes les raisons des boutons fermes.
import type { FermeAide } from "../types";
import { FERMES_PILOTAGE } from "./pilotage";
import { FERMES_BIENS_SITE } from "./biens-site";
import { FERMES_CLIENTS } from "./clients";
import { FERMES_ESTIMATIONS } from "./estimations";
import { FERMES_CONFORMITE } from "./conformite";

export const FERMES = {
  /** Une action est partie, la reponse n'est pas encore la. */
  "commun.en_cours": { raison: "l'action est en cours.", ouvrir: "Patiente quelques secondes, il se rouvre tout seul." },
  ...FERMES_PILOTAGE,
  ...FERMES_BIENS_SITE,
  ...FERMES_CLIENTS,
  ...FERMES_ESTIMATIONS,
  ...FERMES_CONFORMITE,
} as const satisfies Record<string, FermeAide>;

export type CleFerme = keyof typeof FERMES;
