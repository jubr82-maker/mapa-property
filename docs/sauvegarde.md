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
- Conservation : les 30 sauvegardes les plus récentes ; la tâche supprime
  elle-même les plus anciennes.

## Ce qui n'est PAS sauvegardé

- Les vidéos du bucket R2 public. Pour elles : une fois par mois, depuis le
  Mac, copier ce bucket avec rclone (`rclone sync`) vers un disque externe.
- Les comptes de connexion (schéma `auth`), les fonctions SQL, les
  déclencheurs et les vues : ils se recréent depuis les fichiers SQL du
  dossier `supabase/` du dépôt.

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

La restauration se fait dans une base VIDE (par exemple un nouveau projet
Supabase gratuit), jamais dans la base de production sans confirmation
tapée.

1. Installer psql une fois : `brew install libpq`.
2. Vérifier `.env.local` : `BACKUP_ENCRYPTION_KEY` et les variables
   `R2_BACKUP_*`.
3. Créer la base cible et noter son adresse de connexion
   (`postgresql://...`). Y exécuter d'abord, si besoin, les fichiers SQL des
   fonctions utilisées par les règles d'accès (par exemple
   `is_mapa_admin`).
4. Produire le SQL sans rien toucher, pour vérifier :

   ```
   node --import tsx scripts/restore-backup.mjs --latest --sql-out restauration.sql
   ```

5. Restaurer dans la base cible :

   ```
   node --import tsx scripts/restore-backup.mjs --latest --target "postgresql://..."
   ```

   Autres choix : `--key backups/nightly/<date>.json.gz.enc` ou
   `--file <fichier local>`.
6. Si la cible n'est pas vide, le script demande de taper
   `RESTAURER DANS UNE BASE NON VIDE`. Si la cible est la base de
   production, il demande de taper `RESTAURER EN PRODUCTION
   dutfkblygfvhhwpzxmfz`. Toute autre réponse annule.
7. Supprimer `restauration.sql` après usage : il contient les données en
   clair.

## Sauvegarde manuelle (existante)

`pnpm backup` (scripts/backup-supabase-to-r2.mjs) reste disponible depuis le
Mac : `pg_dump` complet en SQL, compressé, puis chiffré avec
`BACKUP_ENCRYPTION_KEY` (étape 1, 07/12/2026 : avant, le fichier partait en
clair), déposé sous `backups/` et gardé 30 jours. Sans la clé dans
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
