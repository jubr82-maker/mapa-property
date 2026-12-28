// Erreurs des rubriques « Estimations et mandats », « Affaires », « Reseaux sociaux ».
import type { ErreurAide } from "../types";

export const ERREURS_ESTIMATIONS = {
  "estimations.creation": { passe: "L'estimation n'a pas été créée.", faire: "Vérifie la raison et le prix médian : ils sont obligatoires. Puis recommence." },
  "estimations.import": { passe: "Le fichier n'a pas pu être lu. Rien n'est enregistré.", faire: "Vérifie qu'il est en .xlsx ou .csv, avec une colonne Commune et une colonne Prix au m². Puis choisis-le de nouveau." },
  "estimations.pdf": { passe: "Le PDF n'a pas pu être préparé. Rien n'est parti au client.", faire: "Recommence dans un instant. Si l'erreur revient, retire les annexes et essaie sans elles." },

  "mandats.conversion": { passe: "Le mandat n'a pas été créé.", faire: "Recharge la page pour voir si le mandat existe déjà, puis recommence si besoin." },
  "mandats.suppression": { passe: "Le mandat n'a pas été supprimé.", faire: "Recharge la page, puis recommence. Si l'erreur revient, préviens Julien." },
  "mandats.export": { passe: "Le fichier des données n'a pas été préparé.", faire: "Recharge la page, puis recommence. Rien n'a changé dans le mandat." },

  "affaires.lecture": { passe: "Les affaires n'ont pas pu être lues.", faire: "Recharge la page dans un instant. Rien n'a été effacé ni modifié." },

  "remuneration.reglages": { passe: "Les réglages ne sont pas enregistrés.", faire: "Corrige le champ indiqué, puis enregistre de nouveau. Tes saisies sont toujours à l'écran." },

  "reseaux.texte_ou_date": { passe: "Le changement n'est pas enregistré.", faire: "Vérifie que le texte n'est pas vide ou trop long et que la date est bonne, puis recommence." },
  "reseaux.ajout": { passe: "La publication n'est pas ajoutée au calendrier.", faire: "Vérifie le nom, le jour et l'heure, puis recommence." },
} as const satisfies Record<string, ErreurAide>;
