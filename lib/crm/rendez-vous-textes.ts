// Textes d'un rendez-vous, utilises par le serveur (agenda, fiches) et par le
// navigateur (formulaire, boutons). Jamais de « use client » ici : une fonction
// d'un fichier « use client » appelee par le serveur arrete la page (panne de
// l'agenda du 2 janv. 2027). Controle : pnpm test:frontiere-client.
import { LIEU_MAX, NOTE_MAX, type GenreLien, type LienChoisi } from "./rendez-vous";

/** Textes admin_2027, rendus par useTranslations ou getTranslations. */
type T = (cle: string, valeurs?: Record<string, string | number>) => string;

export const dureeTexte = (t: T, minutes: number): string =>
  minutes < 60 ? t("duree_min", { n: minutes }) : minutes % 60 ? t("duree_h_min", { h: Math.floor(minutes / 60), n: minutes % 60 }) : t("duree_h", { h: minutes / 60 });

export type ErreurRdv = "session" | "type" | "etat" | "jour" | "heure" | "duree" | "lieu" | "note" | "sql94" | "lien" | "cle" | "introuvable" | "ecriture";

/** Une erreur du serveur, en une phrase. */
export const erreurRdv = (t: T, erreur: ErreurRdv): string =>
  ({
    session: t("remise_session"), type: t("rdv_erreur_type"), etat: t("rdv_erreur_etat"), jour: t("rdv_erreur_jour"), heure: t("rdv_erreur_heure"), duree: t("rdv_erreur_duree"),
    lieu: t("rdv_erreur_lieu", { max: LIEU_MAX }), note: t("rdv_erreur_note", { max: NOTE_MAX }), sql94: t("agenda_sql"), lien: t("rdv_erreur_lien"), cle: t("rdv_erreur_cle"), introuvable: t("rdv_introuvable"), ecriture: t("rdv_erreur_ecriture"),
  })[erreur];

const nomGenre = (t: T): Record<GenreLien, string> => ({ contact: t("lien_contact"), bien: t("lien_bien"), affaire: t("lien_affaire"), estimation: t("lien_estimation") });
export const texteLien = (t: T, l: LienChoisi): string => {
  const genre = nomGenre(t)[l.genre];
  const quoi = [l.nom, l.reference].filter(Boolean).join(", ");
  return quoi ? t("lien_texte", { genre, quoi }) : genre;
};
