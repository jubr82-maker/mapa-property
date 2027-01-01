# Changer les clés et mots de passe (07/12/2026)

Ce document liste **tous** les secrets du site, par leur nom seulement. Aucune valeur n'est écrite ici et aucune ne doit l'être.

## Règles

1. Une valeur changée dans Vercel ne sert qu'au **déploiement suivant**. Toujours redéployer après un changement.
2. Ordre sûr, pour ne jamais couper le site : **créer la nouvelle clé, la mettre dans Vercel, redéployer, vérifier, puis supprimer l'ancienne**. En cas de vol avéré, supprimer l'ancienne tout de suite, même si le site se coupe quelques minutes.
3. Les mots de passe et clés vivent dans le gestionnaire de mots de passe, jamais dans un e-mail, un message ou un fichier du dépôt.
4. Dans Vercel, environnement **Production**. `SUPABASE_SERVICE_ROLE_KEY` reste volontairement absente de l'environnement Preview.
5. Le fichier `.env.local` du Mac contient aussi des clés : le mettre à jour en même temps.

## Quand changer

- **Tout de suite** : vol ou perte d'un ordinateur, compte piraté, clé vue par quelqu'un d'autre, départ d'une personne qui avait accès.
- **Une fois par an** : les clés des tableaux 1 et 2, sauf `BACKUP_ENCRYPTION_KEY` et `FIELD_ENCRYPTION_KEY` (voir leur section).

## 0. Les comptes d'abord

Une clé neuve ne sert à rien si le compte qui la délivre est aux mains d'un pirate. Dans cet ordre :

| Compte | Pourquoi dans cet ordre | Où |
|---|---|---|
| Boîte e-mail de récupération | elle permet de réinitialiser tous les autres comptes | le fournisseur de la boîte |
| IONOS | e-mails de l'agence | ionos, Mon compte, Sécurité |
| Gandi | nom de domaine : qui le tient peut détourner le site et les e-mails | Gandi, réglages du compte, sécurité |
| GitHub | le code du site | Settings, Password and authentication, puis Sessions |
| Vercel | le site et toutes les variables | Account Settings, Authentication, puis Tokens |
| Supabase | la base des clients | Account, Security, puis Access Tokens |
| Cloudflare | anti-robots, vidéos et sauvegardes | My Profile, Authentication, puis Sessions et API Tokens |
| Anthropic, Google Cloud, Apimo | services annexes | chaque compte |

Pour chacun : nouveau mot de passe long et unique, double authentification avec une application (pas par SMS), fermer toutes les autres sessions, supprimer les jetons inconnus.

## 1. Clés qui donnent accès aux données (les plus graves)

Les changer dans l'ordre du tableau.

| Nom | À quoi elle sert | Où la changer | Effet |
|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | accès complet à la base, réservé au serveur | Supabase, Project Settings, API Keys | aucune coupure si l'ancienne reste active jusqu'au redéploiement |
| `SUPABASE_DB_URL` | connexion directe à la base, sauvegarde manuelle depuis le Mac | Supabase, Project Settings, Database, Reset database password | le site n'utilise pas ce mot de passe ; mettre à jour `.env.local` |
| `R2_BACKUP_ACCESS_KEY_ID`, `R2_BACKUP_SECRET_ACCESS_KEY` | lecture et écriture des sauvegardes | Cloudflare, R2, Manage R2 API Tokens (jeton limité au bucket des sauvegardes) | lancer une sauvegarde depuis Santé du site pour vérifier |
| `BACKUP_ENCRYPTION_KEY` | chiffre les sauvegardes | générée sur le Mac, voir plus bas | **les anciennes sauvegardes gardent l'ancienne clé** |
| `FIELD_ENCRYPTION_KEY` | chiffre les données des clients : demandes du site, mandats, recherches, contacts, affaires, dossiers KYC et alertes | générée sur le Mac, voir plus bas | **ne pas la changer : tout deviendrait illisible, lire la section** |
| `KYC_OFFLINE_KEY` | chiffre la copie mensuelle hors ligne des pièces KYC ; différente des deux autres clés de chiffrement | générée et gardée sur le Mac ; le site n'en a pas besoin | les anciennes copies ne se relisent qu'avec l'ancienne clé : la garder |
| `IONOS_IMAP_PASSWORD` | mot de passe de la boîte où le site dépose les brouillons et la copie des envois | IONOS, E-mail, la boîte, mot de passe ; puis Vercel et redéploiement | brouillons et copies s'arrêtent tant que les deux valeurs diffèrent ; les e-mails partent toujours. Si c'est la même boîte que `SMTP_USER`, `SMTP_PASSWORD` change aussi |
| `SMTP_PASSWORD` | envoi des e-mails au nom de l'agence | IONOS, E-mail, boîte d'envoi, mot de passe | les e-mails s'arrêtent entre IONOS et le redéploiement ; les demandes restent enregistrées |
| `CRON_SECRET` | lance les tâches de nuit, dont la sauvegarde | nouvelle valeur aléatoire dans Vercel (`openssl rand -hex 32`) | faire le changement en journée, hors des tâches de nuit |
| `REVALIDATE_SECRET` | rafraîchit des pages depuis le Mac | idem | aucun |
| `ALERTES_CRON_SECRET` | rappels des alertes de sécurité appelés par Supabase | nouvelle valeur aléatoire de 32 caractères au moins, dans Vercel ET dans le coffre Vault de Supabase (`alertes_cron_secret`) | les rappels s'arrêtent tant que les deux valeurs diffèrent |
| `VAPID_PRIVATE_KEY` (avec `VAPID_PUBLIC_KEY`) | signe les notifications du téléphone | `node scripts/generer-cles-vapid.mjs` sur le Mac, puis Vercel | chaque téléphone doit activer de nouveau les notifications |

## 2. Clés des services

| Nom | À quoi elle sert | Où la changer | Effet |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | Eléna, traduction, import, recherche | Anthropic Console, API Keys | Eléna répond par règles pendant le changement |
| `TURNSTILE_SECRET_KEY` (avec `NEXT_PUBLIC_TURNSTILE_SITE_KEY`) | anti-robots des formulaires et de la connexion admin | Cloudflare, Turnstile, le site, Rotate secret key | Cloudflare accepte l'ancien secret encore quelques heures si on le demande |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | vidéos du site | Cloudflare, R2, Manage R2 API Tokens | aucun |
| `GA4_SERVICE_ACCOUNT_KEY`, `GOOGLE_SERVICE_ACCOUNT_KEY` | lecture des statistiques et de Search Console | Google Cloud, IAM, Comptes de service, Clés | pages Trafic et contrôle Google vides pendant le changement |
| `PAGESPEED_API_KEY` | mesure de vitesse | Google Cloud, APIs, Identifiants | aucun |
| `APIMO_TOKEN` (avec `APIMO_PROVIDER_ID`, `APIMO_AGENCY_ID`) | ancienne liaison Apimo, en veille | compte Apimo | à supprimer avec Apimo |
| `INDEXNOW_KEY` | signale les pages à Bing | nouvelle valeur aléatoire | valeur publique par nature |
| `TRACKING_IP_SALT` | empreintes des visiteurs et des appareils de l'admin | nouvelle valeur aléatoire (`openssl rand -hex 32`) | voir plus bas |

## 3. Réglages non secrets

Rien à changer en cas de vol, mais ils doivent rester justes :

- Adresses et identifiants : `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SITE_URL`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`, `NEXT_PUBLIC_R2_PUBLIC_URL`, `R2_BACKUP_BUCKET`, `R2_BACKUP_JURISDICTION`, `GA4_PROPERTY_ID`, `NEXT_PUBLIC_GA4_MEASUREMENT_ID`, `APIMO_API_BASE`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `IONOS_IMAP_HOST` (serveur de la boîte des brouillons), `IONOS_IMAP_USER` (adresse de cette boîte).
- Interrupteurs, éteints quand ils sont vides, allumés à 1, pris en compte au déploiement suivant : `OUTLOOK_BROUILLONS_ACTIF` (dépôt des brouillons ; éteint : aucune connexion à la boîte), `OUTLOOK_COPIE_ENVOYES_ACTIF` (copie de chaque envoi dans « Éléments envoyés » ; éteint : pas de copie), `DONNEES_OFFICIELLES_ESTIMATEUR` (données officielles du marché pour l'estimateur ; aucune page ne les lit encore, l'allumer ne change rien).
- Clés publiques, visibles par tous : `NEXT_PUBLIC_SUPABASE_ANON_KEY` (la base la limite par ses règles d'accès), `NEXT_PUBLIC_CF_ANALYTICS_TOKEN`. La première se change avec la clé de service si Supabase le propose ensemble.
- Réglages : `MAPA_NOTIFICATION_EMAILS`, `MAPA_ALERTE_RELAIS_EMAIL` (adresse qui reçoit une alerte restée sans réponse pendant une heure), `EMAIL_RATE_LIMIT_PER_HOUR`, `CSP_STRICT`, `CONTROLE_SITE_BASE`, et sur le Mac `PG_DUMP_BIN`, `PSQL_BIN`, `MAPA_FICHIER_CLES` (chemin du fichier de clés que `pnpm test:security` compare au dépôt et au build ; vide : `$HOME/Coffre-MAPA/mapa.env`).
- Écrites à la main au moment de lancer un script, jamais gardées : `MAPA_CIBLE_URL` et `MAPA_CIBLE_CLE_SERVICE` (projet Supabase où remettre les fichiers d'une sauvegarde ; la deuxième est **secrète**, elle disparaît avec le projet d'essai) ; `RESTORE_DB_URL` (**secrète** : adresse, avec son mot de passe, de la base où restaurer une sauvegarde) ; `BASE`, `BASE_URL`, `AGENT`, `IGNORER_ROBOTS`, `MAX_PAGES`, `SLUG_BIEN`, `SLUG_BLOG`, `SLUG_VILLE` (réglages des scripts de mesure du site public).
- Calculée au build par `next.config.ts`, jamais écrite à la main : `LEGAL_DATES` (dates de mise à jour des pages juridiques, visibles par tous).
- Posées par les scripts de sauvegarde pour le seul programme qu'ils lancent, jamais écrites à la main : `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, `PGSSLMODE` et `PGPASSWORD` (**secrète** : elle vient de l'adresse de la base et disparaît avec le programme).

**Variables qui ne servent plus** (à supprimer de Vercel si elles existent encore) : toutes les `SENTRY_...`, `MISTRAL_API_KEY`, `GROQ_API_KEY`, `RESEND_API_KEY`, `SUPABASE_ACCESS_TOKEN`, `MAPA_PHONE`, `MAPA_EMAIL`, `MAPA_PHONE_FREDERIC`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`, `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID`.

Les deux jetons `CLOUDFLARE_API_TOKEN` et `VERCEL_API_TOKEN` donnent un accès large à leur compte : s'ils existent encore, les supprimer aussi chez Cloudflare et chez Vercel, pas seulement ici.

## 4. Les clés à part

### `BACKUP_ENCRYPTION_KEY`

Sans elle, une sauvegarde est illisible, même par vous. Pour la changer :

1. Garder l'ancienne dans le gestionnaire, nommée « MAPA, clé des sauvegardes jusqu'au [date] ».
2. Générer la nouvelle et l'enregistrer en suivant `docs/sauvegarde.md`, mise en place, points 3 à 5.
3. Lancer une sauvegarde, puis `scripts/restauration/verifier-sauvegarde.mjs`.
4. Supprimer l'ancienne du gestionnaire 31 jours plus tard, quand plus aucune sauvegarde n'en dépend.

Si la clé ET les clés R2 ont été volées ensemble : supprimer aussi les anciennes sauvegardes de R2, après en avoir fait une nouvelle et l'avoir vérifiée.

### `FIELD_ENCRYPTION_KEY`

C'est la clé la plus importante du site. **Sans elle, les données des clients sont perdues**, même avec une sauvegarde. Elle protège les noms, e-mails, téléphones, adresses, messages et pièces d'identité de ces tables :

- demandes du site : `leads`, `estimation_requests`, `offmarket_requests`, `nda_requests`, `arcova_waitlist` ;
- mandats et recherches : `mandats`, `property_search_private` ;
- contacts et affaires : `crm_contacts`, `crm_affaires`, `crm_historique`, `crm_demandes`, `crm_controles_manuels`, `crm_imports`, `crm_vues_contacts`, `rendez_vous` ;
- conformité : `kyc_dossiers`, `kyc_alertes`, `registre_incidents_donnees`, `registre_demandes_autorites`, et les pièces déposées dans l'espace « conformite » ;
- d'autres textes protégés, dont les tâches de l'admin.

Elle sert aussi à calculer les empreintes qui retrouvent un client par son e-mail ou son téléphone, et repèrent les doublons.

- **Ne jamais la changer.** Une nouvelle valeur rend tout ce qui est écrit au-dessus illisible (« Donnée chiffrée illisible ») et fait rater la recherche des clients. Rien n'est perdu tant que l'ancienne clé existe : la remettre suffit.
- Les quatre scripts `scripts/chiffrer-*.mts` chiffrent d'anciennes données encore en clair, avec la clé chargée sur le Mac. Ils essaient d'abord cette clé sur des valeurs déjà chiffrées de la base et s'arrêtent, sans rien écrire, si elle n'est pas celle du site. S'il n'y a encore aucune valeur chiffrée, ils s'arrêtent aussi et disent quoi faire. L'option `--sans-temoin` passe outre : seulement après avoir comparé soi-même la clé avec celle de Vercel.
- Aucun script ne sait rechiffrer les données avec une nouvelle clé. Il faudrait l'écrire et l'essayer sur une copie avant de toucher à la variable.
- En cas de vol de la clé : seule, elle ne sert à rien sans un accès à la base ou à une sauvegarde. Changer d'abord `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` et les clés des sauvegardes, puis demander le script de rechiffrement.
- Garder la clé dans le gestionnaire de mots de passe **et** sur papier dans un coffre. Les sauvegardes contiennent ces champs chiffrés : sans la clé, une restauration ne les relit pas.

### `SUPABASE_SERVICE_ROLE_KEY`

En plus de l'accès à la base, elle signe les images de l'import d'annonces, et elle remplace `TRACKING_IP_SALT` si ce sel est absent. Rien n'est perdu quand elle change, mais le jour du changement :

- une image d'annonce collée dans l'import et pas encore téléchargée est refusée : recommencer l'import de cette annonce ;
- si `TRACKING_IP_SALT` est absente, toutes les empreintes changent aussi, celles des visiteurs comme celles des appareils de l'admin : voir la section suivante. Pour l'éviter, garder `TRACKING_IP_SALT` remplie dans Vercel.

### `TRACKING_IP_SALT`

La changer ne casse rien, mais le jour du changement :

- un visiteur déjà compté peut être compté une deuxième fois ;
- chaque appareil de l'admin redevient « nouveau » : un bandeau rouge et un e-mail par appareil, une fois ;
- une session de l'admin ouverte peut demander de se reconnecter une fois : le cookie d'activité est signé avec ce sel ;
- les blocages de connexion en cours sont oubliés.

## 5. Tout changer d'un coup, sans couper le site

1. Sauvegarde manuelle et vérification.
2. Comptes du tableau 0.
3. Nouvelles clés du tableau 1 puis du tableau 2, **sans supprimer les anciennes**, mises dans Vercel (sauf `SMTP_PASSWORD`).
4. Redéployer. Vérifier : accueil, une fiche de bien, connexion à l'admin, page Leads, « Lancer une sauvegarde maintenant ».
5. `SMTP_PASSWORD` : changer dans IONOS, puis Vercel, puis redéployer, puis « Envoyer un e-mail de test ».
6. Supprimer toutes les anciennes clés chez chaque fournisseur.
7. Admin, page Sécurité : « Déconnecter tous les appareils », puis se reconnecter.
8. Mettre `.env.local` à jour sur le Mac et noter la date dans `docs/journal-projet.md`.
