# Bilan des corrections n° 3 (27 décembre 2026)

Branche `nuit-2026-12-27-admin`. Rien n'est en ligne, aucun SQL n'a été lancé, aucune donnée réelle n'a été lue.

| Point | État | Avis de l'agent de contrôle |
|---|---|---|
| 1. Envoi « non confirmé » | Fait, avec une faille rare | Incomplet (défauts 2 et 4) |
| 2. Raison modifiable | Fait, avec une faille rare | Incomplet (défaut 3) |
| 3. Jamais d'ancien tarif | En partie : un tarif gardé en mémoire peut rester affiché pendant une panne | Mauvais pour les pages, Eléna et le formulaire (défaut 1), bon pour le reste |
| 4a. Relances sans double envoi | Fait | Bon |
| 4b. Relance à 6 mois avec accord | Fait | Bon |
| 5. Vérifications | Fait | Tests valables, quatre cas non couverts |
| 6. Agent neutre | Fait | Huit points restants, classés plus bas |

Les défauts trouvés par l'agent ne sont pas corrigés : la règle était de ne pas lancer de boucle de corrections.

## Deux choses à savoir d'abord

1. **Outlook ne montrera sans doute pas les messages envoyés par le site.** Le site envoie directement par le serveur d'e-mail et ne range aucune copie dans « Éléments envoyés ». Ne rien y trouver ne prouve donc pas que rien n'est parti. Un avertissement est écrit sous votre phrase. En cas de doute, demandez au client avant de cliquer sur « Rien n'est parti ».
2. **La case d'accord pour être recontacté n'existait plus dans le formulaire.** Aucune nouvelle demande n'aurait pu donner de relance. J'ai remis une case facultative, jamais cochée d'avance, datée par le serveur. La case « nouvelle estimation tous les 6 mois » ne compte pas comme cet accord.

## 1. Envoi « non confirmé »

- Phrase et deux boutons : `app/admin/estimations/[id]/EnvoiNonConfirme.tsx:25-29`, texte `messages/fr.json:12057`.
- « Il est bien parti » note l'envoi comme envoyé. « Rien n'est parti » rouvre une seule fois : `lib/estimation/envoi-unique.ts:131`.
- Chaque choix est daté dans le journal des envois, affiché dans la demande.
- Après une réouverture, si le nouvel envoi n'est pas confirmé non plus, seul « Il est bien parti » reste.
- Contrôle : dix clics en même temps, une seule réouverture, pour l'avis et le rapport.
- La recherche dans la bibliothèque d'e-mail n'a pas été nécessaire.

## 2. Raison modifiable

- Liste à choix et historique : `app/admin/estimations/[id]/ChoisirRaison.tsx`, action `app/admin/estimations/visite-actions.ts:59`.
- Verrou après l'envoi du rapport, et aussi tant que son envoi n'est pas confirmé : `lib/estimation/visite-suivi.ts:58`.
- La facturation a trois états : « À facturer », « Facturée », « Payée » (`visite-actions.ts:93`). En Vente, elle disparaît.
- Passage en Vente refusé si « Facturée » ou « Payée », message `messages/fr.json:12149`.
- Contrôle : badge, tâches, facturation, historique, verrou et refus testés.

## 3. Base indisponible

- Plus aucun tarif dans le code. Tarifs illisibles ou incomplets : aucun tarif (`lib/estimation/tarifs-visite-publics.ts:13`).
- Pages, FAQ, honoraires, Eléna et formulaire savent afficher « Tarif communiqué sur demande » (`lib/estimation/tarifs-visite.ts:84`).
- E-mails avec prix en attente : avis (`app/admin/estimations/avis-actions.ts:46`), copie (ligne 142), affinage (`app/admin/estimations/actions.ts:89`).
- Alerte dans Aujourd'hui : `app/admin/_journee/Journee.tsx:60`.
- Visite payante possible sans montant, notée « tarif à confirmer » : `lib/estimation/tarifs-visite.ts:149`.
- **Limite** : si un tarif a déjà été lu, le site garde ce dernier tarif en mémoire et peut l'afficher pendant la panne (défaut 1).
- Tant que le SQL 74 n'est pas lancé, ou que les quatre tarifs ne sont pas saisis dans Pilotage, le site affiche « Tarif communiqué sur demande ».

## 4. Relances des vendeurs

- Même protection pour l'estimateur et le CRM : `lib/estimation/envoi-unique.ts:158`, `lib/crm/vendeurs.ts:167`, `lib/crm/vendeurs-crm.ts:86`. L'e-mail d'affinage l'a reçue aussi.
- Sans accord daté, aucune relance, en Vente comme en Convenance : `lib/crm/vendeurs.ts:50`.
- Convenance : une relance à 6 mois, pour les quatre raisons. Votre phrase est dans le texte mot pour mot, avec son équivalent en anglais et en allemand.
- Case d'accord : `components/forms/EstimateQuestionnaire.tsx:962`.
- Contrôle : cinq clics en même temps, un seul e-mail.

## 5. Vérifications

- Types : 0 erreur. Lint des fichiers touchés : 0 erreur.
- Nouveaux contrôles : `scripts/test-corrections-3.mts`, 23 OK, 0 échec.
- Contrôles précédents : corrections-2 27, parcours et tarifs 22, avis-actions 18, journée 22, avis de valeur 25, questionnaire 16, e-mails clients 15, envois clients 28, e-mails CRM 7 et 27, Eléna 38, annonces 62, textes 8. Aucun échec.
- Soixante écrans fabriqués avec des données fictives, sans erreur. Ils n'ont pas été regardés dans un navigateur : le bac à sable ne peut pas lancer Chrome. La mise en page de 390 à 1440 px et le contraste ne sont donc pas vérifiés à l'œil.
- Deux tests voisins, lancés en plus, échouent sur des points qui ne viennent pas de cette mission : `test-chantier2b-contacts` (1 échec, textes des contacts) et `test-etape1-journal` (2 échecs : libellés du journal de sécurité pour les contacts, les imports et les prix officiels, et une suppression technique non notée). Non corrigés.
- Quinze libellés manquants du journal de sécurité ont été ajoutés pour les avis, rapports et visites.
- Non lancé par Claude, à lancer par Julien :
  - `node --import tsx scripts/test-vendeurs.mts` (recommandé, car les relances ont changé)
  - `pnpm test:engine`

## 6. Rapport de l'agent de contrôle

Les trois corrections faites après le contrôle n° 2 :

- Tâche de l'avis qui se ferme : bon.
- Préversion jamais notée « envoyé » : bon.
- Attente de 3 minutes : incomplet, car un envoi peut durer plus longtemps (défaut 2).

Ce qui reste, du plus grave au moins grave :

1. **Tarif gardé en mémoire pendant une panne (prouvé).** La base tombe, Aujourd'hui donne l'alerte, mais les pages, Eléna et le formulaire montrent encore le dernier tarif lu, même après 24 heures. Ce tarif est le bon, sauf s'il a été changé directement en SQL. Le client peut accepter 409,50 € et sa demande arriver « tarif à confirmer », sans trace de son accord.
2. **Deux e-mails possibles après une réouverture (prouvé avec un délai simulé).** Un envoi très lent peut encore être en cours après 3 minutes. Si vous le rouvrez et renvoyez, les deux peuvent partir. Rare.
3. **Demande en Vente et « Facturée » (prouvé).** Possible si deux onglets font les deux choix au même instant. Très rare.
4. **Choix appliqué sans trace au journal (prouvé).** Seulement si la base refuse d'écrire le journal à ce moment. Un message le dit, mais rien ne permet de réparer.
5. **Relances et affinage non confirmés sans les deux boutons.** Ils restent notés envoyés et ne repartent pas. Si rien n'est parti, la personne n'est pas relancée.
6. **SQL 74, deux réserves (lecture).** Si une ancienne version du fichier avait été lancée, relancer la nouvelle ne la complèterait pas. Et si une table manque, le contrôle s'arrête sur une erreur au lieu d'écrire « absent ».
7. **Éléments envoyés d'Outlook sans doute vides (supposé).** Voir « Deux choses à savoir ».
8. **Coupure pendant le dépôt d'un brouillon Outlook (supposé).** L'écran parle d'un envoi, alors qu'un brouillon attend peut-être. Regardez aussi vos brouillons avant de rouvrir.

Cas non couverts par les tests : tarif déjà en mémoire, envoi de plus de 3 minutes, raison et facture changées en même temps, journal en panne. Le SQL est relu, jamais exécuté.

## Contenu de `74_suivi_des_visites_payantes.sql`

- **Table du suivi des visites** : facturée, payée, remise à facturer, devis envoyé, visite planifiée, refusée ou à planifier, avec la date.
- **Table des envois** : une ligne par demande et par document, pour qu'un seul e-mail parte, et la date de la seule réouverture.
- **Journal des envois** : vos choix « bien parti » ou « rouvert », avec la date.
- **Journal des raisons** : ancienne raison, nouvelle raison, date.
- **Quatre tarifs** : 350, 500 et 650 € HT, TVA 17 %, ajoutés seulement s'ils n'existent pas. Un tarif déjà réglé n'est pas touché.
- Accès réservé au serveur. Aucun nom, e-mail, téléphone, adresse ni montant payé par un client dans ces tables.
- Contrôle « present » ou « absent » après l'enregistrement, retour en arrière en commentaire.
- Sans ce SQL : ni avis ni rapport ne part de l'admin, et la raison ne peut pas changer.

## Refus, commits et tag

- Commandes refusées : aucune, ni pour moi ni pour l'agent.
- Tag de départ : `avant-corrections-3-20261227`, sur 4cb69e4. Il n'y avait rien à commiter à l'étape 0.
- `21242ce` SQL 74
- `d118364` Envoi non confirmé, raison modifiable, facturation
- `d17e239` Tarifs illisibles
- `e992324` Relances
- `89203f8` Textes en trois langues
- `f654dd1` Contrôles
- Un dernier commit contient ce bilan.
- Les commits se suivent : le code est complet seulement avec les six ensemble.
- Fichiers non suivis qui existaient avant : intouchés.
