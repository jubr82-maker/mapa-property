// « Que veut dire ce statut ? » : tous les statuts affiches dans le back-office.
import type { StatutAide } from "../types";
import { STATUTS_PILOTAGE } from "./pilotage";
import { STATUTS_BIENS_SITE } from "./biens-site";
import { STATUTS_CLIENTS } from "./clients";
import { STATUTS_ESTIMATIONS } from "./estimations";
import { STATUTS_CONFORMITE } from "./conformite";

export const STATUTS: Readonly<Record<string, StatutAide>> = {
  ...STATUTS_PILOTAGE,
  ...STATUTS_BIENS_SITE,
  ...STATUTS_CLIENTS,
  ...STATUTS_ESTIMATIONS,
  ...STATUTS_CONFORMITE,
};
