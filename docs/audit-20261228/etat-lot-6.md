# État du lot 6 (accès, stockage, sauvegarde)

Vague 1 : E1, E2 et E3, avec E4, E5 et E8 dans le mouvement d'E1, et D36 dans celui d'E3.

| Défaut | État | Preuve |
|---|---|---|
| E1 | PRÉPARÉ POUR JULIEN | SQL `supabase/manual/80_fermer_lecture_documents.sql`, à lancer tout de suite. `scripts/test-audit-6-stockage.mts` relit tous les SQL dans l'ordre : en échec sans le SQL 80 (« documents_storage_public_read : documents »), réussi avec. Aucun écran ne casse : la page Documents et l'effacement passent par la clé du serveur, l'ajout par la règle de l'admin, gardée |
| E2 | CORRIGÉ | `lib/backup/fichiers.ts`, lancé chaque nuit après la base : tous les espaces Supabase, chiffrés, seulement ce qui change, reprise la nuit suivante, arrêt à 180 s, alerte avec la cause, variable absente = alerte sans panne. Remise en place : `scripts/restauration/restaurer-fichiers.mts`. Onze essais « E2 » dans `scripts/test-audit-6-stockage.mts` (avant : aucun code de copie n'existait). La vraie copie et la vraie remise en place restent à prouver par Julien |
| E3 | PRÉPARÉ POUR JULIEN | Code corrigé : `scripts/restore-backup.mjs` (base vide, ou base préparée avec `--donnees-seulement` ; une erreur annule tout). SQL à lancer : `supabase/manual/80b_catalogue_de_sauvegarde_complet.sql`, sans lui les fonctions, vues, déclencheurs, types et droits ne sont pas sauvegardés. `scripts/test-audit-6-restauration.mts` exécute le SQL produit sur une fausse base : 15 échecs sur 16 avec l'ancien code (« type "etat_bien" does not exist »), 16 réussis après. Mode d'emploi : `docs/sauvegarde.md` et `docs/securite/plan-de-reprise.md`. NON PROUVÉ : le SQL 80b lui-même et une vraie restauration, jamais exécutés ; seul l'essai de Julien dans un projet Supabase vide le prouvera |
| D36 | CORRIGÉ | `scripts/restore-backup.mjs` n'ouvre plus de fichier de clés à l'import. Même contrôle, en échec avant. Chaîne d'imports relue, puis `test-backup` (13 réussis) et `test-etape1-sauvegarde` (8 réussis) relancés |
| E4 | CORRIGÉ | `lib/security/controle-fuite.ts` regarde chaque jour `conformite`, `documents` et `offmarket-photos` ; un espace sans réponse donne orange. `test-audit-6-stockage` et `test-audit-6-fuites`, en échec avant |
| E5 | CORRIGÉ | `supabase/manual/execution/02_bloc_A.sql` : une lecture ouverte d'un espace privé, ou sans espace, donne « A FAIRE » et plus « INFO ». Même contrôle |
| E8 | CORRIGÉ | Le site ne crée plus aucun lien signé (voir E7), donc plus aucun repli sur l'adresse permanente. Même contrôle |
| D19, I128 | DOUBLON DE E8 | |
| C1 | CORRIGÉ | Cookies d'activité et de Passkey signés (`lib/admin/signed-cookies.ts`), date future refusée, session déjà inactive jamais renouvelée. `scripts/test-audit-6-connexion.mts` exécute le vrai `proxy.ts` : 7 échecs avant, 10 réussis après. À la mise en ligne, une session ouverte depuis plus de 30 minutes demandera une seule fois de se reconnecter |
| C2 | CORRIGÉ | Même correction, même contrôle |
| F3 | CORRIGÉ, côté connexion | La connexion reste possible sans anti-robots, avec une alerte par e-mail et par jour (`lib/security/captcha-absent.ts`). Même contrôle. Le côté estimation est au lot 4 |
| A13 | CORRIGÉ | Une seule liste des tables, `lib/security/tables-base.mjs` : 130 tables privées environ, tables publiques avec leur raison. Une table créée par un SQL et classée nulle part fait échouer `test-audit-6-fuites` (54 oubliées trouvées avant) et `test-fuites` |
| A24 | CORRIGÉ | Même liste pour le contrôle de chaque jour. Un refus de droit (42501) est distingué d'une table vide. L'ajout anonyme reste au SQL du lot 4 (A5) |
| A43 | CORRIGÉ | Vert seulement si la base répond « refus » ou « vide ». Panne, erreur 500, clé refusée : orange avec le nom des tables ; table absente comptée à part. `test-audit-6-fuites`, 17 réussis |
| A50 | CORRIGÉ | `mapa_sales_agents` dans les deux contrôles |
| I145, I146 | CORRIGÉ | Une page, un script ou une adresse sensible non lus donnent orange, avec leur nom. Même contrôle |
| C19 | CORRIGÉ | `test-fuites` essaie un jeton faux et un jeton mal formé sur chaque page à jeton et sur `/l/`, et reconnaît `export { GET }`. Logique prouvée dans `test-audit-6-fuites`, script jamais lancé |
| H10 | CORRIGÉ | Une 404 est comptée à part, une 401 n'est un succès que si le corps dit 42501. Même preuve |
| D1 | CORRIGÉ | 15 noms, l'adresse Postgres avec mot de passe et le jeton de compte Supabase ajoutés à `lib/security/motifs-cles.mjs`. Liste fermée sur `.env.example`. `scripts/test-audit-6-cles.mts`, 10 réussis. Le motif a été écrit juste avant son contrôle ; avant, aucun de ces noms n'y figurait |
| D2 | CORRIGÉ | `cherche-cles.mjs` : nom contrôlé d'abord, toutes les variantes, tous les noms de l'historique, fichier illisible = échec, compte affiché. 5 échecs avant. Dépôt et historique entiers relus : aucune clé |
| D9 | CORRIGÉ | `test-fuites` utilise la liste de D1 |
| D10 | CORRIGÉ | Scripts de l'accueil, du contact, de l'estimation, de la connexion admin et d'une fiche de bien |
| D3 | CORRIGÉ | Six variables ajoutées à `rotation-des-cles.md`, noms seulement. `scripts/test-audit-6-documents.mts` : 7 échecs avant, 10 réussis après |
| D4 | CORRIGÉ | La section de la clé de chiffrement dit tout ce qu'elle protège. Même contrôle |
| D18 | CORRIGÉ pour le document | Le double usage de la clé de service est écrit. Séparer les usages dans le code : lots 3 et 4 (voir « Demandes ») |
| D25, D26, I39, I40 | CORRIGÉ | `.env.example` complet, variables mortes retirées. Même contrôle |
| D28 | CORRIGÉ | `README.md` ne nomme plus de service retiré ni de variable morte |
| D29 | CORRIGÉ, à lancer par Julien | `scripts/test-etape1-documents.mts` n'ouvre plus de fichier de clés ; il cherche des motifs de clés et les noms de la liste commune. Logique dans `scripts/securite/controle-documents.mjs`, prouvée par le même contrôle avec des clés inventées |
| C4 | CORRIGÉ | `scripts/security/gardes.mjs` cherche la garde dans chaque page, route et action ; l'inventaire finit en échec s'il en manque une. `scripts/test-audit-6-gardes.mts`, en échec avant, réussi après |
| C5 | CORRIGÉ pour test-security | Toutes les pages de l'admin sont demandées sans session, plus huit. L'exécution des pages dans `test-etape1-portes` est au lot 9 |
| C7 | CORRIGÉ pour test-security | Toute forme d'export inconnue, et tout « use server » dans une fonction, font échouer. Même contrôle |
| H13 | CORRIGÉ, à lancer par Julien | Nombres minimaux, tous les noms de clés, un gestionnaire illisible ou une partie non faite sont des échecs et plus des notes. Même contrôle ; `test-security` jamais lancé |
| D6, H14 | CORRIGÉ, à lancer par Julien | `test-tout` affiche chaque script réservé avec sa raison, exige 150 tests au moins, refuse un test qui ouvre un fichier de clés même par un import, et ne dit plus « tous ». `scripts/test-audit-6-tout.mts` : en échec avant (rien ne pouvait être importé sans tout lancer), 5 réussis après. `test-tout` jamais lancé |
| E16, I84 | CORRIGÉ | `lib/backup/export.ts` trie sur toute la clé et compare le nombre lu à celui de la base ; un écart fait échouer la sauvegarde. `scripts/test-audit-6-sauvegarde.mts` : 12 échecs avant, 13 réussis après |
| E20 | CORRIGÉ | Le fichier envoyé est relu et déchiffré avant toute suppression d'une ancienne sauvegarde ; une forte baisse de lignes est dite en tête de l'e-mail. Même contrôle |
| E21, E22 | CORRIGÉ | Une sauvegarde par jour gardée sur 30 jours, plus les cinq dernières ; la sauvegarde à la main ne retire que les siennes. Même contrôle |
| E23, D20 | CORRIGÉ | Le mot de passe de la base n'est plus dans la ligne de commande : variable `RESTORE_DB_URL`. Une adresse avec mot de passe tapée dans la commande est refusée. Même contrôle |
| E15 | CORRIGÉ | Aucune copie en clair dans un dossier de projet ; motifs exclus de git et de Vercel. Même contrôle |
| D11 | CORRIGÉ pour la sauvegarde | Codes seulement (`codeErreur`, `lib/security/safe-log.ts`). Le reste est dans `lib/pilotage` : voir « Demandes », lot 8 |
| D33 | CORRIGÉ pour la sauvegarde | Même correction. Le détail de PageSpeed dépend de `lib/pilotage/psi.ts`, lot 8 |
| E19 | CORRIGÉ | `docs/securite/plan-de-reprise.md` suit la vraie procédure |
| E39 | PRÉPARÉ POUR JULIEN | La structure complète arrive avec le SQL 80b (voir E3) |
| C24, A46 | PRÉPARÉ POUR JULIEN | SQL `supabase/manual/80c_vue_publique_off_market.sql`, à lancer dès que possible. Relu : la page affiche pays, ville, référence, textes, surfaces, chambres, salles de bain, énergie, vidéo et prix, jamais la composition d'un immeuble. La vue ne rend plus un montant que la page n'affiche pas (il restait aussi le prix exact à côté d'une fourchette), et la composition devient un nombre. `scripts/test-audit-6-sql.mts` calcule la vue en mémoire : 7 échecs sur 9 avant, 9 réussis après, prix à l'écran identique dans 108 cas. Le contenu de la vraie vue n'est pas prouvé : tableau de fin du SQL |
| A11 | PRÉPARÉ POUR JULIEN | Les deux copies oubliées sont dans `supabase/sql/48b_suppression_copies_anciennes.sql`. Déjà lancé ou non : le lancer. Même contrôle, et `test-etape1d-sql` mis à jour (liste exacte des dix copies) |
| A47 | CORRIGÉ | Le retour arrière du 18 septembre s'arrête à sa première ligne, ses ordres sont en commentaire. Même contrôle |
| A48 | CORRIGÉ | Le SQL 14 n'affiche plus que des nombres. Même contrôle |
| E6 | CORRIGÉ, reprise PRÉPARÉE POUR JULIEN | Un document déposé dans l'admin est chiffré avant le dépôt (`lib/documents/fichier-document.ts`, même clé et même format que les pièces KYC). Sans clé, rien n'est déposé et l'écran le dit. Les anciens fichiers restent lisibles : `scripts/chiffrer-documents.mts`, à lancer après la mise en ligne, essai d'abord. `scripts/test-audit-6-fichiers.mts` : 11 échecs sur 13 avant, 13 réussis après |
| E7 | CORRIGÉ | Un document s'ouvre par `app/api/admin/documents/[id]/route.ts` : session vérifiée, ligne au journal avant l'ouverture, journal en panne = refus, jamais en cache. Même contrôle |
| E26 | CORRIGÉ pour les documents | Ligne refusée = fichier retiré. Même contrôle. Pages de villes et blog : lot 8 ; pièces : lot 2 |
| E28 | CORRIGÉ | Une photo déposée est refaite sans sa position GPS, et le titre n'entre plus dans le journal. Même contrôle |
| E29 | CORRIGÉ | Word, Excel et PowerPoint reconnus par leur liste interne ; un ZIP quelconque renommé est refusé. Même contrôle |
| E14 | CORRIGÉ | `lib/images/video-position.ts` retire la position d'une vidéo sans la recoder ; position enregistrée au fil du temps ou fichier abîmé = refus. Même contrôle. Une vraie vidéo d'iPhone reste à essayer par Julien. Les vidéos déjà en ligne ne changent pas (voir « Décisions ») |
| E31, I112 | CORRIGÉ | Taille d'une photo HEIC lue avant de la déplier, même limite pour l'amélioration. Même contrôle. Les ZIP sont au lot 3 |
| E33, I69 | CORRIGÉ pour l'envoi | Limite annoncée 4 Mo, la vraie limite de l'hébergeur, refusée avec un motif ; envoi noté au journal. Même contrôle. L'ancienne vidéo remplacée : lot 8. Envoi direct vers R2 : voir « Décisions » |
| A31 | CORRIGÉ | `lib/security/journal.ts` : sans le SQL 45, un export est refusé comme pour toute autre panne du journal. `test-etape1-journal`, cas « SQL 45 absent », en échec avec l'ancien code |
| H36 | CORRIGÉ | Tous les codes du journal de sécurité ont un texte dans les trois langues, et le filtre propose contacts, imports et vidéos. `test-etape1-journal`, « libelles » |
| I148 | CORRIGÉ | `lib/security/rapport-quotidien.ts` : lecture ratée, nombre absent ou contrôle trop ancien (36 heures pour la fuite, 31 jours pour le site) donnent orange. `scripts/test-audit-6-rapport.mts` : en échec avant, 7 réussis après |
| I8, F19, D17 | CORRIGÉ | `app/api/health/route.ts` ne parle plus du stockage ; la version n'est donnée qu'à l'admin connecté. Même contrôle, en échec avant |
| I189, I190, I195, H32, I98 | CORRIGÉ pour le rapport | Une seule adresse du site, une seule protection HTML, un seul calcul du jour, dépense lue par pages. Même contrôle. Autres fichiers : lots 5 et 8 |
| F36 | PRÉPARÉ POUR JULIEN | SQL `supabase/manual/80d_rapports_de_securite_du_navigateur.sql` : table pleine, la ligne la plus rare est effacée. L'écran montre les plus fréquentes d'abord (fait). `test-audit-6-sql`. Regrouper les sous-domaines n'aiderait pas : un inconnu peut inventer n'importe quel nom |
| E24, E25 | PRÉPARÉ POUR JULIEN | SQL `supabase/manual/80e_limites_des_espaces_de_fichiers.sql`, à lancer APRÈS la mise en ligne. Même contrôle |
| C10, I75 | CORRIGÉ | Corps borné (413) sur les ventes, les textes, les réglages et les photos. `scripts/test-audit-6-routes.mts` : 9 échecs sur 10 avant, 10 réussis après |
| C11 | CORRIGÉ pour mes routes | Vente absente = 404, à la modification comme à la suppression. Même contrôle. Documents : voir E7. Le reste : lots 5 et 8 |
| C13 | CORRIGÉ pour mes routes | Ventes, estimations, photos, « Actualiser le site » et vidéos laissent une ligne au journal, sans contenu. Même contrôle |
| C9, I22 | CORRIGÉ | Route désactivée retirée du dépôt. Même contrôle |
| D13, I78 | CORRIGÉ | `apimo-sync` : codes seulement dans la réponse, et arrêt avant toute écriture si la liste des biens archivés ou la dernière date est illisible. Même contrôle |
| D22 | CORRIGÉ | Vingt essais d'un faux secret de purge par quart d'heure. Même contrôle |
| I70 | CORRIGÉ pour mes routes | Commentaires faux ou coupés refaits (textes du site, estimations, ventes) |
| A35 | CORRIGÉ par un autre lot | `app/api/admin/estimations/[id]/route.ts`, effacement définitif depuis la corbeille |
| F33 | CORRIGÉ | Adresse de bien mal codée : page introuvable, plus de panne (`proxy.ts`). `scripts/test-audit-6-mineurs.mts` : 13 échecs sur 13 avant, 13 réussis après, pour ce groupe |
| F34, I28 | CORRIGÉ | Clé Supabase absente : la base est traitée comme en panne, sans erreur levée ni appel réseau (`lib/supabase-reglages.ts`, cinq clients). Même contrôle |
| F38 | CORRIGÉ pour l'action | Mot de passe perdu : même temps de réponse (1,5 s au moins) pour toute adresse. Même contrôle. `app/admin/auth/callback` : lot 8 |
| D16, IA27 | CORRIGÉ | Codes courts à l'écran, et une panne n'est plus « aucun appareil ». Même contrôle |
| I203 | CORRIGÉ dans mes fichiers | Lecture en panne : l'alerte « appareil inconnu » part ; `lireAlertesConnexion` et `lireJournalConnexions` disent si la liste a été lue. Même contrôle. Affichage : lot 8 |
| I212 | CORRIGÉ | Garde des ventes sans effet des majuscules, liste propre gardée exprès. Même contrôle |
| D21, B25 | CORRIGÉ | Le secret de purge ne part que vers `https://mapaproperty.lu` ou ce Mac ; le script n'ouvre plus le fichier de clés. Même contrôle, script jamais lancé |
| D23, B26, D24 | CORRIGÉ | Deux scripts d'un seul usage retirés (code dans l'historique git). Même contrôle |
| D31 | CORRIGÉ | `scripts/seed-cms.ts` : type de l'erreur seulement. Même contrôle |
| D30 | CORRIGÉ | Nom inventé et réaliste remplacé par « Client Exemple 2 » dans la maquette. Lecture |
| E34 | CORRIGÉ | Un lien privé de courte durée ne peut plus entrer dans le cache des images. Même contrôle |
| F39, I41 | CORRIGÉ | `next.config.ts` : 4,5 Mo, la vraie limite de l'hébergeur, commentaire juste et à sa place. Même contrôle |
| IA10 | CORRIGÉ | Un contrôle de fuite interrompu est dit à l'écran. Même contrôle |
| IA89, IA99 (page Sécurité) | CORRIGÉ | Appareils illisibles : dit à l'écran ; détails du contrôle de fuite en mots, trois langues. Même contrôle |
| IA101 (nettoyage des articles) | CORRIGÉ | Lien vers une page du site : même fenêtre. Même contrôle |
| D8 | RESTANT, gardé exprès | `server-only` lève une erreur hors de Next, donc dans les contrôles et les scripts qui chargent ces modules. Aucune fuite trouvée ; `test-etape1-portes` vérifie déjà qu'aucun composant du navigateur ne les importe |
| H18 | CORRIGÉ pour `cherche-cles` | Voir D2. `scripts/securite/test-attaque-exterieure.mjs` : lot 9 |
| IA40 (part serveur) | CORRIGÉ | Limite de 4 Mo annoncée, voir E33. Affichage au téléphone : lot 8 |
| E38 | RESTANT, Julien | Effacer à la main, dans Storage, l'espace `property-videos`, après avoir vérifié que chaque vidéo s'ouvre sur le site. Suppression de fichiers : jamais par Claude |

## Demandes à un autre lot

Aucune pour l'instant.

## Décisions de Julien

- Durée pendant laquelle un fichier effacé du site reste dans la copie : 30 jours posés, comme les 30 sauvegardes de la base (`CONSERVATION_EFFACES_JOURS`).
- Alerte sans copie complète depuis : 7 jours posés (`AGE_MAX_COPIE_JOURS`).
- Vidéos du bucket R2 public : non copiées. Les copier aussi, ou garder la copie mensuelle à la main ?
- La copie agrandit le bucket R2 des sauvegardes, et la première copie compte dans le volume de sortie de Supabase. Regarder les deux compteurs après la première semaine.
- Le SQL 80b ajoute à la sauvegarde chiffrée l'identifiant et l'e-mail des comptes de l'admin, pour les relier après une restauration. Jamais de mot de passe.
- Date du premier essai réel de restauration (projet Supabase vide, à supprimer ensuite : il contient les vraies données).

## Refus et écarts

- Écart : la toute première commande de l'agent a lu les consignes avec des commandes de lecture du terminal, avant de savoir que c'était interdit. Depuis, lecture par l'outil prévu seulement.
- Commit E2 : les trois fichiers de textes contenaient déjà une ligne du lot 4 (`server_error`), partie avec ce commit. Contenu inchangé.
- E2 : le contrôle a été écrit juste après le module, pas avant. Il ne pouvait pas passer sur l'ancien code, où aucune copie de fichiers n'existait.
- Refus du contrôle avant commit (E1) : « Clés dans le code : 1 cas trouvé(s) [...] scripts/test-audit-6-stockage.mts : jeton_supabase_service. Commit refusé : retirer la clé du fichier (la garder dans le coffre), puis recommencer. » C'était une valeur inventée, écrite dans le contrôle. Elle a été retirée du fichier, comme demandé, et remplacée par une valeur tirée au hasard à chaque passage ; puis le commit a été refait.
