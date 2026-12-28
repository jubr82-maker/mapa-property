// Libelles des composants d'aide du back-office (28 dec. 2026).
import { FERME_LIBELLE } from "./fermes/compte";

export const AIDE = {
  aQuoiSert: "À quoi sert cette page",
  aQuoiSertRubrique: "À quoi sert cette rubrique",
  etapes: "Dans l'ordre",
  questions: "Questions fréquentes",
  masquer: "Masquer l'aide",
  afficher: "Afficher l'aide",
  lexique: (mot: string) => `Voir « ${mot} » dans le lexique`,
  statut: "Que veut dire ce statut ?",
  statutVeutDire: "Ce qu'il veut dire",
  statutChange: "Ce qui le fait changer",
  statutDelai: "Délai promis au client",
  fermer: "Fermer",
  ferme: FERME_LIBELLE,
  passe: "Ce qui s'est passé :",
  faire: "Quoi faire :",
  reessayer: "Réessayer",
  pagesRubrique: "Les pages de cette rubrique",
  deplier: (nom: string) => `Afficher ou masquer les pages de « ${nom} »`,
  sorteRubrique: "Rubrique",
  sorteLexique: "Lexique",
  sorteAide: "Aide",
} as const;
