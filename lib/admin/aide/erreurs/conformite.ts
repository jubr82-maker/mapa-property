// Erreurs de la rubrique « Conformite ».
import type { ErreurAide } from "../types";

export const ERREURS_CONFORMITE = {
  "conformite.registre": {
    passe: "La ligne n'a pas été ajoutée au registre.",
    faire: "Corrige le champ indiqué, puis enregistre de nouveau. Ta saisie est toujours dans le formulaire.",
  },
  "conformite.reglages": {
    passe: "Les réglages n'ont pas changé.",
    faire: "Corrige le champ indiqué, puis enregistre de nouveau. Si rien n'est indiqué, attends un moment et réessaie.",
  },
  "conformite.dossier": {
    passe: "Le changement n'a pas été enregistré.",
    faire: "Corrige ce que dit le message, puis recommence. Si le message revient, recharge la page et vérifie ce qui est affiché.",
  },
  "conformite.parcours": {
    passe: "La réponse n'a pas été enregistrée.",
    faire: "Corrige ce que dit le message, puis réponds de nouveau. Si le message revient, recharge la page.",
  },
  "conformite.fiche": {
    passe: "L'action n'a pas été faite.",
    faire: "Corrige ce que dit le message, puis recommence. Si le message revient, recharge la page.",
  },
  "conformite.protection": {
    passe: "Le test n'a pas été fait.",
    faire: "Vérifie ton texte, puis appuie de nouveau sur le bouton. Si le message revient, recharge la page.",
  },
} as const satisfies Record<string, ErreurAide>;
