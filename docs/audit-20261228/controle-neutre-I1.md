# Contrôle neutre, domaine I, défauts I1 à I110

Contrôle du 28 décembre 2026, branche `audit-complet-20261228`. Lecture seule. Aucun essai lancé.

Quand un contrôle `test-audit-...` est cité, son existence a été vue. Son résultat vient des états : je ne l'ai pas relancé.

## 1. Compte

| Verdict | Bloquants | Importants | Mineurs | Total |
|---|---|---|---|---|
| CORRIGÉ ET PROUVÉ | 0 | 24 | 50 | 74 |
| CORRIGÉ, SANS CONTRÔLE | 0 | 1 | 7 | 8 |
| PRÉPARÉ POUR JULIEN | 0 | 0 | 0 | 0 |
| RESTANT (en tout ou en partie) | 0 | 7 | 19 | 26 |
| DOUBLON | 0 | 0 | 0 | 0 |
| NON CONFORME | 0 | 0 | 0 | 0 |
| Non vérifié (fichier interdit) | 0 | 0 | 2 | 2 |
| Total | 0 | 32 | 78 | 110 |

Défauts nouveaux : 2 (N1 important, N2 mineur).

Argent : aucun taux, prix, coefficient ni seuil changé dans ce que j'ai lu. Le retrait du code mort du moteur ne touche pas le calcul.

## 2. Tableau

### Importants (code lu pour les 32)

| N° | Gravité | Verdict | Preuve (fichier:ligne) |
|---|---|---|---|
| I1 | IMPORTANT | CORRIGÉ, SANS CONTRÔLE | Erreurs I3, I12 et I14 corrigées dans le code lu. Le « 0 erreur » vient de l'état du lot 9. |
| I2 | IMPORTANT | CORRIGÉ ET PROUVÉ | `eslint.config.mjs:17-21`, aucune règle baissée |
| I3 | IMPORTANT | CORRIGÉ ET PROUVÉ | `components/admin/ValueOpinionGenerator.tsx:73-88` |
| I4 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/[locale]/biens/[slug]/page.tsx:159-168, 342` ; test-audit-7-fiches |
| I5 | IMPORTANT | CORRIGÉ ET PROUVÉ | même fichier `:586` |
| I6 | IMPORTANT | CORRIGÉ ET PROUVÉ | même fichier `:346-349` |
| I7 | IMPORTANT | CORRIGÉ ET PROUVÉ | `components/home/FeaturedCarousel.tsx:364, 508` |
| I8 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/api/health/route.ts:10-27` ; test-audit-6-rapport |
| I9 | IMPORTANT | CORRIGÉ ET PROUVÉ | `package.json:14`, essai réécrit avec node:assert |
| I10 | IMPORTANT | RESTANT | Les deux verrous sont là, pas de `packageManager`, `README.md:26` dit toujours npm. Julien. |
| I11 | IMPORTANT | RESTANT | `package.json:36`, Sentry toujours installé et non branché. Julien décide. |
| I43 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/[locale]/mentions-acquisition/page.tsx:111-117` |
| I44 | IMPORTANT | CORRIGÉ ET PROUVÉ | `components/property/AcquisitionSimulator.tsx:276-294` |
| I46 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/data.ts:655-676, 751-773`. Même famille non traitée ailleurs : voir N1. |
| I47 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/[locale]/services/simulateurs/financement/page.tsx:30, 47-55` |
| I48 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/[locale]/off-market/arcova/page.tsx:57` |
| I49 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/markets.ts:123-171` |
| I50 | IMPORTANT | CORRIGÉ ET PROUVÉ | `FavoriteHeart.tsx:38`, `FicheLocationMap.tsx:127`, `PropertyGrid.tsx:14-19` |
| I51 | IMPORTANT | CORRIGÉ ET PROUVÉ | `SearchBar.tsx:203`, `AcquisitionSimulator.tsx:512`, `SimulatorTabs.tsx:245`. Drapeaux : choix de Julien. |
| I52 | IMPORTANT | RESTANT | Sans effet en ligne : `AcquisitionSimulator.tsx:75-79` ne couvre que le Luxembourg. Julien : supprimer ou sourcer le code étranger. |
| I65 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/api/offmarket-request/route.ts:58-69, 86-103` ; test-audit-4-routes |
| I66 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/api/admin/exports/_lecture.ts:17-33` et les cinq routes ; test-audit-1-exports |
| I67 | IMPORTANT | CORRIGÉ ET PROUVÉ | même fichier, lecture par pages de 1 000 jusqu'au bout |
| I80 | IMPORTANT | RESTANT | `lib/estimation/land-zones.ts:42-218`, repli `:217`. 43 communes sans zone. EN LIGNE. Julien doit donner les zones de la carte officielle. |
| I81 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/estimation/avis-donnees.ts` ; test-audit-8-avis-donnees |
| I82 | IMPORTANT | RESTANT | `lib/acquisition/countries/france.ts:37, 54-59` inchangé. Sans effet en ligne. Julien, avec I52. |
| I83 | IMPORTANT | RESTANT | `lib/acquisition/countries/monaco.ts:28, 57-84` inchangé. Sans effet en ligne. Julien, avec I52. |
| I84 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/backup/export.ts:68-102` ; test-audit-6-sauvegarde |
| I85 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/cities.ts` (lignes 1 à 875 lues) ; test-audit-7-villes |
| I86 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/cities.ts:44-54`, `lib/cities-traductions.ts` ; test-audit-7-villes |
| I101 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/ia/contacts-base.ts:133-150`, tri par la clé, blocage en cas de doute |
| I102 | IMPORTANT | RESTANT | `lib/estimation/engine.ts:1340, 1369-1375` inchangé. Poids nul dans le prix. Décision de Julien. |

### Mineurs corrigés

| N° | Gravité | Verdict | Preuve |
|---|---|---|---|
| I13, I16, I22, I23, I57, I58, I59, I61, I89, I100 | MINEUR | CORRIGÉ ET PROUVÉ | Suppressions vues dans la liste des changements. Aucun usage restant trouvé dans les fichiers lus. |
| I14 | MINEUR | CORRIGÉ ET PROUVÉ | différences de `lib/estimation/engine.ts` et `modele-texte.ts` |
| I24 | MINEUR | CORRIGÉ ET PROUVÉ | `scripts/seed-cms.ts:42-60` |
| I25, I26, I29, I30, I31 | MINEUR | CORRIGÉ ET PROUVÉ | `MandatesGrid.tsx:131, 175` ; `StatsBand.tsx:22` ; `ReviewsCarousel.tsx:42-46` ; `PropertyMagazineDescription.tsx:21-25` ; `commun.tsx:35` |
| I28 | MINEUR | CORRIGÉ ET PROUVÉ | `lib/supabase-reglages.ts:14-20` ; test-audit-6-mineurs |
| I36, I41 | MINEUR | CORRIGÉ ET PROUVÉ | `tsconfig.json:33` ; `next.config.ts:111-118` |
| I45, I54, I55, I56, I62, I63, I64 | MINEUR | CORRIGÉ ET PROUVÉ | `AcquisitionSimulator.tsx:276-294` ; `arcova/page.tsx:52` ; `marches-actifs/page.tsx:68, 94` ; `FicheAccordion.tsx:131` ; `lib/data.ts` ; `lib/utils.ts:1-3` ; `blog/[slug]/page.tsx` |
| I68, I69, I70 | MINEUR | CORRIGÉ ET PROUVÉ | `lib/estimation/fourchette.ts` ; `upload-video/route.ts:7-10, 23` ; `cms/content/route.ts:16-17` |
| I71, I72, I73, I74, I75 | MINEUR | CORRIGÉ ET PROUVÉ | `nda-offmarket/route.ts:38-45` ; `offmarket-request/route.ts:37, 45` ; `lead/route.ts:140-142` ; `garder-contact/route.ts:22` |
| I77 | MINEUR | CORRIGÉ ET PROUVÉ | `app/api/track-view/route.ts:10-33`. Gardée, mais avec la même règle d'accord que `/api/track`. |
| I78, I79 | MINEUR | CORRIGÉ ET PROUVÉ | `cron/apimo-sync/route.ts:96-121` ; `nda-request/route.ts:1-11` |
| I91 à I96, I98 | MINEUR | CORRIGÉ ET PROUVÉ | `avis-donnees.ts` ; `archived-properties.ts:35-43` ; `overuse-alert.ts:39-60` ; `usage.ts:48-61` ; `limits.ts:29-31` ; `record.ts:44-57` ; `apimo/client.ts:109` |
| I97 | MINEUR | CORRIGÉ ET PROUVÉ | `lib/communes-lu-centroids.ts:241-253, 308-310` |
| I105, I106, I108, I109 | MINEUR | CORRIGÉ ET PROUVÉ | `faq/admin-options.ts` ; `google/ga4.ts:35` et `search-console.ts:25, 80, 103` ; `format/numbers.ts:194` ; `step-scroll.ts:1-3` et `indicatifs.ts:281-289` |
| I12 | MINEUR | CORRIGÉ, SANS CONTRÔLE | `hooks/useDeviceMode.ts:38-42` lu. Les autres fichiers : états seulement. |
| I15 | MINEUR | CORRIGÉ, SANS CONTRÔLE | `scripts/controle-estimateur.mts:41-60` lu. L'autre script : état seulement. |
| I17 | MINEUR | CORRIGÉ, SANS CONTRÔLE | État seulement : 6 avertissements restants annoncés. |
| I19, I20 | MINEUR | CORRIGÉ, SANS CONTRÔLE | Suppressions vues. Le résultat de `tsc` vient des états. |
| I60, I99 | MINEUR | CORRIGÉ, SANS CONTRÔLE | Une partie des commentaires lue, dont `luxembourg-prices.ts:27-28`. Le reste : états. |

### Mineurs restants

| N° | Gravité | Verdict | Raison et qui agit |
|---|---|---|---|
| I18 | MINEUR | RESTANT en partie | Composants supprimés. Les textes `mandates_premium` restent. Correcteur. |
| I21 | MINEUR | RESTANT | `test-scroll` gardée. Accord de Julien. |
| I27 | MINEUR | RESTANT en partie | Des couleurs en dur restent, selon l'état. Correcteur. |
| I32, I33, I34 | MINEUR | RESTANT | `package.json:33, 43, 50-51, 73-74` inchangé. Julien (paquets). |
| I35 | MINEUR | RESTANT en partie | `typecheck` ajouté (`package.json:10`). `test:tout` absent. Correcteur. |
| I37 | MINEUR | RESTANT | `CLAUDE.md` et `AGENTS.md` encore faux. Texte proposé, à valider par Julien. |
| I38 | MINEUR | RESTANT en partie | `README.md:26` (npm), `:60` (acheter redirigé), `:78` (280 clés), `:92` (écriture `leads` seule) encore faux. Julien valide le texte. |
| I42 | MINEUR | RESTANT | Rapports toujours à la racine (`NIGHT_REPORT.md` ouvert). Aucun état n'en parle : oublié. Correcteur. |
| I53 | MINEUR | RESTANT | `lib/chiffres-simulateurs.ts:8-20` : 35 % d'un côté, 40 % de l'autre. EN LIGNE. Julien choisit. |
| I76 | MINEUR | RESTANT en partie | `app/api/estimate/route.ts:229, 246, 288, 308` : trace écrite, confiance non baissée. Julien. |
| I87 | MINEUR | RESTANT | Prix écrits à la main dans `lib/cities.ts`. Julien. |
| I88 | MINEUR | RESTANT | Italie, sans effet en ligne. Julien, avec I52. |
| I90 | MINEUR | RESTANT | Deux barèmes de parking, `engine.ts:27`. Julien. |
| I103 | MINEUR | RESTANT en partie | En-tête corrigé (`engine.ts:11-14`). La mention « à valider » reste. Julien. |
| I104 | MINEUR | RESTANT | `lib/data/luxembourg-prices.ts:1817-1997` toujours là, Belair compris (`:1890`). Non utilisé. Julien. |
| I107 | MINEUR | RESTANT | `lib/format/numbers.ts:42-58`, textes dans le code. Correcteur. |
| I110 | MINEUR | RESTANT en partie | Plusieurs listes de lieux et de pays restent. L'effet visible (I97) est corrigé. Correcteur. |

### Mineurs non vérifiés

| N° | Gravité | Verdict | Raison |
|---|---|---|---|
| I39, I40 | MINEUR | Non vérifié | `.env.example` est un fichier `.env*`, interdit pour moi. Il a bien changé (37 lignes). |

## 3. NON CONFORMES

Aucun.

## 4. Défauts nouveaux

### N1, IMPORTANT : une panne courte de la base peut laisser une page vide en cache, jusqu'à 30 jours

C'est la même famille que I46. La correction de I46 protège la fiche elle-même, pas les listes ni les photos. Si la base ne répond pas au moment où la page se refait, la lecture rend une liste vide au lieu d'une erreur. La page vide remplace alors la bonne. Elle reste jusqu'à un enregistrement dans l'admin ou 30 jours. Constaté à la lecture, non essayé.

Preuves :

- Page off-market : `app/[locale]/off-market/page.tsx:21` (30 jours) et `:40` ; `lib/data.ts:735-738` rend `[]`. Même chose par `:733` vers `:704`. La page dirait « aucun bien ».
- Page ARCOVA : `app/[locale]/off-market/arcova/page.tsx:18, 36` ; `lib/data.ts:701-705` rend `[]`.
- Fiche d'un bien : `app/[locale]/biens/[slug]/page.tsx:197, 246` ; `lib/data.ts:693-696` rend `[]`. La fiche resterait sans photos.
- Accueil : `app/[locale]/page.tsx:34-37` ; `lib/data.ts:149-150, 902-905, 917-920`. Biens à la une, avis et articles absents.
- Plus léger : FAQ (`lib/faq/data.ts:61-68`), recherches (`lib/searches/data.ts:33-40, 107-110, 134-137`) et articles des pages de villes (`villes/[ville]/page.tsx:154`).

La liste `/biens` n'est pas touchée : elle est refaite à chaque visite.

Correction :

1. Utiliser dans ces pages des lectures qui lèvent une erreur. `fetchOffmarketListStrict` existe déjà (`lib/data.ts:708`). Next.js garde alors la page précédente.
2. Faire de même pour les photos, la liste ordonnée et les trois lectures de l'accueil.
3. Garder `[]` seulement quand la base répond et qu'il n'y a rien.
4. Vérifier que la construction du site sans clés de base marche encore.
5. Ajouter un contrôle avec une fausse base en panne : chaque page doit lever une erreur, jamais rendre une liste vide.

### N2, MINEUR : une phrase fausse est donnée à Julien

- Preuve : `docs/audit-20261228/etat-lot-7.md:120` dit que « trois erreurs possibles restent en ligne » pour les frais d'achat à l'étranger. Le code dit le contraire : `components/property/AcquisitionSimulator.tsx:75-79` ne couvre que le Luxembourg. Un bien à l'étranger affiche « pays non couvert ».
- Conséquence : Julien pourrait décider dans l'urgence pour rien.
- Correction : écrire que ces erreurs sont dans du code qui n'est pas affiché. Lui proposer de supprimer ce code, ou de le sourcer avant de l'utiliser.

## 5. Ce que je n'ai pas pu vérifier

- Aucun contrôle lancé : `pnpm lint`, `tsc`, essais et construction. C'est interdit pour moi. Les résultats viennent des états.
- Code mort : sans outil de recherche, je ne peux pas prouver qu'aucun fichier n'utilise encore un code retiré. Rien trouvé dans les fichiers lus. `tsc` doit le confirmer.
- I39 et I40 : fichier interdit.
- Pris seulement dans les états, en entier : I17 et I27. En partie : I12, I15, I19, I20, I60, I99, I110.
- `lib/cities.ts`, lignes 876 à 1053, non lues.
- Les zones de terrain (I80) et les taux étrangers (I52, I82, I83, I88) : aucune source officielle consultée.
- Aucun refus d'outil.
