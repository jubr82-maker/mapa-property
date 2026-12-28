// Listes vides de la rubrique « Conformite ».
import type { VideAide } from "../types";

export const VIDES_CONFORMITE = {
  "conformite.journal": {
    titre: "Aucun accès noté",
    normal: "C'est normal si personne n'a encore ouvert de dossier.",
    origine: "Une ligne s'écrit toute seule quand quelqu'un ouvre, change ou exporte un dossier.",
  },
  "conformite.journal_filtre": {
    titre: "Rien pour ce filtre",
    normal: "C'est normal : le filtre choisi cache les autres lignes.",
    origine: "Reviens à la liste complète pour tout revoir.",
    action: { href: "/admin/conformite/journal", texte: "Voir toutes les lignes" },
  },
  "conformite.registre": {
    titre: "Ce registre est encore vide",
    normal: "C'est normal si rien n'a encore été noté.",
    origine: "Les lignes viennent de toi : remplis le formulaire au-dessus, puis enregistre.",
  },
  "conformite.veille": {
    titre: "Aucun texte suivi",
    normal: "C'est normal tant que personne n'a noté de nouveau texte.",
    origine: "Les lignes viennent du registre de veille. Le bouton pour en ajouter une est juste au-dessus.",
  },
  "conformite.dossiers": {
    titre: "Aucun dossier KYC",
    normal: "C'est normal s'il n'y a pas encore d'affaire avec des clients.",
    origine: "Un dossier concerne un client dans une affaire. Commence par ouvrir l'affaire.",
    action: { href: "/admin/affaires", texte: "Ouvrir les affaires" },
  },
  "conformite.dossiers_filtre": {
    titre: "Aucun dossier pour ce filtre",
    normal: "C'est normal : aucun dossier ne correspond à ce que tu as choisi.",
    origine: "Change de filtre, ou affiche tous les dossiers.",
    action: { href: "/admin/conformite/dossiers", texte: "Voir tous les dossiers" },
  },
  "conformite.rappels": {
    titre: "Aucun rappel",
    normal: "C'est une bonne nouvelle : rien n'est à refaire pour l'instant.",
    origine: "Un rappel arrive tout seul pour une recherche à refaire avant l'acte, une revue proche ou une pièce d'identité qui expire.",
  },
  "conformite.dossier_beneficiaires": {
    titre: "Aucun bénéficiaire effectif noté",
    normal: "Ce n'est pas terminé : pour une société, cette partie est à remplir.",
    origine: "Ajoute les personnes avec le formulaire en dessous.",
  },
  "conformite.dossier_acces": {
    titre: "Aucun accès noté",
    normal: "C'est normal pour un dossier tout neuf.",
    origine: "Chaque ouverture du dossier écrira une ligne ici.",
  },
  "conformite.parcours_reste": {
    titre: "Rien à compléter",
    normal: "C'est normal : toutes les questions ont une réponse.",
    origine: "Si une réponse change ou manque de nouveau, la question reviendra ici.",
  },
  "conformite.tableau": {
    titre: "Aucune ligne",
    normal: "C'est normal.",
    origine: "Les lignes ajoutées s'afficheront ici.",
  },
} as const satisfies Record<string, VideAide>;
