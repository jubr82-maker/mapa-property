// Erreurs des rubriques « Aujourd'hui » et « Statistiques et reglages ».
import type { ErreurAide } from "../types";

export const ERREURS_PILOTAGE = {
  "sante.sauvegarde": { passe: "La sauvegarde n'est pas allée au bout.", faire: "Réessaie dans quelques minutes. Si l'échec revient, préviens Julien avec le texte du message." },
} as const satisfies Record<string, ErreurAide>;
