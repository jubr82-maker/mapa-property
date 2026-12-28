// Espace conformite (dec. 2026) : mise a jour des listes de sanctions dans la
// tache du matin (/api/cron/daily) et depuis le bouton « Telecharger les
// listes maintenant ». Union europeenne PUIS Nations unies, chacune isolee :
// l'echec de l'une n'empeche pas l'autre.
//
// Duree : la fonction est coupee a 300 secondes (maxDuration). Les listes
// tournent EN PARALLELE des autres traitements du matin (aucun n'attend
// l'autre) et dans un budget de BUDGET_S secondes : une liste n'est lancee
// que s'il reste au moins TEMPS_MIN_LISTE_S secondes, et son telechargement
// s'arrete assez tot pour laisser le temps de l'enregistrer. Une liste non
// lancee est reportee (journal des taches) ; le bouton permet de la relancer.
//
// Aucun nom de personne n'est ecrit ici : seulement l'etat, la version et le
// nombre d'entrees de chaque liste.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ListeSanctions } from "@/lib/conformite/listes";
import { mettreAJourListe, type BilanMiseAJour, type OptionsMiseAJour } from "@/lib/conformite/sanctions/mise-a-jour";
import { jourDeVersion } from "@/lib/conformite/ecrans/espace";
import { recontrolerValides, type BilanRecontrole } from "@/lib/crm/controles";
import { recordCronRun } from "@/lib/pilotage/health";

export const LISTES_ORDRE: readonly ListeSanctions[] = ["ue", "onu"];
/** Duree maximale de la fonction (maxDuration de /api/cron/daily et de l'espace conformite). */
export const DUREE_MAX_S = 300;
/** Budget des listes : 30 secondes de marge avant la coupure. */
export const BUDGET_S = 270;
/** Temps minimal pour lancer une liste (telechargement, lecture, enregistrement). */
export const TEMPS_MIN_LISTE_S = 60;
/** Temps garde apres le telechargement pour lire et enregistrer la liste. */
export const TEMPS_ENREGISTREMENT_S = 40;

export type Horloge = () => number;

/** Secondes restantes dans le budget, depuis le debut de la fonction. */
export function tempsRestantS(debutMs: number, maintenantMs: number, budgetS = BUDGET_S): number {
  return budgetS - (maintenantMs - debutMs) / 1000;
}

/** Delai du telechargement : ce qui reste, moins le temps d'enregistrement. */
export function delaiTelechargementMs(restantS: number): number {
  return Math.max(5_000, Math.floor((restantS - TEMPS_ENREGISTREMENT_S) * 1000));
}

export type BilanListe = BilanMiseAJour | { liste: ListeSanctions; etat: "reportee" };

type OptionsBudget = Omit<OptionsMiseAJour, "delaiMs"> & { horloge?: Horloge; budgetS?: number; recontroler?: boolean };

/**
 * Met a jour UNE liste si le budget le permet ; jamais d'exception. Apres la
 * derniere liste, les clients valides sont recontroles (audit I198 : la tache
 * du matin appelle cette fonction liste par liste, et ne les recontrolait
 * jamais). Le resultat a sa propre ligne au journal des taches.
 */
export async function mettreAJourDansLeBudget(svc: SupabaseClient, liste: ListeSanctions, debutMs: number, opts: OptionsBudget = {}): Promise<BilanListe> {
  const b = await mettreAJourUneListe(svc, liste, debutMs, opts);
  if (liste === LISTES_ORDRE[LISTES_ORDRE.length - 1] && opts.recontroler !== false) {
    // Plus de temps du tout : rien n'est lu, le lendemain reprend.
    const r: BilanRecontroleTache = b.etat === "reportee" ? { ...RIEN, etat: "reporte" } : await recontroleDuMatin(svc, debutMs, opts);
    const d = detailRecontrole(r);
    await recordCronRun(TACHE_RECONTROLE, d.ok, d.detail);
  }
  return b;
}

/** Ligne au journal des taches (cron_runs), lue aussi par le rapport du jour (« sanctions_% »). */
export const TACHE_RECONTROLE = "sanctions_recontrole";
export type BilanRecontroleTache = BilanRecontrole & { etat: "fait" | "reporte" | "erreur" };
const RIEN: BilanRecontrole = { controles: 0, retraits: 0, reportes: 0, echecs: 0, erreur: null };

/** Clients valides pas encore controles sur les versions actives, dans ce qui reste du budget ; jamais d'exception. */
export async function recontroleDuMatin(svc: SupabaseClient, debutMs: number, opts: { horloge?: Horloge; budgetS?: number; maintenant?: Date } = {}): Promise<BilanRecontroleTache> {
  const restantS = tempsRestantS(debutMs, (opts.horloge ?? Date.now)(), opts.budgetS) - 10;
  try {
    const r = await recontrolerValides(svc, { budgetMs: Math.max(0, restantS * 1000), maintenant: opts.maintenant });
    return { ...r, etat: r.erreur || r.echecs ? "erreur" : r.reportes ? "reporte" : "fait" };
  } catch {
    return { ...RIEN, erreur: "lecture", etat: "erreur" };
  }
}

/** Nombres et codes seulement, jamais un nom ni une reference. */
export function detailRecontrole(b: BilanRecontroleTache): { ok: boolean; detail: string } {
  return { ok: b.etat === "fait", detail: `${b.etat}:controles=${b.controles},retraits=${b.retraits},reportes=${b.reportes},echecs=${b.echecs}${b.erreur ? `,${b.erreur}` : ""}` };
}

async function mettreAJourUneListe(svc: SupabaseClient, liste: ListeSanctions, debutMs: number, opts: OptionsBudget): Promise<BilanListe> {
  const horloge = opts.horloge ?? Date.now;
  const restant = tempsRestantS(debutMs, horloge(), opts.budgetS);
  if (restant < TEMPS_MIN_LISTE_S) return { liste, etat: "reportee" };
  try {
    return await mettreAJourListe(svc, liste, { fetcher: opts.fetcher, maintenant: opts.maintenant, minEntrees: opts.minEntrees, delaiMs: delaiTelechargementMs(restant) });
  } catch (e) {
    return { liste, etat: "erreur", erreur: e instanceof Error ? e.message.slice(0, 60) : "inconnue" };
  }
}

/**
 * Les deux listes, l'une apres l'autre (memoire : un seul gros fichier a la
 * fois). Contact complet (dec. 2026) : une nouvelle version relance les
 * controles des clients valides, dans ce qui reste du budget ; une nouvelle
 * correspondance retire leur validation (alerte sur la fiche et la liste).
 */
export async function mettreAJourLesListes(
  svc: SupabaseClient,
  debutMs: number,
  opts: OptionsBudget = {},
): Promise<BilanListe[]> {
  const bilans: BilanListe[] = [];
  for (const liste of LISTES_ORDRE) bilans.push(await mettreAJourDansLeBudget(svc, liste, debutMs, opts));
  return bilans;
}

/** Ligne du journal des taches (cron_runs) : etat, version, nombre. Jamais de nom. */
export function detailTache(b: BilanListe): { ok: boolean; detail: string } {
  if (b.etat === "reportee") return { ok: false, detail: "reportee_faute_de_temps" };
  if (b.etat === "erreur") return { ok: false, detail: `erreur:${String(b.erreur ?? "inconnue").slice(0, 80)}` };
  return { ok: true, detail: `${b.etat}:${b.entrees ?? "?"}:${String(b.version ?? "").slice(0, 40)}` };
}

// ---------------------------------------------------------------------------
// Resultat affiche a l'ecran (bouton de l'espace conformite)
// ---------------------------------------------------------------------------

/** Code de la raison d'un echec, traduit a l'ecran (admin_conformite.listes.raisons). */
export type RaisonEchec =
  | "http" | "trop_gros" | "vide" | "delai" | "reseau" | "lecture" | "trop_peu" | "enregistrement" | "date" | "reportee" | "inconnue";

export function raisonEchec(b: BilanListe): RaisonEchec | null {
  if (b.etat === "reportee") return "reportee";
  if (b.etat !== "erreur") return null;
  const e = String(b.erreur ?? "");
  if (/^http_/.test(e)) return "http";
  if (e === "trop_gros" || e === "vide" || e === "delai" || e === "reseau") return e;
  if (/^trop_peu_entrees/.test(e)) return "trop_peu";
  if (/^(enregistrement|entrees|bascule):/.test(e)) return "enregistrement";
  if (/^date:/.test(e)) return "date";
  if (e) return "lecture";
  return "inconnue";
}

export { jourDeVersion };

export type ResultatListeEcran =
  | { liste: ListeSanctions; ok: true; nouvelle: boolean; entrees: number; versionJour: string | null; detailsCompletes?: boolean }
  | { liste: ListeSanctions; ok: false; raison: RaisonEchec; detail: string | null };

/** Bilan d'une liste pour l'ecran : nombre, version, ou raison de l'echec. */
export function resultatEcran(b: BilanListe): ResultatListeEcran {
  const raison = raisonEchec(b);
  if (raison) {
    const brut = b.etat === "erreur" ? String(b.erreur ?? "") : "";
    const code = /^http_(\d{3})$/.exec(brut)?.[1] ?? /^trop_peu_entrees:(\d+)$/.exec(brut)?.[1] ?? null;
    return { liste: b.liste, ok: false, raison, detail: code };
  }
  const r = b as BilanMiseAJour;
  return {
    liste: r.liste, ok: true, nouvelle: r.etat === "mise_a_jour", entrees: Number(r.entrees ?? 0), versionJour: jourDeVersion(r.version),
    // Documents exacts : meme fichier, details publics completes sur la version active.
    ...(r.detailsCompletes ? { detailsCompletes: true } : {}),
  };
}
