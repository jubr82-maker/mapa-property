// Statuts des rubriques « Aujourd'hui » et « Statistiques et reglages ».
import type { StatutAide } from "../types";

export const STATUTS_PILOTAGE = {
  "priorite.critical": { nom: "Urgent", veutDire: "Ce point est à traiter avant les autres.", change: "La ligne disparaît quand le point est réglé. Clique sur « Ouvrir » pour y aller." },
  "priorite.warning": { nom: "À surveiller", veutDire: "Ce n'est pas bloquant, mais il faut le regarder bientôt.", change: "La ligne disparaît quand le point est réglé." },
  "priorite.info": { nom: "Info", veutDire: "C'est bon à savoir. Rien ne presse.", change: "La ligne disparaît quand il n'y a plus rien à signaler." },

  "voyant.vert": { nom: "Vert", veutDire: "Le contrôle est passé et n'a rien trouvé.", change: "Il passe à l'orange ou au rouge si un prochain contrôle trouve quelque chose." },
  "voyant.orange": { nom: "Orange", veutDire: "Un point est à regarder, ou un contrôle n'a pas pu être lu.", change: "Il revient au vert au contrôle suivant, quand le point est réglé." },
  "voyant.rouge": { nom: "Rouge", veutDire: "Un point est à traiter en premier.", change: "Il revient au vert au contrôle suivant, quand le point est réglé." },

  "suivi_demande.waiting": { nom: "À traiter", veutDire: "La demande est arrivée et personne n'a encore répondu dans l'outil.", change: "Elle passe à « Traité » dès la première note ou le premier changement de statut." },
  "suivi_demande.late24": { nom: "Plus de 24\u00a0heures", veutDire: "La demande attend depuis plus de 24\u00a0heures.", change: "Elle passe à « Traité » dès la première note ou le premier changement de statut." },
  "suivi_demande.late48": { nom: "Plus de 48\u00a0heures", veutDire: "La demande attend depuis plus de 48\u00a0heures. Commence par celle-ci.", change: "Elle passe à « Traité » dès la première note ou le premier changement de statut." },
  "suivi_demande.handled": { nom: "Traité", veutDire: "Quelqu'un a écrit une note ou changé le statut de la demande.", change: "Rien à faire de plus ici. La suite se passe sur la fiche de la demande." },

  "connexion.ok": { nom: "Réussie", veutDire: "La personne est bien entrée dans le back-office.", change: "La ligne ne change plus. Chaque nouvel essai ajoute une ligne." },
  "connexion.partial": { nom: "Code attendu", veutDire: "Le mot de passe était bon. Il manquait encore le code.", change: "La ligne ne change plus. Le code saisi ensuite donne une autre ligne." },
  "connexion.refused": { nom: "Refusée", veutDire: "Le mot de passe ou le code était faux.", change: "La ligne ne change plus. Si ce n'était pas toi, préviens Julien." },
  "connexion.blocked": { nom: "Bloqué 30 minutes", veutDire: "Il y a eu trop d'échecs d'affilée. Les essais sont bloqués pendant 30 minutes.", change: "Le blocage s'arrête tout seul au bout de 30 minutes." },

  "controle_google.a_corriger": { nom: "À corriger", veutDire: "Le contrôle a trouvé un problème sur ces pages.", change: "La page sort de cette zone quand le problème est corrigé et qu'un nouveau contrôle est passé." },
  "controle_google.attente_google": { nom: "En attente de Google", veutDire: "La suite dépend de Google.", change: "La page change de zone quand Google a avancé et qu'un nouveau contrôle est passé." },
  "controle_google.normal": { nom: "Normal", veutDire: "Tout est en ordre pour ces pages.", change: "Un prochain contrôle peut les déplacer s'il trouve un problème." },

  "indexation.waiting": { nom: "Demandée", veutDire: "La demande est faite. Google n'est pas encore repassé sur la page.", change: "Elle avance quand Google repasse sur la page." },
  "indexation.crawled": { nom: "Google est repassé", veutDire: "Google a relu la page depuis la demande. Elle n'est pas encore notée comme indexée.", change: "Elle avance quand un contrôle voit la page dans Google." },
  "indexation.again": { nom: "À redemander", veutDire: "Google n'est pas repassé sur la page dans les 14 jours après la demande.", change: "Elle revient dans la liste des pages à soumettre. Refais la demande." },
  "indexation.indexed": { nom: "Indexée", veutDire: "La page est dans Google. Elle peut apparaître dans les recherches.", change: "Rien à faire. Elle est rangée dans la liste des demandes terminées." },

  "alerte_securite.a_voir": { nom: "À voir", veutDire: "Personne n'a encore ouvert et confirmé cette alerte.", change: "Ouvre l'alerte et clique sur « Vu »." },
  "alerte_securite.a_resoudre": { nom: "À résoudre", veutDire: "Quelqu'un a vu l'alerte. Il reste à dire ce qui a été fait.", change: "Ouvre l'alerte, écris une note, puis clique sur « Résolu »." },
  "alerte_securite.terminees": { nom: "Terminées", veutDire: "L'alerte est réglée. La note dit ce qui a été fait.", change: "Rien à faire. Elle reste ici pour mémoire." },

  "resultat.ok": { nom: "Réussi", veutDire: "L'action est allée au bout.", change: "La ligne ne change plus. Une nouvelle action ajoute une ligne." },
  "resultat.failed": { nom: "Échec", veutDire: "L'action n'est pas allée au bout.", change: "La ligne ne change plus. Lis le détail de la ligne, puis préviens Julien si l'échec revient." },

  "modeles.origine": { nom: "Modèle par défaut", veutDire: "Cette partie suit le texte de départ de l'outil.", change: "Elle passe à « modifié » quand tu enregistres ton propre texte." },
  "modeles.modifie": { nom: "Modèle modifié", veutDire: "Quelqu'un a enregistré un autre texte pour cette partie.", change: "Elle revient au texte de départ avec le bouton qui rétablit l'origine." },
} as const satisfies Record<string, StatutAide>;
