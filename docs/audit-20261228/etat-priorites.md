# Vague 2, cinq défauts demandés en priorité : état des corrections

Ordre demandé par Julien : IA80, IA81, IA30, IA64, A44. Un commit par défaut, avec son contrôle.

| Défaut | État | Preuve |
|---|---|---|
| IA80 : fiche recherche ouverte vide après une lecture en panne, puis enregistrée par-dessus les vraies données | CORRIGÉ | `scripts/test-audit-p1-recherche-vide.mts` : 8 échecs sur 12 avant, 12 réussis après |
| IA81 (A42) : une lecture en panne effaçait l'historique de suivi | CORRIGÉ | `scripts/test-audit-p2-historique.mts` : 15 échecs sur 22 avant, 22 réussis après |
| IA58 (en partie) : statut, note ou relance sur un mandat supprimé, dit réussi | CORRIGÉ avec IA81 pour ces trois actions. Modifier et supprimer un mandat restent à la vague 3 | même contrôle |
| IA30 : confirmer l'anonymisation d'un contact pouvait effacer un autre contact | CORRIGÉ | `scripts/test-audit-p3-anonymisation.mts` : 8 échecs sur 9 avant, 9 réussis après |
| IA64 : enregistrer la fiche d'un bien dépublié le remettait en ligne | CORRIGÉ | `scripts/test-audit-p4-republication.mts` : 12 échecs sur 13 avant, 13 réussis après |

## IA80 : ce qui change

- Écran : si la recherche, sa partie privée ou le mandat de départ ne se lit pas, aucun formulaire ne s'ouvre. Un message le dit.
- Serveur : la fiche renvoie la preuve de ce qu'elle a lu. Sans preuve, avec une lecture en panne ou si les données ont changé depuis, rien n'est écrit.
- Deux fiches ouvertes en même temps : la seconde est refusée, elle n'écrase plus la première.
- `scripts/test-audit-1-mandats.mts` mis à jour, plus strict : il vérifie aussi le refus sans preuve.

## IA81 : ce qui change

- Une seule fonction écrit l'historique pour les cinq modules : `lib/admin/suivi.ts`.
- Lecture en panne, fiche absente ou historique dans un format inconnu : rien n'est écrit, le motif s'affiche.
- Deux personnes en même temps : l'historique est relu et les deux lignes sont gardées.
- Reste pour la vague 3, IA82 : dans la liste des leads, sur ordinateur, la case des notes s'ouvre toujours vide et l'enregistrer remplace la note déjà là (`components/admin/LeadsTable.tsx:197, 221-231`, `updateLeadNotes`). Ce n'est pas une lecture en panne.

## IA30 : ce qui change

- Écran : l'aperçu repart de zéro pour chaque contact. La confirmation garde la référence affichée quand elle a été donnée.
- Serveur : il compare la référence confirmée et celle du contact à effacer. Différentes ou absente : rien n'est effacé.
- En plus, trouvé en cherchant : si les demandes, les affaires, l'historique ou les choix ne se lisent pas, un contact récent ou un client passait pour « plus de 3 ans » et pouvait être effacé. C'est maintenant refusé.
- En plus : une réponse lente pour un contact ne s'affiche plus sous le nom d'un autre.

Autres confirmations définitives relues :

| Écran | Constat |
|---|---|
| Envoi « à N contacts » (`EnvoiPilote.tsx`, `lancerEnvoi`) | même défaut, CORRIGÉ : si la liste a changé depuis la confirmation, rien ne part |
| Fusion de deux fiches (`FusionForm.tsx`) | choix gardés d'une paire à l'autre, CORRIGÉ |
| Relance d'un vendeur (`vendeurs/page.tsx`) | texte gardé d'un palier à l'autre, CORRIGÉ |
| Bien (référence à taper, vérifiée aussi par le serveur), lead, mandat, document, vente, photo, question fréquente, appareil de connexion, publication de la semaine, « C'est lui » des sanctions, décision du dossier, lien vendeur | pas le défaut : la confirmation est liée à la ligne ou à la page de l'élément |

## IA64 : ce qui change

- Cause : le statut et la visibilité étaient deux informations écrites séparément. Dépublier dans la liste laissait le statut « Publié » dans la fiche, et l'enregistrer remettait le bien en ligne. Les deux sont maintenant écrits ensemble, partout.
- Fiche : le statut affiché vient de l'état réel du bien. Il n'est écrit que si Julien l'a changé lui-même. Si le bien a changé ailleurs entre-temps, son état est gardé et l'écran le dit.
- Bien archivé : aucune publication possible, ni par la liste, ni par la fiche, ni par « Publier quand même ». Si l'état du bien ne se lit pas, rien n'est publié.
- Restaurer un bien archivé : il revient en brouillon. Avant, il repartait en ligne tout seul. Il faut maintenant le publier d'un clic.
- Import Apimo (en sommeil) : il ne remet jamais en ligne un bien connu. Un bien neuf arrive en brouillon.
- Off-market : le statut n'est écrit que s'il a été changé dans la fiche.
- Limite : une fiche ouverte dans le navigateur avant la mise en ligne de cette correction garde l'ancien écran. Recharger la page suffit.

## IA80, suite : autres formulaires de l'admin avec le même piège (non corrigés ici, vague 3)

| Écran | Piège | Données perdues en enregistrant |
|---|---|---|
| `app/admin/ventes-realisees/[id]/edit/page.tsx:35-36` (IA90) | toute erreur de la première lecture fait relire sans la commission | la commission de la vente |
| `app/admin/settings/modeles/page.tsx` et `lib/listing/model-server.ts:49-57` (I133) | lecture en panne : les modèles d'origine s'affichent | les modèles réglés par Julien |
| `lib/admin/menu-prefs.ts:23-27` (I204) | lecture en panne : menu d'origine, dit disponible | la disposition du menu |
| `lib/crm/fiche.ts:250-258` (I177) | fiche illisible (JSON) : fiche vide | le détail de la fiche contact |
| `app/admin/conformite/reglages/_components/lecture.ts:12-15` | erreur de lecture confondue avec « aucun réglage » (à confirmer à l'écran) | les réglages de conformité |

Sans perte de données, mais écran trompeur : photos d'un bien (`app/admin/properties/[id]/page.tsx:114-118`, IA71), questions d'un article (`app/admin/blog/[id]/edit`).

Vérifiés par lecture du code, le formulaire reste fermé en cas de panne : rémunération, réglages des prix, pages de villes, fin d'article standard, fiche contact, avis, questions fréquentes, mandats, off-market, bien.
