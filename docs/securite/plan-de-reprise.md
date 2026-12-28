# Plan de reprise : que faire en cas de problème grave (07/12/2026)

À imprimer et à garder hors de l'ordinateur. Aucune valeur secrète ici.

## Avant tout : trois réflexes

1. **Ne rien effacer.** Les traces servent à comprendre et à prouver.
2. **Noter l'heure** de chaque constat et de chaque action, sur papier.
3. **Agir depuis un appareil sain.** Si l'ordinateur est suspect, utiliser un autre appareil et une autre connexion.

## Qui appeler

| Qui | Quand | Où trouver le contact |
|---|---|---|
| L'autre associé de l'agence | toujours, tout de suite | téléphone personnel, à noter ici à la main : ____________ |
| CIRCL (centre luxembourgeois de réponse aux incidents informatiques) | piratage, vol de données, demande de rançon | circl.lu, rubrique pour signaler un incident |
| CNPD (protection des données du Luxembourg) | des données de clients ont pu être vues, perdues ou modifiées | cnpd.public.lu, notification d'une violation de données |
| Police grand-ducale | vol, chantage, usurpation | commissariat ou police.lu |
| Avocat et assurance | fuite de données, perte d'argent | à noter ici à la main : ____________ |
| Support Supabase, Vercel, Cloudflare, GitHub, IONOS, Gandi | compte volé ou bloqué | depuis le site officiel, jamais depuis un lien reçu par e-mail |

**Délai légal.** Une fuite de données personnelles se déclare à la CNPD **dans les 72 heures** après l'avoir découverte, sauf si elle ne présente pas de risque pour les personnes. Si le risque est élevé, les personnes concernées doivent aussi être prévenues. En cas de doute, demander à la CNPD ou à l'avocat avant la fin du délai.

## Où regarder en premier

- Admin, **Connexions** : une connexion, un pays ou un appareil inconnu.
- Admin, **Journal de sécurité** : des exports ou des suppressions que vous n'avez pas faits. Filtrer, puis exporter en PDF : c'est la pièce pour le contrôle.
- Admin, **Santé du site** : la dernière sauvegarde réussie.
- Vercel, Deployments : un déploiement que vous n'avez pas lancé.
- GitHub, Commits : une modification inconnue.

---

## Cas 1 : le site est piraté

Signes : page modifiée, publicité ou redirection, alerte Google, bandeau rouge de consultation massive, connexion inconnue.

1. Admin, page Sécurité : **Déconnecter tous les appareils**. L'admin se ferme tout de suite partout. Limite : une clé de session déjà copiée par un pirate peut encore servir directement auprès de Supabase jusqu'à son expiration (réglage « JWT expiry » de Supabase, une heure par défaut). En cas de vol certain, faire aussi l'étape 3 et la partie 1 de `rotation-des-cles.md` sans attendre.
2. Faire une capture d'écran des pages Connexions et Journal de sécurité. Exporter le journal en PDF.
3. Supabase, Authentication, Users : vérifier qu'il n'y a que les comptes connus. Supprimer tout inconnu, changer le mot de passe du compte admin.
4. Vercel, Deployments : choisir le dernier déploiement sain, menu « Instant Rollback » (ou « Promote to Production »). Le site public redevient sain en une minute. Les données ne bougent pas.
5. Si l'attaque continue (le site est noyé sous les visites) : Vercel, le projet, Firewall, activer le mode de défense contre les attaques (« Attack Mode »). Le site ne passe pas par le pare-feu de Cloudflare.
6. Changer les clés : `rotation-des-cles.md`, partie 0 puis parties 1 et 2, dans l'ordre. Le vol étant probable, supprimer les anciennes clés sans attendre.
7. Vérifier les données : comparer le nombre de lignes de la dernière sauvegarde avec l'admin (`scripts/restauration/verifier-sauvegarde.mjs`). Des lignes manquent : passer au cas 2.
8. Chercher la porte d'entrée (code, clé, compte) et la fermer AVANT de remettre en ligne une nouvelle version.
9. Décider de la déclaration à la CNPD (72 heures).

## Cas 2 : la base est effacée ou abîmée

La sauvegarde de la nuit contient toutes les tables. Au pire, une journée de données est perdue. Les e-mails reçus à chaque demande permettent de ressaisir les demandes de la journée.

1. **Stopper les dégâts.** Vercel, Settings, Cron Jobs : désactiver les tâches. Sans cela, la sauvegarde de la nuit suivante copierait la base abîmée. Les 30 derniers jours restent gardés.
2. Changer `SUPABASE_SERVICE_ROLE_KEY` et le mot de passe de la base si l'effacement n'est pas une erreur de votre part.
3. Vérifier la dernière sauvegarde saine : `node --import tsx scripts/restauration/verifier-sauvegarde.mjs` (ajouter `--key` pour choisir une autre nuit).
4. Créer un **nouveau projet Supabase vide**, région Stockholm (eu-north-1). Ne jamais restaurer par dessus la base abîmée : elle sert encore de preuve.
5. **Avant** de restaurer, recréer dans ce projet chaque compte de l'admin avec la même adresse e-mail (Authentication, Users). Les mots de passe ne sont pas dans la sauvegarde.
6. Suivre `docs/sauvegarde.md`, « Restaurer une sauvegarde », cas « Dans un projet vide ». Une sauvegarde qui finit par `structure=complete` ramène tables, lignes, fonctions, vues, déclencheurs, droits et règles : aucun autre SQL à lancer. Sinon, suivre « Ancienne sauvegarde ».
   Ne pas essayer de reconstruire la base en relançant tous les SQL du projet : plusieurs anciens fichiers s'arrêtent en erreur, et les premières tables n'ont pas de fichier de création. La structure vient de la sauvegarde (SQL 80b), pas des SQL.
7. Remettre les photos et documents depuis la copie de nuit : même page, « Remettre les photos et documents ». Les vidéos viennent de la copie mensuelle sur disque. Puis « Refaire les effacements de personnes », même page : une personne effacée ne doit pas revenir.
8. Contrôler : relancer `45_securite.sql` et `80_fermer_lecture_documents.sql`, OK partout. Se connecter à l'admin et remettre la double authentification.
9. Vercel : changer `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, puis redéployer. L'adresse Supabase est aussi écrite dans `lib/image-hosts.ts` : la changer dans le code.
10. Vérifier le site, l'admin, un formulaire, puis réactiver les tâches de nuit.

Si une seule table est touchée : ne pas tout restaurer. Produire le SQL dans un fichier hors du projet (`--sql-out ~/restauration.sql`), reprendre seulement la table, supprimer le fichier ensuite.

## Cas 3 : un compte est volé

Commun à tous : depuis un appareil sain, changer le mot de passe, remettre la double authentification, fermer toutes les sessions, supprimer les jetons et membres inconnus. Si l'accès est perdu, passer par le support officiel. **Vérifier d'abord la boîte e-mail de récupération.**

### GitHub
1. Settings, Sessions, puis Applications et Personal access tokens : tout retirer.
2. Le dépôt, Settings, Collaborators et Deploy keys : retirer tout inconnu.
3. Commits et branches : comparer avec le dossier du Mac et les bundles de `~/Backups-MAPA`. En cas de modification, repartir d'un bundle.
4. Le code ne contient pas de secret (vérifié à chaque test). Ne changer les clés que si un déploiement suspect a eu lieu.

### Vercel
1. Account, Tokens et Team, Members : tout retirer sauf vous.
2. Deployments : revenir au dernier déploiement sain.
3. **Considérer toutes les variables comme lues** : changer toutes les clés (`rotation-des-cles.md`, parties 1 et 2).
4. Settings, Domains : vérifier que mapaproperty.lu pointe toujours vers le projet.

### Supabase
1. Account, Access Tokens et Organization, Team : tout retirer sauf vous.
2. Changer `SUPABASE_SERVICE_ROLE_KEY` et le mot de passe de la base.
3. Exécuter la requête de contrôle de `45_securite.sql` : aucune table ne doit afficher « À CORRIGER ».
4. **Considérer les données clients comme vues** : déclaration CNPD sous 72 heures.

### Cloudflare
1. Profile, API Tokens et Sessions : tout retirer. Account, Members : vous seulement.
2. R2 : vérifier que le bucket des sauvegardes est privé et complet, changer les clés R2. Les sauvegardes de nuit sont chiffrées : sans `BACKUP_ENCRYPTION_KEY`, elles sont illisibles.
3. Turnstile : changer le secret.
4. D'après la page Réglages de l'admin, Cloudflare ne gère ni le DNS ni le pare-feu du site. Si ce n'est plus vrai, appliquer aussi les étapes de Gandi ci-dessous.

### Gandi (nom de domaine)
1. Sécurité du compte : fermer les sessions, supprimer les clés et les membres inconnus.
2. Vérifier que le domaine mapaproperty.lu est toujours verrouillé contre le transfert et que l'adresse du titulaire n'a pas changé.
3. DNS : comparer chaque ligne avec la dernière capture. Un pirate peut y détourner le site ou les e-mails.
4. Si le DNS a été modifié : remettre les lignes, puis changer le mot de passe des boîtes e-mail, car des messages ont pu être lus.

### IONOS
1. Changer le mot de passe du compte, puis celui de **chaque** boîte.
2. Dans chaque boîte, vérifier les règles de transfert et de suppression : un pirate s'en sert pour lire les messages en cachette.
3. Mettre le nouveau mot de passe d'envoi dans Vercel (`SMTP_PASSWORD`), redéployer, « Envoyer un e-mail de test ».
4. Prévenir les clients en cours de vente par téléphone : **aucun changement de compte bancaire ne se fait par e-mail**. C'est la fraude la plus fréquente dans l'immobilier.

## Cas 4 : un ordinateur ou un téléphone est perdu ou volé

1. Depuis un autre appareil, iCloud ou Localiser : **verrouiller**, puis effacer à distance si l'appareil ne revient pas.
2. Admin, page Sécurité : **Déconnecter tous les appareils**.
3. Admin, page Sécurité : supprimer la Passkey et l'appareil de double authentification concernés. Utiliser l'appareil de secours pour se connecter.
4. Changer le mot de passe principal du gestionnaire de mots de passe.
5. Fermer les sessions GitHub, Vercel, Supabase, Cloudflare, IONOS et Gandi (partie 0 de `rotation-des-cles.md`).
6. Si c'est le Mac de travail : son fichier `.env.local` contient des clés. Les changer toutes, parties 1 et 2. Si le disque était chiffré (FileVault) et l'ordinateur éteint ou verrouillé, le risque est faible, mais on les change quand même.
7. Reprendre le travail : nouveau Mac, `git clone` depuis GitHub ou depuis un bundle, `.env.local` refait depuis le gestionnaire.
8. Porter plainte. Décider de la déclaration à la CNPD si l'appareil contenait des données de clients non chiffrées.

## À préparer maintenant (une heure, une seule fois)

- [ ] Un **appareil de double authentification de secours** inscrit dans l'admin, rangé ailleurs.
- [ ] Double authentification active sur GitHub, Vercel, Supabase, Cloudflare, IONOS et Gandi, codes de secours imprimés et au coffre.
- [ ] `BACKUP_ENCRYPTION_KEY` et `FIELD_ENCRYPTION_KEY` dans le gestionnaire et sur papier au coffre.
- [ ] FileVault actif sur chaque Mac.
- [ ] Une capture des lignes DNS du domaine (chez Gandi, ou là où Gandi renvoie le DNS).
- [ ] SQL 80b lancé, et une sauvegarde qui finit par `structure=complete`.
- [ ] Copie mensuelle des vidéos (bucket R2 public) sur un disque externe.
- [ ] Le 1er de chaque mois : `verifier-sauvegarde.mjs`, puis `restaurer-fichiers.mts --verifier` (docs/sauvegarde.md).
- [ ] Tout de suite, puis une fois par an : restaurer une sauvegarde et les fichiers dans un projet Supabase vide, pour de vrai, puis supprimer ce projet. Tant que cet essai n'est pas fait, la restauration n'est pas prouvée.
- [ ] Les deux lignes à remplir à la main dans « Qui appeler ».
