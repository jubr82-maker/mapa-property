# Suivi du lot 2 : conformité, KYC, sanctions

Un seul état par défaut : CORRIGÉ, PRÉPARÉ POUR JULIEN, RESTANT, FAUX DÉFAUT, DOUBLON DE (numéro).

## Importants

| Défaut | État | Preuve |
|---|---|---|
| I197 | CORRIGÉ | Un nom en lettres non latines, vide ou fait d'initiales n'est plus jamais vert : recherche, « Vérifier un nom », fiche contact, fiche KYC, dossier, validation, recontrôle de la nuit. `scripts/test-audit-2-sanctions.mts` : 6 échecs avant, tout passe après. |
| I198 | CORRIGÉ | Le recontrôle des clients validés tourne aussi dans la tâche du matin (avant : jamais), reprend le lendemain ceux qui restent, et écrit sa ligne `sanctions_recontrole` au journal des tâches (en échec si reporté ou en panne). Une panne de lecture ne retire plus une validation. Même contrôle : 3 échecs avant, 12 réussites après. |
| G10 | CORRIGÉ | Objet neutre « MAPA Property, dossier C-... » (`lib/crm/controles-regles.ts`), sans le mot sanctions. Aucun objet imposé par le ministère trouvé dans le projet : question à Julien plus bas. `scripts/test-contact-complet.mts`. |
| IA17, I155, I164, I165, I167 | CORRIGÉ | Alertes, parties, affaire ou journal illisibles : la signature d'une affaire est refusée ; un doublon non vérifié n'est plus « aucun doublon », même au-delà de 1 000 contacts. `scripts/test-audit-2-lectures.mts`. |
| IA18 | CORRIGÉ | Espace conformité : chaque lecture en panne donne « Lecture impossible » (points, registres, échéances, documents, chiffres, veille, listes), jamais « prêt » ni 0 ; un bandeau dit quoi ; plus de 1 000 dossiers comptés ; modèle 08 refusé si les chiffres sont illisibles. Même contrôle : 5 échecs avant, tout passe après. |
| IA19 | CORRIGÉ | Liste des dossiers : une ligne au journal avant la lecture des noms, aucun nom si le journal est en panne ; le rapport du jour ne lit plus les noms. `scripts/test-audit-2-dossiers.mts` : 21 échecs avant pour ce groupe, 22 réussites après. |
| A9, A37, E9 | CORRIGÉ | Dossiers dont les 5 ans sont finis : liste « À effacer », rappel, compte dans l'espace conformité (la date de fin de relation de l'affaire compte aussi). Effacement confirmé seulement (référence tapée, journal avant, fichiers puis lignes), refusé en cas de doute. Aucun effacement automatique. Même contrôle. |
| I168, I169, I170 | CORRIGÉ | Lecture en panne : ni liste vide, ni dossier vide, ni « 0 », ni filtrage annoncé comme fait ; une seule liste de sanctions disponible est dite à l'écran. Même contrôle. |
| IA21 | CORRIGÉ | Pièces et preuves : 4 Mo au plus, dit avant l'envoi (l'hébergeur coupe à 4,5 Mo), sur l'écran du dossier et dans le parcours. Même contrôle, et `scripts/test-audit-2-parcours.mts`. |
| I172 (part du parcours) | CORRIGÉ | Parcours : une lecture en panne répond « lecture » et n'écrit rien. Avant, une pièce déjà reçue pouvait repasser à « manque » et une société être oubliée du filtrage. `scripts/test-audit-2-parcours.mts` : 10 échecs avant pour ce groupe, 10 réussites après. Reste possible : regrouper les écritures multiples en une seule opération SQL (décision plus bas). |
| I178 (part des contrôles) | CORRIGÉ | Contrôles d'un contact : panne dite « lecture », et un client resté « validé » à tort ou une fiche restée à l'ancien état n'est plus annoncé comme fait. Même contrôle. |
| I157 | CORRIGÉ | Décisions illisibles : le contrôle s'arrête, « C'est lui » reste. Corrigé avec I198, essai ajouté dans `scripts/test-audit-2-sanctions.mts`. |
| I158 | CORRIGÉ | Personne politiquement exposée : un « oui » dans un dossier compte, même si la fiche dit « non ». Même contrôle, en échec avant. |
| I159 | CORRIGÉ | Recontrôle : échecs et pannes comptés et dits (avec I198) ; sociétés liées toutes lues, plus de coupure à 500. Même contrôle, en échec avant. Limite : si la liste des sociétés est en panne à cet instant, leur validation n'est pas revue, seul le journal technique le dit. |
| I160 | CORRIGÉ, comportement prudent | Même nom et même date de naissance (année seule comprise) : une personne doit regarder, la nationalité seule n'écarte plus. Elle n'écarte que si la liste ne donne aucune date. Même contrôle, en échec avant ; `scripts/test-contact-complet.mts` mis à jour. À confirmer par Julien (plus bas). |
| I161 | RESTANT, au lot 1 | `lib/crm/kyc4-serveur.ts` : correction en cours chez le lot 1. |
| E10, I174, E26 | CORRIGÉ | Écriture en panne après un dépôt : le nouveau fichier est retiré (pièces, preuve PPE, documents signés). Pièce remplacée : l'ancien chemin est noté au journal. Dépôt RBE de la fiche contact : demande au lot 1. |
| IA20 | CORRIGÉ | Résumé goAML et fiche d'alerte : une lecture en panne ou un nom illisible les refuse, jamais une personne en moins ; registre en panne sans « 0 alerte ». `scripts/test-audit-2-alertes.mts` : 5 échecs avant, 6 réussites après. |
| Demandes des lots 4, 5 et 8 (journal des suppressions, liste des champs chiffrés) | CORRIGÉ | Un fichier retiré après un dépôt en panne laisse une ligne au journal de la conformité. `scripts/test-etape1-journal.mts` : 1 échec avant, 18 réussites après. `scripts/test-etape0-securite.mts` : les deux listes de champs chiffrés passent ; il reste un échec hors de mes fichiers (console de `country-rules.test.ts`, `connections.ts`, `vendeurs.ts`). |
| E17 | CORRIGÉ | Pièce introuvable ou table absente : « COPIE INCOMPLETE », code 1, date non notée, le rappel mensuel continue ; le fichier reste. `scripts/test-audit-2-copie-kyc.mts` : 9 échecs avant pour ce groupe, 10 réussites après ; `scripts/test-copie-hors-ligne-kyc.mts` rendu plus strict. |
| E18 | CORRIGÉ | `scripts/relire-copie-kyc.mts --reprise-reelle` : nouveau projet vide seulement, base du site refusée, phrase à taper, pièces déposées, lignes dans un SQL qui garde les références et annule tout en cas d'erreur. Même contrôle. Le SQL produit n'a pas pu être exécuté sur une vraie base Postgres (aucune ici) : à essayer une fois sur un projet vide. |
| G38 | CORRIGÉ | L'e-mail des documents d'une affaire est écrit dans la langue du client (français, anglais, allemand). `scripts/test-audit-2-mail.mts` : 3 échecs avant, 4 réussites après. L'aperçu de l'écran d'envoi est au lot 1 (demande plus bas). |
| I166 | CORRIGÉ | Export AED : toutes les lignes, par pages de 1 000 ; un registre illisible, aucun fichier (réponse 503, refus noté au journal, message à l'écran). `scripts/test-audit-2-export.mts` : 4 échecs avant pour ce groupe, 4 réussites après. |
| I199 | PRÉPARÉ POUR JULIEN | Fait : dans un PDF à signer, « Kovačić » s'écrit « Kovacic », plus jamais « Kova?i? » ; un accent saisi séparément ne casse plus le nom. `scripts/test-audit-2-documents.mts` : 4 échecs avant pour ce groupe, 5 réussites après. Reste : l'orthographe exacte dans le PDF (elle est déjà dans le Word), et les noms en cyrillique, grec ou arabe, qui sortent encore en « ? » : il faut une police complète, donc une nouvelle dépendance (décision plus bas). |
| I196 | DOUBLON DE A44 | Blocage des textes provisoires déjà fait en vague 2, non touché. |

## Mineurs

| Défaut | État | Preuve |
|---|---|---|
| A16 | PRÉPARÉ POUR JULIEN | Fait : justification du risque, conditions de la décision, description d'un incident et objet d'une demande d'autorité chiffrés à chaque écriture, lus en clair à l'écran et dans l'export AED ; un texte illisible n'est ni montré ni remplacé, et refuse l'export. `scripts/test-audit-2-chiffrement.mts` : 10 échecs avant, 10 réussites après. Reste, après la mise en ligne : `scripts/chiffrer-existant-kyc.mts` (essai, puis `--appliquer`), puis le SQL 82. |
| I200 | CORRIGÉ | Liste des pièces numérotée sans trou, « voir partie » désigne la bonne partie, dans les 3 langues. Même contrôle que I199. |
| I201 | CORRIGÉ | L'en-tête de `lib/conformite/documents/dossier.ts` dit maintenant ce qui est rempli et ce qui reste à la main. Aucun écran ne produit ce PDF. |
| I14 | CORRIGÉ | `lib/conformite/documents/modele-texte.ts` : `const` au lieu de `let`. |
| C18, IA25 | CORRIGÉ | Signalement : la trace est écrite avant l'alerte (reliée par son numéro) ; connexion coupée ou copie impossible dites à l'écran, la saisie reste. Même contrôle. |
| C15, E37 | CORRIGÉ | Preuve PPE refusée si le contact n'est pas la personne du dossier ; pas de doublon de pièce si la lecture échoue ; « Reçue » sans fichier est dit à l'écran. `scripts/test-audit-2-dossiers.mts`. |
| H35 | CORRIGÉ | Textes ajoutés pour les codes modèle d'e-mail, accord et refus des envois, anonymisation. `scripts/test-chantier2b-dossier.mts` échouait, passe après. |
| C11, C13 | CORRIGÉ | Changement de statut d'une affaire noté au journal avant l'écriture ; affaire absente : « introuvable ». Même contrôle. |
| IA22 | CORRIGÉ | Veille : seul « Intégré(e)(s) » compte comme fait, « Intégrer la règle » reste à faire. `lib/conformite/ecrans/espace.ts`, `etatVeille`. |
| A40, I175 | CORRIGÉ | Copie hors ligne : demandes, historique, fusions, doublons écartés, lots d'import, questions en attente et liste des effacements ajoutés ; ce qui n'est pas copié est écrit en tête du fichier. Même contrôle que E17. |
| A32 (copie KYC) | CORRIGÉ | Reprise : une personne effacée depuis la copie revient vide, une personne tenue par une opération est comptée à l'écran. Reconnue par son e-mail ou son téléphone. Même contrôle. La part « sauvegarde de nuit » est au lot 6. |
| I191, I207 (part des documents) | CORRIGÉ | Nom de l'export AED, espace conformité et date de remise des documents : jour de Luxembourg. Même contrôle que I166. |
| I202, I17 (part des listes) | CORRIGÉ | Listes de sanctions : des détails complétés à moitié sont finis au passage suivant ; une panne se lit « lecture impossible », jamais « liste absente », et aucun nom n'est comparé avec un seuil supposé. `scripts/test-audit-2-listes.mts` : 7 échecs avant pour ce groupe, 7 réussites après. |
| I171 | CORRIGÉ | Listes de pays à risque : ligne « À relire » dans les échéances à partir du 31/01/2027 (Union européenne) et du 01/03/2027 (GAFI), dates dans `lib/conformite/pays-risque.ts`. Même contrôle. |
| IA23 | CORRIGÉ | Registres : un bouton « Marquer comme fait » avec sa date (contrôle interne, demande d'une autorité, veille, reprise d'un dossier) ; journal avant l'écriture, une date déjà mise n'est jamais remplacée. `scripts/test-audit-2-registres.mts` : 7 échecs avant pour ce groupe, 7 réussites après. |
| IA26, H34 | CORRIGÉ | Date d'expiration de la pièce : même champ de date que le reste du site. Même contrôle. |
| I31 (part conformité) | CORRIGÉ | Plus aucune dérogation à la règle des hooks dans la conformité ; `scripts/test-chantier2b-dossier.mts` fournit maintenant un routeur. Même contrôle. |
| IA104 (part conformité) | CORRIGÉ | Formulaire d'organisation jamais utilisé retiré, `cleRegistre` écrite une seule fois. Même contrôle. |
| IA24 | CORRIGÉ | Registres, réglages et journal : panne affichée « Lecture impossible », jamais une liste vide. La liste des dossiers et le registre des alertes sont suivis avec I168 et IA20. |
