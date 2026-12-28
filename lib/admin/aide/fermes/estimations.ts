// Boutons fermes des rubriques « Estimations et mandats », « Affaires », « Reseaux sociaux ».
import type { FermeAide } from "../types";

export const FERMES_ESTIMATIONS = {
  "estimations.statut_actuel": { raison: "c'est déjà le statut de cette demande.", ouvrir: "Choisis un autre statut dans la même ligne." },
  "estimations.raison_verrou": { raison: "la raison ne peut plus changer maintenant.", ouvrir: "Lis la phrase juste au-dessus : elle dit ce qui la bloque." },
  "estimations.raison_absente": { raison: "aucune raison n'est choisie.", ouvrir: "Choisis une raison dans la liste." },
  "estimations.raison_identique": { raison: "cette raison est déjà celle de la demande.", ouvrir: "Choisis une autre raison dans la liste." },
  "estimations.avis_sans_valeur": { raison: "la valeur calculée est à zéro.", ouvrir: "Remplis le prix de référence et la surface, plus haut dans la page." },
  "estimations.base_sql74": { raison: "une mise à jour de la base manque (fichier SQL 74).", ouvrir: "Demande à Julien de lancer ce fichier." },
  "estimations.facture_numero": { raison: "il manque le numéro de la facture.", ouvrir: "Écris le numéro donné par Fred : 40 caractères au plus, avec au moins un chiffre." },
  "estimations.rapport_sans_fichier": { raison: "aucun fichier n'est choisi.", ouvrir: "Choisis le rapport avec « Choisir le PDF »." },
  "estimations.import_deja_enregistre": { raison: "ces prix sont déjà enregistrés.", ouvrir: "Choisis un autre fichier pour faire un nouvel import." },
  "estimations.import_pas_lu": { raison: "le fichier n'a pas encore été lu.", ouvrir: "Choisis d'abord « Lire et vérifier », puis relis la liste." },
  "estimations.annexe_ordre": { raison: "le premier fichier ne peut pas monter et le dernier ne peut pas descendre.", ouvrir: "Déplace un autre fichier, ou ajoutes-en un." },

  "affaires.document_sans_objet": { raison: "ce document ne concerne pas cette partie.", ouvrir: "Choisis une autre partie de l'affaire, ou utilise les autres documents de la liste." },
  "affaires.statut_actuel": { raison: "c'est déjà le statut de cette affaire.", ouvrir: "Choisis un autre statut dans la liste." },
  "affaires.role_absent": { raison: "le rôle du contact n'est pas choisi.", ouvrir: "Choisis son rôle dans la liste." },
  "affaires.cle_absente": { raison: "la clé qui protège les données manque sur le serveur.", ouvrir: "Demande à Julien de la remettre." },
  "affaires.langue": { raison: "la traduction de cette langue n'est pas validée.", ouvrir: "Envoie en français. Julien peut valider une langue dans les réglages de la conformité." },
  "affaires.envoi_sans_document": { raison: "aucun document n'est coché.", ouvrir: "Coche au moins un document." },
  "affaires.sans_adresse": { raison: "la fiche du client n'a pas d'adresse e-mail.", ouvrir: "Ajoute l'adresse dans la fiche du contact, puis reviens ici." },

  "reseaux.validation": { raison: "Julien n'a pas encore validé cette publication.", ouvrir: "Il choisit « Valider le visuel et le texte », en haut de la page." },
  "reseaux.texte_modifie": { raison: "le texte a changé et n'est pas enregistré. « Partager » et la copie du texte attendent, les images restent disponibles.", ouvrir: "Choisis « Enregistrer le texte », puis fais valider de nouveau la publication." },
  "reseaux.images": { raison: "les images se préparent.", ouvrir: "Attends quelques secondes. Si rien ne vient, recharge la page." },
  "reseaux.format_story": { raison: "l'animation existe seulement au format Story.", ouvrir: "Choisis « Story, 1080 x 1920 » dans la liste Format." },
  "reseaux.liens": { raison: "les liens s'ouvrent après la validation de Julien.", ouvrir: "Il choisit « Valider le visuel et le texte », en haut de la page." },
  "reseaux.quiz_exemple": { raison: "ce quiz est un exemple inventé.", ouvrir: "Crée ton propre quiz avec « Nouveau quiz »." },
  "reseaux.quiz_a_enregistrer": { raison: "le quiz a des changements qui ne sont pas enregistrés.", ouvrir: "Choisis « Enregistrer », puis valide." },
  "reseaux.quiz_rien_change": { raison: "« Enregistrer » attend, car rien n'a changé depuis la dernière fois.", ouvrir: "Modifie un texte pour pouvoir enregistrer." },
  "reseaux.reel_debut": { raison: "c'est la première scène.", ouvrir: "Passe à la scène suivante pour pouvoir revenir." },
  "reseaux.reel_fin": { raison: "c'est la dernière scène.", ouvrir: "Reviens à la scène précédente." },
  "reseaux.semaine_sql72": { raison: "une mise à jour de la base manque (fichier SQL 72).", ouvrir: "Demande à Julien de lancer ce fichier." },
} as const satisfies Record<string, FermeAide>;
