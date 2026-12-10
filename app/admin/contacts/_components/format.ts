// Chantier 2B (dec. 2026) : petits textes communs aux vues des contacts
// (resume de la recherche, date de la prochaine action, nom affiche).
// Fonctions pures : le traducteur est passe par la vue (useTranslations).
import type { useTranslations } from "next-intl";
import { dateCourte, ecartJours, heureDe, montant } from "@/lib/crm/contacts-outils";

export type T = ReturnType<typeof useTranslations>;

/** Libelle d'une liste fermee (admin_listes), sinon le code. */
export function lib(tl: T, liste: string, code: string | null | undefined): string {
  if (!code) return "";
  const cle = `${liste}.${code}`;
  return tl.has(cle) ? tl(cle) : code;
}

/** Message d'erreur traduit (code ferme), ou message generique. */
export function erreur(t: T, code: string | null | undefined): string {
  const cle = `erreurs.${code ?? "inconnue"}`;
  return t.has(cle) ? t(cle) : t("erreurs.inconnue");
}

export function nomAffiche(t: T, c: { nom: string | null; prenom: string | null }): string {
  const n = [c.prenom, c.nom].filter((x) => typeof x === "string" && x.trim()).join(" ");
  return n || t("sans_nom");
}

/** « 1 200 000 à 1 600 000 € », « jusqu'à 900 000 € »... ; rien : "". */
export function budget(t: T, min: number | null, max: number | null): string {
  if (min !== null && max !== null) return t("budget_entre", { min: montant(min), max: montant(max) });
  if (max !== null) return t("budget_max", { max: montant(max) });
  if (min !== null) return t("budget_min", { min: montant(min) });
  return "";
}

export type Recherche = {
  projet: string | null;
  types_bien: string[];
  communes: string[];
  chambres_min: number | null;
  budget_min: number | null;
  budget_max: number | null;
  options_bien?: string[];
};

/** Morceaux de la recherche, dans l'ordre de la maquette (puces de la fiche). */
export function morceauxRecherche(t: T, tl: T, r: Recherche): string[] {
  return [
    r.projet ? lib(tl, "projets", r.projet) : "",
    ...r.types_bien.map((x) => lib(tl, "types_bien_recherche", x)),
    ...r.communes,
    r.chambres_min ? t("chambres_et_plus", { n: r.chambres_min }) : "",
    ...(r.options_bien ?? []).map((x) => lib(tl, "options_bien", x)),
    budget(t, r.budget_min, r.budget_max),
  ].filter(Boolean);
}

/** Une ligne pour la liste : « Achat, maison, Steinfort, Mamer, 4 chambres et plus, ... ». */
export function resumeRecherche(t: T, tl: T, r: Recherche): string {
  const m = morceauxRecherche(t, tl, { ...r, options_bien: [] });
  return m.length ? m.join(", ") : t("recherche_vide");
}

/** « Demain, 10 h 00 », « Aujourd'hui, 9 h 30 », « 12/12/2026, 10 h 00 ». */
export function quand(t: T, iso: string | null, maintenantIso: string): string {
  if (!iso) return "";
  const h = heureDe(iso);
  if (!h) return "";
  const e = ecartJours(iso, maintenantIso);
  if (e === 0) return t("quand_aujourdhui", h);
  if (e === 1) return t("quand_demain", h);
  if (e === -1) return t("quand_hier", h);
  return t("quand_date", { date: dateCourte(iso), ...h });
}

export const enRetard = (iso: string | null, maintenantIso: string): boolean => !!iso && new Date(iso).getTime() < new Date(maintenantIso).getTime();
