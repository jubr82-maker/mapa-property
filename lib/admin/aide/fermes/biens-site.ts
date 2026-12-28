// Boutons fermes des rubriques « Biens » et « Site web ».
import type { FermeAide } from "../types";

export const FERMES_BIENS_SITE = {
  "biens.archivage_inactif": { raison: "l'archivage n'est pas encore activé dans la base.", ouvrir: "Préviens Julien, lui seul peut l'activer." },
  "biens.reference_a_taper": { raison: "la référence tapée n'est pas celle du bien.", ouvrir: "Recopie exactement la référence du bien dans la case." },
  "biens.publier_mot": { raison: "la case est vide.", ouvrir: "Tape le mot demandé juste au-dessus." },
  "biens.import_photos_en_echec": { raison: "l'annonce est déjà créée, mais des photos ne sont pas passées.", ouvrir: "En bas, réessaie les photos ou ouvre le brouillon." },
  "biens.import_choix_manquants": { raison: "il manque une information que l'annonce ne dit pas.", ouvrir: "Fais les choix demandés plus bas." },
  "biens.modele_vide": { raison: "les champs du modèle d'annonce sont encore vides.", ouvrir: "Remplis au moins un champ du modèle, puis reviens ici." },
  "biens.traduction_vide": { raison: "il n'y a pas encore de texte français à traduire.", ouvrir: "Écris d'abord le titre ou le texte en français." },
  "biens.photo_deja_principale": { raison: "c'est déjà la photo principale.", ouvrir: "Choisis une autre photo pour la remplacer." },
  "biens.photo_aucune_choisie": { raison: "aucune photo n'est cochée, ou aucune n'a pu être préparée.", ouvrir: "Coche au moins une photo, ou annule." },
  "biens.niveau_seul": { raison: "il n'y a qu'un seul étage.", ouvrir: "Ajoute un autre étage pour pouvoir les ranger." },
  "biens.niveau_premier": { raison: "cet étage est déjà le premier.", ouvrir: "Utilise l'autre flèche pour le descendre." },
  "biens.niveau_dernier": { raison: "cet étage est déjà le dernier.", ouvrir: "Utilise l'autre flèche pour le monter." },
  "biens.piece_seule": { raison: "il n'y a qu'une seule pièce à cet étage.", ouvrir: "Ajoute une autre pièce pour pouvoir les ranger." },
  "biens.piece_premiere": { raison: "cette pièce est déjà la première.", ouvrir: "Utilise l'autre flèche pour la descendre." },
  "biens.piece_derniere": { raison: "cette pièce est déjà la dernière.", ouvrir: "Utilise l'autre flèche pour la monter." },

  "ordre.deja_automatique": { raison: "la liste est déjà dans l'ordre automatique.", ouvrir: "Déplace un bien : le bouton s'ouvrira." },
  "ordre.seul": { raison: "il n'y a qu'un seul bien dans la liste.", ouvrir: "Publie un autre bien pour pouvoir les ranger." },
  "ordre.premier": { raison: "ce bien est déjà en haut de la liste.", ouvrir: "Utilise la flèche du bas." },
  "ordre.dernier": { raison: "ce bien est déjà en bas de la liste.", ouvrir: "Utilise la flèche du haut." },

  "vendeur.lien_envoye": { raison: "le lien est déjà envoyé à cette personne.", ouvrir: "Pour lui envoyer un nouveau lien, clique sur « Terminé » et recommence." },
  "vendeur.vues": { raison: "le nombre de vues est vide.", ouvrir: "Écris le nombre lu sur Immotop." },
  "vendeur.date_visite": { raison: "la date de la visite manque.", ouvrir: "Choisis le jour et l'heure." },
  "vendeur.avis_vide": { raison: "l'avis est vide ou trop court.", ouvrir: "Écris au moins 3\u00a0caractères." },

  "offmarket.etape_actuelle": { raison: "l'étape foncée est celle d'aujourd'hui.", ouvrir: "Clique sur une autre étape pour changer." },

  "contenu.rien_change": { raison: "tu n'as rien changé sur cette ligne.", ouvrir: "Modifie le texte, puis enregistre." },

  "faq.seule": { raison: "il n'y a qu'une seule question sur cette page.", ouvrir: "Ajoute une autre question pour pouvoir les ranger." },
  "faq.premiere": { raison: "cette question est déjà la première de sa page.", ouvrir: "Utilise l'autre flèche pour la descendre." },
  "faq.derniere": { raison: "cette question est déjà la dernière de sa page.", ouvrir: "Utilise l'autre flèche pour la monter." },
} as const satisfies Record<string, FermeAide>;
