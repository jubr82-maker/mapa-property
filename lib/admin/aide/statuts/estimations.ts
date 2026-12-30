// Statuts des rubriques « Estimations et mandats », « Affaires », « Reseaux sociaux ».
import type { StatutAide } from "../types";

export const STATUTS_ESTIMATIONS = {
  // Suivi d'une demande d'estimation
  "estimations.new": { nom: "Nouveau", veutDire: "La demande vient d'arriver. Personne ne l'a encore prise en charge.", change: "Tu choisis « En cours » dans le bloc Suivi de la demande." },
  "estimations.in_progress": { nom: "En cours", veutDire: "Tu t'occupes de cette demande.", change: "Il passe à « Avis envoyé » quand l'avis de valeur part. Tu peux aussi le changer à la main." },
  "estimations.avis_sent": { nom: "Avis envoyé", veutDire: "Le client a reçu son avis de valeur indicatif.", change: "Tu choisis « Mandat signé » si le client te confie son bien, ou « Clos » si la demande s'arrête là." },
  "estimations.mandate_signed": { nom: "Mandat signé", veutDire: "Le client nous a confié son bien.", change: "Il ne change que si tu le changes à la main." },
  "estimations.closed": { nom: "Clos", veutDire: "La demande est finie : il n'y a plus rien à faire.", change: "Il ne change que si tu le changes à la main, par exemple quand le client revient." },

  "estimations_parcours.vente": { nom: "Vente", veutDire: "Le client pense vendre. L'avis de valeur en ligne et la visite sont gratuits. Rien n'est à facturer.", change: "Il suit la raison de la demande. Change la raison en haut de la page, tant que le rapport écrit n'est pas parti." },
  "estimations_parcours.convenance": { nom: "Convenance", veutDire: "Le client demande une évaluation à un motif précis, sans projet de vente : succession, séparation ou dossier bancaire. L'avis de valeur en ligne est gratuit. La visite et le rapport écrit sont payants.", change: "Il suit la raison de la demande. Le passage en Vente est fermé quand la demande est facturée ou payée." },
  "estimations_parcours.inconnu": { nom: "À qualifier", veutDire: "La demande n'a pas de raison. Ni l'avis de valeur ni le rapport écrit ne peuvent partir.", change: "Tu choisis la raison en haut de la page de la demande." },

  "estimations_avis.a_faire": { nom: "À faire (avis à envoyer)", veutDire: "Le client attend son avis de valeur. Le compteur montre le temps qui reste.", change: "Il passe à « Envoyé » quand tu choisis « Valider et envoyer ».", delai: "Avis de valeur sous 24\u00a0heures (48\u00a0heures le week-end)." },
  "estimations_avis.brouillon_outlook": { nom: "Brouillon dans Outlook", veutDire: "L'e-mail est prêt dans Outlook, mais il n'est pas noté comme envoyé.", change: "Envoie-le depuis Outlook, puis choisis « Je l'ai envoyé depuis Outlook ».", delai: "Avis de valeur sous 24\u00a0heures (48\u00a0heures le week-end)." },
  "estimations_avis.envoye": { nom: "Envoyé", veutDire: "L'avis de valeur est parti au client.", change: "Il ne change plus : un avis ne part qu'une fois." },

  "estimations_visite.a_planifier": { nom: "Visite à planifier", veutDire: "Le client a demandé une visite. Aucun rendez-vous n'est noté.", change: "Appelle le client, puis choisis « Marquer planifiée » ou « Marquer refusée »." },
  "estimations_visite.planifiee": { nom: "Visite planifiée", veutDire: "Le rendez-vous est pris avec le client.", change: "Tu peux choisir « Remettre à planifier » si le rendez-vous tombe à l'eau." },
  "estimations_visite.refusee": { nom: "Visite refusée", veutDire: "La visite n'aura pas lieu.", change: "Tu peux choisir « Remettre à planifier » si le client change d'avis." },
  "estimations_visite.tarif_a_confirmer": { nom: "Tarif à confirmer", veutDire: "Le tarif accepté par le client n'était pas le tarif en vigueur, ou le site n'a pas pu le vérifier.", change: "Julien vérifie le montant, puis choisit « Confirmer le tarif accepté »." },
  "estimations_visite.devis_a_envoyer": { nom: "Devis à envoyer", veutDire: "Ce bien est sur devis : immeuble, terrain, commerce ou bureau. Le client attend ton devis.", change: "Envoie le devis au client, puis choisis « J'ai envoyé le devis »." },

  "estimations_facturation.a_facturer": { nom: "À facturer", veutDire: "La visite et le rapport écrit sont payants. Fred n'a pas encore fait la facture, ou son numéro n'est pas noté.", change: "Écris le numéro donné par Fred, puis choisis « Marquer facturée »." },
  "estimations_facturation.facturee": { nom: "Facturée", veutDire: "La facture de Fred existe et son numéro est noté. Le paiement n'est pas noté.", change: "Choisis « Marquer payée » quand l'argent est arrivé." },
  "estimations_facturation.payee": { nom: "Payée", veutDire: "Le client a payé. Le rapport écrit peut partir.", change: "En cas d'erreur, tu peux revenir à « Facturée ». Le rapport est alors de nouveau bloqué." },

  // Mandats
  "mandats_suivi.new": { nom: "Nouveau", veutDire: "Le mandat vient d'être créé. Personne ne le suit encore.", change: "Tu changes le statut de suivi dans la fiche du mandat." },
  "mandats_suivi.in_progress": { nom: "En cours", veutDire: "Quelqu'un s'occupe de ce mandat.", change: "Tu changes le statut de suivi dans la fiche du mandat." },
  "mandats_suivi.on_hold": { nom: "En suspens", veutDire: "Le travail est en pause, par exemple en attente d'une réponse.", change: "Tu changes le statut de suivi dans la fiche du mandat." },
  "mandats_suivi.validated": { nom: "Validé", veutDire: "Le dossier est complet, vérifié et accepté par Julien.", change: "Tu changes le statut de suivi dans la fiche du mandat." },
  "mandats_suivi.rejected": { nom: "Exclu", veutDire: "Nous ne donnons pas suite.", change: "Tu changes le statut de suivi dans la fiche du mandat. Écris le motif : il reste dans l'historique." },
  "mandats_suivi.completed": { nom: "Traité", veutDire: "Il n'y a plus rien à faire sur ce mandat.", change: "Tu changes le statut de suivi dans la fiche du mandat." },
  "mandats.actif": { nom: "Actif", veutDire: "Le mandat est en cours.", change: "Tu le changes dans « Modifier le mandat »." },
  "mandats.vendu": { nom: "Vendu", veutDire: "Le bien est vendu.", change: "Tu le changes dans « Modifier le mandat »." },
  "mandats.loue": { nom: "Loué", veutDire: "Le bien est loué.", change: "Tu le changes dans « Modifier le mandat »." },
  "mandats.expire": { nom: "Expiré", veutDire: "La date de fin du mandat est passée.", change: "Il ne change pas tout seul à la date de fin : tu le choisis dans « Modifier le mandat »." },
  "mandats.resilie": { nom: "Résilié", veutDire: "Le mandat s'est arrêté avant sa fin.", change: "Tu le choisis dans « Modifier le mandat »." },

  // Affaires
  "affaires.en_cours": { nom: "En cours", veutDire: "L'affaire est ouverte. Rien n'est encore signé.", change: "Tu choisis le statut suivant en haut de la fiche, quand plus rien ne bloque la signature." },
  "affaires.compromis_signe": { nom: "Compromis signé", veutDire: "Le vendeur et l'acquéreur ont signé le compromis.", change: "Tu choisis « Acte signé » après la signature chez le notaire." },
  "affaires.bail_signe": { nom: "Bail signé", veutDire: "Le bailleur et le locataire ont signé le bail.", change: "Il ne change que si tu le changes à la main." },
  "affaires.acte_signe": { nom: "Acte signé", veutDire: "L'acte est signé chez le notaire. La vente est faite.", change: "Il ne change que si tu le changes à la main." },
  "affaires.abandonnee": { nom: "Abandonnée", veutDire: "L'affaire ne se fera pas.", change: "Tu peux la remettre « En cours » si elle repart." },
  "affaires_signature.possible": { nom: "Signature possible", veutDire: "Tous les contrôles sont faits. Rien ne bloque la signature.", change: "Elle se bloque de nouveau si un contrôle ou une pièce manque." },
  "affaires_signature.bloquee": { nom: "Signature bloquée", veutDire: "Il reste au moins un point à régler avant de signer.", change: "Ouvre l'affaire et règle les points du bandeau orange. Elle s'ouvre toute seule ensuite." },
  "affaires_controle.fait": { nom: "Fait", veutDire: "Ce contrôle est terminé.", change: "Il est calculé tout seul à partir des dossiers des parties." },
  "affaires_controle.a_faire": { nom: "À faire", veutDire: "Ce contrôle manque. Tant qu'il reste là, on ne signe rien.", change: "Complète le dossier de la partie concernée." },
  "affaires_controle.sans_objet": { nom: "Sans objet", veutDire: "Ce contrôle ne concerne pas cette affaire.", change: "Il peut devenir « À faire » si une partie est ajoutée." },
  "affaires_piece.recue": { nom: "Reçue", veutDire: "La pièce est dans le dossier du client.", change: "Le statut de la pièce se change dans le dossier KYC de la partie." },
  "affaires_piece.manque": { nom: "Manque", veutDire: "La pièce est demandée et nous ne l'avons pas.", change: "Ajoute la pièce dans le dossier KYC de la partie." },
  "affaires_piece.selon": { nom: "Selon le cas", veutDire: "La pièce n'est demandée que dans certaines situations.", change: "Regarde si la situation du client la demande, puis ajoute-la dans son dossier KYC." },
  "affaires_piece.sans_objet": { nom: "Sans objet", veutDire: "La pièce n'est pas utile pour ce client.", change: "Le statut de la pièce se change dans le dossier KYC de la partie." },
  "affaires_document.envoye": { nom: "Envoi le (date)", veutDire: "L'e-mail prêt est arrivé dans la boîte de Julien à cette date. Ce n'est pas la preuve que le client l'a reçu.", change: "La date change si tu choisis « Renvoyer »." },
  "affaires_document.recu": { nom: "Reçu signé le (date)", veutDire: "Le client a rendu le questionnaire signé.", change: "Il apparaît quand le questionnaire signé est noté reçu dans son dossier KYC." },
  "affaires_document.remis": { nom: "Remise le (date)", veutDire: "La notice sur les données personnelles a été remise au client.", change: "Il apparaît quand la remise est notée dans son dossier." },
  "affaires_document.pas_envoye": { nom: "Pas encore d'envoi", veutDire: "Ce document n'a pas encore été préparé par e-mail.", change: "Choisis « Tout préparer d'un coup »." },
  "affaires_document.sans_objet": { nom: "Sans objet", veutDire: "Ce document ne concerne pas cette partie.", change: "Il suit le rôle de la partie et son type : personne ou société." },

  // Remuneration
  "remuneration.verifie": { nom: "Vérifié", veutDire: "Ce chiffre a été lu dans une source précise, ou comparé à une vraie fiche de salaire.", change: "Il change seulement quand les paramètres de l'année sont mis à jour dans le site." },
  "remuneration.suppose": { nom: "Supposé", veutDire: "Ce chiffre est déduit ou vient d'une seule source. Il n'a pas été comparé.", change: "Il devient « Vérifié » après un contrôle, à la prochaine mise à jour des paramètres." },

  // Reseaux sociaux
  "reseaux.a_valider": { nom: "À valider par Julien", veutDire: "La publication est prête, mais Julien ne l'a pas relue. Elle ne peut pas être partagée.", change: "Julien choisit « Valider le visuel et le texte »." },
  "reseaux.validee": { nom: "Validée, prête à partager", veutDire: "Julien a dit oui. Tu peux la partager. Elle ne part pas toute seule.", change: "Choisis « C'est publié » après la publication. Si le texte change, elle revient à « À valider »." },
  "reseaux.publiee": { nom: "Publiée", veutDire: "Quelqu'un a noté que la publication est en ligne.", change: "Changer le texte ici ne change ni ce statut, ni la publication déjà en ligne." },
  "reseaux_quiz.brouillon": { nom: "Brouillon", veutDire: "Le quiz n'est pas validé. Ses images portent une mention et sa page publique est fermée.", change: "Remplis les trois langues, enregistre, puis choisis « Valider ce quiz »." },
  "reseaux_quiz.valide": { nom: "Validé", veutDire: "Le quiz est relu. Ses images sont prêtes et sa page publique est ouverte.", change: "Il redevient un brouillon si tu le modifies ou si tu choisis « Remettre en brouillon »." },
  "reseaux_quiz.exemple": { nom: "Exemple", veutDire: "Un quiz inventé pour montrer le résultat. Il ne faut pas le publier.", change: "Il ne change jamais." },
  "reseaux_etape.telecharger": { nom: "Téléchargé", veutDire: "Les images sont sur ton appareil.", change: "Tu coches la case toi-même." },
  "reseaux_etape.copier": { nom: "Texte copié", veutDire: "Le texte est copié, prêt à coller.", change: "Tu coches la case toi-même." },
  "reseaux_etape.publier": { nom: "Publié", veutDire: "La publication est en ligne. La date est notée.", change: "Tu coches la case toi-même, après la publication." },
  "reseaux_liaison.eteint": { nom: "Éteint", veutDire: "Le site n'est pas relié à Facebook ni à Instagram sur ce point. Tu le fais à la main.", change: "Il change seulement quand Julien fait relier le site." },
} as const satisfies Record<string, StatutAide>;
