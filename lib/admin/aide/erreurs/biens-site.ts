// Erreurs des rubriques « Biens » et « Site web » : ce qui s'est passe, quoi faire.
import type { ErreurAide } from "../types";

export const ERREURS_BIENS_SITE = {
  "fiches.enregistrement": { passe: "Ta saisie n'a pas été enregistrée.", faire: "Corrige le point indiqué s'il y en a un, puis enregistre à nouveau sans fermer la page : ta saisie est toujours là. Si le message revient, préviens Julien." },
  "biens.action": { passe: "Le changement n'a pas été enregistré.", faire: "Recharge la page pour voir l'état réel, puis recommence. Si le message revient, préviens Julien." },
  "biens.import": { passe: "L'annonce n'a pas été importée.", faire: "Vérifie que le texte de l'annonce est bien collé, puis recommence. Regarde d'abord dans la liste des biens si un brouillon existe déjà. Tu peux aussi créer le bien à la main, plus bas." },
  "biens.photos": { passe: "Une photo ou un changement n'a pas été enregistré.", faire: "Garde la page ouverte et recommence avec la photo indiquée. Les autres photos ne sont pas perdues. Si le message revient, préviens Julien." },
  "biens.video": { passe: "La vidéo n'a pas été enregistrée.", faire: "Vérifie que l'adresse commence par https, puis enregistre à nouveau." },
  "biens.avant_premiere": { passe: "Le changement n'a pas été fait.", faire: "Recharge la page pour voir où en est l'avant-première, puis recommence. Si le message revient, préviens Julien." },
  "ordre.enregistrement": { passe: "Le nouvel ordre n'a pas été enregistré.", faire: "La liste est revenue au dernier ordre enregistré. Déplace le bien à nouveau. Si le message revient, préviens Julien." },
  "vendeur.enregistrement": { passe: "L'action n'a pas été faite.", faire: "Corrige le point indiqué s'il y en a un, puis recommence. Si le message revient, préviens Julien." },
  "ventes.enregistrement": { passe: "La vente n'a pas été enregistrée.", faire: "Corrige le point indiqué, puis enregistre à nouveau sans fermer la page : ta saisie est toujours là." },
  "documents.envoi": { passe: "Le document n'a pas été envoyé.", faire: "Vérifie que le titre est rempli et que le fichier est un PDF, une image, un fichier Word ou Excel de 20\u00a0Mo au plus, puis recommence." },
  "site.table_absente": { passe: "Cette partie n'est pas encore activée dans la base.", faire: "Préviens Julien, lui seul peut l'activer. Tu n'as rien à refaire." },
} as const satisfies Record<string, ErreurAide>;
