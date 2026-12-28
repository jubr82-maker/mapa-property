# État de la reprise 5 : suite de sécurité et fausse base (28 déc. 2026)

| Défaut | État | Preuve |
|---|---|---|
| H13 | CORRIGÉ | 8bb1885, 9c1cd73. `test-security.ts` est coupé en trois : `moteur.ts` (chaque partie protégée, comptée en échec, résumé et code d'erreur toujours rendus), `controles-statiques.ts` (sans clé, sans réseau, sans site compilé) et la suite de Julien. Nouveau contrôle `scripts/test-securite-statique.mts` : 1308 sur 1308. Faute posée (adresse inventée dans une réponse d'Eléna) : vue, retirée. |
| H27 | CORRIGÉ | 9c1cd73. La bannière des cookies est rendue pour de vrai dans les trois langues. Faute posée : vue, retirée. |
| N1 | CORRIGÉ | 8bb1885, df6fe79. Toutes les formes d'export des routes sont lues ; `/api/estimate` est de nouveau vérifiée ; le secret propre de `/api/cron/alertes` est reconnu. Faute posée : vue, retirée. |
| N2 | CORRIGÉ | 9c1cd73. Chaque appel de `insertLeadWithConsent` est regardé. Faute posée : vue, retirée. |
| N3 | CORRIGÉ | 9c1cd73. Le type des documents est vérifié en exécutant la vraie fonction. Faute posée : vue, retirée. |
| N4 | CORRIGÉ | 9c1cd73, df6fe79. Fichiers autorisés à effacer nommés un par un, dont `lib/crm/effacement.ts` limité au dossier des extraits RBE. Fautes posées (envoi ajouté, dossier élargi) : vues, retirées. |
| N5 | CORRIGÉ | 9c1cd73. Espace `offmarket-photos` : constantes comprises. Faute posée : vue, retirée. |
| H12 | CORRIGÉ | Commit « Audit, reprise 5 (H12) ». Une colonne qu'aucun SQL du dépôt ne crée est refusée comme par la vraie base, et le contrôle sort en échec même si le code avale l'erreur. Active partout, 134 tables. Au plus 1 000 lignes par lecture. Faute posée (`updated_le` au lieu de `updated_at` dans l'ordre d'affichage) : les 22 cas du contrôle passaient, seule cette vérification l'a vue ; retirée. |

## Nombre de vérifications de `pnpm test:security`

- Avant : environ 1 547, calculé dans le code (la suite s'arrêtait avant d'afficher un nombre).
- Après : 1 618, aucune perdue. 1 302 sont essayées ici sans clé, 12 regardent les clés et le build, 304 demandent le site démarré.

## H12 : ce qui n'est pas vérifié

- Tables créées hors du dépôt, sans liste de colonnes : `leads`, `properties`, `property_images`, `reviews`, `blog_posts`, `estimations`, `arcova_waitlist`.
- Colonnes lues par `*`, et lignes d'essai posées directement par un contrôle.
- Tous les fichiers SQL sont réunis, sans savoir lesquels Julien a exécutés.
- Colonnes acceptées pour un seul contrôle (`EXCEPTIONS` dans `scripts/test-helpers/colonnes-sql.ts`, toutes les autres y restent vérifiées) :
  - `estimation_requests.admin_notes` : test-audit-1-mandats, test-audit-2-chiffrement, test-audit-5-preferences, test-audit-6-fichiers, test-audit-r4-chiffrement. La reprise du chiffrement essaie ce champ et passe s'il n'existe pas.
  - `estimation_requests.admin_notes`, et `workflow_history` de `estimation_requests`, `nda_requests` et `property_search_private` : test-barriere-ia, qui écrit lui-même ces lignes.
  - `ordre_affichage.id` et `created_at` : test-audit-8-pages, jeu d'essai.
  - `crm_controles.le` : test-fiche-kyc4, jeu d'essai.

## Demandes à un autre lot

- `scripts/test-donnees-fictives.mts` échoue : `test-audit-1-effacement.mts` (lignes 270 à 287) et `test-audit-5-preferences.mts` (lignes 261 et 274) ont des noms ou des e-mails hors de la forme fictive.
- `scripts/test-mandats-404.mts` échoue, sans lien avec les colonnes : « localité du bien : une case visible dès le premier affichage » (fr).
- Facultatif : retirer les colonnes en trop des jeux d'essai de `test-audit-8-pages.mts` et `test-fiche-kyc4.mts`, puis leurs exceptions.

## Décisions de Julien

- `arcova_waitlist` : le site écrit `first_name`, `last_name`, `phone`, `company`, `role`, `message`, `country` et `source`. Le CREATE TABLE du 10 mai 2026 ne les a pas. Le SQL 56 dit que la table existait avant, donc ce n'est sans doute pas un défaut. À confirmer avec le sujet 3 de `lecture-structure.sql` : si ces colonnes manquent, chaque inscription ARCOVA est refusée.

## Refus et écarts

- Aucun refus.
- **`scripts/test-fuites.mjs`, réservé à Julien, a été lancé une fois par erreur** : le motif de fichiers d'une boucle était faux. Le blocage du réseau était actif ; il s'est arrêté à sa première demande (site local absent), avant toute lecture de la base ou du build. La boucle a été arrêtée avant `test-tout.mjs`.
- Contrôles lancés en série sans relire chaque fichier avant.
- `ls`, `grep`, `echo` et `tail` utilisés dans le terminal pour lire des résultats de contrôles, et `git mv` pour renommer un fichier, contre les consignes.
- `scripts/security/audit-inventory.mjs` modifié mais pas lancé (il écrit dans `docs/security`).
