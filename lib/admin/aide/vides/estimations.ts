// Listes vides des rubriques « Estimations et mandats », « Affaires », « Reseaux sociaux ».
import type { VideAide } from "../types";

export const VIDES_ESTIMATIONS = {
  "estimations.liste": { titre: "Aucune demande d'estimation", normal: "Oui, si personne n'a encore rempli l'estimateur du site.", origine: "Les demandes arrivent du formulaire d'estimation du site. Tu peux aussi en créer une à la main.", action: { href: "/admin/estimations/new", texte: "Créer une estimation" } },
  "estimations.prix_annonces": { titre: "Aucun fichier importé", normal: "Oui, tant que personne n'a importé de fichier.", origine: "Le fichier vient de l'Observatoire de l'Habitat. Tu l'importes avec le formulaire de cette page." },
  "estimations.annexes": { titre: "Aucun fichier joint", normal: "Oui, les annexes ne sont pas obligatoires.", origine: "Tu choisis des photos, des plans ou des PDF sur ton appareil." },

  "mandats.liste": { titre: "Aucun mandat", normal: "Oui, si aucune demande n'a encore donné un mandat.", origine: "Un mandat se crée depuis une demande, avec « Convertir en mandat ».", action: { href: "/admin/leads", texte: "Ouvrir les demandes" } },
  "mandats.filtre": { titre: "Aucun mandat pour ce choix", normal: "Oui, si aucun mandat n'a ce statut ou ne répond à ta recherche.", origine: "Change d'onglet ou de section, ou efface la recherche.", action: { href: "/admin/mandats", texte: "Revenir à la liste" } },

  "rendez_vous.acquereurs": { titre: "Aucun acquéreur trouvé", normal: "Oui, si personne dans nos contacts ne cherche un bien de ce type dans ce secteur.", origine: "Le chiffre vient des contacts qui ont une recherche remplie : communes, budget, chambres.", action: { href: "/admin/contacts", texte: "Ouvrir les contacts" } },

  "affaires.liste": { titre: "Aucune affaire", normal: "Oui, si aucune vente ni location n'est en cours.", origine: "Tu crées une affaire quand un vendeur et un acquéreur, ou un bailleur et un locataire, se mettent d'accord.", action: { href: "/admin/affaires/nouvelle", texte: "Créer une affaire" } },
  "affaires.filtre": { titre: "Aucune affaire avec ce filtre", normal: "Oui, si aucune affaire n'est dans cette situation.", origine: "Choisis un autre filtre pour voir les autres affaires.", action: { href: "/admin/affaires", texte: "Voir toutes les affaires" } },
  "affaires.parties": { titre: "Aucune partie dans cette affaire", normal: "Oui, juste après la création.", origine: "Tu ajoutes le vendeur, l'acquéreur, le bailleur ou le locataire avec « Ajouter une partie ou un mandataire »." },
  "affaires.manquantes": { titre: "Aucune pièce bloquante ne manque", normal: "Oui, c'est ce que nous voulons.", origine: "Une pièce demandée et pas encore reçue apparaît ici." },
  "affaires.contacts": { titre: "Aucun contact trouvé", normal: "Oui, si la personne n'a pas encore de fiche.", origine: "Tape au moins deux lettres du nom, ou la référence. Sinon, crée la fiche.", action: { href: "/admin/contacts/nouveau", texte: "Créer un contact" } },

  "remuneration.ventes": { titre: "Aucune vente sur cette période", normal: "Oui, si aucun acte de cet agent n'est daté dans la période choisie.", origine: "Les commissions viennent des ventes réalisées.", action: { href: "/admin/ventes-realisees", texte: "Ouvrir les ventes réalisées" } },

  "reseaux.calendrier": { titre: "Aucune publication dans le calendrier", normal: "Non, sauf si toutes les dates ont été retirées.", origine: "Ouvre une publication de la réserve et donne-lui une date." },
  "reseaux.reserve": { titre: "La réserve est vide", normal: "Oui, si toutes les publications ont une date.", origine: "Une publication revient ici quand tu effaces sa date." },
  "reseaux.quiz": { titre: "Aucun quiz", normal: "Oui, tant que personne n'en a créé.", origine: "Tu écris le premier avec « Nouveau quiz ». L'exemple te montre le résultat." },
  "reseaux.semaine": { titre: "Rien de prévu cette semaine", normal: "Oui, si aucune publication n'a de date dans cette semaine.", origine: "Ajoute une publication avec le formulaire de cette page, ou donne une date à une publication de la réserve.", action: { href: "/admin/reseaux", texte: "Ouvrir les réseaux sociaux" } },
  "reseaux.ouvertures": { titre: "Aucune ouverture de lien à montrer", normal: "Oui, si personne n'a encore ouvert un lien de nos publications.", origine: "Chaque ouverture d'un lien suivi est comptée, sans savoir qui l'a ouvert." },
  "reseaux.demandes": { titre: "Aucune demande à montrer", normal: "Oui, si aucune demande n'est encore venue d'une publication.", origine: "Une demande est comptée quand la personne arrive par le lien d'une publication." },
  "reseaux.resultats": { titre: "Aucune publication à montrer", normal: "Oui, tant que rien n'est noté publié.", origine: "Publie, puis coche « Publié » dans le calendrier de la semaine.", action: { href: "/admin/reseaux/semaine", texte: "Ouvrir le calendrier" } },
} as const satisfies Record<string, VideAide>;
