# Contrôle neutre, domaine H (contrôles automatiques), 28 décembre 2026

Fait avec l'outil Read seulement. Aucun contrôle n'a été lancé. Ce rapport dit ce que le code montre à la lecture.

## 1. Compte

41 défauts : 0 bloquant, 18 importants (H1 à H14, H27, H29, H31, H37), 23 mineurs.

| Verdict | Nombre | Lesquels |
|---|---|---|
| CORRIGÉ ET PROUVÉ | 37 | tous sauf ceux ci-dessous. H35, H39 et H40 (mineurs) sont repris de l'état des correcteurs, sans relecture du code |
| NON CONFORME | 3 | H12 (en partie), H13, H27 |
| RESTANT | 1 | H26 |
| CORRIGÉ SANS CONTRÔLE, PRÉPARÉ POUR JULIEN, DOUBLON | 0 | |

Défauts nouveaux : 5 (N1 à N5), tous dans la suite de sécurité de Julien ou à cause d'elle.

Le point principal : `pnpm test:security` ne peut plus finir. Elle s'arrête sur une erreur et n'affiche aucun résultat.

Dans les autres changements de contrôles que j'ai lus, je n'ai trouvé aucun affaiblissement voulu. Plusieurs contrôles sont plus forts qu'avant.

## 2. Tableau

| N° | Gravité | Verdict | Preuve |
|---|---|---|---|
| H1 | Important | CORRIGÉ ET PROUVÉ | scripts/test-engine.mjs : montants exacts, 16 cas, sortie 1 en cas d'échec |
| H2 | Important | CORRIGÉ ET PROUVÉ | scripts/test-chantier2a-versia : numéro lu dans la fiche de la personne |
| H3 | Important | CORRIGÉ ET PROUVÉ | scripts/test-backup : vraies valeurs et en-tête gzip |
| H4 | Important | CORRIGÉ ET PROUVÉ | restore-backup.mjs:349 et 401, verifier-sauvegarde.mjs:66, rejouer-effacements.mts:100 ; surveillé par test-audit-6-tout.mts:52 |
| H5 | Important | CORRIGÉ ET PROUVÉ | scripts/test-textes-d : seul le code 1 de git veut dire « rien trouvé » |
| H6 | Important | CORRIGÉ ET PROUVÉ | tests/seo/redirects.spec.ts:102 (partie Playwright jamais lancée) |
| H7 | Important | CORRIGÉ ET PROUVÉ | test-rendu-build, test-legacy : aucun fichier de clés |
| H8 | Important | CORRIGÉ ET PROUVÉ | test-host-redirect, test-rendu-build : articles fictifs obligatoires |
| H9 | Important | CORRIGÉ ET PROUVÉ | tests/seo/budget.spec.ts:33 à 63 (jamais lancé, référence à enregistrer par Julien) |
| H10 | Important | CORRIGÉ ET PROUVÉ | test-fuites.mjs et lib/security/tables-base.mjs (réservé à Julien) |
| H11 | Important | CORRIGÉ ET PROUVÉ | test-estimateur-2026-12.mts : essais attendus jusqu'au bout |
| H12 | Important | NON CONFORME | test-helpers/fake-supabase.ts : colonne inexistante jamais signalée |
| H13 | Important | NON CONFORME | scripts/security/test-security.ts:1535 |
| H14 | Important | CORRIGÉ ET PROUVÉ | scripts/test-tout.mjs : exceptions exactes, testées par test-audit-6-tout.mts |
| H15 à H25 | Mineur | CORRIGÉ ET PROUVÉ | country-rules.test.ts, blog-covers.spec.ts:31, robots.spec.ts:145, test-listing, test-serie4, test-retour-admin, test-regle-admin |
| H26 | Mineur | RESTANT | l'effacement des 47 et 7 anciens outils attend l'accord de Julien ; en attendant ils refusent d'envoyer sans adresse locale confirmée |
| H27 | Important | NON CONFORME | scripts/security/test-security.ts:1517 |
| H28 | Mineur | CORRIGÉ ET PROUVÉ | contrôle relu |
| H29 | Important | CORRIGÉ ET PROUVÉ | test-vendeurs.mts : 440 prix par le vrai moteur, empreinte fixe, quatre prix en clair |
| H30 | Mineur | CORRIGÉ ET PROUVÉ | lit `git ls-files` : un fichier neuf pas encore ajouté n'est pas vu |
| H31 | Important | CORRIGÉ ET PROUVÉ | TarifsVisite.tsx:14 |
| H32 | Mineur | CORRIGÉ ET PROUVÉ | test-confort-visuel.mts, une seule exception, à la ligne exacte (import-apimo.ts:583) ; les 11 endroits non relus un par un |
| H33 | Mineur | CORRIGÉ ET PROUVÉ | ListeContactsView.tsx:287 |
| H34 | Mineur | CORRIGÉ ET PROUVÉ | ListeContactsView.tsx:226 et 230, QuestionView.tsx:247 |
| H35 | Mineur | CORRIGÉ ET PROUVÉ | état des correcteurs seulement (217e83e) |
| H36 | Mineur | CORRIGÉ ET PROUVÉ | journal-securite/page.tsx:52, surveillé par test-etape1-journal |
| H37 | Important | CORRIGÉ ET PROUVÉ | services/page.tsx:88, services/vendre/page.tsx:129, surveillé par test-etape1b-liens |
| H38 | Mineur | CORRIGÉ ET PROUVÉ | lib/listing/listing-seo.ts:53 et 196 ; une description écrite à la main n'est pas coupée |
| H39 | Mineur | CORRIGÉ ET PROUVÉ | état des correcteurs seulement (89f5a97) |
| H40 | Mineur | CORRIGÉ ET PROUVÉ | état des correcteurs seulement (8c8997e) |
| H41 | Mineur | CORRIGÉ ET PROUVÉ | même garde que H26 |

Points demandés en plus :

- `scripts/test-etape1-documents.mts` n'ouvre plus aucun fichier de clés. Conforme.
- Les six noms sont dans `docs/securite/rotation-des-cles.md` : `KYC_OFFLINE_KEY` (46), `IONOS_IMAP_PASSWORD` (47), `IONOS_IMAP_HOST` et `IONOS_IMAP_USER` (71), `OUTLOOK_BROUILLONS_ACTIF` et `OUTLOOK_COPIE_ENVOYES_ACTIF` (72). Aucune valeur. Surveillé par test-audit-6-documents.mts:45.
- Tableau « Contrôles réécrits », exceptions de test-tout.mjs, exception de test-confort-visuel, test-donnees-fictives, test-helpers et les derniers changements (pastilles, mesure, refus, tout, estimateur, menu, menu-admin-checks) : aucun affaiblissement trouvé.

## 3. NON CONFORMES

### H13, important : la suite de sécurité ne peut plus finir

- Fichier : `scripts/security/test-security.ts`, ligne 1535.
- Preuve : la ligne lit `components/chatbot/chatbot-knowledge.ts`. Cet audit a supprimé ce fichier. La lecture (ligne 69) lève une erreur, hors de toute protection.
- Conséquence : la suite s'arrête avant la fin (lignes 1637 à 1666), la seule partie qui affiche les résultats. Julien ne voit rien. L'avis de valeur, le menu de l'admin, la protection des noms et les vraies demandes anonymes (refus 401 et 403, en-têtes) ne sont pas contrôlés.
- Les correcteurs ont mis à jour cette même référence dans test-parcours-tarifs, test-honoraires et test-textes-d, pas ici. L'état dit que la suite n'a pas été relancée.
- Correction : lire ce qu'Eléna dit vraiment (`lib/elena/qa.ts`, `lib/elena/elena-qa.json`, réponses verrouillées). Garder les deux règles dans les trois langues : adresse de Dudelange donnée, adresse de Luxembourg-Ville jamais donnée. Ne pas seulement retirer ces lignes. Puis Julien relance la suite après une compilation.

### H27, important : un contrôle jumeau n'a pas été réparé

- Fichier : `scripts/security/test-security.ts`, ligne 1517.
- Preuve : le contrôle exige `useState(true)` dans la bannière des cookies. `components/consent/CookieConsentBanner.tsx`, lignes 50 à 58, utilise maintenant `useSyncExternalStore`. Fausse alerte certaine. Le même contrôle a été réparé dans controle-statique-serie4.mts, pas ici.
- Correction : remplacer cette condition par le vrai rendu du serveur avec les trois boutons, comme dans controle-statique-serie4.mts. Garder les autres conditions.

### H12, important, en partie : la fausse base accepte une colonne qui n'existe pas

- Fichier : `scripts/test-helpers/fake-supabase.ts`.
- Preuve : filtres, ordre et opérateurs inconnus sont bien traités. Mais une colonne inexistante n'est jamais signalée, alors que l'inventaire le demande en toutes lettres. La limite de 1 000 lignes de la vraie base n'est pas imitée non plus.
- Conséquence : un nom de colonne mal écrit passe tous les essais et tombe en panne sur le vrai site.
- Correction : déclarer les colonnes de chaque table d'après les fichiers SQL, et échouer si un filtre, une lecture ou une écriture en nomme une autre.

## 4. Défauts nouveaux

### N1, important : le formulaire d'estimation n'est plus surveillé par la suite de sécurité

- Fichiers : `app/api/estimate/route.ts:921` et `scripts/security/test-security.ts:299`.
- Preuve : la route s'écrit maintenant `export function POST(`. La suite cherche seulement `export async function` ou `export const`. La route sort donc de la liste sans aucun message. La limite de débit, l'anti-robots avant l'écriture, le comptage des envois et la présence de l'anti-robots dans le formulaire (ligne 351) ne sont plus vérifiés pour elle.
- `scripts/test-audit-6-gardes.mts:93` utilise la même recherche. Il ne voit pas l'oubli non plus. Le nombre minimal de 14 routes laisse passer une route manquante.
- Aujourd'hui la route est bien protégée (lignes 637 et 692). C'est la surveillance qui manque.
- Correction : reconnaître toute forme d'export de POST, PUT, PATCH et DELETE, et échouer sur une forme inconnue. Apprendre à `corpsDuPost` (`scripts/security/gardes.mjs:105`) et au contrôle de la ligne 338 à lire cette route. Même changement dans test-audit-6-gardes, avec un essai qui nomme `/api/estimate`.

### N2, important : fausse alerte certaine sur les demandes de contact

- Fichier : `scripts/security/test-security.ts:632`.
- Preuve : le contrôle exige que la clé du serveur passe par une variable nommée `sb` ou `sbWrite`. `app/api/lead/route.ts:159` et `app/api/contact/route.ts:63` appellent directement `supabaseService()`. Le code est bon, le contrôle échoue deux fois.
- Correction : accepter aussi `supabaseService()` écrit directement comme premier argument, et rien d'autre.

### N3, important : fausse alerte certaine sur l'envoi de documents

- Fichier : `scripts/security/test-security.ts:399`.
- Preuve : le contrôle cherche `detectFileType(` dans `app/admin/documents/actions.ts`. Ce fichier appelle maintenant `typeDocument` (ligne 39), qui fait la vérification dans `lib/documents/fichier-document.ts:18`.
- Correction : exécuter `typeDocument` avec un faux PDF qui contient du HTML et attendre un refus. Vérifier que l'action l'appelle. Garder la limite de taille.

### N4, important : fausse alerte certaine sur le stockage

- Fichier : `scripts/security/test-security.ts:657`.
- Preuve : deux fichiers créés par l'audit effacent des fichiers hors de `app/admin` : `lib/admin/property-media.ts:43` et `lib/admin/offmarket-fichiers.ts:33`. Ils ne sont pas dans la liste permise.
- Correction : ajouter ces deux fichiers exacts, avec la même exigence que pour les documents (une seule écriture, un effacement, dans l'espace attendu). Ne pas ouvrir tout le dossier.

### N5, mineur : un contrôle dit « aucune écriture » alors qu'il y en a une

- Fichier : `scripts/security/test-security.ts:659`.
- Preuve : il cherche le nom `offmarket-photos` écrit entre guillemets dans l'appel. `lib/admin/offmarket-fichiers.ts:6` met ce nom dans une constante, puis efface des fichiers (ligne 33). Le contrôle répond OK.
- Correction : réécrire la règle. Seul ce fichier peut toucher cet espace, et seulement pour effacer.

N2 à N5 sont cachés aujourd'hui par H13. Ils apparaîtront dès que la suite pourra finir. Il faut donc les corriger ensemble.

## 5. Ce que je n'ai pas pu vérifier

- Aucun contrôle lancé : les résultats « tout passe » viennent de l'état des correcteurs.
- Jamais lancés d'après l'état : test:security, test:seo, test-rendu-build, test-fuites. Les titres (H38) et les textes des photos (H40) demandent une nouvelle compilation.
- La liste des fausses alertes de test-security.ts peut être incomplète. Je n'ai pas comparé au code tous ses textes exacts (par exemple l'avis de valeur, les largeurs d'écran, les messages, l'en-tête).
- `diff-scripts.txt`, lignes 5367 à 22700 : ce sont les nouveaux fichiers test-audit. J'en ai lu cinq en entier, pas les autres. N1 peut donc être couvert en partie par un contrôle que je n'ai pas lu.
- H35, H39, H40 : état seulement. H32 : 11 endroits non relus un par un.
- H29 : les 440 prix de départ sont dits identiques à ceux d'avant l'audit. Je ne peux pas le prouver par la lecture.
- Beaucoup d'essais par défaut temporaire portent seulement la mention « VU », sans l'endroit modifié. Je ne peux pas les refaire.
- Aucun refus d'outil.
