// Statuts des rubriques « Clients » et « E-mails ».
import type { StatutAide } from "../types";

export const STATUTS_CLIENTS = {
  // Statut de suivi, commun aux leads, listes d'attente et autres demandes.
  "suivi.new": { nom: "Nouveau", veutDire: "Personne ne s'en est encore occupé.", change: "Toi, en choisissant un autre statut. Il ne change jamais tout seul." },
  "suivi.in_progress": { nom: "En cours", veutDire: "Quelqu'un de l'équipe s'en occupe.", change: "Toi, quand tu commences. L'ancien statut reste dans l'historique." },
  "suivi.on_hold": { nom: "En suspens", veutDire: "On attend quelque chose : une réponse, un papier ou une date.", change: "Toi, à la main. Note une prochaine relance pour ne pas l'oublier." },
  "suivi.validated": { nom: "Validé", veutDire: "La demande est sérieuse et retenue par l'agence.", change: "Toi, à la main, après avoir parlé avec la personne." },
  "suivi.rejected": { nom: "Exclu", veutDire: "On ne donne pas suite. Rien n'est supprimé.", change: "Toi, à la main. Écris le motif, il reste dans l'historique." },
  "suivi.completed": { nom: "Traité", veutDire: "Le travail est fini.", change: "Toi, à la main, quand il n'y a plus rien à faire." },

  "contacts_etape.nouveau": { nom: "Nouveau", veutDire: "La fiche n'a pas encore été ouverte et rien n'a commencé.", change: "Tout seul : l'étape avance à la première ouverture de la fiche." },
  "contacts_etape.en_cours": { nom: "En cours", veutDire: "La fiche a été ouverte, ou une affaire est en cours.", change: "Tout seul, quand une visite est notée." },
  "contacts_etape.visite": { nom: "Visite", veutDire: "Une visite est notée pour cette personne.", change: "Tout seul, quand une offre arrive ou qu'un compromis est signé." },
  "contacts_etape.offre": { nom: "Offre", veutDire: "Une offre est faite ou un compromis est signé.", change: "Tout seul, à la signature de l'acte ou du bail." },
  "contacts_etape.cloture": { nom: "Clôturé", veutDire: "L'acte ou le bail est signé, ou la demande reprise d'Apimo est close.", change: "Tout seul, si une nouvelle affaire commence." },

  "contacts_accord.oui": { nom: "Accord donné", veutDire: "La personne accepte de recevoir nos e-mails.", change: "La personne, si elle se désinscrit. Toi, si elle te le dit." },
  "contacts_accord.a_demander": { nom: "À demander", veutDire: "On ne sait pas encore si elle accepte nos e-mails. Sauf si elle est cliente, elle ne reçoit pas d'offres.", change: "La réponse de la personne." },
  "contacts_accord.non": { nom: "Refus", veutDire: "La personne ne veut pas recevoir nos e-mails. Aucun envoi ne lui est fait, même si elle est cliente.", change: "Seulement la personne, si elle redonne son accord." },

  "contacts_kyc.verifie": { nom: "Vérifié", veutDire: "Son dossier d'identité est contrôlé et accepté.", change: "Une nouvelle décision sur son dossier." },
  "contacts_kyc.en_cours": { nom: "En cours", veutDire: "Un dossier est ouvert, mais pas encore décidé.", change: "La décision prise à la fin du dossier." },
  "contacts_kyc.refuse": { nom: "Refusé", veutDire: "Le dossier a été refusé. Parles-en à Julien avant d'aller plus loin.", change: "Une nouvelle décision sur son dossier." },
  "contacts_kyc.pas_commence": { nom: "Pas commencé", veutDire: "La personne est dans une affaire, mais aucun dossier n'est ouvert.", change: "L'ouverture de son dossier d'identité." },
  "contacts_kyc.sans_objet": { nom: "Sans objet", veutDire: "La personne n'est dans aucune affaire. Rien à faire pour l'instant.", change: "Tout seul, quand tu l'ajoutes à une affaire." },
  "contacts_kyc.aucun": { nom: "Pas de dossier", veutDire: "Aucun dossier d'identité n'est ouvert pour cette personne.", change: "L'ouverture de son dossier d'identité." },

  "contacts_controle.ok": { nom: "OK", veutDire: "Ce contrôle est bon. Rien à faire.", change: "Le prochain lancement des contrôles." },
  "contacts_controle.a_faire": { nom: "À faire par toi", veutDire: "Il manque une information ou une vérification de ta part. La phrase en dessous dit laquelle.", change: "Toi : complète ce qui manque, puis relance les contrôles." },
  "contacts_controle.bloquant": { nom: "Bloquant", veutDire: "On ne peut pas continuer avec ce client tant que ce point n'est pas réglé.", change: "Une vérification. Arrête-toi et préviens Frédéric Mannis, responsable du contrôle anti-blanchiment, ou Julien, son suppléant." },

  "contacts_validation.valide": { nom: "Client validé", veutDire: "Tous les contrôles étaient bons et une personne de l'équipe a validé le client.", change: "Tout seul : la validation est retirée si une information utile change ou si un contrôle n'est plus bon." },
  "contacts_validation.retiree": { nom: "Validation retirée", veutDire: "Le client était validé, mais quelque chose a changé depuis.", change: "Toi : relance les contrôles, puis valide de nouveau." },

  "contacts_import.en_cours": { nom: "Interrompu", veutDire: "L'import n'est pas allé jusqu'au bout. Une partie des lignes est peut-être déjà enregistrée.", change: "Toi, en l'annulant. Tu peux aussi importer de nouveau le même fichier : les lignes déjà faites sont reconnues." },
  "contacts_import.termine": { nom: "Terminé", veutDire: "Toutes les lignes ont été traitées.", change: "Toi, en cliquant sur « Annuler cet import »." },
  "contacts_import.annule": { nom: "Annulé", veutDire: "Les contacts créés par cet import ont été retirés, sauf ceux modifiés depuis.", change: "Plus rien. Pour recommencer, importe le fichier de nouveau." },

  "vendeurs.a_rappeler": { nom: "À rappeler", veutDire: "Personne ne l'a encore appelé.", change: "Toi, après l'appel." },
  "vendeurs.rappele": { nom: "Rappelé", veutDire: "Tu lui as parlé, le suivi continue.", change: "Toi, à la main." },
  "vendeurs.parti_ailleurs": { nom: "Parti ailleurs", veutDire: "Il a choisi une autre agence. Une relance est proposée après 3 mois, puis 6 mois, s'il a donné son accord.", change: "Toi, à la main, s'il revient vers nous." },
  "vendeurs.clos": { nom: "Clos", veutDire: "Le suivi est fini.", change: "Toi, à la main." },

  "recherches.draft": { nom: "Brouillon", veutDire: "La recherche n'est visible que par l'équipe.", change: "Toi, en la publiant, une fois l'accord du client enregistré." },
  "recherches.published": { nom: "Publiée", veutDire: "La recherche se voit sur le site, sans le nom du client.", change: "Toi. Elle passe aussi en pause si tu enlèves l'accord du client." },
  "recherches.paused": { nom: "En pause", veutDire: "La recherche est cachée du site pour le moment.", change: "Toi, en la publiant de nouveau." },
  "recherches.found": { nom: "Trouvée", veutDire: "Le client a trouvé son bien. La recherche reste visible avec cette mention.", change: "Toi, en la retirant ou en la publiant de nouveau." },
  "recherches.withdrawn": { nom: "Retirée", veutDire: "La recherche est arrêtée et ne se voit plus sur le site.", change: "Toi, en la publiant de nouveau." },

  "emails_envoi.brouillon": { nom: "Brouillon", veutDire: "L'envoi est préparé. Aucun contact n'a reçu d'e-mail.", change: "Toi, en confirmant l'envoi après ton test." },
  "emails_envoi.en_cours": { nom: "En cours", veutDire: "L'envoi a commencé. Il avance seulement si sa page reste ouverte.", change: "Tout seul, quand le dernier e-mail est parti." },
  "emails_envoi.termine": { nom: "Terminé", veutDire: "Il ne reste plus personne à qui envoyer.", change: "Toi, si tu renvoies les échecs." },
  "emails_envoi.annule": { nom: "Annulé", veutDire: "L'envoi est arrêté pour de bon. Les e-mails déjà partis restent partis.", change: "Plus rien. Prépare un nouvel envoi si besoin." },

  "emails_destinataire.a_envoyer": { nom: "À envoyer", veutDire: "Ce contact recevra l'e-mail.", change: "Tout seul, pendant l'envoi. Les règles sont vérifiées une dernière fois à ce moment." },
  "emails_destinataire.en_cours": { nom: "En cours", veutDire: "Son e-mail est en train de partir.", change: "Tout seul, en quelques secondes." },
  "emails_destinataire.envoye": { nom: "Envoyé", veutDire: "L'e-mail est parti. Cela ne dit pas s'il a été lu.", change: "Plus rien." },
  "emails_destinataire.echec": { nom: "Échec", veutDire: "L'e-mail n'est pas parti.", change: "Toi, avec « Renvoyer les échecs »." },
  "emails_destinataire.ecarte": { nom: "Écarté", veutDire: "Ce contact ne recevra pas l'e-mail. La raison est écrite à côté.", change: "Toi, seulement s'il est vraiment client et que tu le marques comme tel." },
} as const satisfies Record<string, StatutAide>;
