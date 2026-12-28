// Boutons fermes des rubriques « Clients » et « E-mails ».
import type { FermeAide } from "../types";

export const FERMES_CLIENTS = {
  "suivi.actuel": { raison: "le statut en foncé est déjà le statut actuel.", ouvrir: "Choisis un autre statut." },
  "leads.note_vide": { raison: "la note est vide.", ouvrir: "Écris ta note au-dessus." },
  "leads.sans_telephone": { raison: "aucun numéro de téléphone.", ouvrir: "Écris un e-mail à la place." },
  "contacts.appeler": { raison: "aucun numéro de téléphone sur la fiche.", ouvrir: "Ajoute-le avec « Modifier »." },
  "contacts.ecrire": { raison: "aucune adresse e-mail sur la fiche.", ouvrir: "Ajoute-la avec « Modifier »." },
  "contacts.vue_sans_nom": { raison: "la vue n'a pas de nom.", ouvrir: "Écris un nom à côté du bouton." },
  "contacts.reglage_absent": { raison: "un réglage de la base ou du site manque.", ouvrir: "Préviens Julien : lui seul peut le remettre." },
  "contacts.reprise_rien": { raison: "toutes les demandes sont déjà dans les contacts.", ouvrir: "Reviens quand de nouvelles demandes sont arrivées." },
  "contacts.connu_actuel": { raison: "la réponse en foncé est déjà choisie.", ouvrir: "Choisis l'autre réponse pour changer." },
  "contacts.motif_absent": { raison: "le motif n'est pas choisi.", ouvrir: "Choisis pourquoi ce n'est pas lui." },
  "contacts.lien_article": { raison: "le lien de l'article manque ou n'est pas correct.", ouvrir: "Colle l'adresse complète, qui commence par https." },
  "contacts.valider_qui": { raison: "la personne qui valide n'est pas choisie.", ouvrir: "Choisis un nom dans la liste." },
  "contacts.import_colonnes": { raison: "une colonne remplie n'a pas de destination.", ouvrir: "Choisis un champ ou « Ne pas importer » pour chacune." },
  "contacts.import_rien": { raison: "ce fichier n'apporte rien de nouveau.", ouvrir: "Reviens aux colonnes, ou choisis un autre fichier." },
  "emails.base": { raison: "la base n'est pas encore à jour.", ouvrir: "Préviens Julien : lui seul peut faire la mise à jour." },
  "emails.cadence_actuelle": { raison: "cette cadence est déjà enregistrée.", ouvrir: "Choisis une autre cadence." },
  "emails.texte_vide": { raison: "le texte est vide.", ouvrir: "Écris l'objet et un paragraphe, ou pars du texte Général." },
  "emails.personne": { raison: "aucun contact ne peut recevoir cet e-mail.", ouvrir: "Lis les raisons des contacts écartés, ou prépare un autre envoi." },
  "emails.liste_vide": { raison: "la liste choisie ne contient aucun contact.", ouvrir: "Choisis une autre liste." },
  "emails.modele_absent": { raison: "aucun modèle n'est choisi.", ouvrir: "Choisis un modèle dans la liste." },
  "emails.rien_a_cocher": { raison: "aucun contact affiché ne peut être marqué client.", ouvrir: "Change le filtre ou la recherche." },
  "emails.rien_coche": { raison: "aucun contact n'est coché.", ouvrir: "Coche au moins un contact dans la liste." },
  "emails.version": { raison: "la version d'un e-mail ne change plus une fois parti, ou quand l'envoi est fini.", ouvrir: "Prépare un nouvel envoi pour choisir une autre version." },
  "outlook.incomplet": { raison: "l'e-mail n'est pas encore prêt.", ouvrir: "Complète ce qui est demandé au-dessus." },
} as const satisfies Record<string, FermeAide>;
