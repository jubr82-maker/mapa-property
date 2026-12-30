// Aide de la rubrique « Conformite » (28 dec. 2026).
// Aucune obligation, duree ni seuil qui ne soit deja dans le code. Les pages
// `responsable: true` ne sont citees par aucune autre page.
import type { RubriqueId } from "@/components/admin/admin-rubriques";
import type { AideDePage } from "../types";

export const REDIRECTIONS_CONFORMITE: Readonly<Record<string, RubriqueId>> = {
  "/admin/conformite/dossiers/[ref]/kyc": "rub.conformite",
};

export const PAGES_CONFORMITE: readonly AideDePage[] = [
  {
    route: "/admin/conformite",
    titre: "Espace conformité",
    rubrique: "rub.conformite",
    but: "Voir ce qui est en ordre et ce qui manque pour un contrôle de l'AED, l'administration qui contrôle les agences.",
    etapes: [
      "Lis le bandeau du haut : il donne le nombre de points prêts et le plus urgent.",
      "Descends la liste des 9 points et utilise le bouton orange de chaque ligne à faire.",
      "Regarde ensuite les échéances et les registres.",
    ],
    questions: [
      { question: "Que se passe-t-il quand je vérifie un nom ?", reponse: "Le nom est comparé à la copie des listes de sanctions gardée par le back-office. Il n'est pas enregistré et ne part vers aucun autre site." },
      { question: "« À examiner » veut-il dire que mon client est sur une liste ?", reponse: "Non. Un nom se ressemble, c'est tout. Compare avec la date de naissance dans le dossier du client avant de conclure." },
      { question: "Dois-je télécharger les listes moi-même ?", reponse: "Non, elles se téléchargent chaque jour. Le bouton sert si une liste manque ou a plus de 48\u00a0heures. Il peut prendre jusqu'à 4 minutes." },
      { question: "Comment déposer un document signé ?", reponse: "Télécharge le modèle prérempli, fais-le signer, puis dépose le PDF ou la photo, 4\u00a0Mo au plus. La date de signature ne peut pas être dans le futur." },
      { question: "Qui peut exporter les registres ?", reponse: "Un administrateur connecté avec son empreinte ou son visage, qui écrit de nouveau son code à 6 chiffres. L'export est noté dans le journal des accès." },
    ],
  },
  {
    route: "/admin/conformite/dossiers",
    titre: "Dossiers KYC",
    rubrique: "rub.conformite",
    but: "Retrouver le dossier de vérification de chaque client et voir lesquels ne sont pas finis.",
    etapes: ["Traite d'abord les rappels du haut.", "Choisis un filtre, par exemple « À décider » ou « Incomplets ».", "Ouvre la ligne du client pour compléter son dossier."],
    questions: [
      { question: "Que veut dire KYC ?", reponse: "C'est la vérification du client : qui il est, d'où vient l'argent, et si l'agence peut travailler avec lui.", lexique: "kyc" },
      { question: "Que veut dire « 5 sur 8 » ?", reponse: "Un dossier a 8 parties, de A à H. Ici, 5 sont « Fait » ou « Sans objet ». Il en reste 3." },
      { question: "D'où viennent les rappels ?", reponse: "Ils arrivent seuls : une recherche de plus de 30 jours à la date de l'acte, une revue dans les 30 jours, une pièce d'identité qui expire dans les 60 jours, ou la fin de la durée de conservation." },
      { question: "Que fait le filtre « À effacer » ?", reponse: "Il montre les dossiers dont la durée de conservation est finie. Rien ne s'efface tout seul : tu tapes la référence pour confirmer, un dossier à la fois. Vois d'abord avec le responsable du contrôle." },
      { question: "Quelqu'un voit-il que j'ouvre un dossier ?", reponse: "Oui. Chaque ouverture écrit une ligne dans le journal des accès. N'ouvre que les dossiers dont tu as besoin.", lien: { href: "/admin/conformite/journal", texte: "Voir le journal des accès" } },
    ],
  },
  {
    route: "/admin/conformite/dossiers/[ref]",
    titre: "Dossier de conformité",
    rubrique: "rub.conformite",
    but: "Remplir et relire les 8 parties du dossier de vérification d'un client, de A à H.",
    etapes: [
      "Lis le bandeau du haut : il dit ce qui bloque encore la signature.",
      "Complète les parties dans l'ordre, puis marque chacune « Fait » ou « Sans objet ».",
      "Termine par le niveau de risque et la décision, avec la personne qui valide.",
    ],
    questions: [
      { question: "Dois-je utiliser cet écran ou « Parcours en questions » ?", reponse: "Les deux remplissent le même dossier. Le parcours pose une question à la fois : commence par lui si tu débutes. Cet écran montre tout d'un coup." },
      { question: "Quel fichier puis-je déposer ?", reponse: "Un PDF, une photo JPEG ou PNG, de 4\u00a0Mo au plus. Le fichier est protégé avant d'être rangé." },
      { question: "Un nom ressemble à celui de mon client, que faire ?", reponse: "Ouvre « Voir la correspondance » et compare les deux fiches. Une ressemblance n'est pas une preuve. En cas de doute, demande au responsable du contrôle." },
      { question: "Quel niveau de risque choisir ?", reponse: "L'aide ne choisit pas pour toi. Réponds aux 8 signaux : l'écran propose un niveau et ferme ceux qui ne sont pas possibles. Écris ensuite ta justification." },
      { question: "Pourquoi l'origine des fonds est-elle « Sans objet » ?", reponse: "La question vise la personne qui paie. Elle est donc classée toute seule pour un vendeur, un bailleur, un mandataire ou un loyer de moins de 10\u00a0000\u00a0€ par mois." },
    ],
  },
  {
    route: "/admin/conformite/dossiers/[ref]/parcours",
    titre: "Parcours en questions",
    rubrique: "rub.conformite",
    but: "Reprendre les questions du dossier d'un client là où tu t'es arrêté.",
    etapes: ["Ouvre le parcours depuis le dossier du client.", "La première question sans réponse s'affiche toute seule.", "Si cette page reste affichée, lis son message puis retourne au dossier."],
    questions: [
      { question: "Pourquoi je vois un message au lieu d'une question ?", reponse: "Le dossier est introuvable ou n'a pas pu s'ouvrir. Le message dit pourquoi. Retourne à la liste des dossiers et réessaie." },
      { question: "Pourquoi le journal peut-il bloquer l'ouverture ?", reponse: "Un dossier ne s'ouvre jamais sans laisser de trace. Si la trace ne peut pas s'écrire, l'ouverture est refusée. Réessaie un peu plus tard." },
      { question: "Mes réponses sont-elles perdues ?", reponse: "Non. Une réponse confirmée à l'écran est déjà enregistrée dans le dossier." },
    ],
  },
  {
    route: "/admin/conformite/dossiers/[ref]/parcours/[question]",
    titre: "Une question du parcours",
    rubrique: "rub.conformite",
    but: "Répondre à une seule question à la fois pour remplir le dossier d'un client.",
    etapes: ["Lis la question et la phrase d'aide.", "Choisis ta réponse : elle s'enregistre et la question suivante arrive.", "Si tu ne sais pas, appuie sur « Je n'ai pas encore l'info »."],
    questions: [
      { question: "Puis-je m'arrêter au milieu ?", reponse: "Oui. Chaque réponse est enregistrée tout de suite. Le parcours reprendra à la première question sans réponse." },
      { question: "Je me suis trompé, comment corriger ?", reponse: "Appuie sur « Retour », ou ouvre le récapitulatif et appuie sur « Modifier » à côté de la réponse." },
      { question: "Pourquoi certaines questions ne viennent-elles jamais ?", reponse: "Les questions dépendent du rôle du client et de tes réponses. Celles qui ne le concernent pas sont sautées." },
      { question: "Pourquoi la décision est-elle bloquée ?", reponse: "Il reste des questions sans réponse. L'écran donne la liste, avec un lien vers chacune." },
      { question: "Pourquoi je vois seulement « Refuser » ?", reponse: "La fiche KYC du client n'est pas toute au vert. Règle les points de la liste : les autres choix reviendront." },
    ],
  },
  {
    route: "/admin/conformite/dossiers/[ref]/parcours/recap",
    titre: "Récapitulatif",
    rubrique: "rub.conformite",
    but: "Voir d'un coup ce qui reste à faire et ce qui est enregistré dans le dossier d'un client.",
    etapes: ["Commence par « Reste à faire » et appuie sur « Compléter ».", "Relis les réponses déjà enregistrées.", "Quand tout est fait, passe à la décision."],
    questions: [
      { question: "À quoi sert « Reprendre » ?", reponse: "Il ouvre la première question qui attend une réponse." },
      { question: "Que faire des « Autres informations » ?", reponse: "Ce sont des informations du dossier que les questions ne demandent pas. Relis-les et complète ce que tu connais." },
      { question: "Tout est fait mais la décision ne s'ouvre pas, pourquoi ?", reponse: "La fiche KYC du client a encore un point à régler. Appuie sur le bouton qui l'ouvre et suis la liste." },
      { question: "Puis-je changer une réponse après la décision ?", reponse: "Oui, avec « Modifier ». Arrête-toi et préviens le gérant, responsable du contrôle anti-blanchiment, ou Julien, son suppléant." },
    ],
  },
  {
    route: "/admin/contacts/[ref]/kyc",
    titre: "Fiche KYC en 4 étapes",
    rubrique: "rub.conformite",
    but: "Ouvrir la vérification d'un client à la première étape qui n'est pas finie.",
    etapes: ["Ouvre cette fiche depuis la page du contact.", "L'étape à finir s'affiche toute seule.", "Si un message s'affiche à la place, lis-le puis retourne aux contacts."],
    questions: [
      { question: "Quelles sont les 4 étapes ?", reponse: "Le client, les contrôles, les documents, puis la décision.", lexique: "kyc" },
      { question: "Pourquoi la fiche ne s'ouvre-t-elle pas ?", reponse: "La référence est inconnue, la fiche a été réunie avec une autre, ou l'ouverture n'a pas pu être notée au journal. Le message dit lequel de ces cas.", lien: { href: "/admin/contacts", texte: "Retourner aux contacts" } },
      { question: "Faut-il une affaire pour commencer ?", reponse: "Non. Tu peux commencer avec le contact seul. Les points qui dépendent d'une affaire restent « En attente »." },
    ],
  },
  {
    route: "/admin/contacts/[ref]/kyc/[etape]",
    titre: "Une étape de la fiche KYC",
    rubrique: "rub.conformite",
    but: "Vérifier un client point par point, jusqu'à la décision de travailler avec lui.",
    etapes: ["Lis les lignes « À faire » et « Bloquant ».", "Utilise le bouton de la ligne : il mène au bon champ ou fait l'action.", "Passe à l'étape suivante avec le bouton du bas."],
    questions: [
      { question: "Que fait « Lancer les contrôles » ?", reponse: "Il compare le client aux listes de sanctions et met à jour les lignes. Relance-le si le nom ou la date de naissance a changé." },
      { question: "La recherche dans la presse part-elle de la fiche ?", reponse: "Le bouton ouvre une recherche dans ton navigateur. Lis les résultats toi-même, puis note ta réponse dans la ligne." },
      { question: "Pourquoi je ne peux pas accepter le client ?", reponse: "« Accepter » n'est possible que si toutes les lignes utiles sont au vert. Si le client a un dossier, il faut aussi un niveau de risque enregistré." },
      { question: "Que veut dire « Auto » ?", reponse: "Le back-office a rempli la ligne tout seul à partir de la fiche. Tu n'as rien à faire." },
      { question: "Le client n'a pas rendu son questionnaire, que faire ?", reponse: "Attends 7 jours après l'envoi : la fiche propose alors une relance. Relis le message avant de l'envoyer.", lexique: "relance" },
    ],
  },
  {
    route: "/admin/conformite/registres/[registre]",
    titre: "Un registre à tenir",
    rubrique: "rub.conformite",
    but: "Noter à la main les formations, contrôles, demandes, incidents ou textes que l'agence doit pouvoir montrer.",
    etapes: ["Lis la consigne au-dessus du formulaire.", "Remplis les champs marqués d'une étoile.", "Enregistre : la ligne s'ajoute à la liste en dessous."],
    questions: [
      { question: "Puis-je corriger une ligne ?", reponse: "Non. En cas d'erreur, ajoute une nouvelle ligne qui corrige la première. Tu peux seulement noter la date de fin d'une ligne, avec « Marquer comme fait »." },
      { question: "Puis-je écrire le nom d'un client ?", reponse: "Non. Écris seulement sa référence, par exemple KYC-2026-0001 pour un dossier ou A-2026-0001 pour une affaire." },
      { question: "Pourquoi ma ligne est-elle refusée ?", reponse: "Un champ manque ou n'est pas valable, et son nom est entre parenthèses. Une notification à la CNPD demande sa date. Une reprise « Impossible » demande un motif." },
      { question: "Où vont ces lignes ?", reponse: "Dans l'export des registres, que l'espace conformité prépare en Excel.", lien: { href: "/admin/conformite", texte: "Ouvrir l'espace conformité" } },
    ],
  },
  {
    route: "/admin/conformite/reglages",
    titre: "Réglages de la conformité",
    rubrique: "rub.conformite",
    but: "Régler les traductions, la recherche de noms et les dates des documents de l'agence.",
    etapes: ["Ne change que ce que tu comprends : ces réglages valent pour tous les dossiers.", "Remplis ou corrige le champ.", "Appuie sur « Enregistrer » en bas."],
    questions: [
      { question: "Que change une traduction validée ?", reponse: "Tant que la case n'est pas cochée, aucun document n'est préparé dans cette langue. Coche-la après une vraie relecture." },
      { question: "À quoi sert le seuil de ressemblance ?", reponse: "Il va de 0,5 à 1. Plus il est bas, plus la recherche montre de noms à examiner. Il est à 0,85 au départ." },
      { question: "Que font les dates ?", reponse: "Elles alimentent les points de l'espace conformité. Une date dans le futur est refusée." },
      { question: "Pourquoi les adresses e-mail ne se changent-elles pas ici ?", reponse: "Elles sont protégées et se changent directement dans la base. Demande à Julien." },
    ],
  },
  {
    route: "/admin/conformite/journal",
    titre: "Journal des accès",
    rubrique: "rub.conformite",
    but: "Savoir qui a ouvert, changé ou exporté un dossier, et quand.",
    etapes: ["Choisis un type d'objet, ou garde « Tout ».", "Lis la date, la personne et la référence de chaque ligne.", "Signale au responsable un accès que tu ne comprends pas."],
    questions: [
      { question: "Puis-je effacer ou corriger une ligne ?", reponse: "Non. Le journal se lit seulement. Aucun bouton ne permet de le changer." },
      { question: "Pourquoi n'y a-t-il aucun nom de client ?", reponse: "C'est voulu. Le journal ne contient que des références." },
      { question: "Pourquoi je ne trouve pas un accès ancien ?", reponse: "La page montre les 200 dernières lignes. Choisis un filtre pour remonter plus loin dans un seul type." },
    ],
  },
  {
    route: "/admin/conformite/protection-des-noms",
    titre: "Tester la protection des noms",
    rubrique: "rub.conformite",
    but: "Voir ce qu'une IA lirait d'un texte une fois les noms et les coordonnées masqués.",
    etapes: ["Essaie d'abord une des phrases toutes prêtes.", "Écris ensuite ton propre texte et appuie sur « Tester ».", "Compare les deux colonnes : à droite, ce que l'IA verrait."],
    questions: [
      { question: "Mon texte est-il envoyé à une IA ?", reponse: "Non. Le test se fait dans le back-office. Le texte n'est ni gardé, ni envoyé ailleurs." },
      { question: "Pourquoi un nom n'est-il pas masqué ?", reponse: "Un nom seul est masqué s'il est celui d'un de tes contacts. Sinon, il faut un mot devant, comme « Madame » ou « Nom »." },
      { question: "Que veut dire « texte retenu par prudence » ?", reponse: "La protection a un doute sur ce passage. Elle préfère le masquer." },
      { question: "Puis-je alors mettre des noms de clients dans une demande à l'IA ?", reponse: "Non, évite toujours. La protection est un filet de sécurité, pas une permission." },
    ],
  },
  {
    route: "/admin/conformite/alertes",
    titre: "Registre des alertes internes",
    rubrique: "rub.conformite",
    responsable: true,
    but: "Suivre les alertes internes, de leur ouverture à leur clôture. N'en parle jamais au client.",
    etapes: ["Regarde d'abord les alertes ouvertes : elles sont en haut.", "Ouvre une ligne pour lire l'alerte et noter la suite.", "Appuie sur « Nouvelle alerte » pour noter un autre fait."],
    questions: [
      { question: "Puis-je en parler au client ?", reponse: "Non, jamais. N'en parle pas non plus aux autres clients de l'affaire, ni à un collègue qui n'a pas à le savoir." },
      { question: "Qui peut lire ce registre ?", reponse: "Seulement le responsable du contrôle et son suppléant. Chaque ouverture et chaque refus sont notés au journal." },
      { question: "Où est la déclaration elle-même ?", reponse: "Elle ne part pas d'ici. Ce registre garde seulement la date et la référence que tu notes dans l'alerte." },
    ],
  },
  {
    route: "/admin/conformite/alertes/nouvelle",
    titre: "Nouvelle alerte interne",
    rubrique: "rub.conformite",
    responsable: true,
    but: "Transmettre un fait inhabituel au responsable du contrôle. N'en parle jamais au client.",
    etapes: ["Vérifie la référence du dossier ou de l'affaire.", "Décris les faits : ce que tu as vu ou entendu, avec les dates.", "Appuie sur le bouton d'envoi. Le responsable prend la suite."],
    questions: [
      { question: "Puis-je prévenir le client ?", reponse: "Non, jamais. Ne lui dis rien et ne change pas ta façon de lui répondre." },
      { question: "Que se passe-t-il après l'envoi ?", reponse: "Le responsable du contrôle ou son suppléant lit l'alerte. Si tu n'es ni l'un ni l'autre, tu ne pourras plus la relire." },
      { question: "Dois-je être sûr de moi ?", reponse: "Non. Écris les faits, sans conclure. Le responsable analyse et décide." },
      { question: "Est-ce que cela se voit dans le dossier du client ?", reponse: "Non. Rien n'est écrit dans le dossier du client." },
    ],
  },
  {
    route: "/admin/conformite/alertes/[ref]",
    titre: "Alerte interne",
    rubrique: "rub.conformite",
    responsable: true,
    but: "Lire une alerte, écrire l'analyse et noter la décision. N'en parle jamais au client.",
    etapes: ["Relis les faits, puis écris ton analyse.", "Choisis la décision et écris les motifs : ils sont obligatoires.", "Enregistre. La clôture n'est possible qu'avec une décision."],
    questions: [
      { question: "Puis-je en parler au client ?", reponse: "Non, jamais, même après la clôture." },
      { question: "Le résumé part-il tout seul ?", reponse: "Non. C'est un texte à copier. Rien n'est envoyé depuis cette page : la déclaration se fait sur le site goAML." },
      { question: "Pourquoi la clôture est-elle fermée ?", reponse: "Aucune décision n'est encore choisie. Choisis-la et écris les motifs." },
      { question: "Mes textes sont-ils protégés ?", reponse: "Oui. Ils sont chiffrés avant d'être enregistrés, et chaque ouverture est notée au journal." },
    ],
  },
];
