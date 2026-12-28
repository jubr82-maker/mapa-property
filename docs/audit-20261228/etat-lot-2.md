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
| I161 | RESTANT | Fiche KYC (`lib/crm/kyc4-serveur.ts`) : écrit par le lot 1, pas encore commité. Part du parcours écrite aussi : un client refusé mais resté « validé » n'est plus annoncé comme fait. Elle dépend du fichier du lot 1 et se commite juste après lui. |
| G17 (part conformité) | PRÉPARÉ POUR JULIEN | Questionnaires préremplis joints en clair aux e-mails (`lib/conformite/mail.ts`). Rien n'a été changé : choix plus bas. |
| E10, I174, E26 | CORRIGÉ | Écriture en panne après un dépôt : le nouveau fichier est retiré (pièces, preuve PPE, documents signés). Pièce remplacée : l'ancien chemin est noté au journal. Dépôt RBE de la fiche contact : demande au lot 1. |
| IA20 | CORRIGÉ | Résumé goAML et fiche d'alerte : une lecture en panne ou un nom illisible les refuse, jamais une personne en moins ; registre en panne sans « 0 alerte ». `scripts/test-audit-2-alertes.mts` : 5 échecs avant, 6 réussites après. |
| Demandes des lots 4, 5 et 8 (journal des suppressions, liste des champs chiffrés) | CORRIGÉ | Un fichier retiré après un dépôt en panne laisse une ligne au journal de la conformité. `scripts/test-etape1-journal.mts` : 1 échec avant, 18 réussites après. `scripts/test-etape0-securite.mts` : les deux listes de champs chiffrés passent ; il reste un échec hors de mes fichiers (console de `country-rules.test.ts`, `connections.ts`, `vendeurs.ts`). |
| E17 | CORRIGÉ | Pièce introuvable ou table absente : « COPIE INCOMPLETE », code 1, date non notée, le rappel mensuel continue ; le fichier reste. `scripts/test-audit-2-copie-kyc.mts` : 9 échecs avant pour ce groupe, 10 réussites après ; `scripts/test-copie-hors-ligne-kyc.mts` rendu plus strict. |
| E18 | CORRIGÉ | `scripts/relire-copie-kyc.mts --reprise-reelle` : nouveau projet vide seulement, base du site refusée, phrase à taper, pièces déposées, lignes dans un SQL qui garde les références et annule tout en cas d'erreur. Même contrôle. Le SQL produit n'a pas pu être exécuté sur une vraie base Postgres (aucune ici) : à essayer une fois sur un projet vide. |
| G38 | CORRIGÉ | L'e-mail des documents d'une affaire est écrit dans la langue du client (français, anglais, allemand). `scripts/test-audit-2-mail.mts` : 3 échecs avant, 4 réussites après. L'aperçu de l'écran d'envoi a été fait par le lot 1. |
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
| I12 (part conformité, demande du lot 7) | CORRIGÉ | `registres/[registre]/page.tsx` : plus de valeur changée pendant l'affichage. ESLint : 1 erreur avant, 0 après sur tous mes fichiers. |
| I173 | PRÉPARÉ POUR JULIEN | Réglages d'accès illisibles : notés au journal technique (`lib/conformite/acces.ts`). Le nom donné par la base à une connexion par clé d'accès reste à vérifier sur une vraie session. |
| G26 (part conformité) | PRÉPARÉ POUR JULIEN | L'objet de l'e-mail des documents contient la commune et le type d'affaire, aucun nom. Même décision que le lot 5. |
| I192 (`lib/conformite/mail.ts`) | PRÉPARÉ POUR JULIEN | Textes dans le code, en trois langues. Même décision que le lot 5. |
| C21 (part conformité) | DOUBLON DE C21 du lot 1 | Vérifié par `scripts/test-audit-1-affaires.mts`. |
| D8 (`copie-hors-ligne`) | RESTANT | `server-only` lève une erreur hors de Next, donc dans les scripts qui chargent ce fichier. `scripts/test-etape1-portes.mts` vérifie qu'aucun composant du navigateur ne l'importe. |
| I182 | RESTANT | Petites fonctions en double : les réunir serait un réaménagement, exclu par la consigne. Sans effet visible. |

## Demandes à un autre lot

- Lot 1, `lib/crm/kyc4-serveur.ts` (I161) : commiter, puis commiter `lib/conformite/parcours/serveur.ts` et `scripts/test-audit-2-parcours.mts`, qui en dépendent.
- Lot 1, `app/admin/contacts/controles-actions.ts`, `deposerRbeAction` : si l'écriture sur le contact échoue, retirer le fichier déposé et le noter au journal (`fichier_retire:`) ; `lireContactParReference` y répond encore « introuvable » pendant une panne.
- Lot 1, clôture d'une affaire (`enregistrerClotureAction`) : reporter la date sur `kyc_dossiers.fin_relation`. En attendant, `conservationDossier` lit la date de l'affaire.
- Lot 1, G17 : noter chaque envoi d'un pack dans `envois_documents_client`.
- Lots 1, 8 et 9 : dernier échec de `scripts/test-etape0-securite.mts`, lignes de console de `lib/crm/vendeurs.ts:94`, `lib/admin/connections.ts:335` et `lib/acquisition/__tests__/country-rules.test.ts:29,32`. Les listes fermées de mes fichiers passent.
- Lot 8, `lib/admin/aide/statuts/conformite.ts` : explications à ajouter pour les états illisibles (`conf_points`, `conf_documents`, `conf_registres`, `conf_echeances`, `conf_verifier`) et `conf_echeances.a_relire`. Textes devenus faux : « Une ligne ne se modifie pas » et « Rien ne s'efface depuis cette ligne ».
- Lot 8, `app/admin/page.tsx` : dire quand les listes ou les actes sont illisibles.
- Lot 6, `lib/security/rapport-quotidien.ts` : ligne « à effacer », à partir des rappels de type `conservation`.
- Lot 9, `scripts/captures-2b/essai-kyc-parcours-client.tsx` : garder aussi les messages `common`, utilisés par `DateField`.

Demandes reçues : lots 4, 5 et 7 traitées. Lot 3 : aucune pour le lot 2.

## Décisions de Julien

- **A9, E9** : l'effacement d'un dossier échu est manuel et confirmé. Point de départ des 5 ans à confirmer (fin de la relation d'affaires, sinon date de l'affaire). Que faire d'un dossier lié à une alerte ou à une déclaration, ou d'un client qui a une autre affaire en cours ? Aujourd'hui : effacement refusé en cas de doute. Un texte du site dit aussi 7 ans (`rgpd.ts`, ligne 64) : quelle durée est la bonne ?
- **E10** : une pièce remplacée est gardée, son ancien chemin est au journal. L'effacer ou la garder ?
- **G10** : le ministère impose-t-il l'objet de l'e-mail ? Aucune source trouvée dans le projet, l'objet est donc neutre.
- **I160** : même nom et même date, mais autre nationalité : une personne doit maintenant regarder. Plus de vérifications à la main, moins de risque. À confirmer.
- **G17** : documents joints en clair. Proposition : lien protégé à durée courte, ou PDF avec mot de passe.
- **G26** : proposition du lot 5, retirer la commune de l'objet.
- **G38** : faire relire les phrases anglaises et allemandes de l'e-mail des documents.
- **I173** : ouvrir une session avec la clé d'accès et vérifier que l'accès aux dossiers marche.
- **I199** : accepter la dépendance `@pdf-lib/fontkit` pour écrire tous les noms exactement dans les PDF ?
- **A16**, après la mise en ligne : sauvegarde, `scripts/chiffrer-existant-kyc.mts` (essai, `--appliquer`, essai), puis SQL 82.
- **E18** : essayer une fois la reprise sur un projet vide.
- **I171** : relire la liste européenne des pays à risque (rappel le 31/01/2027) et la liste du GAFI (rappel le 01/03/2027).
- **I172** : regrouper les écritures multiples en une seule opération SQL ?

## Refus et écarts

- Aucun refus de permission.
- Correction écrite avant le contrôle pour IA17, I155, I164, I165 et I167 (échec montré ensuite pour IA17 seulement) et pour la part du parcours de I161. IA22, IA24, IA25, E26 et une part de I191 : corrigés sans échec montré avant.
- I161, part du parcours : la décision est vérifiée par la lecture du code, la fonction commune par un vrai essai.
- Plusieurs défauts par commit quand ils touchent les mêmes fichiers. Des textes de `messages/*.json` sont partis dans les commits d'autres lots, et l'inverse (56ad600, 3702f14, 5b2d5d7).
- Le premier commit I197 contenait des essais I198 encore en échec (réglé dans a794e9e). 5b2d5d7 a cassé un moment `test-documents-exacts-kyc` (réparé dans 03c733b). Dans `test-audit-2-listes`, une attente fausse de mon essai a été corrigée après coup.
- Commandes interdites utilisées par erreur : `tail`, `wc -l`, `git grep`, `printf` et `echo` dans des boucles, `git show` et `git diff` pour lire des textes ; sorties de contrôles redirigées vers le dossier temporaire. Aucun fichier interdit ouvert.
- Fichiers du lot 9 modifiés à la demande des lots 4, 5 et 8 : `test-etape0-securite.mts`, `test-etape1-journal.mts`. Listes complétées, rien d'assoupli.

## Limites connues

- Aucun essai dans un vrai navigateur. Les SQL (82, reprise E18) n'ont jamais tourné sur une vraie base.
- A32 : une personne effacée connue seulement par sa référence Apimo n'est pas reconnue à la reprise.
- Si le contact ou ses sociétés sont illisibles juste après une modification, la validation n'est pas revue ; seul le journal technique le dit.
- Un e-mail de documents parti mais non noté dans `envois_documents_client` n'est dit qu'au journal technique.
