// Boutons fermes des rubriques « Aujourd'hui » et « Statistiques et reglages ».
// Ces textes partent dans le navigateur, pages de connexion comprises :
// aucun detail interne.
import type { FermeAide } from "../types";

export const FERMES_PILOTAGE = {
  "journee.base": { raison: "la base n'est pas encore à jour pour les tâches.", ouvrir: "Préviens Julien : le fichier à passer est nommé dans le message plus haut." },
  "alertes.base": { raison: "la base n'est pas encore à jour pour les alertes.", ouvrir: "Préviens Julien : le fichier à passer est nommé en haut de la page." },
  "alertes.cles": { raison: "les clés de notification manquent sur le site.", ouvrir: "Demande à Julien de les ajouter." },
  "alertes.accueil": { raison: "sur iPhone, l'admin doit d'abord être sur l'écran d'accueil.", ouvrir: "Suis les trois étapes écrites juste au-dessus." },
  "alertes.impossible": { raison: "ce navigateur ne reçoit pas de notifications.", ouvrir: "Ouvre cette page avec un autre navigateur ou sur ton téléphone." },
  "alertes.refuse": { raison: "les notifications sont refusées sur cet appareil.", ouvrir: "Autorise-les dans les réglages de l'appareil, puis recharge la page." },
  "alertes.note": { raison: "la note est trop courte.", ouvrir: "Écris au moins 3 caractères sur ce qui a été fait." },
  "prix.base": { raison: "la base n'est pas encore à jour pour ces réglages.", ouvrir: "Préviens Julien : le fichier à passer est nommé en haut de la page." },
  "prix.sans_changement": { raison: "aucune valeur n'a changé.", ouvrir: "Change au moins une valeur." },
  "prix.a_verifier": { raison: "le fichier n'a pas encore été vérifié, ou il n'est pas lisible.", ouvrir: "Choisis le fichier, puis clique sur « Vérifier le fichier »." },
  "prix.deja_enregistre": { raison: "ces prix sont déjà enregistrés.", ouvrir: "Vérifie un autre fichier pour en enregistrer de nouveaux." },
  "suivi.note_vide": { raison: "la note est vide.", ouvrir: "Écris ta note dans le champ au-dessus." },
  "compte.appareil_absent": { raison: "aucun appareil ne peut donner le code.", ouvrir: "Demande à la personne qui t'a donné l'accès." },
  "compte.dernier_appareil": { raison: "c'est ton dernier appareil.", ouvrir: "Ajoute d'abord un autre appareil avec le bouton plus bas." },
  "ia.apercu_absent": { raison: "aucun texte n'est prêt à partir.", ouvrir: "Lis le message au-dessus et corrige le texte." },
  "ia.mot_garde": { raison: "ce mot a une forme que l'outil garde masquée par prudence.", ouvrir: "Corrige-le dans le texte de l'annonce si besoin." },
  "modeles.sans_changement": { raison: "le modèle n'a pas changé.", ouvrir: "Change le texte au-dessus." },
  "modeles.deja_origine": { raison: "cette partie suit déjà le modèle par défaut.", ouvrir: "Il s'ouvre dès qu'un texte modifié est enregistré." },
  "apparence.sans_changement": { raison: "tu n'as rien changé.", ouvrir: "Choisis une autre valeur au-dessus." },
  "google.pause": { raison: "la limite de demandes est atteinte, ou Google vient d'en refuser une.", ouvrir: "L'heure de reprise est écrite en haut de la liste." },
  "google.base": { raison: "la base n'est pas encore à jour pour noter les demandes.", ouvrir: "Préviens Julien : le fichier à passer est nommé en haut de la liste." },
} as const satisfies Record<string, FermeAide>;
