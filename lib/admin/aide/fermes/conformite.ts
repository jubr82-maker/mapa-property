// Boutons fermes de la rubrique « Conformite ».
import type { FermeAide } from "../types";

export const FERMES_CONFORMITE = {
  "conformite.verifier_nom": { raison: "il faut au moins deux lettres pour chercher un nom.", ouvrir: "Écris le nom dans le champ à côté." },
  "conformite.export_code": { raison: "le code n'est pas complet.", ouvrir: "Écris les 6 chiffres affichés par ton application de codes." },
  "conformite.date_vide": { raison: "aucune date n'est choisie.", ouvrir: "Choisis une date dans le champ à côté." },
  "conformite.date_identique": { raison: "cette date est déjà enregistrée.", ouvrir: "Change la date pour pouvoir l'enregistrer." },
  "conformite.texte_vide": { raison: "la zone de texte est vide.", ouvrir: "Écris ton texte, puis reviens ici." },
  "conformite.dossier_niveau": { raison: "aucun niveau n'est choisi.", ouvrir: "Choisis un niveau juste au-dessus et écris ta justification." },
  "conformite.dossier_decision_niveau": { raison: "aucun niveau de risque n'est enregistré.", ouvrir: "Enregistre d'abord la partie F, « Niveau de risque »." },
  "conformite.dossier_decision": { raison: "aucune décision n'est choisie.", ouvrir: "Choisis une décision juste au-dessus." },
  "conformite.dossier_validateur": { raison: "la personne qui valide n'est pas indiquée.", ouvrir: "Choisis le responsable du contrôle ou le suppléant." },
  "conformite.parcours_pays": { raison: "aucun pays n'est choisi.", ouvrir: "Choisis le pays qui a délivré la pièce." },
  "conformite.parcours_niveau": { raison: "aucun niveau n'est choisi.", ouvrir: "Choisis un niveau juste au-dessus et écris ta justification." },
  "conformite.parcours_decision": { raison: "aucune décision n'est choisie.", ouvrir: "Choisis une décision juste au-dessus." },
  "conformite.parcours_motif": { raison: "le motif du refus n'est pas choisi.", ouvrir: "Choisis le motif dans la liste." },
  "conformite.parcours_validateur": { raison: "la personne qui valide n'est pas indiquée.", ouvrir: "Choisis le responsable du contrôle ou le suppléant." },
  "conformite.parcours_personne": { raison: "la personne de MAPA qui valide le client n'est pas indiquée.", ouvrir: "Choisis son nom juste au-dessus." },
  "conformite.fiche_personne": { raison: "la personne de MAPA qui valide le client n'est pas indiquée.", ouvrir: "Choisis son nom dans la première liste." },
  "conformite.fiche_motif": { raison: "le motif du refus n'est pas choisi.", ouvrir: "Choisis le motif dans la liste." },
  "conformite.fiche_validateur": { raison: "la personne qui valide le dossier n'est pas indiquée.", ouvrir: "Choisis le responsable du contrôle ou le suppléant." },
} as const satisfies Record<string, FermeAide>;
