// Listes vides : est-ce normal, d'ou viendront les elements, quoi faire.
import type { VideAide } from "../types";
import { VIDES_PILOTAGE } from "./pilotage";
import { VIDES_BIENS_SITE } from "./biens-site";
import { VIDES_CLIENTS } from "./clients";
import { VIDES_ESTIMATIONS } from "./estimations";
import { VIDES_CONFORMITE } from "./conformite";

export const VIDES = {
  ...VIDES_PILOTAGE,
  ...VIDES_BIENS_SITE,
  ...VIDES_CLIENTS,
  ...VIDES_ESTIMATIONS,
  ...VIDES_CONFORMITE,
} as const satisfies Record<string, VideAide>;

export type CleVide = keyof typeof VIDES;
