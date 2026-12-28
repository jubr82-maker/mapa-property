// D'ou viennent les statuts affiches (28 dec. 2026). Lu par le controle
// scripts/test-aide-bo.mts seulement, jamais par une page : quand la liste
// existe dans le code, on importe la vraie liste, pour qu'un statut ajoute
// demain sans explication fasse echouer le controle.
import { SOURCES_PILOTAGE } from "./sources-pilotage";
import { SOURCES_BIENS_SITE } from "./sources-biens-site";
import { SOURCES_CLIENTS } from "./sources-clients";
import { SOURCES_ESTIMATIONS } from "./sources-estimations";
import { SOURCES_CONFORMITE } from "./sources-conformite";

export const SOURCES_DES_STATUTS = [...SOURCES_PILOTAGE, ...SOURCES_BIENS_SITE, ...SOURCES_CLIENTS, ...SOURCES_ESTIMATIONS, ...SOURCES_CONFORMITE];
