// Aide des rubriques « Aujourd'hui » et « Statistiques et reglages », des
// pages de connexion, et des trois pages d'aide (28 dec. 2026).
import type { RubriqueId } from "@/components/admin/admin-rubriques";
import type { AideDePage } from "../types";

export const REDIRECTIONS_PILOTAGE: Readonly<Record<string, RubriqueId>> = {};

export const PAGES_PILOTAGE: readonly AideDePage[] = [
  {
    route: "/admin/rubrique/[nom]",
    titre: "Accueil d'une rubrique",
    rubrique: "rub.jour",
    but: "Voir d'un coup toutes les pages d'une rubrique et choisir la bonne.",
    etapes: ["Lis la phrase sous chaque titre.", "Clique sur la page qu'il te faut."],
    questions: [
      { question: "Comment revenir ici ?", reponse: "Clique sur le nom de la rubrique dans le menu. La flèche à côté du nom, elle, ouvre seulement la liste des pages." },
      { question: "Je ne trouve pas ma page, que faire ?", reponse: "Écris un mot dans « Rechercher partout », en haut du menu. La recherche trouve les pages, les rubriques et les mots du lexique." },
      { question: "Puis-je ranger le menu à ma façon ?", reponse: "Oui, avec « Personnaliser le menu ». Ton rangement ne change que ton menu, pas celui des autres." },
    ],
  },
  {
    route: "/admin/premiers-pas",
    titre: "Premiers pas",
    rubrique: "rub.jour",
    but: "Découvrir les dix rubriques et les gestes du quotidien quand tu commences.",
    etapes: ["Lis les rubriques dans l'ordre.", "Ouvre chaque page avec son lien et lis son aide.", "Reviens ici quand tu veux : le lien reste en bas du menu."],
    questions: [
      { question: "Par quoi commencer chaque matin ?", reponse: "Par « Ma journée » : elle rassemble ce qui attend une action.", lien: { href: "/admin", texte: "Ouvrir Ma journée" } },
      { question: "Puis-je casser quelque chose en regardant ?", reponse: "Non. Ouvrir une page ne change rien chez le client. Seuls les boutons agissent." },
      { question: "Je ne comprends pas un mot, où chercher ?", reponse: "Dans le lexique, juste sous « Premiers pas » dans le menu.", lien: { href: "/admin/lexique", texte: "Ouvrir le lexique" } },
    ],
  },
  {
    route: "/admin/lexique",
    titre: "Lexique",
    rubrique: "rub.jour",
    but: "Comprendre un mot du métier ou de l'outil, en français simple.",
    etapes: ["Cherche le mot : ils sont par ordre alphabétique.", "Lis sa définition et ouvre la page liée si tu en as besoin."],
    questions: [
      { question: "Comment trouver un mot plus vite ?", reponse: "Écris-le dans « Rechercher partout », en haut du menu : le résultat mène directement à sa définition." },
      { question: "Puis-je copier une définition à un client ?", reponse: "Elles sont écrites pour l'équipe. Pour un client, renvoie plutôt vers la page Honoraires du site, qui fait foi." },
      { question: "Un mot manque, que faire ?", reponse: "Dis-le à Julien : la liste s'agrandit avec les questions de l'équipe." },
    ],
  },
];
