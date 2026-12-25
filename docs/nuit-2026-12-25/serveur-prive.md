# Quitter Supabase pour un serveur privé : ce que cela demande

Une page, sans hébergeur recommandé. Les chiffres viennent du code de cette branche (VÉRIFIÉ par recherche dans `app`, `lib` et `supabase`, le 25/12/2026).

## Ce qui dépend aujourd'hui de Supabase

| Élément | Ce que le site en fait | Remplacement nécessaire |
|---|---|---|
| Base PostgreSQL | Environ 100 fichiers du code la lisent ou l'écrivent avec la clé du serveur | Un PostgreSQL géré par nous, avec mises à jour, surveillance et accès réseau fermé |
| Accès à la base par le web (`supabase-js`) | Toutes les lectures et écritures passent par cette couche | La même couche en version libre (PostgREST), sinon chaque requête est à réécrire |
| Droits par ligne (RLS) | 41 fichiers SQL créent des règles d'accès | Les règles sont standard, mais les rôles `anon`, `authenticated` et le rôle du serveur sont à recréer à l'identique |
| Connexion à l'admin | Mot de passe, double authentification, Passkeys, réinitialisation, liste des sessions | Un service de connexion complet. C'est la partie la plus risquée |
| Fichiers | Photos des biens, documents, pièces KYC, liens signés à durée limitée | Un stockage de fichiers privé avec liens signés ; toutes les adresses de photos sont à réécrire |
| Fonctions de la base | 10 fonctions appelées par le site (limites de débit, journal inaltérable, préférences d'e-mail, verrous) | À recréer telles quelles, avec les mêmes droits |
| Tâches répétées | `pg_cron`, `pg_net` et le coffre Vault pour les rappels d'alerte (SQL 64) | Une tâche planifiée du serveur et un coffre de secrets |
| Sauvegardes | Copie chiffrée chaque nuit chez Cloudflare R2, en plus de celles de Supabase | La copie R2 peut rester ; la restauration à une heure précise est à construire |

## Ce qui ne dépend pas de Supabase

Le site lui-même (Vercel), les vidéos et les sauvegardes (Cloudflare R2), les e-mails (IONOS) et les IA (Anthropic). Changer la base ne change donc rien aux données envoyées à ces prestataires.

## Les risques

1. **Sécurité.** Aujourd'hui, Supabase corrige les failles, surveille et sauvegarde. Sur un serveur privé, c'est à nous, de jour comme de nuit. Un serveur mal tenu est plus dangereux que la situation actuelle.
2. **Perte de l'accès admin.** Les Passkeys et les codes de double authentification ne se transfèrent probablement pas : chaque appareil serait à inscrire de nouveau. NON VÉRIFIÉ.
3. **Droits oubliés.** Une seule règle d'accès non recopiée peut rendre une table lisible par tous. L'audit des règles est à refaire avant l'ouverture.
4. **Données illisibles.** Les champs chiffrés ne se lisent qu'avec la même clé. Elle doit suivre la base, par un autre chemin.
5. **Coupure.** Il faut figer les écritures pendant la copie, puis vérifier le nombre de lignes et les fichiers un par un.
6. **Dépendance à une personne.** Il faut quelqu'un qui sache réparer le serveur quand Julien est absent.

## Avant de décider

- Relever la région actuelle du projet Supabase : si elle est déjà dans l'Union européenne, le gain porte sur le droit applicable au prestataire, pas sur le lieu des données. NON VÉRIFIÉ : cette information se lit dans le tableau de bord, que je n'ouvre pas.
- Demander à l'avocat si le contrat et les garanties actuelles suffisent. C'est peut-être la réponse la plus simple.
- Si le projet est lancé : d'abord une copie d'essai avec des données fausses, puis une restauration complète chronométrée, et seulement ensuite la vraie bascule.
