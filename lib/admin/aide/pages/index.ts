// Aide de chaque page, et inventaire du back-office : une entree par page de
// app/admin (controle : scripts/test-aide-bo.mts). Lu cote serveur seulement :
// ces textes ne partent jamais dans un fichier public du navigateur.
import type { RubriqueId } from "@/components/admin/admin-rubriques";
import type { AideDePage } from "../types";
import { PAGES_PILOTAGE, REDIRECTIONS_PILOTAGE } from "./pilotage";
import { PAGES_BIENS_SITE, REDIRECTIONS_BIENS_SITE } from "./biens-site";
import { PAGES_CLIENTS, REDIRECTIONS_CLIENTS } from "./clients";
import { PAGES_ESTIMATIONS, REDIRECTIONS_ESTIMATIONS } from "./estimations";
import { PAGES_CONFORMITE, REDIRECTIONS_CONFORMITE } from "./conformite";

export const PAGES_AIDE: readonly AideDePage[] = [...PAGES_PILOTAGE, ...PAGES_BIENS_SITE, ...PAGES_CLIENTS, ...PAGES_ESTIMATIONS, ...PAGES_CONFORMITE];

/** Anciennes adresses qui menent seulement a une autre page : rangees, sans ecran donc sans aide. */
export const REDIRECTIONS: Readonly<Record<string, RubriqueId>> = {
  ...REDIRECTIONS_PILOTAGE,
  ...REDIRECTIONS_BIENS_SITE,
  ...REDIRECTIONS_CLIENTS,
  ...REDIRECTIONS_ESTIMATIONS,
  ...REDIRECTIONS_CONFORMITE,
};

/**
 * Connexion, mot de passe oublie et nouveau mot de passe : ouvertes a tous,
 * donc sans aucun texte d'aide (decision du 28 dec. 2026, audit C23,
 * controle : scripts/test-connexion-sans-texte-interne.mts).
 */
export const SANS_AIDE: Readonly<Record<string, RubriqueId>> = {
  "/admin/login": "rub.reglages",
  "/admin/forgot-password": "rub.reglages",
  "/admin/reset-password": "rub.reglages",
};

export const AIDE_PAR_ROUTE: ReadonlyMap<string, AideDePage> = new Map(PAGES_AIDE.map((p) => [p.route, p]));

/** Pages qu'on peut ouvrir directement (ni fiche precise, ni page de connexion, ni page reservee). */
export function pagesOuvrables(responsable: boolean): AideDePage[] {
  return PAGES_AIDE.filter((p) => !p.route.includes("[") && !p.horsMenu && (responsable || !p.responsable));
}
