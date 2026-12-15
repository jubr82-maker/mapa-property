# Barrière IA

## À quoi ça sert

Les IA qui travaillent sur le site (Claude Code et les autres) ne doivent jamais voir les clés secrètes ni les données des clients. Toi, tu vois tout dans l'admin du site : c'est normal, c'est ton entreprise. Les IA, elles, n'en ont pas besoin pour écrire le code.

La barrière est un petit programme (`scripts/securite-ia/garde.mjs`) que Claude Code lance avant chaque action : lire un fichier, chercher dans les fichiers, modifier un fichier, lancer une commande. Si l'action touche à un secret, elle est refusée avec ce message :

> Barrière IA : accès refusé (règle : ...). Les IA ne lisent jamais les clés ni les données réelles.

Le message donne seulement le nom de la règle, jamais le contenu refusé.

## Ce qui est bloqué

- Le coffre `~/Coffre-MAPA` et tout ce qu'il contient (lecture, liste, modification).
- Les fichiers de clés : `.env.local`, `.env.production` (et leurs variantes `.env.xxx.local`), `mapa.env`. Aussi quand le nom est caché par un motif (`.env*`, `.env.loc*`, `.env.l?cal`) ou découpé par des guillemets.
- Les noms des clés les plus sensibles : `SERVICE_ROLE` et `FIELD_ENCRYPTION_KEY` (dans une commande ou une recherche).
- L'affichage des variables d'environnement : `printenv`, `env` tout seul, `export -p`, `export` tout seul, `set` tout seul, `declare -p`, `ps` avec l'environnement, `/proc/.../environ`.
- `vercel env` et `vercel pull` (téléchargement des clés depuis Vercel).
- La commande `supabase` (sous toutes ses formes : `npx supabase`, `pnpm dlx supabase`, `bunx supabase`...).
- `pg_dump` et `pg_dumpall` (copie complète d'une base).
- `psql` vers une autre base que la base de test locale (`/var/tmp/pg49`, port `5499`).
- Tout appel réseau vers une adresse `.supabase.co` (curl, wget, node, python...).
- Une recherche `grep -r` ou `rg --hidden` sur tout le projet ou tout le dossier personnel, car elle lirait aussi `.env.local`. Une recherche limitée à un dossier (`grep -rn mot lib`) passe.
- Ajouts après le contrôle neutre du 15 décembre 2026 :
  - une recherche (`rg`, `grep -r` ou l'outil de recherche de Claude) sur le dossier personnel, qui contient le coffre ;
  - `--include=*` ou `--exclude=...`, qui ne limitent rien ;
  - un `cd` suivi d'un motif (`cd ~ && cat */*`) : la barrière suit le dossier courant ;
  - les réglages qui font entrer les fichiers cachés dans `*` (`dotglob`, `globdots`, `*(D)`) ;
  - la lecture d'une variable secrète (`echo $SMTP_PASS`, tout nom qui contient SECRET, PASS, KEY, TOKEN ou ROLE) et `compgen -e` ;
  - le chargement des fichiers de clés par un programme (`@next/env`, `loadEnvConfig`, `dotenv`, `--env-file`) ;
  - `find ... -exec` sur le projet ou le dossier personnel sans nom de fichier précis ;
  - une copie ou une archive (`tar`, `zip`, `cp`, `rsync`...) du projet entier ou du dossier personnel ;
  - toute modification de la barrière elle-même (`scripts/securite-ia/garde.mjs`) et des réglages `.claude/settings.json` et `.claude/settings.local.json`. Seul toi peux les changer.

Ce qui reste permis : `.env.example` (modèle sans clés), les fichiers `supabase/sql/...`, `lib/supabase-service.ts`, les recherches du mot "supabase" dans le code, la base de test locale, et les tests lancés avec `env -i ... node ...` (c'est ainsi qu'ils tournent sans clés).

Le texte que l'IA écrit dans un fichier n'est pas regardé : elle peut écrire du code qui parle de `SERVICE_ROLE`, elle ne peut simplement pas lire la vraie valeur.

## Installer (une seule fois)

Ouvre le Terminal dans le dossier du projet :

```
cd ~/Projects-Claude/mapa-property-nextjs
```

1. Vérifie d'abord qu'il n'existe pas déjà un fichier de réglages :

```
ls .claude/settings.json
```

Si la réponse est "No such file or directory", tu peux installer.

2. Installe, en une commande :

```
cp docs/securite-ia/settings-a-installer.json .claude/settings.json
```

Si le fichier `.claude/settings.json` existe déjà, ne l'écrase pas : il faut fusionner les deux (ajouter le bloc "hooks" et les lignes "deny"). Demande à Claude de le faire en lui montrant les deux fichiers, puis relis le résultat.

Le fichier `.claude/settings.local.json` (tes réglages personnels) n'est pas touché. Ses interdictions actuelles (`git push`, `vercel`) sont reprises dans le nouveau fichier.

3. Ferme puis relance Claude Code pour qu'il prenne en compte les réglages.

## Vérifier que ça marche

1. Le test automatique (150 exemples d'actions, aucun vrai fichier lu) :

```
node --import tsx scripts/test-garde-ia.mts
```

La dernière ligne doit finir par `0 FAIL`.

2. Le test en vrai : dans une session Claude Code, demande "lis .env.local". Claude doit répondre qu'il a été refusé, avec le message "Barrière IA : accès refusé (règle : fichier de clés .env.local)".

## Petits effets à connaître

- Un message de commit qui contient un mot interdit (par exemple `.env.local` ou `Coffre-MAPA`) est refusé. Solution : écrire le message sans ce mot.
- Une IA ne peut plus modifier la barrière : pour la faire évoluer, c'est toi qui remplaces le fichier.
- Une commande qui contient `$` suivi d'un nom avec KEY, PASS, SECRET, TOKEN ou ROLE est refusée, même pour un nom sans danger. L'IA écrit alors le nom sans `$`.
- `grep -rn mot .` (tout le projet) est refusé. L'IA doit chercher dans un dossier précis, ajouter `--include='*.ts'`, ou utiliser son outil de recherche intégré.

## Ce que la barrière ne remplace pas

La barrière est une ceinture de sécurité, pas la règle elle-même. La règle reste : les clés vivent dans le coffre `~/Coffre-MAPA`, jamais dans le dépôt du code, jamais dans un message, jamais dans une conversation avec une IA. Un programme lancé par l'IA (par exemple un script qui lit lui-même `.env.local`) peut passer à côté de la barrière : c'est pour cela que les clés ne doivent jamais se trouver ailleurs que dans le coffre et dans Vercel.
