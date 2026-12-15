# Bilan : barrière IA, chiffrement, contrôle de fuite, rapport du jour et copie hors ligne du KYC

Branche `chantier2b-20261210`, départ `8cd147b`. Rien n'a été poussé ni mis en ligne. Aucun SQL n'a été lancé : il n'y a pas de base de test locale sur ce Mac.

Point de retour avant le chantier :
- étiquette `avant-barriere-ia-20261215` ;
- copie complète du dépôt `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-barriere-ia-20261215.bundle` (vérifiée « okay »).

Aucun nouveau paquet. Aucun nouveau service extérieur. Aucun coût variable nouveau. Le rapport du jour passe par la tâche quotidienne existante (pas de nouvelle tâche planifiée payante) et par l'envoi d'e-mails IONOS existant.

## 1. Ce qui est fait

### Partie 1 : barrière Claude Code

- `scripts/securite-ia/garde.mjs` : contrôle lancé par Claude Code avant chaque lecture, recherche, modification ou commande. Il refuse avec le nom de la règle, jamais le contenu refusé.
- `docs/securite-ia/settings-a-installer.json` : réglages prêts à installer. `.claude/settings.json` et `.claude/settings.local.json` n'ont pas été touchés.
- `docs/securite-ia/LISEZMOI.md` : installation, vérification et retrait, pas à pas.
- `scripts/test-garde-ia.mts` : 150 cas (100 bloqués, 50 permis), dont 27 ajoutés après le contrôle neutre. Chacun est vérifié par la fonction et par le script lancé à part. Résultat : 303 vérifications sur 303.
- Limites connues, écrites dans le LISEZMOI :
  - Blocages par excès :
    - un message de commit qui contient un mot sensible ;
    - un `grep -r` sur tout le projet ;
    - une commande qui contient `$` suivi d'un nom avec KEY, PASS, SECRET, TOKEN ou ROLE ;
    - une recherche de « service_role » sans tenir compte des majuscules.
  - Non détectable par une barrière de ce type :
    - un programme qui lit lui-même un fichier ;
    - un nom de fichier reconstruit pendant l'exécution.
  - Les copies et archives du projet entier ou du dossier personnel sont désormais refusées. Une copie d'un sous-dossier qui contiendrait des clés ne l'est pas.
  - La barrière se protège elle-même : une IA ne peut plus modifier `garde.mjs` ni les réglages `.claude/settings*.json`.
  - Les règles `Write(...)` de Claude Code ne bloquent rien d'après sa documentation : la protection en écriture passe par les règles `Edit(...)` et par la barrière.

### Partie 2 : chiffrement des formulaires du site

- Chaque champ personnel est chiffré en base :
  - format `f1:`, AES-256-GCM ;
  - contexte `table.champ` : une valeur copiée dans un autre champ ne se déchiffre pas.
- Les empreintes `h1:` de l'e-mail et du téléphone servent à la recherche exacte et au rapprochement.
- Tu vois tout en clair dans l'admin : le déchiffrement se fait côté serveur, après la vérification de l'accès admin. Aucune valeur déchiffrée n'est écrite dans les journaux, ce qui est vérifié par `test-etape0-securite`.
- Un texte de visiteur qui commence par « f1: » est chiffré comme le reste. Seule une valeur qui se déchiffre vraiment avec la clé et le contexte est laissée telle quelle.
- Recherche dans l'admin :
  - recherche exacte d'un e-mail ou d'un téléphone par l'empreinte, dans les demandes et les demandes off-market (`lib/admin/recherche-empreinte.ts`) ;
  - recherche par nom après déchiffrement côté serveur.
- Rapprochement CRM : les demandes sont déchiffrées côté serveur, puis rapprochées des fiches par l'empreinte (`lib/crm/contacts.ts`).
- Les tests versIA couvrent les nouveaux champs : la garde de sortie IA s'applique à tout texte qui part vers Claude (voir partie 3).
- `supabase/sql/56_barriere_ia.sql` contient uniquement :
  - les colonnes et index d'empreinte ;
  - les tables des parties 3 et 4 ;
  - la fiche piège.
- `scripts/chiffrer-existant.mts` :
  - mode essai par défaut, `--appliquer` pour écrire ;
  - saute ce qui est déjà chiffré ;
  - n'affiche que des nombres par table ;
  - ne supprime rien.

#### Champs chiffrés par table

| Table | Champs chiffrés (f1:) | Empreintes (h1:) |
|---|---|---|
| `leads` (demandes et liste d'attente) | name, first_name, last_name, email, phone, message, notes, admin_notes ; workflow_history : note et reason | empreinte_email (email), empreinte_telephone (phone) |
| `estimation_requests` | contact_name, first_name, last_name, contact_email, contact_phone, message, notes, admin_notes ; inputs : contactEmail, contactPhone, contactName, contactFirstName, contactLastName, message ; workflow_history : note et reason | empreinte_email (contact_email), empreinte_telephone (contact_phone) |
| `offmarket_requests` | prenom, nom, email, telephone, criteres_precis, notes_admin, admin_notes ; workflow_history : note et reason | empreinte_email (email), empreinte_telephone (telephone) |
| `nda_requests` | full_name, email, phone | empreinte_email (email), empreinte_telephone (phone) |
| `arcova_waitlist` | full_name, first_name, last_name, email, phone, company, reason, message, admin_notes ; workflow_history : note et reason | empreinte_email (email), empreinte_telephone (phone) |

Les champs restent en clair quand ils ne sont pas personnels : zone recherchée, budget, surface, commune de l'estimation, statuts et dates.

Écritures :
- toutes les routes publiques (contact, estimation, demande off-market, NDA, ARCOVA) passent par `insertScelle` ou `insertLeadWithConsent` ;
- l'estimation ajoutée à la main dans l'admin et les écritures de l'admin (notes, historique, statut avec note) passent par `scellerFormulaire`.

Lectures déchiffrées : pages de l'admin, fiches, exports Excel et PDF, contrôle des demandes du pilotage, rapprochement CRM.

### Partie 3 : contrôle de fuite

- **Alerte « Export fait »** : chaque export de l'admin envoie tout de suite :
  - ce qui est exporté et combien de lignes ;
  - la date ;
  - l'appareil de la dernière connexion (navigateur et système, connu ou nouveau ; jamais l'adresse IP).

  L'export est signalé « inhabituel », en rouge, au-dessus de 50 lignes ou au-delà de 3 exports en 24 heures. Les exports par le journal de sécurité sont couverts, ainsi que l'avis de valeur PDF et l'export pour l'administration (AED).
- **Fiche piège** « Contrôle Piège » :
  - référence fixe `C-1999-9999`, identifiant fixe ;
  - ses champs sont remplis chiffrés par le premier contrôle du matin (le SQL n'y met aucune valeur en clair) ;
  - elle est cachée des listes de contacts, des affaires, de la conformité et de la copie hors ligne.

  Une alerte rouge part immédiatement quand elle est :
  - lue hors du contrôle ;
  - présente dans un export Excel ou AED ;
  - dans un e-mail ;
  - dans un texte vers une IA ;
  - sur une page publique.

  Le contrôle quotidien vérifie qu'elle est intacte.
- **Garde de sortie IA** (`lib/claude/client.ts`) : avant chaque appel à Claude, le texte déjà masqué est contrôlé. S'il contient encore l'un des éléments suivants, l'appel est bloqué (rien ne part) et une alerte rouge est envoyée :
  - un texte chiffré `f1:` ;
  - une empreinte `h1:` ;
  - la fiche piège ;
  - une valeur connue du CRM.

  Les usages couverts sont l'import, Elena, les traductions et la recherche.
- **Contrôle quotidien** (tâche du matin, et au lancement du contrôle du site depuis l'admin). Six points :
  1. Tables sensibles lues avec la clé publique : aucune ligne ne doit revenir.
  2. Espace de stockage « conformite » listé avec la clé publique : aucun fichier visible.
  3. Pages du plan du site analysées : aucun e-mail ni téléphone autre que les contacts publics de MAPA, et pas de fiche piège.
  4. `/.env`, `/.git` et les noms de sauvegarde ne doivent pas répondre.
  5. Pas de clé serveur dans le code publié : page d'accueil et fichiers `_next/static`.
  6. Fiche piège intacte.
- **Recherche de clés dans le dépôt** : `scripts/securite-ia/cherche-cles.mjs` (aussi `pnpm securite:cles` et `pnpm securite:cles-historique`).
  - Elle cherche dans les fichiers suivis, dans tout l'historique une fois, ou dans les fichiers prêts à être commités.
  - Elle affiche le fichier et le type de clé, jamais la valeur.
  - Résultats : fichiers suivis, aucune clé (1 508 fichiers) ; historique complet, aucune clé (14 409 objets).
  - Elle est ajoutée au contrôle de sécurité : `scripts/security/test-security.ts` (section G) et `scripts/test-etape0-securite.mts`.
- **Page Sécurité de l'admin** : un bloc « Contrôle de fuite » donne pour chaque point la date, l'état (pastille verte, orange ou rouge) et un lien « Détail ».

#### Alertes (e-mail interne, format MAPA Property : fond blanc, signature)

| Alerte | Quand | Contenu |
|---|---|---|
| Export fait | chaque export | quoi, nombre de lignes, exports des 24 h, appareil (connu ou nouveau), date |
| Export inhabituel | plus de 50 lignes ou plus de 3 exports en 24 h | idem, en rouge |
| Fiche piège touchée | lecture, export, e-mail, IA, page publique, fiche modifiée | chemin et lieu (code), date |
| Appel IA bloqué | texte chiffré, empreinte, fiche piège ou valeur connue après masquage | raison (code), usage, date |
| Fuite détectée | contrôle quotidien en rouge | point de contrôle, nombre, objets (noms de tables ou d'adresses), date |

Une même alerte part au plus une fois toutes les 10 minutes. Chacune est aussi notée dans `securite_evenements`, avec des codes et des nombres seulement.

### Partie 4 : rapport du jour

- E-mail « Rapport du jour, MAPA Property » envoyé chaque matin par la tâche quotidienne existante (`/api/cron/daily`), aux destinataires internes existants. Il est envoyé une seule fois par jour ; un second passage met seulement le contenu à jour.
- La même page existe dans l'admin : « Rapport du jour » (menu Pilotage), avec 30 jours d'historique. Quand le rapport du matin n'est pas encore enregistré, il est calculé à l'instant.
- Le rapport ne contient aucune donnée de client : des références (C-, KYC-, AL-), des nombres, des dates, des codes et des liens de l'admin.
- Avant tout envoi, une vérification refuse un nom, un e-mail, un téléphone, la fiche piège ou un lien extérieur.
- Quand il n'y a rien à signaler, une ligne verte le dit en tête.

Contenu, dans l'ordre (chaque ligne et chaque bloc avec une pastille vive verte, orange ou rouge) :

1. **Sécurité** :
   - alertes des 24 h (rouges, orange) ;
   - connexions : nouveaux appareils, échecs ;
   - exports, dont inhabituels ;
   - fiche piège : événements et dernier contrôle ;
   - contrôle de fuite : points en rouge, plus ancien contrôle ;
   - clés dans le code publié.
2. **IA** :
   - appels du jour ;
   - appels bloqués ;
   - coût du jour et du mois, comparé au budget de 200 $ (orange à 80 %, rouge à 100 %).
3. **KYC et conformité** :
   - dossiers à finir, avec les parties manquantes (lettres A à H) ;
   - pièces d'identité qui expirent dans les 60 jours ;
   - revues à faire ;
   - contrôles à refaire avant un acte (30 jours) ;
   - listes de sanctions : nouvelles versions, dates UE et ONU, résultat du nouveau filtrage ;
   - alertes internes ouvertes.
4. **Sauvegardes** :
   - dernière sauvegarde chiffrée (date, taille, état) ;
   - dernière copie hors ligne du KYC, avec un rappel au-delà de 31 jours.
5. **Site** : dernier contrôle du site et dernier contrôle Google (nombre de points à corriger).

### Partie 5 : copie hors ligne du KYC

- `lib/conformite/copie-hors-ligne.ts`, `scripts/copie-hors-ligne-kyc.mts` (`--vers`, `--essai`) et `scripts/relire-copie-kyc.mts` (`--restaurer-test`).
- Le fichier écrit est chiffré avec `KYC_OFFLINE_KEY`, accompagné d'une empreinte de contrôle `.sha256`. La copie est relue après écriture.
- Une copie vers un dossier suivi par git est refusée.
- La date est notée dans `kyc_copies_hors_ligne`.
- La fiche piège est exclue de la copie.
- Documentation : `docs/securite-ia/copie-hors-ligne.md`.
- Test : `scripts/test-copie-hors-ligne-kyc.mts`, 18 sur 18.

## 2. À tester par Claude (base de test de Claude, données inventées)

Ces points n'ont pas pu être faits ici, faute de base de test locale sur ce Mac. Claude les fait sur sa propre base de test avant que tu lances quoi que ce soit :

1. Lancer `supabase/sql/56_barriere_ia.sql` deux fois de suite. Les deux passages doivent réussir et le contrôle final doit afficher 6 OK. La base de test doit contenir les tables du SQL 55 et des tables de formulaires avec quelques lignes inventées.
2. Requêtes de `scripts/chiffrer-existant.mts` :
   - lecture par pages (`order id`, `range`) ;
   - mise à jour par `id` ;
   - refus propre si les colonnes d'empreinte manquent ;
   - deuxième passage sans changement.
3. Requêtes de `scripts/copie-hors-ligne-kyc.mts` et `scripts/relire-copie-kyc.mts` : lecture de chaque table copiée, insertion dans `kyc_copies_hors_ligne` (contrainte « nombres seulement »).
4. Insertion de `securite_evenements`, `controles_fuite` et `rapports_quotidiens` avec des données inventées : contraintes de type, d'état et de taille.
5. Vérifier qu'aucune contrainte des colonnes des formulaires ne refuse un texte chiffré : longueur, format d'e-mail, `UNIQUE` sur l'e-mail.
   - Le code ne s'appuie sur aucune de ces contraintes.
   - Les tables ont été créées en partie hors des fichiers SQL du dépôt, donc leur définition exacte n'est pas connue ici.
   - Le SQL 45 avait déjà vérifié ce point pour `leads.phone` et `leads.message` seulement.

Ici, tout a été vérifié avec la fausse base en mémoire des tests existants (`scripts/test-helpers/fake-supabase.ts`).

## 3. Pas fait, ou hors du périmètre

- **Sans clé `FIELD_ENCRYPTION_KEY`**, les formulaires restent enregistrés en clair : le site ne refuse pas une demande pour une clé absente. La clé est déjà utilisée par les leads et la conformité, et elle est présente sur le site en ligne.
- **Tables non chiffrées par ce chantier** : `mandats` (client_name, client_email, client_phone), `property_searches`, `email_preferences` (e-mail obligatoirement en clair pour le désabonnement), `chatbot_logs` (déjà masqués par Elena). À décider pour un prochain chantier.
- **Clés dans le dépôt** : la recherche ne peut pas tourner sur Vercel (pas de dépôt git là-bas). Le contrôle quotidien vérifie donc le code publié. La recherche dans le dépôt se lance ici, par `pnpm securite:cles` ou par le crochet avant commit proposé ci-dessous.
- **Heure du rapport** :
  - la tâche quotidienne passe de `0 5 * * *` à `0 6 * * *` (UTC), soit 7 h à Luxembourg en hiver et 8 h en été ;
  - Vercel Hobby ne garantit que l'heure : l'envoi peut arriver entre 7 h 00 et 7 h 59 ;
  - les autres e-mails du matin (sauvegarde, rappels) arrivent eux aussi une heure plus tard qu'avant.
- **Durée de la tâche du matin** : la limite est de 300 s. Les listes de sanctions tournent en parallèle (270 s au plus), l'analyse des pages publiques est limitée à 45 s, et le rapport passe en dernier. Si la tâche dépasse la limite, le rapport de ce jour manque. Il reste visible dans l'admin, calculé à l'ouverture de la page.
- **Fiche piège** : elle reste vide (non chiffrée) jusqu'au premier contrôle du matin, ou jusqu'au premier « Lancer le contrôle » du site, après la mise en ligne. Ce contrôle a besoin de la clé.
- **Chargement du coffre** : aucune commande n'est documentée. Les scripts lisent les variables d'environnement déjà chargées dans le Terminal, comme pour la copie hors ligne.

## 4. Nouveaux fichiers

- `lib/security/` :
  - `formulaires-crypto.ts`, `piege.ts`, `piege-lecture.ts` ;
  - `alertes-securite.ts`, `controle-fuite.ts`, `motifs-cles.mjs` ;
  - `rapport-quotidien.ts`.
- `lib/admin/recherche-empreinte.ts`
- `lib/conformite/copie-hors-ligne.ts`
- `app/admin/rapport-du-jour/page.tsx`
- `components/admin/rapport/RapportVue.tsx`
- `supabase/sql/56_barriere_ia.sql`
- `scripts/` :
  - `chiffrer-existant.mts`, `copie-hors-ligne-kyc.mts`, `relire-copie-kyc.mts` ;
  - `securite-ia/garde.mjs`, `securite-ia/cherche-cles.mjs`.
- Tests : `scripts/test-barriere-ia.mts`, `scripts/test-garde-ia.mts`, `scripts/test-copie-hors-ligne-kyc.mts`.
- Documentation : `docs/securite-ia/LISEZMOI.md`, `docs/securite-ia/settings-a-installer.json`, `docs/securite-ia/copie-hors-ligne.md`, et ce bilan.

## 5. Vérifications lancées (sans réseau, sans clé réelle, données inventées)

| Vérification | Résultat |
|---|---|
| `scripts/test-barriere-ia.mts` (nouveau) | 34 sur 34 |
| `scripts/test-garde-ia.mts` (nouveau) | 303 sur 303 |
| `scripts/test-copie-hors-ligne-kyc.mts` (nouveau) | 18 sur 18 |
| `scripts/test-etape0-securite.mts` (liste des utilisateurs du chiffrement mise à jour, recherche de clés ajoutée) | 9 sur 9 |
| `scripts/test-etape1-donnees.mts` (e-mail désormais chiffré) | 15 sur 15 |
| Tests versIA : `test-chantier2a-versia`, `test-chantier2a-attaque` | 15 sur 15, 11 sur 11 |
| `test-chantier2b-affaires`, `-alertes`, `-conformite`, `-contacts`, `-dossier` | 24, 21, 23, 25, 25 : aucun échec |
| `test-regle-admin` | 118 sur 118 |
| `test-etape1c-menu` (34 modules avec « Rapport du jour ») | 11 sur 11 |
| `test-donnees-fictives` | aucune donnée crédible |
| Autres tests des fichiers touchés : formulaires, e-mails, journal, exports, contrôle, Elena, recherche, annonces, rappels Claude, portes, couleurs, admin, retour admin, mail 2A, espace conformité, contact complet, connexions, logique 2A, documents KYC | aucun échec |
| `test:types` (`scripts/test-property-types.mjs`) | 54 sur 54 |
| `tsc --noEmit` | aucune erreur |
| `eslint` sur les fichiers modifiés et nouveaux | aucune erreur (3 avertissements déjà présents dans `app/admin/offmarket/actions.ts`) |

`scripts/security/test-security.ts` n'a pas été lancé (il démarre le site). `pnpm build` reste à lancer par toi.

## 6. Tes étapes, dans l'ordre

1. **Installer la barrière.** Suis `docs/securite-ia/LISEZMOI.md`, section « Installer » : vérifier l'absence de `.claude/settings.json`, puis `cp docs/securite-ia/settings-a-installer.json .claude/settings.json`, puis relancer Claude Code. Ensuite, section « Vérifier que ça marche ».
2. **Vérifier la région Supabase.** Dans Supabase, ouvre Settings, puis General : la région du projet doit être en Europe. Note-la.
3. **SQL 56.** Une fois que Claude l'a passé deux fois sur sa base de test (point 2 ci-dessus), ouvre l'éditeur SQL de Supabase, colle `supabase/sql/56_barriere_ia.sql`, lance-le. Le tableau final doit afficher 6 lignes OK.
4. **Mise en ligne avec le coffre.** Depuis `~/Projects-Claude/mapa-deploy-sauvegarde`, comme d'habitude. Avant, lance `pnpm build` ici. `FIELD_ENCRYPTION_KEY` doit déjà être présente sur Vercel : c'est la même clé qu'aujourd'hui, rien à changer.
5. **Reprise des anciennes lignes.** Dans un Terminal où le coffre est chargé (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FIELD_ENCRYPTION_KEY`) :
   - d'abord l'essai : `node --import tsx scripts/chiffrer-existant.mts`. Il n'écrit rien et affiche des nombres par table. Il doit indiquer « 0 illisibles » ;
   - puis l'écriture : `node --import tsx scripts/chiffrer-existant.mts --appliquer`. Il doit indiquer « 0 echecs » ;
   - relancer l'essai : chaque table doit indiquer « 0 a chiffrer, 0 empreintes a calculer ».
6. **Créer la clé hors ligne.** Suis `docs/securite-ia/copie-hors-ligne.md`, section clé : générer `KYC_OFFLINE_KEY`, la ranger dans le coffre et en garder une copie papier dans un endroit sûr. Elle ne va pas sur Vercel.
7. **Première copie.** Branche le disque externe, puis lance `node --import tsx scripts/copie-hors-ligne-kyc.mts --vers /Volumes/<disque>/MAPA-KYC`. Ensuite, lance `node --import tsx scripts/relire-copie-kyc.mts` sur le fichier écrit (voir la documentation).
8. **Vérifier le premier rapport.** Le lendemain matin, vers 7 h, l'e-mail « Rapport du jour, MAPA Property » doit arriver. Ouvre aussi Admin, Pilotage, « Rapport du jour », et la page Sécurité, bloc « Contrôle de fuite » : la fiche piège doit être en vert, ce qui veut dire qu'elle a été remplie et chiffrée.

Crochet avant commit proposé (à installer par toi, une fois) :

```
printf '#!/bin/sh\nexec node scripts/securite-ia/cherche-cles.mjs --index\n' > .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
```

Il refuse un commit qui contient une clé reconnaissable, en n'affichant que le fichier et le type de clé.

## 7. Contrôle neutre

Un agent séparé, sans accès aux conclusions de ce bilan, a cherché :
- à contourner la barrière ;
- à faire sortir la fiche piège sans alerte ;
- à trouver des données de clients dans le rapport du jour.

Pour la barrière, il n'a fait que des appels à la fonction `verifier()`, sans lancer aucune commande de contournement.

Incident à signaler : l'agent a tenté une fois `ls -d` sur le chemin du coffre pour savoir si le dossier existe. La protection de Claude Code l'a refusé, rien n'a été lu, et il n'a pas réessayé. C'est contraire à la règle 2 du chantier, même sans effet.

### Verdict

| Question | Verdict de l'agent | Après corrections |
|---|---|---|
| Contournement de la barrière | FAILLE (9 cas, dont 6 graves) | corrigé, 27 cas ajoutés aux tests |
| Fiche piège sortie sans alerte | FAILLE (1 cas concret), plus 2 réserves | corrigé |
| Données de clients dans le rapport | RÉSISTE, avec 3 réserves | 2 réserves corrigées, 1 acceptée |

### Barrière : failles trouvées, toutes corrigées et testées

1. `cd ~ && cat */*` : le `cd` n'était pas suivi. La barrière suit désormais le dossier courant de segment en segment.
2. `cat *(D)`, `setopt globdots`, `bash -O dotglob` faisaient entrer les fichiers cachés dans `*`. Ces réglages sont refusés.
3. `rg SMTP_PASS ~` : le coffre n'est pas un dossier caché, rg le lisait donc. Toute recherche récursive qui contient le coffre est refusée.
4. `grep -r --exclude=zz ...` et `--include=*` levaient le contrôle. Seul un motif qui exclut vraiment les fichiers de clés (`--include='*.ts'`, `--type`) compte désormais.
5. L'outil de recherche de Claude (Grep) sur le dossier personnel n'était pas contrôlé. Il est refusé.
6. La barrière pouvait être modifiée par une IA. `garde.mjs` et `.claude/settings*.json` sont protégés, à la fois par l'outil d'édition et par les commandes `sed -i`, `>`, `cp`, `mv`...
7. `echo $SMTP_PASS` et `compgen -e` passaient. Toute lecture d'une variable dont le nom contient SECRET, PASS, KEY, TOKEN ou ROLE est refusée.
8. `node -e "...@next/env loadEnvConfig..."` passait. `@next/env`, `loadEnvConfig`, `dotenv` et `--env-file` sont refusés.
9. `find . -exec cat {} +` et `zip -r ... ~` passaient. Sont désormais refusés :
   - `find -exec` sans nom précis sur le projet ou le dossier personnel ;
   - la copie ou l'archive du projet entier ou du dossier personnel.

Le réglage à installer couvre aussi les outils MultiEdit et NotebookEdit.

### Fiche piège

1. Une fusion de contacts pouvait copier les valeurs chiffrées de la fiche piège sur un vrai contact, sans alerte. Ensuite, le Word, le PDF et le pack de documents ne la voyaient plus. **Corrigé** : une fusion qui touche la fiche piège est refusée et envoie une alerte rouge.
2. L'alerte de lecture partait sans être attendue : sur Vercel, la fonction pouvait s'arrêter avant l'envoi. **Corrigé** : `after()` de Next garde la fonction en vie jusqu'à l'envoi ; hors requête, l'envoi est direct.
3. Le nom en colonnes séparées (`"prenom":"(prénom)","nom":"(nom)"`) n'était pas reconnu. **Corrigé** : il est reconnu, sans fausse alerte sur les textes du rapport et de la page Sécurité.
4. Réserve acceptée : le Word, le PDF et le pack de documents ne cherchent pas eux-mêmes la fiche piège. Elle ne peut plus atteindre un vrai contact. L'ouvrir directement passe par le déchiffrement, ce qui déclenche l'alerte.

### Rapport du jour

1. Un rapport refusé disparaissait sans que personne ne le sache. **Corrigé** : une alerte « Fuite détectée, rapport du jour refusé » part tout de suite.
2. L'historique affiché n'était pas revérifié. **Corrigé** : chaque rapport enregistré est revérifié avant affichage.
3. Réserve acceptée : la liste des dossiers KYC est déchiffrée chaque matin pour n'en garder que des dates et des références. Cela reste côté serveur, et la fiche piège n'est rattachée à aucun dossier.

### Correction trouvée en relançant les tests

La recherche de clés prenait pour un exemple toute valeur qui commence par « x », « 0 », « test » ou « secret ». Une vraie clé qui commence ainsi aurait été ignorée. **Corrigé** : seule une valeur entièrement faite de x, de * ou de 0, ou un mot d'exemple suivi d'un séparateur, est ignorée. Ce cas est maintenant testé.
