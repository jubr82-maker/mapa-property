// Statuts des rubriques « Biens » et « Site web ».
import type { StatutAide } from "../types";

export const STATUTS_BIENS_SITE = {
  "bien.published": { nom: "Publié", veutDire: "Le bien se voit sur le site.", change: "Toi, avec l'interrupteur « Publié » de la liste ou avec le statut dans la fiche." },
  "bien.draft": { nom: "Brouillon", veutDire: "Le bien est caché. Seule l'équipe le voit ici.", change: "Toi, en le publiant. Il ne se publie jamais tout seul." },

  "bien_bandeau.available": { nom: "Disponible", veutDire: "Le bien n'a aucun bandeau : il est toujours à vendre ou à louer.", change: "Toi, en choisissant un bandeau dans sa fiche." },
  "bien_bandeau.under_compromise": { nom: "Sous compromis", veutDire: "Le compromis est signé. Le bien reste sur le site avec ce bandeau.", change: "Toi, dans sa fiche : bandeau « Vendu » après l'acte, ou aucun bandeau si la vente ne se fait pas." },
  "bien_bandeau.sold": { nom: "Vendu", veutDire: "Le bien est vendu. Il reste sur le site, sans son prix, après les biens disponibles.", change: "Toi, en retirant le bandeau ou en remettant le bien en brouillon." },
  "bien_bandeau.rented": { nom: "Loué", veutDire: "Le bien est loué. Il reste sur le site, sans son prix, après les biens disponibles.", change: "Toi, en retirant le bandeau ou en remettant le bien en brouillon." },

  "visite_vendeur.prevue": { nom: "Prévue", veutDire: "La visite est notée, elle n'a pas encore eu lieu.", change: "Toi, après la visite : choisis « faite » ou « annulée »." },
  "visite_vendeur.faite": { nom: "Faite", veutDire: "La visite a eu lieu. Tu peux écrire l'avis du visiteur.", change: "Toi, à la main, si tu t'es trompé." },
  "visite_vendeur.annulee": { nom: "Annulée", veutDire: "La visite n'aura pas lieu.", change: "Toi, à la main, si elle est de nouveau prévue." },

  "offmarket.draft": { nom: "Brouillon", veutDire: "La fiche est cachée. Seule l'équipe la voit ici.", change: "Toi, en choisissant « Publié », une fois le titre, le type, le pays et le prix remplis." },
  "offmarket.published": { nom: "Publié", veutDire: "La fiche se voit sur la page off-market du site, sans photo.", change: "Toi, dans l'onglet 4 de la fiche. Enregistrer un autre onglet ne change pas le statut." },
  "offmarket.sold": { nom: "Vendu", veutDire: "Le bien est vendu. La fiche n'est plus sur le site.", change: "Toi, dans la fiche, si la vente ne se fait pas." },
  "offmarket.withdrawn": { nom: "Retiré", veutDire: "Le bien n'est plus proposé. La fiche n'est plus sur le site, mais elle est gardée ici.", change: "Toi, dans la fiche, pour le proposer de nouveau." },

  "offmarket_dossier.pending": { nom: "En attente", veutDire: "Rien n'a encore été fait pour cette personne.", change: "Toi, après lui avoir parlé." },
  "offmarket_dossier.qualified": { nom: "Qualifié", veutDire: "Tu lui as parlé et sa demande est sérieuse.", change: "Toi, quand tu lui envoies l'accord de confidentialité." },
  "offmarket_dossier.nda_sent": { nom: "NDA envoyé", veutDire: "L'accord de confidentialité est envoyé. On attend sa signature.", change: "Toi, quand tu le reçois signé." },
  "offmarket_dossier.nda_signed": { nom: "NDA signé", veutDire: "L'accord de confidentialité est signé. Tu peux donner les détails du bien.", change: "Toi, quand le dossier est envoyé." },
  "offmarket_dossier.dossier_sent": { nom: "Dossier envoyé", veutDire: "La personne a reçu le dossier du bien.", change: "Toi, quand une visite est fixée ou si elle refuse." },
  "offmarket_dossier.visit_scheduled": { nom: "Visite planifiée", veutDire: "Une date de visite est fixée avec elle.", change: "Toi, à la main, après la visite si besoin." },
  "offmarket_dossier.rejected": { nom: "Refusé", veutDire: "On ne donne pas suite. Rien n'est supprimé et aucun message n'est envoyé.", change: "Toi, à la main." },

  "vente_comparable.compte": { nom: "Prise en compte", veutDire: "La vente sert de comparaison pour estimer d'autres biens.", change: "Tout seul en mode automatique, quand la vente a plus de 12\u00a0mois. Toi, en choisissant « Non »." },
  "vente_comparable.ignoree": { nom: "Ignorée", veutDire: "La vente ne sert pas de comparaison. Elle reste dans la liste et dans tes chiffres.", change: "Toi, en choisissant « Oui »." },
  "vente_comparable.a_venir": { nom: "À venir", veutDire: "La date de l'acte n'est pas encore passée. La vente ne compte pas dans les totaux réalisés.", change: "Tout seul, une fois la date de l'acte passée." },

  "document.public": { nom: "Public", veutDire: "C'est un simple repère pour l'équipe : aucun visiteur ne peut ouvrir le fichier. Ne choisis jamais « Public » pour un papier de client.", change: "Toi, dans la colonne « Visibilité » de la liste. Le changement est immédiat." },
  "document.prive": { nom: "Privé", veutDire: "Seule l'équipe peut l'ouvrir, depuis cette page.", change: "Toi, à l'envoi du fichier ou plus tard dans la liste. Le changement est immédiat." },

  "article.publie": { nom: "Publié", veutDire: "L'article se lit sur le site.", change: "Toi, dans l'article." },
  "article.brouillon": { nom: "Brouillon", veutDire: "L'article est caché. Seule l'équipe le voit ici.", change: "Toi, en le publiant dans l'article." },

  "page_ville.unique": { nom: "Unique", veutDire: "Le texte est assez différent des autres pages de ville. Rien à faire.", change: "Tout seul, quand les textes changent." },
  "page_ville.trop_proche": { nom: "Trop proche", veutDire: "Le texte ressemble trop à une autre page de ville. Google risque de moins la montrer.", change: "Toi, en écrivant « Notre expérience ici » avec ce que tu connais de cette ville." },
  "page_ville.courte": { nom: "Page courte", veutDire: "La page a peu de texte : moins de 200\u00a0mots.", change: "Toi, en complétant « Notre expérience ici »." },

  "question_site.visible": { nom: "Visible", veutDire: "La question et sa réponse se lisent sur le site.", change: "Toi, dans la question." },
  "question_site.masquee": { nom: "Masquée", veutDire: "La question est gardée ici, mais elle ne se voit pas sur le site.", change: "Toi, dans la question." },

  "avis_client.publie": { nom: "Publié", veutDire: "L'avis se voit sur l'accueil du site.", change: "Toi, dans l'avis." },
  "avis_client.brouillon": { nom: "Brouillon", veutDire: "L'avis est caché. Seule l'équipe le voit ici.", change: "Toi, en le publiant après l'avoir relu." },
  "avis_client.a_relire": { nom: "À relire", veutDire: "Personne n'a encore relu cet avis.", change: "Toi, avec « Marquer comme relu », ou tout seul quand tu le publies ou le retires." },
} as const satisfies Record<string, StatutAide>;
