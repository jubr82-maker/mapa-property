# Audit du 28 décembre 2026, lot 5 : état des corrections

Vague 1 : G1 et G2. Vague 3 : tous les autres défauts des fichiers du lot 5.

| Défaut | État | Preuve |
|---|---|---|
| G3 (campagnes) | CORRIGÉ | `scripts/test-audit-5-campagnes.mts` : 12 échecs avant, 0 après. Le refus est relu à la préparation et juste avant chaque envoi ; une lecture impossible arrête tout. |
| G11, G12, G24, G25, I149, I150, I185 | CORRIGÉ | Même contrôle. Un e-mail dont la réponse s'est perdue est « non confirmé » : il ne repart jamais seul, Julien tranche. |
| IA49, IA50, IA51, IA52 | CORRIGÉ | `app/admin/emails` : l'envoi ne bloque plus l'écran, annuler se confirme, une préparation ratée ne laisse pas d'envoi vide, une lecture en panne ferme l'éditeur au lieu de l'ouvrir vide. |
| C21, C13 (campagnes) | CORRIGÉ | La liste des noms, le choix d'une version et l'annulation d'une avant-première sont notés au journal de sécurité. |
| G1 | CORRIGÉ | `scripts/test-audit-5-refus.mts`, tests « G1 » : 5 échecs avant la correction, 0 après. Le serveur relit le refus juste avant l'envoi (`app/admin/estimations/actions.ts`). |
| G2 | CORRIGÉ | `scripts/test-audit-5-refus.mts`, tests « G2 » : 6 échecs avant la correction, 0 après. Le serveur décide et prépare le message (`lib/email/proposer-bien.ts`, `proposerBienAction`). `scripts/test-emails-clients.mts` exige maintenant le lien personnel dans cet e-mail et refuse tout nouvel e-mail sans lien non prévu. |
| G6 | CORRIGÉ | `scripts/test-audit-5-envoi.mts` (15 échecs avant, 0 après). Sans lien de désinscription : la prospection ne part pas ; une réponse à une demande part, l'absence est écrite au journal et l'agence reçoit une alerte par jour au plus. |
| G8, A39 (lib/email) | CORRIGÉ | Même contrôle. Objet interne : « Nouveau lead, » et un libellé d'une liste fermée. Ni nom, ni texte du visiteur, ni titre de bien. |
| G9, F4 (lib/email) | CORRIGÉ | Même contrôle. Un objet inconnu devient « votre demande », en fr, en et de. |
| G13, F15 | CORRIGÉ | Même contrôle. Compteur commun dans la base (SQL 45, déjà en place), mémoire du serveur en secours. Prospection : la moitié de la limite ; e-mails aux clients : 80 % ; alertes : à part. Une même adresse reçoit 6 e-mails de service par heure au plus. |
| G14 | CORRIGÉ | Même contrôle. Préversion : échec « preview », écrit au journal. |
| G20, I187 | CORRIGÉ | `lib/email/journal.ts` : un type d'e-mail oublié arrête la compilation. Libellés ajoutés en trois langues. |
| G21 | CORRIGÉ | Même contrôle, essai « G21 » : tout fichier qui envoie doit être rangé (prospection ou service), et chaque prospection relit le refus. |
| G29 | CORRIGÉ | Même contrôle. Second essai seulement si l'erreur est passagère ; jamais de double pour un client. |
| G30, I184 | CORRIGÉ | Même contrôle. Phrases entières, lien contact dans la langue du client. Le luxembourgeois n'existe pas dans ces formulaires (fr, en, de). |
| G34 | CORRIGÉ | Même contrôle. L'e-mail du lien d'accès vendeur n'est plus copié dans « Éléments envoyés ». |
| Demandes du lot 4 | CORRIGÉ | Même contrôle. Délais courts sur la messagerie, le journal et les préférences ; `sendEstimationEmails` et `sendLeadEmails` rendent `{ interne, client }`. |
| I181 | CORRIGÉ | Commentaire de `sendMail` remis à sa place. |
| G26 (estimation interne) | CORRIGÉ | Objet « Nouveau lead estimation », sans commune ni type. Pour les modèles aux clients, voir « Décisions de Julien ». |
| G3 (reste) | CORRIGÉ | `scripts/test-audit-5-preferences.mts` (13 échecs avant, 0 après). Un « non » de campagne passe toutes les fiches de la même adresse en refus et désinscrit la page de préférences (`lib/email/refus.ts`). |
| F7 | CORRIGÉ | Même contrôle. Report sur les fiches essayé deux fois, puis alerte à l'agence sans donnée ; la page E-mails de l'admin refait les reports manqués. |
| G4 | CORRIGÉ | Même contrôle. Chaque modèle a un sujet (`sujetDuModele`) ; un sujet décoché arrête l'envoi. Plus aucun sujet coché vaut une désinscription totale. |
| A12 | PRÉPARÉ POUR JULIEN | Même contrôle. Le code marche avant et après les SQL. À lancer après la mise en ligne : SQL 81, `scripts/chiffrer-preferences.mts`, puis SQL 81b (seulement après la demande au lot 1 ci-dessous). Les liens déjà envoyés marchent toujours. |
| G35 | CORRIGÉ (code), SQL 81 À LANCER | Même contrôle. Limite des désinscriptions en un clic : 300 par minute. Le refus après 12 mois demande le SQL 81. |
| F25, C10, I75 | CORRIGÉ | Même contrôle. Corps borné à 4 Ko sur le choix d'une campagne. |
| J34 (components/email) | CORRIGÉ | Même contrôle. Couleur d'erreur du thème, lisible la nuit. |
| I189 (préférences) | CORRIGÉ | Une seule source pour l'adresse du site : `baseSite()`. |
| G15 | CORRIGÉ | `scripts/test-audit-5-outlook.mts` : 5 échecs avant, 0 après. Le refus et le sujet sont relus avant de préparer ; l'adresse est obligatoire ; l'e-mail préparé est noté sur la fiche. |
| G22 | CORRIGÉ | `supabase/manual/61a_kyc_parcours.sql` et `61b_emails_clients.sql` : comparés aux originaux, une seule ligne de plus (« noté comme déjà exécuté »). Rien à lancer. |
| A30 | CORRIGÉ | `scripts/test-audit-5-vendeur.mts` : 8 échecs avant, 0 après. Un e-mail, un lien ou un numéro dans un avis est refusé, même si l'avis reste caché. |
| F35 | CORRIGÉ | Même contrôle. Plusieurs confirmations en même temps : une seule alerte, la même réponse. |
| C15 (espace vendeur), C11 (espace vendeur) | CORRIGÉ | Même contrôle. Une alerte ne se ferme que depuis son bien ; une action qui ne change rien le dit. |
| C13 (espace vendeur), IA103 | CORRIGÉ | Même contrôle. Chaque action laisse une ligne au journal, sans le texte saisi. |
| I188 (lib/vendeur) | CORRIGÉ | Même contrôle. Une panne n'est plus un « lien invalide » ni une liste vide ; la confirmation répond 503 et le lien reste bon. |
| IA76, I195 (espace vendeur), I17 | CORRIGÉ | Couper un lien demande une confirmation, la copie dit si elle a marché, les dates utilisent `DateField`, variable inutile retirée. |
| G27, I183 | CORRIGÉ | `scripts/test-audit-5-modeles.mts`. L'année des vœux suit la date (texte et description du bandeau). Reste à la main : une année peinte dans l'image `nouvel-an.gif`, et un texte réécrit dans l'admin avec l'année tapée. |
| G31 | CORRIGÉ | Même contrôle. Mail de test avec ses accents. |
| G40 | CORRIGÉ en partie | Même contrôle. Une relance ne dit plus « suite à votre demande », le lien reste. La phrase exacte est à décider par Julien. |
| I186 | CORRIGÉ | Même contrôle. Le public d'un modèle est écrit dans le code, jamais déduit de la phrase affichée. La règle elle-même n'a pas changé (voir « Décisions de Julien »). |
| I189 (reste), I191 (fêtes), I195 (publipostage) | CORRIGÉ | Une seule adresse du site (`lib/email/adresse-site.ts`), un seul jour de Luxembourg, une seule fonction de protection du HTML. |
| I137, I138 | CORRIGÉ | `scripts/test-audit-5-reseaux.mts` : 10 échecs avant, 0 après. Résultats illisibles : l'écran le dit au lieu d'afficher zéro. Une annonce partie mais non notée est signalée. |
| I139, IA89 | CORRIGÉ | Même contrôle. Une panne de lecture n'est plus un quiz « introuvable » ou un texte vide. |
| C11, C13 (réseaux, quiz, prix annoncés) | CORRIGÉ | Même contrôle. Une action qui ne change rien le dit ; chaque réussite laisse une ligne au journal. |
| H32, I191 (réseaux, aperçu des e-mails) | CORRIGÉ | Même contrôle. Prix et jour de Luxembourg par les fonctions communes. |
| I188 (reste), I190 | CORRIGÉ | Même contrôle. Toutes les lignes sont lues, page par page ; chaque panne laisse un code au journal technique. |
| IA94, IA104 | CORRIGÉ | L'atelier ne garde plus le message ni le film d'une autre langue ; style inutilisé retiré. |
| Images sans `next/image` (réseaux, quiz) | FAUX DÉFAUT | Images fabriquées à la demande par nos routes privées ou rendues dans un fichier image : `next/image` ne peut pas les optimiser. |
| A38 (avis, brouillon Outlook, rapport) | CORRIGÉ | `scripts/test-audit-5-accord.mts` : 1 échec avant, 4 réussis après. Accord inconnu : rien ne part. L'accord gardé dans les réponses compte aussi, un refus l'emporte toujours. Une demande saisie par Julien dans l'admin part comme avant. |
| G41 | CORRIGÉ | `scripts/test-audit-5-modeles.mts`. Sans commune connue, la relance dit « votre bien », sans « à votre commune ». |
| Avant-première d'un bien non publié (trouvé pendant la correction, hors inventaire) | CORRIGÉ | `scripts/test-audit-5-campagnes.mts` : 1 échec avant, 16 réussis après. L'envoi était vide et retardait la publication de 24 h pour rien ; il est maintenant refusé avec un message clair. |
| G7 | PRÉPARÉ POUR JULIEN | Voir « Décisions de Julien ». Rien n'a été changé. |
| G17 | PRÉPARÉ POUR JULIEN | Pièces jointes en clair : choix à faire par Julien. Envoi du pack : lot 1 ; envoi des documents : lot 2. |
| G28 (e-mails internes) | PRÉPARÉ POUR JULIEN | Les données du client restent dans le corps de l'e-mail reçu par l'agence. Voir « Décisions de Julien ». |
| G39 | PRÉPARÉ POUR JULIEN | Textes luxembourgeois à relire par une personne qui parle la langue. |
| I192 (`lib/email`) | PRÉPARÉ POUR JULIEN | Les textes des e-mails sont dans le code, en plusieurs langues vérifiées par le type, et non dans next-intl. Exception à écrire dans `AGENTS.md`, ou déplacement à décider. |
| D8 (`lib/email`, `lib/vendeur`) | RESTANT | `server-only` lève une erreur hors de Next, donc dans les contrôles qui chargent ces fichiers. Même raison qu'aux lots 3 et 4. |

Défauts du domaine G hors de mes fichiers, suivis par leur lot : G5, G16, G23, G36, G37, I153, I179 (lot 1) ; G10 et G38 (faits par le lot 2) ; G18 (lot 8, avec Julien) ; G19 (faits par les lots 3 et 8) ; G32 et G33 (faits par le lot 4) ; J47 et J62 (lot 7).

## Demandes à un autre lot

- Lot 2 : `scripts/test-etape1-journal.mts` échoue (17 OK, 1 échec) : `app/admin/conformite/documents-actions.ts` et `app/admin/conformite/dossiers/actions.ts` suppriment sans trace au journal.
- Lots 1, 2 et 9 : `scripts/test-etape0-securite.mts` garde 3 échecs, aucun du lot 5 : comptes à revoir pour des fichiers de `lib/conformite`, `app/admin/conformite`, `lib/crm/affaires.ts`, `lib/crm/contacts.ts` ; tables `registre_demandes_autorites` et `registre_incidents_donnees` à classer ; `lib/acquisition/__tests__/country-rules.test.ts` lignes 29 et 32.

- Lot 7 : `app/[locale]/espace-vendeur/[jeton]/page.tsx`, montrer `lecture_indisponible` quand `ouvrirEspace` rend `etat: "panne"` (et quand la lecture lève une erreur), au lieu de « lien invalide ».
- Lots 1 et 8 : les bandeaux qui utilisent `liensCoupes` et `demandesOuvertes` reçoivent une liste vide pendant une panne. La trace est au journal technique ; un bandeau « lecture impossible » serait plus clair.
- Lot 1, AVANT le SQL 81b : `lib/crm/vendeurs.ts`, `lib/crm/avant-premiere.ts` et `lib/crm/effacement.ts` doivent lire `email_preferences` par `lirePreference` ou par l'empreinte. Fait dans les fichiers, PAS ENCORE COMMITÉ le 28/12 au soir : vérifier ce commit avant de lancer le SQL 81b.
- Lots 1 et 9 : `scripts/test-vendeurs.mts`, essai « envoi : une seule fois », rend « echec » avec cette nouvelle lecture, car il ne pose pas de clé de chiffrement. Poser une clé tirée au hasard au début du contrôle. `scripts/test-acquereurs.mts` lignes 128 et 129 : `reporterRefus` n'existe plus, deux erreurs de types.
- Lots 1, 6 et 9 : nouvelles tables à classer : `email_preferences_jetons`, `email_preferences_sauvegarde_81`, `email_preferences_sauvegarde_81b` (listes de fuite, sauvegarde, tables de personnes).
- Lot 6 : appeler `reprendreRefus(supabaseService())` (`lib/email/refus.ts`) dans la tâche du jour.
- Lots 8 et 9 : `scripts/test-vendeurs.mts`, contrôle « moteur et coefficients inchangés », échoue : les prix de l'estimateur ne sont plus ceux de la production. Cause probable, à confirmer : commit 3746ea1 (I80, commune sans zone de terrain). Dire à Julien quels prix changent, puis mettre à jour l'empreinte attendue. Rien ne vient du lot 5.
- Propriétaire de `scripts/test-chantier2b-contacts.mts` : le contrôle « traductions » échoue. Il cherche dans `admin_contacts` des clés d'autres écrans (`filtre.projet`, `client_mapa`, `saluer_prenom`...). Aucune des clés signalées ne vient de G1 ou G2. Les 24 autres contrôles de ce fichier passent.

## Décisions de Julien

- Bas de page du message « Proposer » : il porte le lien de désinscription, sans phrase « Vous recevez cet e-mail suite à votre demande », qui peut être fausse pour un contact du CRM. La phrase exacte est à décider avec G40.

- G4, sujets des e-mails. Proposition appliquée : « biens » = recherche achat, recherche location, sélection, « Proposer » ; « hors marché » = avant-première ; « marché » = avis de valeur, acquéreurs du secteur, bailleur. Suivi d'une demande, anniversaire, avis Google et fêtes : aucun sujet, seule la désinscription totale les arrête. « Journal » : aucun e-mail aujourd'hui.

- G7, e-mails de service sans lien de désinscription. Proposition : laisser sans lien l'espace vendeur, la relance d'une pièce, le pack, les documents et l'avis préparé dans Outlook, car ils répondent à une demande ou à un dossier en cours. Continuer d'envoyer accusés de réception, estimation, avis et rapport même aux personnes désinscrites, et l'écrire sur la page de préférences.
- G17 et G18, pièces jointes personnelles envoyées en clair : garder ainsi, ou remplacer par un lien protégé ? Proposition : un lien protégé pour les documents d'identité et de conformité.
- G26, prénom et commune du client dans l'objet de certains e-mails qui lui sont envoyés : les garder ? Proposition : retirer la commune, garder le prénom.
- G28, nom, téléphone et message du client en clair dans les e-mails internes : les garder (pratique pour rappeler vite), ou envoyer seulement un lien vers l'admin ? Proposition : garder tant que tous les destinataires sont de l'agence.
- G37, deux accords que le client donne sans qu'aucun e-mail n'existe : préparer ces e-mails, ou retirer les cases ?
- G39, « Joyeux Noël » en luxembourgeois et bandeau des vœux (« E gudde Rutsch ») : à faire écrire par une personne qui parle la langue.
- G40, phrase exacte du bas de page des e-mails du CRM, version luxembourgeoise comprise.
- I186, public des modèles : la règle du code laisse envoyer tous les modèles, sauf le suivi d'une demande, à un client de l'agence, alors que l'écran dit « Contacts ayant accepté les envois ». Garder la règle et changer la phrase, ou l'inverse ?
- Avant-première d'un bien pas encore publié : l'e-mail porte le lien d'une page qui n'existe pas encore, donc il est refusé. Veux-tu un e-mail sans lien, ou une page privée ? Sans réponse, l'avant-première ne sert que pour un bien qui a déjà sa page publique.
- I192, textes des e-mails dans le code : proposition, garder et écrire l'exception dans `AGENTS.md`.
- A12, G35 : lancer après la mise en ligne, dans l'ordre, le SQL 81, `scripts/chiffrer-preferences.mts`, puis le SQL 81b (après la demande au lot 1).

## Refus et écarts

- Aucun refus de permission.
- Écarts : `git grep --version` lancé une fois (échec, rien lu) ; `wc -l` sur mes fichiers ; une boucle `for` avec `cd` pour enchaîner cinq contrôles ; `test-emails-crm`, `test-confort-visuel` et `test-audit-4-estimation` lancés sans avoir été lus en entier (toujours sans réseau). L'essai G21 parcourt `app/` et `lib/` pour trouver les fichiers qui envoient des e-mails.
- Des clés de `messages/*.json` du groupe campagnes sont parties dans le commit a794e9e (lot 2) ; le commit 8e50c2e a pu emporter des clés d'autres lots en cours.
- `messages/*.json` est partagé : le commit 99c8bb4 et les suivants de la vague 3 ont emporté des textes en cours d'autres lots (surtout le lot 7).
- Écart : la toute première commande de lecture a utilisé `cat`, `ls`, `grep` et `head` dans le terminal, avant la lecture de l'interdiction. Aucun fichier interdit n'a été ouvert. Plus tard, `printf` a servi une fois à séparer des résultats de contrôles.
- Écarts de la fin de la vague 3 : un `git blame -L` avec un motif sur `messages/fr.json`, proche d'une recherche interdite, non refait ; un tube `git ls-files` vers `git check-ignore`, sans rien lire ; plusieurs contrôles enchaînés dans une même commande.
- Écart : `git grep --help` lancé une fois par erreur, sortie jetée, rien lu, non refait.
- Deux phrases corrigées de G41 sont parties dans le commit 8d3b7da d'un autre lot. Le commit 03765e6 a pu emporter des textes d'autres lots en cours.
- L'essai de l'accord inconnu (A38) avait un seul échec avant la correction : les trois autres cas passaient déjà.
- `scripts/test-etape0-securite.mts` (lot 9) : la liste fermée a été complétée pour quatre fichiers du lot 5, avec les lignes exigées, donc aussi stricte.
- Un contact sans adresse mais avec accord : le bien est noté dans l'historique, aucun message n'est préparé (comme avant).
- Un bien retiré du site ne peut plus être proposé.
