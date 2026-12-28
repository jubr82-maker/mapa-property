// Listes vides des rubriques « Biens » et « Site web ».
import type { VideAide } from "../types";

export const VIDES_BIENS_SITE = {
  "biens.liste": { titre: "Aucun bien actif", normal: "C'est normal si aucun bien n'est encore créé ou si tous sont archivés.", origine: "Les biens arrivent ici quand tu les crées ou quand tu importes une annonce.", action: { href: "/admin/properties/new", texte: "Créer un bien" } },
  "biens.filtre": { titre: "Aucun bien pour ce filtre", normal: "Le filtre ou la recherche est peut-être trop précis.", origine: "Efface la recherche ou change le filtre pour revoir les autres biens.", action: { href: "/admin/properties", texte: "Voir tous les biens" } },
  "biens.a_completer": { titre: "Rien à compléter", normal: "C'est une bonne nouvelle.", origine: "Un bien publié arrive ici s'il lui manque une photo, un prix ou un type.", action: { href: "/admin/properties", texte: "Voir tous les biens" } },
  "biens.archives": { titre: "Aucun bien archivé", normal: "C'est normal si tu n'as encore rien archivé.", origine: "Un bien arrive ici quand tu cliques sur « Archiver » dans la liste.", action: { href: "/admin/properties", texte: "Voir les biens actifs" } },
  "biens.photos": { titre: "Aucune photo", normal: "C'est normal pour un bien tout neuf.", origine: "Ajoute les photos juste au-dessus. La première devient la photo principale." },
  "biens.photos_a_decrire": { titre: "Aucune photo à décrire", normal: "C'est normal tant que le bien n'a pas de photo.", origine: "Ajoute d'abord les photos, puis recharge la page : elles arriveront ici." },
  "biens.compatibles": { titre: "Aucun contact ne cherche ce bien", normal: "C'est normal si les recherches de tes contacts ne vont pas avec ce prix, ce type ou cette ville.", origine: "Un contact arrive ici tout seul quand sa recherche correspond au bien.", action: { href: "/admin/contacts", texte: "Voir les contacts" } },

  "ordre.accueil": { titre: "Aucun bien pour l'accueil", normal: "C'est normal si aucun bien publié n'est en coup de cœur.", origine: "Un bien arrive ici quand il est publié et marqué « Coup de cœur ».", action: { href: "/admin/properties", texte: "Voir les biens" } },
  "ordre.biens": { titre: "Aucun bien publié", normal: "C'est normal si tous les biens sont en brouillon ou archivés.", origine: "Un bien arrive ici dès qu'il est publié.", action: { href: "/admin/properties", texte: "Voir les biens" } },
  "ordre.offmarket": { titre: "Aucun bien off-market publié", normal: "C'est normal si toutes les fiches off-market sont en brouillon.", origine: "Une fiche arrive ici dès qu'elle est publiée.", action: { href: "/admin/offmarket", texte: "Voir l'off-market" } },

  "vendeur.liens": { titre: "Aucun lien en cours", normal: "C'est normal si le vendeur n'a pas encore reçu son lien, ou si l'ancien est coupé.", origine: "Prépare un lien avec le bouton juste en dessous." },
  "vendeur.visites": { titre: "Aucune visite notée", normal: "C'est normal avant la première visite.", origine: "Ajoute une visite avec la date et l'heure, juste au-dessus." },

  "offmarket.liste": { titre: "Aucune fiche off-market", normal: "C'est normal si aucun vendeur ne t'a demandé de rester discret.", origine: "Les fiches arrivent ici quand tu les crées.", action: { href: "/admin/offmarket/new", texte: "Créer une fiche" } },
  "offmarket.filtre": { titre: "Aucune fiche pour ce filtre", normal: "Le filtre ou la recherche est peut-être trop précis.", origine: "Efface la recherche ou change le filtre pour revoir les autres fiches.", action: { href: "/admin/offmarket", texte: "Voir toutes les fiches" } },
  "offmarket.demandes": { titre: "Aucune demande", normal: "C'est normal si personne n'a encore rempli le formulaire off-market.", origine: "Une demande arrive ici quand un visiteur demande l'accès à un bien off-market sur le site." },
  "offmarket.demandes_filtre": { titre: "Aucune demande pour ce filtre", normal: "Il y a des demandes, mais aucune dans cette étape ou avec cette recherche.", origine: "Choisis une autre étape ou reviens à toutes les demandes.", action: { href: "/admin/offmarket/requests", texte: "Voir toutes les demandes" } },
  "offmarket.demandes_du_bien": { titre: "Aucune demande pour ce bien", normal: "C'est normal pour une fiche récente ou encore en brouillon.", origine: "Une demande arrive ici quand un visiteur demande l'accès à ce bien sur le site.", action: { href: "/admin/offmarket/requests", texte: "Voir toutes les demandes" } },

  "ventes.liste": { titre: "Aucune vente notée", normal: "C'est normal au début.", origine: "Les ventes arrivent ici quand tu les ajoutes avec le formulaire de cette page." },
  "ventes.filtre": { titre: "Aucune vente pour ce filtre", normal: "Il y a peut-être des ventes d'une autre année, d'un autre type ou d'une autre commune.", origine: "Change le filtre ou efface-le pour les revoir.", action: { href: "/admin/ventes-realisees", texte: "Voir toutes les ventes" } },

  "documents.liste": { titre: "Aucun document", normal: "C'est normal au début.", origine: "Les documents arrivent ici quand tu les envoies avec le formulaire de cette page." },

  "contenu.textes": { titre: "Aucun texte à modifier", normal: "Ce n'est pas normal : les textes du site devraient être là.", origine: "Recharge la page. S'il n'y a toujours rien, préviens Julien." },
  "contenu.filtre": { titre: "Aucun texte trouvé", normal: "Le mot cherché n'est dans aucun texte de cette liste.", origine: "Essaie un autre mot ou efface la recherche." },

  "articles.liste": { titre: "Aucun article", normal: "C'est normal si le blog n'a pas encore commencé.", origine: "Les articles arrivent ici dès que tu les crées, même en brouillon.", action: { href: "/admin/blog/new", texte: "Écrire un article" } },
  "articles.questions": { titre: "Aucune question sous cet article", normal: "C'est normal : les questions ne sont pas obligatoires.", origine: "Ajoute une question si les lecteurs te la posent souvent sur ce sujet." },

  "villes.photos": { titre: "Aucune photo pour cette ville", normal: "C'est normal : les photos ne sont pas obligatoires.", origine: "Ajoute tes propres photos de la ville, juste ici." },

  "faq.liste": { titre: "Aucune question", normal: "C'est normal si tu n'as encore rien écrit.", origine: "Les questions arrivent ici quand tu les ajoutes.", action: { href: "/admin/faq/new", texte: "Ajouter une question" } },
  "faq.filtre": { titre: "Aucune question pour ce filtre", normal: "Il y a des questions, mais pas pour ce choix ou ce mot.", origine: "Choisis une autre page ou efface la recherche.", action: { href: "/admin/faq", texte: "Voir toutes les questions" } },

  "avis.liste": { titre: "Aucun avis", normal: "C'est normal au début.", origine: "Les avis arrivent ici quand tu les ajoutes.", action: { href: "/admin/reviews/new", texte: "Ajouter un avis" } },

  "elena.a_traiter": { titre: "Aucune question à traiter", normal: "C'est une bonne nouvelle : Eléna a su répondre.", origine: "Une question arrive ici quand un visiteur la pose à Eléna et qu'elle n'a pas de bonne réponse." },
} as const satisfies Record<string, VideAide>;
