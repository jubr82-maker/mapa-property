# Sauvegarde quotidienne de la base et des fichiers

Projet Supabase en formule gratuite : aucune sauvegarde automatique chez
Supabase. Le site exporte donc lui-même la base chaque nuit et en garde une
copie chiffrée hors de Supabase, dans Cloudflare R2.

## Ce qui est sauvegardé

- Toutes les tables du schéma `public` : structure (colonnes, types, valeurs
  par défaut, clés primaires, contraintes, index, règles d'accès, séquences)
  et toutes les lignes, lues avec la clé de service.
- Format : JSON compressé (gzip) puis chiffré en AES-256-GCM avec la clé
  `BACKUP_ENCRYPTION_KEY`. Un fichier modifié ou une mauvaise clé fait
  échouer le déchiffrement.
- Destination : bucket R2 privé des sauvegardes (`R2_BACKUP_BUCKET`, jamais
  public), sous le préfixe `backups/nightly/`. Chaque sauvegarde a deux
  fichiers : `<date>.json.gz.enc` (la sauvegarde) et `<date>.counts.json`
  (nombres de lignes par table, sans aucun contenu).
- Contrôles de chaque nuit : le nombre de lignes lues est comparé à celui que
  compte la base, puis le fichier déposé est relu et déchiffré. Un écart ou un
  fichier abîmé compte comme un échec, et aucune ancienne sauvegarde n'est
  alors effacée. Le fichier abîmé est retiré. Le résumé `.counts.json` n'est
  déposé qu'après une relecture réussie : un fichier sans résumé ne compte pas
  comme une sauvegarde et ne prend jamais la place d'une bonne. Si une table perd plus de la moitié de ses lignes, l'e-mail du
  matin le dit dans son objet.
- Conservation : une sauvegarde par jour pendant 30 jours, et les cinq
  dernières quoi qu'il arrive ; la tâche supprime elle-même les plus anciennes.
  Des lancements à la main ne chassent donc plus l'historique.

## Ce qui n'est PAS sauvegardé

- Les vidéos du bucket R2 public. Pour elles : une fois par mois, depuis le
  Mac, copier ce bucket avec rclone (`rclone sync`) vers un disque externe.
- Les mots de passe et la double authentification des comptes de l'admin : les
  comptes se recréent à la main. La sauvegarde garde seulement leur adresse
  e-mail, pour les relier (après le SQL 80b).
- Les réglages de Supabase hors de la base (adresses de connexion autorisées,
  modèles d'e-mails, clés) et ceux de Vercel : à garder en captures d'écran.

**À lancer une fois par Julien** : le SQL
`supabase/manual/80b_catalogue_de_sauvegarde_complet.sql`. Avant lui, les
fonctions, vues, déclencheurs, types et droits ne sont pas sauvegardés non
plus. Après lui, le résultat d'une sauvegarde finit par `structure=complete`.
S'il finit par `structure=partielle`, le SQL 80b n'est pas lancé, ou son
tableau de fin (ligne 5) dit quel élément n'est pas pris.

## La copie des photos et documents (28/12/2026)

- Chaque nuit, juste après la base, la même tâche copie les fichiers de tous
  les espaces du stockage Supabase : documents, conformité, photos des biens,
  couvertures du blog, PDF légaux. Les espaces privés passent en premier.
- Seuls les fichiers nouveaux ou changés sont copiés. Si le temps manque, la
  copie s'arrête proprement et reprend la nuit suivante. Les premières nuits
  peuvent donc afficher « en cours » : c'est normal.
- Tout est chiffré avec `BACKUP_ENCRYPTION_KEY`, noms de fichiers compris,
  dans le même bucket R2 privé, sous `fichiers/`. Rien à créer ni à régler.
- Un fichier effacé du site reste encore 30 jours dans la copie, puis il est
  vraiment effacé. Un fichier de plus de 100 Mo n'est pas copié et compte
  comme un échec.
- Résultat : Santé du site, tableau « Tâche quotidienne », ligne « Copie des
  photos et documents », et une ligne dans le compte rendu du matin.
- Une alerte part (e-mail et téléphone) si une variable manque, si un fichier
  n'a pas pu être copié, si beaucoup de fichiers disparaissent d'un coup, ou
  si aucune copie complète n'a été faite depuis 7 jours. L'alerte dit la cause.
- Les pièces de conformité sont déjà chiffrées par le site avec
  `FIELD_ENCRYPTION_KEY`. Leur copie ne se relit qu'avec cette clé en plus.

**Relire la copie** (une fois par mois, dans Terminal.app, sans rien envoyer) :

```
cd ~/Projects-Claude/mapa-property-nextjs && node --import tsx scripts/restauration/restaurer-fichiers.mts --verifier
```

La dernière ligne doit être « RESULTAT : la copie des fichiers se relit et elle
est complete. »

## Déroulement

1. Chaque nuit à 01:00 UTC (03:00 à Luxembourg en heure d'été, 02:00 en
   heure d'hiver), Vercel appelle `/api/cron/backup` (secret `CRON_SECRET`).
2. L'export s'arrête de lui-même après 240 secondes (limite des fonctions de
   la formule Hobby : 300 secondes), avec une cause en clair.
3. Le résultat est écrit dans `cron_runs` (tâche `backup`) et visible dans
   l'admin, Santé du site.
   Vient ensuite la copie des photos et documents, notée à part (tâche
   `backup_fichiers`) : elle s'arrête d'elle-même après 180 secondes.
   Ensuite seulement, et dans le temps qui reste, la même tâche lance les
   contrôles du site et de Google (étape 1, 07/12/2026). Un contrôle en
   échec ne change rien à la sauvegarde.
4. Lancement à la demande : admin, Santé du site, « Lancer une sauvegarde
   maintenant » (admin seulement, 5 minutes au moins entre deux
   lancements). Même sauvegarde, notée « manuelle » dans le journal.
5. Chaque matin, la tâche quotidienne (05:00 UTC) envoie un compte rendu à
   site@mapagroup.org : date, réussite ou échec, taille, lignes par table,
   évolution depuis la veille, nombre de sauvegardes conservées. Aucune
   donnée personnelle, aucune pièce jointe. En cas d'échec, l'objet commence
   par « Échec de la sauvegarde » et la cause est donnée.

## Mise en place (une seule fois)

1. Exécuter dans Supabase le fichier
   `supabase/manual/execution/22_sauvegarde_catalogue.sql` (fonction en
   lecture seule qui décrit la structure du schéma `public`).
2. Format de la clé : 32 octets aléatoires, écrits en base64 (44 caractères,
   sortie de `openssl rand -base64 32`). Sont aussi acceptés : la même
   valeur avec espaces, retours à la ligne ou guillemets autour, sans le
   `=` final, en variante URL, ou 64 caractères hexadécimaux
   (`openssl rand -hex 32`). Toute autre valeur fait échouer la sauvegarde
   avec `backup_key_invalid (...)` : longueur, familles de caractères et
   octets décodés, jamais la clé elle-même.
3. Générer et enregistrer la clé dans Terminal.app, sans passer par le
   presse-papiers (une copie faite entre-temps remplacerait la clé) :

   ```
   cd ~/Projects-Claude/mapa-property-nextjs
   umask 077
   openssl rand -base64 32 | tr -d '\n' > ~/mapa-cle-sauvegarde.txt
   node --import tsx scripts/check-backup-key.mts ~/mapa-cle-sauvegarde.txt
   vercel env add BACKUP_ENCRYPTION_KEY production --force < ~/mapa-cle-sauvegarde.txt
   ```

   La vérification doit afficher `cle valide : 32 octets`.
4. Copier la clé dans le gestionnaire de mots de passe (entrée « MAPA, clé
   des sauvegardes ») : `pbcopy < ~/mapa-cle-sauvegarde.txt`, coller dans le
   gestionnaire, puis vider le presse-papiers (`pbcopy < /dev/null`) et
   supprimer le fichier (`rm ~/mapa-cle-sauvegarde.txt`). Sans cette clé,
   aucune sauvegarde ne peut être relue.
5. Une variable modifiée dans Vercel ne s'applique qu'aux déploiements
   suivants : redéployer, puis, dans l'admin, Santé du site, « Lancer une
   sauvegarde maintenant ». Le résultat s'affiche sous le bouton et dans le
   journal des tâches.
6. Vérifier dans Vercel que `R2_ACCOUNT_ID`, `R2_BACKUP_ACCESS_KEY_ID`,
   `R2_BACKUP_SECRET_ACCESS_KEY`, `R2_BACKUP_BUCKET` et `CRON_SECRET` sont
   présentes pour Production.
7. Pour restaurer depuis le Mac, ajouter aussi `BACKUP_ENCRYPTION_KEY` dans
   `.env.local` (jamais dans git), puis la retirer après usage si souhaité.

Ne jamais écrire la clé dans un fichier du dépôt, un e-mail ou un message.

## Restaurer une sauvegarde

**Ce qui est prouvé, et ce qui ne l'est pas (28/12/2026).** Le SQL de
restauration est exécuté à chaque contrôle sur une fausse base en mémoire
(`scripts/test-audit-6-restauration.mts`) : base vide, base déjà préparée,
ancienne sauvegarde. Aucune vraie restauration n'a encore été faite. Seul
l'essai de Julien, dans un projet Supabase vide, prouvera que la vraie base
revient, avec les vrais droits de Supabase. À faire une première fois après le
SQL 80b, puis une fois par an.

La cible doit être un projet **Supabase** (une autre base Postgres n'a ni les
comptes de connexion ni le stockage). Jamais le site en ligne, sauf décision et
confirmation tapée.

### Dans un projet vide (cas normal)

1. Sur le Mac, une fois : `brew install libpq`. Vérifier dans `.env.local` la
   présence de `BACKUP_ENCRYPTION_KEY` et des variables `R2_BACKUP_*`.
2. Créer le projet Supabase, région Stockholm. **Ne lancer aucun SQL dedans.**
3. Authentication, Users, « Add user » : recréer chaque compte de l'admin avec
   **la même adresse e-mail** qu'avant. Sans cela, le script s'arrête et le dit.
4. Bouton « Connect » du projet : copier l'adresse « Session pooler »
   (`postgresql://...`, port 5432) et y mettre le mot de passe de la base.
5. Restaurer. L'adresse se colle après la deuxième ligne, sans s'afficher :
   elle contient un mot de passe et ne doit pas rester dans l'historique du
   Terminal (une adresse avec mot de passe dans la commande est refusée).

   ```
   cd ~/Projects-Claude/mapa-property-nextjs
   read -s "RESTORE_DB_URL?Adresse de la base : " && export RESTORE_DB_URL
   node --import tsx scripts/restore-backup.mjs --latest --nouvelle-adresse "https://NOUVEAU.supabase.co"
   unset RESTORE_DB_URL
   ```

   `--nouvelle-adresse` change l'adresse de l'ancien projet dans les liens des
   photos. `--latest` prend la dernière sauvegarde qui a son résumé, donc
   relue avec succès ; le script dit si un fichier plus récent est laissé de
   côté. Autre nuit : `--key backups/nightly/<date>.json.gz.enc` à la place
   de `--latest`.
6. Lire la fin. « restauration terminee » : tout est en place, chaque table a
   ses lignes. Les lignes « A VERIFIER » disent ce qui est à regarder à la
   main. « ECHEC » : **rien n'a été écrit**, la base est comme avant ; corriger
   la cause citée, puis relancer la même commande.
7. Si le script dit « sauvegarde faite avant le SQL 80b » : suivre d'abord
   « Ancienne sauvegarde » ci-dessous.
8. Remettre les photos et documents (partie suivante).
9. Dans l'éditeur SQL du nouveau projet, contrôler : relancer
   `supabase/sql/45_securite.sql` (aucune ligne « À CORRIGER ») et
   `supabase/manual/80_fermer_lecture_documents.sql` (que des « OK »).

### Remettre les photos et documents

Après la base, dans la même fenêtre de Terminal. La clé se tape sans
s'afficher : elle n'est ni dans la commande ni dans un fichier.

```
export MAPA_CIBLE_URL="https://NOUVEAU.supabase.co"
read -s "MAPA_CIBLE_CLE_SERVICE?Cle service du nouveau projet : " && export MAPA_CIBLE_CLE_SERVICE
node --import tsx scripts/restauration/restaurer-fichiers.mts --restaurer
unset MAPA_CIBLE_URL MAPA_CIBLE_CLE_SERVICE
```

Le script crée les espaces manquants, jamais en public pour les espaces privés,
et ne remplace aucun fichier déjà là. Interrompu, il se relance et finit. Un
seul espace : `--espace documents`.

### Refaire les effacements de personnes

Une personne effacée après la nuit de la sauvegarde revient avec elle. Avant de
rouvrir le site, et avec les deux mêmes variables que ci-dessus :

```
node --import tsx scripts/restauration/rejouer-effacements.mts
node --import tsx scripts/restauration/rejouer-effacements.mts --appliquer
```

La première commande compte sans rien effacer. La liste vient de la sauvegarde
**la plus récente** : si c'est elle qui a été restaurée, il n'y a rien à refaire,
sauf les effacements demandés depuis cette nuit-là, à refaire à la main d'après
les demandes reçues. Le script garde les clients et la conformité, comme le
site, et ne touche pas une personne qui a écrit de nouveau depuis : il la compte
« à regarder à la main ». `FIELD_ENCRYPTION_KEY` doit être la même que celle du
site. Une sauvegarde ne garde une personne effacée que 30 jours au plus.

### Dans une base déjà préparée

Quand les tables existent déjà (projet préparé avec les SQL, ou structure
copiée) : ajouter `--donnees-seulement`. La structure n'est pas touchée, seules
les lignes reviennent. Le script fait taper `RESTAURER DANS UNE BASE NON VIDE`,
et refuse si une table contient déjà une ligne.

Pour vider d'abord ces tables, ajouter aussi `--vider-avant` (il fait taper
`VIDER PUIS RESTAURER`). C'est interdit sur la base du site en ligne.

### Ancienne sauvegarde (faite avant le SQL 80b)

Elle n'a ni les fonctions, ni les vues, ni les déclencheurs, ni les droits. La
restauration remet les tables et les lignes, et **garde tout fermé au
public**. Les avertissements « regle ... non recreee » sont normaux.

1. Si le script s'arrête sur un « compte de connexion absent », ajouter
   `--compte ancien=nouveau` : l'ancien identifiant est dans la table citée
   (SQL produit par `--sql-out`), le nouveau dans Authentication, Users.
2. S'il s'arrête sur une fonction ou un type absent, le créer d'abord depuis le
   fichier SQL du projet qui le contient, puis relancer.
3. Ensuite, relancer les SQL du projet dans l'ordre des numéros :
   `supabase/manual/execution/`, `supabase/sql/` (23 à 60), puis
   `supabase/manual/` (62 à 80b). Lire l'en-tête de chacun avant : ne pas
   relancer ceux qui corrigent des textes, nettoient, effacent ou servent de
   test. Leur effet est déjà dans les lignes restaurées.
4. Finir par les contrôles du point 9 ci-dessus.

C'est long et incertain : lancer le SQL 80b dès maintenant évite ce cas.

### Règles communes

- Pour lire le SQL sans rien toucher : `--sql-out ~/restauration.sql`, sans
  base cible. Ce fichier contient toutes les données en clair : le script refuse
  de l'écrire dans le dossier d'un projet. Le supprimer après usage.
- Si la cible est la base du site en ligne, le script fait taper
  `RESTAURER EN PRODUCTION dutfkblygfvhhwpzxmfz`. Toute autre réponse annule.
- Après un essai, supprimer le projet d'essai : il contient les vraies données
  des clients.

## Sauvegarde manuelle (existante)

`pnpm backup` (scripts/backup-supabase-to-r2.mjs) reste disponible depuis le
Mac : `pg_dump` complet en SQL, compressé, puis chiffré avec
`BACKUP_ENCRYPTION_KEY` (étape 1, 07/12/2026 : avant, le fichier partait en
clair), déposé sous `backups/` et gardé 30 jours (les cinq dernières toujours).
Elle ne touche jamais aux sauvegardes de la nuit. Sans la clé dans
`.env.local`, la commande s'arrête avant d'exporter. Elle se restaure avec le
même script : `--key backups/backup-<date>.sql.gz.enc`.

**À faire une fois par Julien** : dans Cloudflare, R2, bucket des sauvegardes,
dossier `backups/`, supprimer les anciens fichiers dont le nom finit par
`.sql.gz` (sans `.enc`). Ils contiennent toute la base en clair.

## Vérifier que la sauvegarde est bonne (une fois par mois)

Une sauvegarde jamais relue n'est pas une sauvegarde. Dans Terminal.app :

```
cd ~/Projects-Claude/mapa-property-nextjs && node --import tsx scripts/restauration/verifier-sauvegarde.mjs 2>&1 | tee /dev/tty | pbcopy
```

Le script télécharge la dernière sauvegarde, la déchiffre en mémoire, compte les
lignes de chaque table et compare avec le résumé de la nuit. Il n'écrit rien sur
le disque et n'affiche aucune donnée. La dernière ligne doit être
« RESULTAT : la sauvegarde se dechiffre et elle est complete. »

## Sauvegardes verrouillées en Europe (étape 0, 06/12/2026)

Faits vérifiés : base Supabase à Stockholm (eu-north-1), fonctions Vercel à Stockholm (arn1). Le bucket actuel des sauvegardes n'a pas de verrou Union européenne : son adresse ne contient pas `.eu`. Cloudflare propose une « juridiction EU » : un bucket créé avec elle garde ses données dans l'Union européenne et n'est joignable que par l'adresse `https://<ACCOUNT_ID>.eu.r2.cloudflarestorage.com`.

Le code sait déjà parler à cette adresse : variable `R2_BACKUP_JURISDICTION`. Si elle vaut `eu`, le client des sauvegardes (`lib/r2.ts`, fonction `backupR2Endpoint`) utilise l'adresse `.eu`. Sans cette variable, rien ne change.

Marche à suivre pour Julien, dans l'ordre :

1. **Créer le nouveau bucket.** Tableau de bord Cloudflare, R2, « Create bucket ». Nom : par exemple `mapa-property-backups-eu`. Dans « Location », choisir **Specify jurisdiction**, puis **European Union (EU)**. Laisser l'accès public désactivé. Créer.
2. **Créer une clé d'accès limitée à ce bucket.** R2, « Manage R2 API Tokens », « Create API token ». Droits : **Object Read & Write**. Dans « Specify bucket(s) », choisir **uniquement** `mapa-property-backups-eu`. Durée : sans fin, ou un an avec un rappel. Créer, puis noter l'« Access Key ID » et le « Secret Access Key » dans le gestionnaire de mots de passe (entrée « MAPA, sauvegardes R2 EU »). Ils ne s'affichent qu'une fois.
3. **Renseigner les variables dans Vercel** (Project Settings, Environment Variables, Production) :
   - `R2_BACKUP_JURISDICTION` = `eu`
   - `R2_BACKUP_BUCKET` = le nom du nouveau bucket
   - `R2_BACKUP_ACCESS_KEY_ID` = la nouvelle clé
   - `R2_BACKUP_SECRET_ACCESS_KEY` = le nouveau secret
   - `R2_ACCOUNT_ID` ne change pas.
   Une variable modifiée ne s'applique qu'au déploiement suivant : redéployer.
4. **Vérifier la première sauvegarde.** Admin, Santé du site, « Lancer une sauvegarde maintenant ». Le résultat doit commencer par `ok taille=...`. Dans Cloudflare, le bucket EU doit contenir `backups/nightly/<date>.json.gz.enc` et `<date>.counts.json`. Le lendemain matin, la ligne « Dernière sauvegarde de la nuit réussie le ... » de Santé du site doit afficher la date de la nuit.
5. **Pour restaurer depuis le Mac**, ajouter les mêmes quatre valeurs dans `.env.local` (jamais dans git).
6. **Supprimer l'ancien bucket**, seulement après au moins 7 nuits réussies dans le nouveau : copier d'abord, si souhaité, les anciennes sauvegardes sur un disque externe (`rclone copy`), puis supprimer l'ancien bucket et révoquer l'ancienne clé d'accès dans « Manage R2 API Tokens ».

Retour arrière : supprimer `R2_BACKUP_JURISDICTION` et remettre les anciennes valeurs, puis redéployer.
