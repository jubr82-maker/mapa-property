# Chantier 2B : bilan (nuit du 10 décembre 2026)

Branche `chantier2b-20261210`, sauvegarde avant travaux : tag `avant-chantier2b-20261210` et bundle `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-chantier2b-20261210.bundle` (vérifié).

Rien n'a été poussé, rien n'a été mis en ligne, aucune commande vercel, aucune variable d'environnement modifiée, aucun SQL exécuté, aucun paquet installé. Tentation d'enfreindre un interdit : aucune (détail en fin de bilan).

En bref : les 8 maquettes sont construites dans le back-office (contacts, affaires, dossier KYC, alertes internes, espace conformité, envoi des documents), avec le nouveau thème sans beige et le fond au choix. Tout est traduit en fr, en, de. Il reste à lancer le SQL 50, à faire le build et les captures PNG (impossibles dans le bac à sable de Claude).

## 1. Ce qu'il faut faire, dans l'ordre

1. Lancer `supabase/sql/50_chantier2b.sql` dans l'éditeur SQL de Supabase (voir section 3).
2. Renseigner l'adresse du responsable du contrôle (voir section 3).
3. Dans le terminal, depuis `~/Projects-Claude/mapa-property-nextjs` : `pnpm build`. Le build n'a pas pu tourner ici : le bac à sable bloque fonts.googleapis.com (les polices Google sont téléchargées au build). Ce n'est pas une erreur du code. Attention : ma tentative a vidé le dossier `.next`, il faut donc refaire le build pour que les tests qui le lisent (sécurité « build de production présent », `test-person`) repassent au vert.
4. Faire les captures (section 4).
5. Suivre le parcours de test (section 5).

## 2. Fait et pas fait, par phase

| Phase | Commit | État |
|---|---|---|
| 0. Sauvegarde | (tag + bundle) | Fait |
| 1. Thème, fond, menu, SQL 50 | 22cb098 | Fait |
| 2. Contacts (maquettes 1, 2, 3) + reprise dans Réglages | 36734fc | Fait, deux points partiels |
| 3. Affaires (maquettes 5 et 8) | 05a483c | Fait, quatre points partiels |
| 4. Dossier KYC (maquette 4) | 8544a39 | Fait, un point partiel |
| 5. Alertes internes (maquette 6) | 2b4a321 | Fait |
| 6. Espace conformité (maquette 7) | b85f0b0 | Fait |
| 7. Traductions | 61c9c54 | Fait |
| 8. Vérifications | (sans commit) | Fait sauf build et PNG |
| 9. Relecture neutre et corrections | e6ce564 | Fait, revérification ci-dessous |

### Phase 1 : thème
- `app/admin/admin-theme.css` : palette de la maquette (gris #F4F4F2, encre #111111, bande du menu #E8E8E5, puces #DEDEDA, orange #FF6B2C, jaune #FFD23F, vert #CFE8C9 / #1D4A26, rouge #B42318, liens #7A5428, bouton Écrire #E0AF6E). Le beige est remplacé partout dans l'admin par surcharge des variables sous `data-admin` ; `app/globals.css` et le site public ne changent pas.
- Fond de l'écran au choix (gris, blanc, perle, brume, sauge, rose) en bas du menu, gardé dans `admin_nav_prefs.fond` (SQL 50). Sans le SQL 50 : gris par défaut, aucune erreur. Caché sur téléphone.
- Menu : Contacts et Affaires après Biens ; nouveau groupe Conformité (Dossiers KYC, Espace conformité, Alertes internes). Alertes internes n'apparaît que pour le responsable et le suppléant (pastille comprise). Glisser-déposer et compteurs gardés. Pastilles : contacts en retard, dossiers à décider, alertes ouvertes, affaires dont la date prévue est dépassée ou dans les 7 jours.

### Phase 2 : contacts
- Liste, fiche, création, modification, doublons (comparaison ligne par ligne, fusion annulable 30 jours, « deux personnes différentes »), reprise des demandes (aperçu en chiffres puis exécution, rejouable sans doublon), export protégé (code à 6 chiffres + passkey, journalisé).
- Prochaine action et historique chiffrés (`f1:`). Journal écrit avant toute ouverture de fiche.
- Partiel : la fusion déplace les parties et l'historique, pas les bénéficiaires effectifs ni les filtrages. « Proposer un bien » est enregistré comme une note.
- Pas fait : accord au féminin (« Acheteuse ») : aucune civilité n'existe en base.

### Phase 3 : affaires et envoi
- Liste avec compteurs, nouvelle affaire, fiche (blocage traduit par rôle, parties, 7 contrôles, matrice des pièces, relance par mailto, contrôles avant signature, clôture), ajout de partie, envoi des documents choisis.
- Destinataire unique interne, bandeau « Copier l'adresse du client ».
- Partiel :
  - lien sécurisé valable 7 jours : bouton désactivé (fonction pas encore construite) ;
  - « Tout préparer en un clic » devient « d'un coup » (le mot « clic » est refusé par le test de sécurité) ;
  - le corps du mail n'existe qu'en français (`lib/conformite/mail.ts`) : la langue choisie change les documents joints, pas le mail. À passer par next-intl avant d'activer EN et DE ;
  - « Bonjour, » au lieu de « Bonjour Madame Weber, » (pas de civilité en base).
- Test d'attaque 2A adapté : `app/admin/affaires/actions.ts` peut aussi mettre à jour `crm_affaires`, mais seulement 4 colonnes en liste fermée (prix conforme, flux cohérents, date de l'acte, fin de relation), jamais `statut`. Le test vérifie les deux conditions. Le statut signé passe toujours uniquement par l'action qui applique la règle de blocage. À valider par Julien.

### Phase 4 : dossier KYC
- Sections A à H, pièces déposées chiffrées (PDF, JPEG, PNG reconnus par leur contenu, 10 Mo au plus), ouverture d'une pièce journalisée, filtrage UE et ONU sur les listes en base (sans réseau) avec revue Faux positif / Confirmé, risque, vigilance renforcée, décision. Liste des dossiers avec rappels.
- Partiel :
  - « Sanctions du Luxembourg » n'a pas de source dans la liste fermée : ligne « Manuel » avec le lien officiel, rien d'enregistré ;
  - la validation de la décision n'est pas réservée au responsable (l'admin choisit le validateur, son adresse va au journal). Une ligne à ajouter si Julien le veut.
- Nom de lien supposé : `kyc_beneficiaires_personne_id_fkey` (nom par défaut de Postgres). À confirmer si la lecture des bénéficiaires échoue.

### Phase 5 : alertes internes
- Fiche, registre, signalement. Réservé au responsable et au suppléant, sauf le signalement (ouvert à tout admin, sans retour de la référence pour un non-responsable). Refus journalisé.
- Résumé goAML à copier, sans envoi ni IA. Lien goAML, bloc sanctions en 5 étapes (comme la maquette).

### Phase 6 : espace conformité
- Bandeau « Prêt pour un contrôle de l'AED : X points sur 9 », Vérifier un nom (aucun réseau, aucun journal, aucun log), Organisation, Documents de référence, Chiffres de l'année, Registres et export AED, Échéances, Veille, 11 liens officiels, Réglages, Journal.
- Écarts :
  - le point « Justificatifs d'origine des fonds » de la maquette est remplacé par « Listes de sanctions à jour (moins de 48 h) » ;
  - « % non résidents » et « nombre de pays » : « Non calculé » (nationalité et adresse sont chiffrées) ;
  - « approuvée et communiquée » ne vérifie que la date d'approbation (aucune colonne « communiquée le ») ;
  - pas de pastille de menu pour l'espace conformité (le calcul demande au moins 8 lectures).

### Phase 7 : traductions
- Namespaces `admin_contacts`, `admin_affaires`, `admin_dossier`, `admin_alertes`, `admin_conformite`, `admin_listes` (216 libellés), `admin_raisons` (17), `admin_nav` : mêmes clés en fr, en, de, aucun tiret long ni moyen, aucun emoji.
- Termes à faire relire : Gérant = manager / Geschäftsführer ; Responsable du contrôle = compliance officer / Compliance-Verantwortlicher ; Affaire = deal / Geschäft ; Dossier = file / Akte ; Filtrage = screening / Abgleich ; Compromis = preliminary sale agreement / Vorvertrag ; Proche associé = close associate / bekanntermaßen nahestehende Person ; Pays à haut risque = Drittland mit hohem Risiko.

### Phase 8 : vérifications
| Contrôle | Résultat |
|---|---|
| `npx tsc --noEmit -p .` | 0 erreur |
| eslint sur les fichiers 2B | 0 erreur (les erreurs restantes du projet sont dans des composants publics non touchés) |
| test-chantier2b-contacts | 25 / 25 |
| test-chantier2b-affaires | 24 / 24 |
| test-chantier2b-dossier | 25 / 25 |
| test-chantier2b-alertes | 21 / 21 |
| test-chantier2b-conformite | 23 / 23 |
| test-chantier2a-attaque | 11 / 11 |
| test-chantier2a-logique | 21 / 21 |
| test-etape1c-menu, test-etape1d-pastilles | 11 / 11, 12 / 12 |
| Sécurité (`TESTS_SANS_RESEAU=1 node scripts/test-tout.mjs secu`) | 773 / 773 avant ma tentative de build ; ensuite 765 / 766, le seul échec étant « build de production présent » (`.next` vidé). Revient après `pnpm build`. |
| Autres tests du projet | 3 fichiers en échec, sans lien avec 2B : `test-luxembourg-communes` et `test-property-types` (le bac à sable refuse le canal de tsx, EPERM), `seo/test-person` (lit `.next`) |
| `pnpm build` | Impossible ici (réseau vers fonts.googleapis.com bloqué). À lancer par Julien. |
| Captures PNG | Impossibles ici (Chrome ne démarre pas dans le bac à sable). Les 25 écrans sont rendus en HTML. À lancer par Julien (section 4). |

### Phase 9 : relecture neutre
Un relecteur sans contexte a comparé les 8 maquettes aux rendus. Règles de design toutes respectées (polices, couleurs par variables, aucun beige affiché, aucun texte tronqué, règles 760 px, next-intl, aucun emoji). Points partiels corrigés au commit e6ce564 :
- bandeaux de blocage : rôle en premier, en langage simple ; sur le dossier, liste des parties manquantes (« ... (partie E) et ta décision (parties F et H) ») ;
- prénom au lieu de l'adresse e-mail (chargé de l'affaire, signalé par, journal d'accès), via `conformite_reglages` ; les autres admins s'affichent par la partie avant le @ ;
- pastille Affaires ;
- état propre de chaque document client (envoyé, reçu signé, remise) et lien Renvoyer ;
- libellés « Selon le cas » et origine de la seconde fiche.

Revérification neutre (une seule, comme demandé) : maquettes 1, 2, 3, 4, 7, 8 conformes ; points 1, 5, 6, 7, 8, 9 confirmés FAIT ; tsc et tests verts. Retouches faites ensuite : « Envoi le » (neutre, au lieu de « Envoyé le » pour la liste des pièces qui est féminine) et pastille Affaires visible dans les rendus. Restent à trancher par Julien :
- les prénoms ne sont connus que pour le responsable et le suppléant (`conformite_reglages`) ; les autres administrateurs s'affichent par la partie avant le @ (rendu de l'alerte : « agent »). Pour aller plus loin, il faudrait une table des noms des administrateurs ;
- petite incohérence de majuscule sur l'origine d'une fiche dans l'écran des doublons (« Portail immobilier » dans la phrase, minuscule dans l'en-tête).

## 3. Fichiers SQL, dans l'ordre

Le SQL 49 a déjà été exécuté par Julien le 10/12. Un seul fichier nouveau :

1. `supabase/sql/50_chantier2b.sql` : idempotent (relançable), en une transaction. Il ajoute le fond de l'écran, les colonnes CRM des contacts, les tables `crm_historique`, `crm_fusions`, `crm_doublons_ecartes` (RLS réservée aux admins), les colonnes des affaires, des dossiers et des filtrages, les listes fermées nouvelles, les objets et actions de journal, et 3 lignes de veille.
   Résultat attendu : un seul tableau de 22 lignes (points 1 à 12, 21 à 23, 30 à 36), toutes avec `OK` dans la colonne `resultat`. Une ligne `ERREUR` : me copier le tableau.

Puis, pour que les alertes s'ouvrent au responsable (l'adresse ne se change que par SQL, voulu au 2A) :

```sql
UPDATE public.conformite_reglages SET responsable_email = 'ADRESSE_DU_RESPONSABLE' WHERE id = 1;
```

Résultat attendu : `UPDATE 1`. Tant que ce n'est pas fait, seul le suppléant voit les alertes.

Sans le SQL 50, les écrans s'ouvrent quand même en mode réduit avec un bandeau « lancer le SQL 50 », mais toute écriture journalisée (création d'affaire, alerte, registre) est refusée : le journal ne connaît pas encore les nouveaux objets.

## 4. Captures

Depuis `~/Projects-Claude/mapa-property-nextjs` :

1. Écrans 2B (données fictives, hors ligne) :
   `node --import tsx scripts/captures-2b/construire.tsx && node scripts/captures-2b/capturer.mjs`
   Sortie : `docs/chantier2b/captures/<ecran>-1440.png` et `-390.png` pour les 25 écrans (contacts, affaires, dossier, alertes, conformité). Les HTML sont déjà dans `docs/chantier2b/captures/html/`.
2. Cinq pages existantes (tableau de bord, demandes, biens, réglages, journal), avec `pnpm dev` lancé :
   `node scripts/captures-2b/capturer-existant.mjs connexion` (une fenêtre s'ouvre pour se connecter une fois, la session est gardée dans le dossier temporaire du Mac, jamais dans le projet), puis `node scripts/captures-2b/capturer-existant.mjs`.
   Sortie : `docs/chantier2b/captures/existant-<page>-1440.png` et `-390.png`.

## 5. Parcours de test pour Julien

Avec `pnpm dev`, connecté à l'admin :

1. Menu : changer le fond (6 pastilles en bas du menu), recharger : le fond reste. Plus aucun beige sur Tableau de bord, Demandes, Biens.
2. Réglages : section « Reprise des demandes » : lien vers la reprise. Lancer l'aperçu, puis la reprise. Relancer : 0 création.
3. Contacts : créer un contact avec le même e-mail qu'un existant : alerte doublon, « Créer quand même ». Ouvrir « Doublons possibles », comparer, fusionner, puis annuler la fusion depuis la fiche.
4. Sur une fiche contact : ajouter une prochaine action datée d'hier : elle passe en orange, la pastille du menu monte. « Marquer comme fait » : elle passe dans l'historique.
5. Affaires : nouvelle vente sur un bien B-, ajouter un acquéreur et un vendeur. Le bandeau orange liste ce qui manque, par rôle. Essayer de passer en « signée » : refus avec le nombre de points.
6. Ouvrir le dossier KYC d'une partie depuis l'affaire : remplir A à H, déposer une pièce, lancer le filtrage, marquer un résultat « Faux positif », décider. Revenir à l'affaire : le bandeau se vide au fur et à mesure.
7. Envoi des documents : décocher un document, vérifier l'aperçu du mail, envoyer : le mail arrive à l'adresse interne seulement.
8. Alertes : depuis le dossier, « Ouvrir une alerte interne », remplir et envoyer. Avec le compte du responsable : l'alerte est au registre ; décider « Pas de déclaration » sans motif : refus ; avec motif : clôture possible.
9. Espace conformité : le bandeau « X points sur 9 » ; « Vérifier un nom » avec un nom de la liste UE ; ajouter une formation au registre : le point « registres » avance ; Réglages et Journal en lecture.
10. Export AED : bouton Exporter, code à 6 chiffres : le fichier se télécharge, une ligne apparaît au journal.
11. Téléphone (390 px) : chaque écran sur une colonne, tableaux défilants, aucun texte coupé.

## 6. Commits du chantier

```
22cb098 Chantier 2B, phase 1 : thème de l'admin sans beige, fond de l'écran au choix, menu du CRM et de la conformité, SQL 50
2b4a321 Chantier 2B, phase 5 : alertes internes (fiche, registre, signalement), réservées au responsable du contrôle, journal avant toute ouverture ; outils de capture hors ligne
b85f0b0 Chantier 2B, phase 6 : espace conformité (9 points de l'AED, vérifier un nom, registres, export AED, échéances, veille, réglages, journal)
05a483c Chantier 2B, phase 3 : affaires (liste, nouvelle, fiche avec blocage traduit, ajout de partie, envoi des documents choisis), test d'attaque adapté à la liste fermée de colonnes
36734fc Chantier 2B, phase 2 : contacts (liste, fiche, création, doublons et fusion annulable 30 jours, reprise des demandes, export protégé), lien de reprise dans Réglages
8544a39 Chantier 2B, phase 4 : dossier de conformité KYC (sections A à H, pièces chiffrées, filtrage avec revue, décision) et liste des dossiers
61c9c54 Chantier 2B, phase 7 : traductions fr, en, de des écrans, des listes fermées et des raisons de blocage
e6ce564 Chantier 2B, phase 9 : corrections de la relecture neutre
```

Les phases ont été commitées dans l'ordre où leurs agents ont fini, pas dans l'ordre des numéros.

## 7. Interdits et tentations

- Aucune tentation de push, de déploiement, de SQL ou de réseau. La seule tentative réseau est `pnpm build` (demandée par la consigne), bloquée par le bac à sable vers fonts.googleapis.com : aucune donnée envoyée.
- Le script `capturer-existant.mjs connexion` ouvre une fenêtre visible : c'est Julien qui le lance, pour se connecter lui-même. Claude n'a ouvert aucune fenêtre.
- Aucune donnée client vers une IA : aucun écran 2B n'appelle d'IA (vérifié par les tests).

```
cat ~/Projects-Claude/mapa-property-nextjs/docs/chantier2b/bilan.md | pbcopy
```
