// Aide des rubriques « Estimations et mandats », « Affaires » et « Reseaux
// sociaux » (28 dec. 2026).
import type { RubriqueId } from "@/components/admin/admin-rubriques";
import type { AideDePage } from "../types";

export const REDIRECTIONS_ESTIMATIONS: Readonly<Record<string, RubriqueId>> = {};

export const PAGES_ESTIMATIONS: readonly AideDePage[] = [
  // ------------------------------------------- Estimations et mandats
  {
    route: "/admin/estimations",
    titre: "Demandes d'estimation",
    rubrique: "rub.estimations",
    but: "Voir les 100 dernières demandes d'estimation et ouvrir celles qui attendent une réponse.",
    etapes: ["Regarde les demandes au statut « Nouveau ».", "Ouvre une demande pour lire le bien et sa raison.", "Prépare l'avis de valeur et envoie-le sous 24\u00a0heures (48\u00a0heures le week-end)."],
    questions: [
      { question: "Vente ou convenance ?", reponse: "Vente : le client pense vendre. La visite est gratuite et sans engagement. Convenance : une évaluation à un motif précis (succession, séparation, dossier bancaire). La visite et le rapport écrit sont payants, et déduits de nos honoraires si le client vend ensuite avec nous. L'avis de valeur en ligne est gratuit dans les deux cas.", lexique: "convenance" },
      { question: "Qui fait la facture ?", reponse: "Fred fait toutes les factures. Le back-office n'en crée aucune et ne donne aucun numéro. Il suit trois étapes : À facturer, Facturée avec le numéro donné par Fred, puis Payée." },
      { question: "Que voit le client, et quand ?", reponse: "Tout de suite : les prix officiels de sa commune. Ensuite, sous 24\u00a0heures (48\u00a0heures le week-end) : ton avis de valeur indicatif, par e-mail. En convenance, le rapport écrit part seulement après le paiement.", lexique: "avis-de-valeur" },
      { question: "Que faire si le client ne répond plus ?", reponse: "Ouvre sa demande et propose un affinage par e-mail, une seule fois et seulement s'il a donné son accord. Note ce que tu as fait. La page Vendeurs montre les relances à valider. Si le client n'a pas répondu au bout de 30 jours, passe la demande en « Clos ».", lexique: "relance", lien: { href: "/admin/vendeurs", texte: "Ouvrir les vendeurs" } },
      { question: "Que veut dire « À qualifier » ?", reponse: "La demande n'a pas de raison. Rien ne peut partir au client avant ce choix. Ouvre la demande et choisis la raison en haut de la page." },
    ],
  },
  {
    route: "/admin/estimations/[id]",
    titre: "Une demande d'estimation",
    rubrique: "rub.estimations",
    but: "Préparer et envoyer l'avis de valeur d'un client, puis suivre sa visite, sa facture et son rapport écrit.",
    etapes: ["Vérifie la raison de la demande et les informations du bien.", "Règle l'avis de valeur, relis le PDF, puis choisis « Valider et envoyer ».", "Note la suite : visite, facture, paiement, rapport écrit."],
    questions: [
      { question: "Vente ou convenance ?", reponse: "La raison choisie par le client le dit. Dans les 3\u00a0mois, dans les 6\u00a0mois, dans l'année ou achat et vente : c'est une vente. Succession, séparation, banque ou valeur seule : c'est une convenance.", lexique: "estimation-de-vente" },
      { question: "Combien coûte la visite en convenance ?", reponse: "Les tarifs en vigueur sont dans les réglages des prix. Immeuble, terrain, commerce et bureau sont sur devis. Toujours + TVA 17\u00a0%.", lexique: "ht", lien: { href: "/admin/reglages-prix", texte: "Ouvrir les réglages des prix" } },
      { question: "Qui fait la facture ?", reponse: "C'est Fred. Donne-lui les données de facturation de cette page. Quand il t'a donné le numéro, note-le avec « Marquer facturée ». Marque « Payée » quand l'argent est arrivé." },
      { question: "Que voit le client, et quand ?", reponse: "Il voit tout de suite les prix officiels de sa commune. Il reçoit l'avis de valeur sous 24\u00a0heures (48\u00a0heures le week-end), avec un PDF. En convenance, le rapport écrit part seulement quand la demande est Payée. Il ne voit jamais tes notes internes." },
      { question: "Le client ne répond plus, que faire ?", reponse: "Choisis « Proposer un affinage par e-mail ». Cet e-mail part une seule fois, et seulement si le client a donné son accord. Écris une note avec la date. Si le client n'a pas répondu au bout de 30 jours, passe la demande en « Clos »." },
    ],
  },
  {
    route: "/admin/estimations/new",
    titre: "Nouvelle estimation manuelle",
    rubrique: "rub.estimations",
    but: "Créer une demande à la main, par exemple après un appel, avec un prix que tu donnes toi-même.",
    etapes: ["Remplis le bien et les coordonnées du client.", "Choisis la raison et écris le prix médian : les deux sont obligatoires.", "Choisis « Créer l'estimation »."],
    questions: [
      { question: "Le site calcule-t-il le prix ?", reponse: "Non. Ici, c'est toi qui donnes le prix. Le moteur du site n'est pas utilisé." },
      { question: "Que se passe-t-il si je laisse le prix bas et le prix haut vides ?", reponse: "Le site met 10\u00a0% de moins et 10\u00a0% de plus que ton prix médian." },
      { question: "Un e-mail part-il au client ?", reponse: "Non. La demande est seulement enregistrée. L'avis part quand tu l'envoies depuis la page de la demande.", lexique: "avis-de-valeur" },
    ],
  },
  {
    route: "/admin/estimations/parcours",
    titre: "Parcours de l'estimateur",
    rubrique: "rub.estimations",
    but: "Comprendre si les visiteurs vont au bout de l'estimateur du site, et à quelle question ils s'arrêtent.",
    etapes: ["Lis la phrase du haut : elle résume les 30 derniers jours.", "Regarde les arrivées, les débuts et les résultats vus.", "Cherche la question où les gens s'arrêtent le plus."],
    questions: [
      { question: "Tous les visiteurs sont-ils comptés ?", reponse: "Non. Seuls ceux qui acceptent les statistiques sont comptés. Le vrai nombre est plus élevé." },
      { question: "Pourquoi la page dit-elle qu'il y a trop peu de monde ?", reponse: "Il faut un minimum de visites pour tirer une conclusion. En dessous, un seul abandon fausse le résultat. Il faut d'abord faire venir du monde." },
      { question: "Voit-on les réponses des visiteurs ?", reponse: "Non. La page compte seulement les questions vues et les arrêts. Aucune réponse ni coordonnée n'est mesurée." },
    ],
  },
  {
    route: "/admin/estimations/prix-annonces",
    titre: "Prix annoncés de l'Observatoire",
    rubrique: "rub.estimations",
    but: "Garder dans le site les prix des annonces publiés par l'Observatoire de l'Habitat, commune par commune.",
    etapes: ["Télécharge le fichier officiel sur data.public.lu.", "Choisis-le ici, remplis la période et la date, puis « Lire et vérifier ».", "Relis la liste des communes, puis « Enregistrer »."],
    questions: [
      { question: "Cet import change-t-il les estimations ?", reponse: "Non. Les prix sont gardés à part. Le calcul de l'estimateur ne change pas.", lien: { href: "/admin/reglages-prix", texte: "Ouvrir les réglages des prix" } },
      { question: "Mon fichier .xls est refusé, que faire ?", reponse: "Ouvre-le dans Excel, enregistre-le en .xlsx, puis choisis ce nouveau fichier." },
      { question: "Un prix annoncé est-il un prix de vente ?", reponse: "Non. C'est le prix demandé dans une annonce, avant la négociation." },
    ],
  },
  {
    route: "/admin/mandats",
    titre: "Mandats",
    rubrique: "rub.estimations",
    but: "Retrouver les mandats de vente, de recherche et de location, et voir où en est chacun.",
    etapes: ["Choisis la section : Vente, Recherche ou Location.", "Choisis un onglet de suivi, ou cherche un client.", "Ouvre un mandat pour le modifier ou ajouter une note."],
    questions: [
      { question: "Comment créer un mandat ?", reponse: "Ouvre la demande du client, puis choisis « Convertir en mandat ». Le site reprend ses informations. Il n'y a pas de bouton de création sur cette page.", lien: { href: "/admin/leads", texte: "Ouvrir les demandes" } },
      { question: "Exclusif, semi-exclusif, simple ou autonome : quelle différence ?", reponse: "Exclusif : le vendeur confie la vente à MAPA Property seulement. Simple : il peut passer aussi par d'autres agences. Semi-exclusif : le vendeur garde le droit de vendre lui-même à une personne de son entourage. Pour tout le reste, MAPA Property est sa seule agence. Autonome : il gère sa vente et nous l'aidons sur la partie juridique.", lexique: "mandat-exclusif" },
      { question: "Pourquoi un mandat a-t-il deux statuts ?", reponse: "Le statut de suivi dit où en est ton travail. L'autre dit où en est le mandat : actif, vendu, loué, expiré ou résilié." },
      { question: "Un mandat expire-t-il tout seul ?", reponse: "Non. À la date de fin, c'est à toi de changer le statut dans la fiche du mandat." },
    ],
  },
  {
    route: "/admin/mandats/[id]",
    titre: "Fiche d'un mandat",
    rubrique: "rub.estimations",
    but: "Lire et compléter un mandat : bien, prix, dates, statut, notes et suivi.",
    etapes: ["Vérifie le client et le bien.", "Complète « Modifier le mandat » : type, prix, commission, dates, statut.", "Note chaque échange dans le suivi."],
    questions: [
      { question: "Le client peut-il lire mes notes ?", reponse: "Les notes du formulaire sont dans l'export des données. S'il demande ses données, il les lira. Écris seulement des faits." },
      { question: "À quoi sert « Exporter les données (RGPD) » ?", reponse: "À répondre à un client qui demande ses données. Le bouton prépare un fichier avec toutes les données de ce mandat." },
      { question: "Puis-je annuler une suppression ?", reponse: "Non. « Supprimer définitivement » efface le mandat pour toujours. Ce bouton sert seulement quand un client demande l'effacement de ses données." },
      { question: "Où écrire la commission ?", reponse: "Dans le champ Commission de « Modifier le mandat ». Écris le taux ou le montant, toujours hors taxe.", lexique: "ht" },
    ],
  },
  {
    route: "/admin/rendez-vous-vendeur",
    titre: "Rendez-vous vendeur",
    rubrique: "rub.estimations",
    but: "Montrer à un vendeur combien d'acquéreurs cherchent un bien comme le sien, sans donner aucun nom.",
    etapes: ["Ouvre la page depuis un bien ou depuis la page Vendeurs.", "Lis le nombre d'acquéreurs, puis les types, les chambres et les budgets.", "Montre l'écran au vendeur pendant le rendez-vous."],
    questions: [
      { question: "Puis-je montrer cet écran au vendeur ?", reponse: "Oui. Il n'y a aucun nom et aucune coordonnée." },
      { question: "D'où vient le nombre d'acquéreurs ?", reponse: "De nos contacts qui ont une recherche active depuis moins de 12\u00a0mois, près de ce bien. Remplis bien les recherches des contacts pour que le chiffre soit juste.", lien: { href: "/admin/contacts", texte: "Ouvrir les contacts" } },
      { question: "Pourquoi n'y a-t-il aucun détail ?", reponse: "Quand il y a trop peu de personnes, le site cache le détail. Ainsi, personne ne peut être reconnu." },
    ],
  },

  // --------------------------------------------------------- Affaires
  {
    route: "/admin/affaires",
    titre: "Affaires",
    rubrique: "rub.affaires",
    but: "Suivre les ventes et les locations en cours, et voir celles où la signature est bloquée.",
    etapes: ["Regarde d'abord le filtre « Signature bloquée ».", "Ouvre une affaire pour voir ce qui manque.", "Crée une affaire avec « Nouvelle affaire » quand deux parties se mettent d'accord."],
    questions: [
      { question: "Quand créer une affaire ?", reponse: "Quand un vendeur et un acquéreur, ou un bailleur et un locataire, se mettent d'accord. Fais-le avant de signer quoi que ce soit.", lexique: "affaire" },
      { question: "Pourquoi la signature est-elle bloquée ?", reponse: "Il reste des points à régler : identité, pièces, contrôles ou informations de l'affaire. Ouvre l'affaire : le bandeau orange donne la liste." },
      { question: "Quelle différence avec un mandat ?", reponse: "Le mandat est l'accord avec un seul client. L'affaire réunit toutes les personnes d'une vente ou d'une location." },
    ],
  },
  {
    route: "/admin/affaires/[ref]",
    titre: "Fiche d'une affaire",
    rubrique: "rub.affaires",
    but: "Réunir tout ce qu'il faut pour signer : le bien, les parties, les contrôles, les pièces et les documents.",
    etapes: ["Remplis « Le bien » et ajoute les parties.", "Règle chaque point du bandeau orange.", "Quand le bandeau est vert, fais signer, puis change le statut."],
    questions: [
      { question: "Pourquoi le statut « Compromis signé » est-il refusé ?", reponse: "Il reste au moins un point qui bloque la signature. Lis le bandeau orange, règle les points, puis recommence. « En cours » et « Abandonnée » sont toujours possibles." },
      { question: "Que fait le bouton « Relancer » ?", reponse: "Il note la relance et ouvre ta messagerie avec un e-mail prêt. Rien ne part tout seul : tu relis, puis tu envoies.", lexique: "relance" },
      { question: "À quoi sert le dossier KYC de chaque partie ?", reponse: "La loi demande de vérifier l'identité des clients et l'origine de l'argent. Sans dossier complet, on ne signe pas.", lexique: "kyc", lien: { href: "/admin/conformite/dossiers", texte: "Ouvrir les dossiers KYC" } },
      { question: "Les locations sont-elles toujours contrôlées ?", reponse: "Location : les contrôles anti-blanchiment sont obligatoires dès que le loyer mensuel atteint 10\u00a0000\u00a0€ ou plus. Vente : toujours." },
      { question: "Je ne connais pas encore le notaire, que faire ?", reponse: "Coche « Inconnu pour l'instant ». Le document écrira « à préciser ». Pense à le remplir avant l'acte." },
    ],
  },
  {
    route: "/admin/affaires/[ref]/envoi",
    titre: "Envoi des documents",
    rubrique: "rub.affaires",
    but: "Préparer l'e-mail et les documents d'une partie, à transférer ensuite au client.",
    etapes: ["Coche les documents utiles et choisis la langue.", "Choisis « M'envoyer le mail prêt ».", "Dans la messagerie, transfère l'e-mail au client après l'avoir relu."],
    questions: [
      { question: "Le client reçoit-il l'e-mail directement ?", reponse: "Non. L'e-mail part seulement vers l'adresse de Julien. C'est lui qui le transfère au client." },
      { question: "Pourquoi l'anglais ou l'allemand sont-ils fermés ?", reponse: "La traduction des documents n'est pas encore validée. En attendant, envoie en français.", lien: { href: "/admin/conformite/reglages", texte: "Ouvrir les réglages de la conformité" } },
      { question: "Que doit faire le client avec ces documents ?", reponse: "Il complète et signe le questionnaire, et réunit les pièces de la liste. La notice sur ses données est à lire." },
      { question: "L'envoi est-il noté quelque part ?", reponse: "Oui. La date et les pièces jointes sont notées dans le journal du dossier." },
    ],
  },
  {
    route: "/admin/affaires/[ref]/partie",
    titre: "Ajouter une partie ou un mandataire",
    rubrique: "rub.affaires",
    but: "Ajouter à l'affaire une personne ou une société : vendeur, acquéreur, bailleur, locataire ou mandataire.",
    etapes: ["Cherche le contact par son nom ou sa référence.", "Choisis son rôle, et la société s'il signe pour elle.", "Choisis « Ajouter à l'affaire »."],
    questions: [
      { question: "La personne n'est pas dans la liste, que faire ?", reponse: "Tape au moins deux lettres du nom. Si elle n'a pas de fiche, crée le contact, puis reviens ici.", lien: { href: "/admin/contacts/nouveau", texte: "Créer un contact" } },
      { question: "Qu'est-ce qu'un mandataire ?", reponse: "Une personne qui signe à la place d'une autre, avec une procuration." },
      { question: "Quand remplir « Société représentée » ?", reponse: "Seulement si la personne signe pour une société. Sinon, laisse « Aucune (en son nom propre) »." },
    ],
  },
  {
    route: "/admin/affaires/nouvelle",
    titre: "Nouvelle affaire",
    rubrique: "rub.affaires",
    but: "Ouvrir une vente ou une location avec le type, le bien et le prix.",
    etapes: ["Choisis le type d'affaire et le bien.", "Écris le prix de vente ou le loyer mensuel.", "Choisis « Créer l'affaire », puis ajoute les parties."],
    questions: [
      { question: "Que faut-il au minimum ?", reponse: "Le type, le bien et le prix suffisent pour commencer. Le reste s'ajoute dans la fiche de l'affaire." },
      { question: "Pourquoi le type de location change-t-il tout seul ?", reponse: "Il suit le loyer. Location : les contrôles anti-blanchiment sont obligatoires dès que le loyer mensuel atteint 10\u00a0000\u00a0€ ou plus. Vente : toujours." },
      { question: "Le bien n'est pas encore dans le site, que faire ?", reponse: "Choisis « Aucun bien pour l'instant ». Tu peux quand même créer l'affaire." },
    ],
  },
  {
    route: "/admin/remuneration",
    titre: "Rémunération",
    rubrique: "rub.affaires",
    but: "Estimer le salaire d'un agent à partir de ses ventes. Ce sont des calculs, pas des fiches de paie.",
    etapes: ["Choisis l'agent et la période.", "Lis ses commissions, puis règle le net ou le brut à l'écran.", "Regarde sa réserve si elle est réglée."],
    questions: [
      { question: "Les montants sont-ils officiels ?", reponse: "Non. Ce sont des estimations. Pour un chiffre officiel, utilise le simulateur de l'État sur saturn.etat.lu ou demande à la personne qui fait les salaires." },
      { question: "Mes essais sont-ils enregistrés ?", reponse: "Non. Tout se calcule à l'écran. Seuls les réglages sont gardés." },
      { question: "D'où viennent les commissions ?", reponse: "Des ventes réalisées de l'agent, selon la date de l'acte. S'il manque une vente ou une commission, complète-la là-bas.", lien: { href: "/admin/ventes-realisees", texte: "Ouvrir les ventes réalisées" } },
      { question: "Pourquoi la réserve n'apparaît-elle pas ?", reponse: "Il faut le net actuel de l'agent et la date de début de sa réserve. Remplis-les dans les réglages.", lien: { href: "/admin/remuneration/reglages", texte: "Ouvrir les réglages" } },
    ],
  },
  {
    route: "/admin/remuneration/reglages",
    titre: "Réglages de la rémunération",
    rubrique: "rub.affaires",
    but: "Donner à chaque agent sa part, sa classe d'impôt et sa réserve, et régler les cotisations de l'agence.",
    etapes: ["Remplis les réglages de chaque agent.", "Vérifie les réglages de l'employeur.", "Enregistre, puis reviens à la page Rémunération."],
    questions: [
      { question: "Que veut dire la part de l'agent ?", reponse: "C'est le pourcentage de la commission hors taxe qui revient à l'agent. Le reste va à MAPA Property.", lexique: "ht" },
      { question: "Pourquoi la classe 1a est-elle fermée ?", reponse: "Le calcul de cette classe n'existe pas encore dans le site. Choisis la classe 1 ou 2, et ne te fie pas au résultat pour une personne en classe 1a." },
      { question: "À quoi sert le solde de départ ?", reponse: "La réserve de l'agent, c'est le surplus de l'année précédente qui n'a pas servi à payer les salaires. Le solde de départ est son montant à la date de début. Il peut être négatif." },
      { question: "Un changement modifie-t-il les ventes ?", reponse: "Non. Il change seulement les calculs de la page Rémunération." },
    ],
  },

  // ------------------------------------------------- Reseaux sociaux
  {
    route: "/admin/reseaux",
    titre: "Réseaux sociaux",
    rubrique: "rub.reseaux",
    but: "Voir les publications déjà préparées, avec une date ou en réserve, et ouvrir celles à valider.",
    etapes: ["Regarde les publications « À valider par Julien ».", "Ouvre-en une pour relire le visuel et le texte.", "Après la validation, partage-la le jour prévu."],
    questions: [
      { question: "Une publication part-elle toute seule ?", reponse: "Non, jamais. Quelqu'un doit la partager à la main." },
      { question: "Que veut dire « En réserve » ?", reponse: "La publication est prête, mais sans date. Donne-lui une date pour la mettre dans le calendrier.", lexique: "reserve" },
      { question: "Qui valide ?", reponse: "Julien. Tant qu'il n'a pas validé, le partage reste fermé." },
      { question: "Où voir ce que rapportent les publications ?", reponse: "La page « Réseaux et leads » compte les ouvertures des liens et les demandes.", lien: { href: "/admin/reseaux-leads", texte: "Ouvrir Réseaux et leads" } },
    ],
  },
  {
    route: "/admin/reseaux/[cle]",
    titre: "Une publication",
    rubrique: "rub.reseaux",
    but: "Relire une publication, la faire valider, puis la partager depuis ton téléphone.",
    etapes: ["Choisis la langue et le format, puis relis l'image et le texte.", "Julien choisit « Valider le visuel et le texte ».", "Partage, puis choisis « C'est publié »."],
    questions: [
      { question: "Pourquoi « Partager » est-il fermé ?", reponse: "La publication n'est pas validée, ou son texte a changé sans être enregistré. La raison est écrite à côté du bouton." },
      { question: "Que se passe-t-il si je change le texte ?", reponse: "Une publication validée revient à « À valider ». Julien doit la relire. Le texte écrit dans l'image ne se change pas ici." },
      { question: "À quoi sert le lien de suivi ?", reponse: "Il dit de quelle publication vient une visite. Il ne contient aucune donnée personnelle.", lexique: "lien-suivi" },
      { question: "Puis-je publier la version luxembourgeoise ?", reponse: "Seulement après une relecture par une personne qui parle bien la langue." },
      { question: "Pourquoi la date de deux publications change-t-elle ensemble ?", reponse: "La question et sa réponse vont par deux, à un jour d'écart. Si tu déplaces l'une, l'autre suit." },
    ],
  },
  {
    route: "/admin/reseaux/quiz",
    titre: "Quiz",
    rubrique: "rub.reseaux",
    but: "Créer des quiz sur l'immobilier pour les stories, les carrousels et les Reels.",
    etapes: ["Regarde l'exemple pour voir le résultat.", "Choisis « Nouveau quiz ».", "Ouvre un quiz de la liste pour le terminer ou le valider."],
    questions: [
      { question: "Puis-je publier l'exemple ?", reponse: "Non. Il est inventé. Il sert seulement à montrer les images." },
      { question: "Quand un quiz est-il visible sur le site ?", reponse: "Seulement quand il est validé. Un brouillon n'a pas de page publique." },
      { question: "Comment mettre un quiz dans le calendrier ?", reponse: "Va dans le calendrier de la semaine et ajoute une publication avec ce quiz.", lien: { href: "/admin/reseaux/semaine", texte: "Ouvrir le calendrier" } },
    ],
  },
  {
    route: "/admin/reseaux/quiz/[id]",
    titre: "Un quiz",
    rubrique: "rub.reseaux",
    but: "Écrire la question, les réponses et l'explication dans trois langues, puis récupérer les images et les textes.",
    etapes: ["Remplis le français, puis l'anglais et l'allemand.", "Enregistre, relis les images, puis choisis « Valider ce quiz ».", "Télécharge les images et copie les textes."],
    questions: [
      { question: "Pourquoi le site demande-t-il une source ?", reponse: "Dès qu'un chiffre est écrit, il faut dire d'où il vient. Par exemple : Observatoire de l'Habitat, avec la période." },
      { question: "Pourquoi mon quiz est-il redevenu un brouillon ?", reponse: "Parce qu'il a été modifié. Relis-le, enregistre-le, puis valide-le de nouveau." },
      { question: "Combien de réponses puis-je mettre ?", reponse: "De 2 à 4, et le même nombre dans chaque langue." },
      { question: "Le Reel est-il une vidéo prête ?", reponse: "Non. Tu reçois six images, une par scène. Le montage se fait à la main." },
    ],
  },
  {
    route: "/admin/reseaux/semaine",
    titre: "Calendrier de la semaine",
    rubrique: "rub.reseaux",
    but: "Savoir quoi publier chaque jour, à quelle heure et de quelle façon.",
    etapes: ["Regarde ce qui est prévu aujourd'hui.", "Télécharge, copie le texte, publie, et coche chaque étape.", "Pour une story avec quiz, note le résultat avant qu'elle disparaisse."],
    questions: [
      { question: "Business Suite ou Instagram à la main ?", reponse: "L'étiquette de chaque publication te le dit. Avec Business Suite, tu la programmes à l'avance. Les stories avec un sondage ou un quiz se font à la main dans Instagram." },
      { question: "Jusqu'à quand puis-je lire le résultat d'une story ?", reponse: "Une story reste en ligne 24\u00a0heures. Note les pourcentages avant. Leur total doit faire 100." },
      { question: "Pourquoi ne puis-je pas retirer une publication ?", reponse: "Une publication notée « Publié » ne se retire plus, pour garder ses résultats." },
      { question: "Où mène le lien si le quiz est encore un brouillon ?", reponse: "Il mène à l'estimateur du site. Il ouvrira le quiz quand le quiz sera validé.", lexique: "lien-court" },
    ],
  },
  {
    route: "/admin/reseaux-leads",
    titre: "Réseaux et leads",
    rubrique: "rub.reseaux",
    but: "Voir combien d'ouvertures et de demandes chaque publication a amenées sur les 8 dernières semaines.",
    etapes: ["Regarde les chiffres de cette semaine.", "Compare les semaines entre elles.", "Repère les publications qui amènent des demandes et refais-en."],
    questions: [
      { question: "Sait-on qui a ouvert un lien ?", reponse: "Non. Le site compte les ouvertures, sans savoir qui a ouvert.", lexique: "lien-suivi" },
      { question: "Quand une demande est-elle comptée ?", reponse: "Quand la personne arrive par le lien de la publication, puis envoie une demande d'estimation." },
      { question: "Que veut dire « Éteint » pour Facebook et Instagram ?", reponse: "Le site n'est pas relié à ces réseaux. Ces points se font à la main pour le moment." },
    ],
  },
];
