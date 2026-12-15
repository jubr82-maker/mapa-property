# Copie hors ligne des dossiers KYC

## À quoi elle sert

Les dossiers de conformité (KYC) doivent pouvoir être présentés pendant 5 ans, même si Supabase est indisponible, si le compte est bloqué ou si une erreur efface des données. La sauvegarde de nuit existe déjà, mais elle reste chez Cloudflare. La copie hors ligne, elle, est sur un disque externe que vous gardez vous-même, débranché.

Une fois par mois, une commande copie sur ce disque :

- les dossiers KYC (dossiers, bénéficiaires effectifs, filtrages, alertes, pièces demandées) ;
- les fiches utiles pour reconstituer un dossier : contacts, affaires, parties, contrôles de la fiche contact, validations, envois de documents, registres, réglages de la conformité, documents signés par le gérant ;
- les fichiers déposés (pièces d'identité, preuves de filtrage, preuves PPE, extraits RBE, documents signés) ;
- le journal des accès à la conformité.

Le tout est compressé puis chiffré avec une clé à part, `KYC_OFFLINE_KEY`. Sans cette clé, le fichier est illisible. Rien n'est jamais écrit en clair sur le disque, et la commande n'affiche que des nombres (lignes par table, nombre de pièces, taille).

La date de chaque copie est notée dans la base (table `kyc_copies_hors_ligne`), avec seulement des nombres : vous pouvez ainsi vérifier qu'une copie a bien été faite ce mois-ci.

## Une seule fois : créer la clé séparée

La clé ne doit jamais s'afficher à l'écran ni finir dans un fichier du projet.

1. Dans Terminal.app :

   ```
   openssl rand -base64 32 | pbcopy
   ```

   La clé est maintenant dans le presse-papiers, sans s'être affichée.
2. La coller directement dans le gestionnaire de mots de passe, dans une nouvelle entrée « MAPA, clé de la copie hors ligne KYC ».
3. La coller aussi dans le coffre, sous le nom `KYC_OFFLINE_KEY`, à côté des autres clés.
4. Vider le presse-papiers :

   ```
   pbcopy < /dev/null
   ```

Autre façon, si vous préférez passer par un fichier lisible par vous seul :

```
(umask 077; openssl rand -base64 32 > ~/mapa-cle-kyc.txt)
node --import tsx scripts/check-backup-key.mts ~/mapa-cle-kyc.txt
```

La deuxième commande répond seulement « cle valide : 32 octets ». Copier ensuite le contenu du fichier dans le gestionnaire et dans le coffre, puis supprimer le fichier : `rm ~/mapa-cle-kyc.txt`.

Cette clé doit être différente de `FIELD_ENCRYPTION_KEY` et de `BACKUP_ENCRYPTION_KEY` : la commande refuse de travailler avec une clé identique.

## Chaque mois : 3 commandes

Avant de commencer : brancher le disque externe et créer, une seule fois, le dossier `MAPA-KYC` à sa racine (dans le Finder, ou `mkdir /Volumes/<nom du disque>/MAPA-KYC`).

1. **Ouvrir Terminal.app, aller dans le projet et charger le coffre**, comme vous le faites d'habitude pour les scripts qui ont besoin des clés :

   ```
   cd ~/Projects-Claude/mapa-property-nextjs
   ```

   puis la commande habituelle qui charge le coffre. Il faut `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` et `KYC_OFFLINE_KEY`. S'il en manque une, la commande suivante le dit et s'arrête.

2. **Lancer la copie vers le disque externe** (remplacer `<nom du disque>`) :

   ```
   node --import tsx scripts/copie-hors-ligne-kyc.mts --vers /Volumes/<nom du disque>/MAPA-KYC
   ```

   La commande affiche le nombre de lignes par table, le nombre de pièces, puis le nom du fichier écrit, par exemple `mapa-kyc-2027-01-15.hl1`, et un second fichier `mapa-kyc-2027-01-15.hl1.sha256` (son empreinte de contrôle). Elle relit aussitôt le fichier écrit pour vérifier qu'il se déchiffre. Si elle signale des « pièces introuvables », relancer une fois ; si le nombre reste le même, le noter et me le signaler.

   Pour seulement compter, sans rien écrire : ajouter `--essai` à la fin.

3. **Relire la copie** :

   ```
   node --import tsx scripts/relire-copie-kyc.mts /Volumes/<nom du disque>/MAPA-KYC/mapa-kyc-2027-01-15.hl1
   ```

   Elle doit afficher « Empreinte de controle : conforme. », « Copie lisible » et les mêmes nombres qu'à l'étape 2. Si elle affiche « Cle incorrecte ou copie abimee. », la clé chargée n'est pas la bonne ou le fichier est abîmé : refaire la copie.

Enfin, éjecter le disque (Finder, bouton d'éjection) avant de le débrancher.

## Garde-fous

- La copie refuse d'écrire dans le dossier du projet, ou dans tout dossier suivi par git : une copie KYC ne doit jamais finir dans git ni sur GitHub.
- Elle refuse si le dossier cible n'existe pas (disque non branché).
- Elle n'écrase jamais une copie : une deuxième copie le même jour s'appelle `mapa-kyc-AAAA-MM-JJ-2.hl1`.
- L'option `--restaurer-test` de la relecture remet le contenu dans une base de test (sur ce Mac uniquement) pour vérifier qu'une copie est réellement utilisable. Elle refuse toute autre adresse, en particulier la base du site.

## Où ranger le disque

- Dans un endroit fermé à clé (tiroir fermé ou coffre du bureau), pas dans le sac de l'ordinateur portable : un vol ne doit pas emporter les deux.
- Débranché entre deux copies : un virus ou une erreur sur le Mac ne peut pas l'atteindre.
- Idéalement, un disque formaté avec chiffrement (Utilitaire de disque, format « APFS (chiffré) »), pour une protection de plus.
- Garder les copies mensuelles. Combien en garder (par exemple les 12 dernières) se décide avec le responsable de la conformité : une copie contient aussi des dossiers dont la durée de conservation peut arriver à son terme.

## Important : il faut aussi FIELD_ENCRYPTION_KEY

Dans la copie, les champs personnels (noms, téléphones, e-mails, numéros de pièce, adresses, notes des alertes) restent chiffrés comme dans la base, et les fichiers déposés aussi. Pour lire leur contenu, il faut **les deux clés** :

- `KYC_OFFLINE_KEY` pour ouvrir la copie ;
- `FIELD_ENCRYPTION_KEY` pour lire les champs et les fichiers.

Les deux clés se gardent dans le gestionnaire de mots de passe et sur papier au coffre, **jamais avec le disque**. Le disque seul ne révèle rien ; les clés seules non plus.
