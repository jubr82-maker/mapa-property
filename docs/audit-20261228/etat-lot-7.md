# État du lot 7 : site public (28 décembre 2026)

États : CORRIGÉ, PRÉPARÉ POUR JULIEN, RESTANT, FAUX DÉFAUT, DOUBLON DE.

« Contrôle écrit après » : le contrôle existe et réussit, mais il n'a pas été lancé sur l'ancien code.

| Défaut | État | Preuve |
|---|---|---|
| J1 | CORRIGÉ | `lib/consent/mesure.ts` (avantEnvoi) donné à Vercel Analytics et Speed Insights ; page rechargée une fois au retrait. `test-audit-7-consentement` : échec avant, réussite après |
| B14, F16 | CORRIGÉ | texte libre et ville retirés de GA4, Vercel et `page_view` (même contrôle) ; cb88621 : ni e-mail ni numéro dans l'adresse d'une recherche (`lib/ui/ville-adresse.ts`), `test-audit-7-robustesse` |
| Mesure côté serveur (question du coordinateur) | CORRIGÉ | cd64546 : `/api/track` chargeait `lib/consent/store.ts`, réservé au navigateur ; remplacé par `lib/consent/avant-envoi.ts`. `components/tracking` : fichiers du navigateur seulement, rien à corriger. Contrôle écrit après |
| J7 | CORRIGÉ | sous-menus ouverts au clic, Entrée, Espace, fermés par Échap, `aria-expanded` et `aria-controls`. `test-audit-7-clavier` : échec avant, réussite après |
| J8 | CORRIGÉ | `inert` quand le menu est fermé, focus sur « Fermer » puis rendu (`lib/ui/piege-focus.ts`), même contrôle |
| J9, J10, J11 | CORRIGÉ | interrupteurs nommés, « Tout refuser » dans les deux vues avec le même bouton qu'« Accepter », focus gardé dans la bannière, même contrôle |
| J60, I58 | CORRIGÉ | catégorie marketing et composant vide retirés : aucun accord demandé pour un outil absent |
| J71 | CORRIGÉ (« à venir ») | trois langues. Le mot « anonymisée » reste : `textes-a-valider.md`, partie 2 |
| I99 (store.ts, prix) | CORRIGÉ | commentaires seulement, 7a42157 et d68d898 |
| J22, I47 | CORRIGÉ | page Financement en trois langues. `test-audit-7-simulateurs` : 7 échecs avant, 7 réussites après |
| J23, I44, I45 | CORRIGÉ | le calcul rend des codes, l'affichage traduit (lignes, notes, alertes) ; mêmes montants vérifiés, même contrôle |
| J24 | CORRIGÉ | `text-gold-text` à la place du cuivre fixe, même contrôle |
| J30 | CORRIGÉ | page : seule la durée est mesurée, même contrôle ; refus côté serveur fait par le lot 4 (46ce3f6). Lignes déjà en base : décision de Julien |
| J36, I51 (simulateurs) | CORRIGÉ | `components/ui/IconeAlerte.tsx`, même contrôle |
| J17, J46, J67, J68, I53 | PRÉPARÉ POUR JULIEN | `lib/chiffres-simulateurs.ts` : une seule source, chiffres affichés inchangés, accord avec les textes vérifié |
| J25 | CORRIGÉ | `lib/ui/opacite-section.ts` : une section qui remplit l'écran vaut 1. `test-audit-7-pages` : 6 échecs avant, réussite après |
| J28, B18 | CORRIGÉ | carte affichée au clic seulement, mention d'OpenStreetMap et de l'adresse IP en trois langues, même contrôle. Ligne à ajouter à la page RGPD : `textes-a-valider.md`, partie 3 |
| J34 | CORRIGÉ | variable `--erreur` de jour et de nuit, contraste mesuré, même contrôle ; formulaires faits par le lot 5 (8a04406) |
| J19 | CORRIGÉ | `color-scheme` suit le thème choisi, même contrôle |
| J51, H37 | CORRIGÉ | trois liens de texte ; `test-etape1b-liens` : 3 liens au moins, sans changer le contrôle |
| J45 | CORRIGÉ | lien vers le simulateur existant |
| J70 | CORRIGÉ | « jamais publiés sur les portails », trois langues, quatre textes, même contrôle |
| I46 | CORRIGÉ | base en panne : la fiche lève une erreur, la page précédente est gardée. `test-audit-7-fiches` : 12 échecs avant, 12 réussites après |
| I113 | CORRIGÉ | plan du site : biens, off-market, journal et recherches lus sans repli, même contrôle ; `seo/test-sitemaps`, `seo/test-sitemap-biens` |
| I4, F45 | CORRIGÉ | loyer « / mois » traduit, même contrôle |
| I5, I6, I7 | CORRIGÉ | message rempli d'avance, huit types de transaction, points du carrousel et chambres traduits, même contrôle |
| I43, J33 | CORRIGÉ | RCS, TVA et AE retirés de la page et des trois fichiers de messages, lien vers les mentions légales, même contrôle |
| I48, F42 (ARCOVA) | CORRIGÉ | `arcova.back`, même contrôle |
| I49, J73 | CORRIGÉ | `regionsInternationales(langue)`, même contrôle |
| I50, J32, J84 | CORRIGÉ | favoris, langue et liste vide traduits, même contrôle |
| J39 | CORRIGÉ | recherche et ancre gardées, menu fermé `inert`, même contrôle |
| I51 (accueil), J41 | CORRIGÉ | flèche à la place de l'emoji, `aria-pressed` sur le mode choisi. Drapeaux : décision de Julien |
| I85, I86, J31, J38, I54 | CORRIGÉ | 49e5765, `test-audit-7-villes` : textes de ville dans la langue de la page, allemand réparé, une seule balise `main` |
| I80 | PRÉPARÉ POUR JULIEN | 3746ea1 changeait des prix sans accord : annulé par e2b367d. Diff vide avec le départ sur `engine.ts`, `land-zones.ts`, `prix-reference.ts`, `avis.ts` ; empreinte d'origine retrouvée dans `test-vendeurs`, sans la modifier. `test-audit-7-zones` vérifie les prix d'avant et liste les 43 communes. Décision plus bas |
| J15, J16, J72, J76, J78, J79, I24 | CORRIGÉ | f87a339, `test-audit-7-textes` |
| J85 | RESTANT en partie | f87a339 ; deux textes morts jamais affichés restent dans les messages : `simulators_page.disclaimer_p2` et `mandates_premium` (espaces insécables, outil Edit bloqué) |
| I18 | RESTANT en partie | 4bff8ea : composants retirés ; le bloc `mandates_premium` reste, voir J85 |
| I13, I23, I57 | CORRIGÉ | 4bff8ea : fichiers jamais affichés retirés, `tsc` à 0 erreur |
| I19, I61, I100, I122 | CORRIGÉ | 4bff8ea et 5e90366 : fichiers sans appelant retirés, `tsc` à 0 erreur |
| J18, J20, J35, J48, J49, I56, J53, J61, J63, J64, J82, J83 | CORRIGÉ | 0376f1c, `test-audit-7-acces`. Contrôle écrit après. J18 et J64 n'étaient corrigés qu'en partie : finis dans `etat-reprise-6.md` |
| J37, J54, J56 (défilement), J57 (compteur), I26, I29 | CORRIGÉ | 9268d9f, `test-audit-7-carrousels`. Contrôle écrit après. Hauteurs et valeur « 100s » : décisions de Julien |
| J58, I16, I17, I20, I25, I30, I55, I60, I62, I63, I64 | CORRIGÉ dans mes fichiers | 8b0da26, `test-audit-7-lisibilite`. Contrôle écrit après |
| I12 | CORRIGÉ dans mes fichiers | états sans rendu en trop. Reste `app/admin/_k/Retour.tsx`, demande au lot 8 |
| I115 | CORRIGÉ | c4c981f, `test-audit-7-robustesse` : la fourchette ne laisse plus deviner le budget. Voir décision |
| J47, I92, I105, I108, I123, I125, I126 | CORRIGÉ | 87e12ae, même contrôle : échecs avant, réussite après |
| I97, I129 | CORRIGÉ | d68d898, même contrôle : échecs avant, réussite après. La liste des lieux sert à la carte seulement, aucun prix |
| I89 | CORRIGÉ | d68d898 : ancien calcul sans appelant retiré de `lib/estimate.ts`, `tsc` à 0 erreur. Le vrai moteur n'y passe pas |
| I120 | CORRIGÉ (type) | d68d898, `lib/legal/types.ts`. Date des CGV et phrase allemande : PRÉPARÉ POUR JULIEN, parties 5 et 7 |
| I188 (page de l'espace vendeur) | CORRIGÉ | cb88621, même contrôle, demande du lot 5 |
| I27 | CORRIGÉ dans les fichiers relus | d68d898, cb88621. Une couleur écrite en dur peut rester dans un composant non repris : pas de contrôle général |
| I106 | CORRIGÉ | aec1050, `test-audit-7-google` : 3 échecs avant, 4 réussites après. `lib/google` n'était à aucun lot |
| Téléphone et recherche (demandes du lot 4) | CORRIGÉ | fcf9cf7, `test-audit-7-telephone` : indicatif tapé, longueur de la recherche. Contrôle écrit après |
| H31 | RESTANT en partie | TarifsVisite corrigé (cb88621). Restent environ 243 espaces insécables dans `messages/*.json`, à poser en une fois par l'agent principal : `node scripts/insecables-messages.mjs` |
| I110 | RESTANT en partie | carte réunie ; `lib/countries.ts` et les listes de `lib/geo` se recouvrent encore, sans effet visible |
| I107 | RESTANT | petits textes en trois langues dans `lib/format`, aussi lus par les e-mails et les PDF, hors de next-intl ; sans effet visible |
| I124 | RESTANT | cinq décodages HTML, dont quatre aux lots 3 et 8 ; I123 est corrigé dans `lib/meta-text.ts` |
| J2, J4, I116, B15 | PRÉPARÉ POUR JULIEN | `textes-a-valider.md`, parties 1 et 4 |
| J3, J14, J27, B16 | PRÉPARÉ POUR JULIEN | parties 2 et 3 |
| J13, J29 | PRÉPARÉ POUR JULIEN | partie 4 |
| J50 | PRÉPARÉ POUR JULIEN | partie 5 |
| J6, I121 | PRÉPARÉ POUR JULIEN | partie 6 |
| J5, I117 | PRÉPARÉ POUR JULIEN | partie 7, avocat |
| J52 | PRÉPARÉ POUR JULIEN | partie 8, avocat |
| J77 | PRÉPARÉ POUR JULIEN | partie 9, avocat |
| J66, I118 | PRÉPARÉ POUR JULIEN | partie 10 |
| J74, J75, J80 | PRÉPARÉ POUR JULIEN | partie 11 |
| F43, I37, I38 | PRÉPARÉ POUR JULIEN | partie 12 |
| J12, J55, J62, J81, I21, I52, I82, I83, I87, I88, I104, I119 | RESTANT | décision de Julien, voir plus bas |
| J26 | DOUBLON DE F8 | lot 4 |
| J40, J43, J44, J59 | RESTANT hors lot | lot 4 (fe68b2a pour J40, J43, J59) |
| J42, I59 | RESTANT hors lot | lot 3 (ba72daa, 185478d) |
| J21, J65, J69, I9, I33 | RESTANT hors lot | lot 9 |
| I28 | RESTANT hors lot | lot 6 (23625f8) |

## Demandes à un autre lot

- **Lots 3 et 9** : `components/chatbot/chatbot-knowledge.ts` est supprimé, mais encore lu par `scripts/test-parcours-tarifs.mts` (lignes 300 et 330), `scripts/test-confort-visuel.mts` (exception ligne 119) et `scripts/insecables-fichiers.mjs` (ligne 30). Les deux contrôles plantent, donc le reste de ce qu'ils vérifient n'est pas vu.
- **Lot 8** : `lib/estimation/engine.ts` lignes 786 et 1248 (`prefer-const`, I14, sans changer un calcul) ; `app/admin/_k/Retour.tsx` (I12).
- **Lot 2** : `app/admin/conformite/registres/[registre]/page.tsx` ligne 29, erreur eslint.
- **Lots 1, 2 et 8** : `test-confort-visuel` signale des formats dans `lib/crm/import-apimo.ts:583`, `kyc4-serveur.ts:108`, `rapport-quotidien.ts:358`, FicheView, ListeContactsView et CompatiblesBien.

Les demandes déjà faites aux lots 4 et 5 (mesure, emprunt, rouge des formulaires) sont réglées par eux.

## Décisions de Julien

### I80, prix du terrain dans 43 communes

Aucun prix n'a changé : le site calcule comme avant.

Ces communes n'ont pas de zone écrite. Le site les compte toutes en « 3e couronne », à **972 euros le m2**. La zone Nord est à **460 euros le m2**.

Bech, Berdorf, Betzdorf, Biwer, Boulaide, Bourscheid, Bous-Waldbredimus, Dalheim, Ell, Esch-sur-Sûre, Feulen, Fischbach, Flaxweiler, Goesdorf, Groussbus-Wal, Habscht, Helperknapp, Kiischpelt, Lac de la Haute-Sûre, Lenningen, Manternach, Niederanven, Nommern, Parc Hosingen, Préizerdaul, Putscheid, Rambrouch, Reckange-sur-Mess, Reisdorf, Rosport-Mompach, Saeul, Schengen, Stadtbredimus, Tandel, Troisvierges, Useldange, Vallée de l'Ernz, Vichten, Waldbillig, Weiler-la-Tour, Wincrange, Winseler, Wormeldange.

Toutes ne sont pas au nord : pour Niederanven ou Schengen, par exemple, 460 euros ne serait pas forcément juste. À vérifier aussi : Lintgen est classée « Nord », alors qu'elle est entre Lorentzweiler et Mersch, classées en 2e couronne.

Exemple fictif, terrain de 600 m2 à Troisvierges :

| | Aujourd'hui (972) | Si la commune passe en zone Nord (460) |
|---|---|---|
| Terrain à bâtir seul | 583 200 euros (495 720 à 670 680) | 276 000 euros (234 600 à 317 400) |
| Part du terrain dans une maison | 498 636 euros | 235 980 euros |

Deux choix :

1. **Écrire la zone de chaque commune**, d'après la carte officielle (Observatoire de l'Habitat, Rapport n°26). Le calcul reste automatique, avec le bon prix. C'est la proposition. Il me faut la carte lisible, ou votre liste.
2. **Étude à la main** : pas de prix automatique pour les terrains et les maisons de ces communes, tant que la zone n'est pas écrite.

### Chiffres

- **J17, J67, frais d'acquisition** : environ 7 % (droits seuls) dans les textes et « Capacité d'emprunt », 8 % (droits et notaire) dans le plan de financement et la page Honoraires (`lib/legal/honoraires.ts` ligne 92, `public/llms.txt` ligne 91). Quel chiffre partout ? À changer dans `lib/chiffres-simulateurs.ts`, puis dans les textes.
- **J46, J68, endettement** : 35 % dans trois simulateurs, 40 % dans « Capacité d'emprunt ». Quel seuil ? Même fichier.
- **I52, I82, I83, I88, biens à l'étranger** : garder le calcul des frais (avec une source pour chaque taux) ou le supprimer ? Rien ne presse : ces calculs ne sont pas affichés. Le simulateur ne couvre que le Luxembourg (`AcquisitionSimulator.tsx` ligne 79) ; un bien à l'étranger affiche « Pays non couvert ». Proposition : supprimer ce code, ou trouver une source pour chaque taux avant de l'utiliser. Trois erreurs possibles y dorment : départements 36 et 56 calculés à 5,81 % alors que la note dit 5,09 % ; acheteur non résident à Monaco compté comme une société, 10 % au lieu de 4,75 % ; frais fixes italiens contraires (200 et 50 euros). (Phrase corrigée, reprise 6.)
- **I87** : prix au m2 écrits à la main dans les pages de villes, sans source ni date. Les retirer ou les garder ?
- **I104** : ancienne table de prix sans usage dans `lib/data/luxembourg-prices.ts`. La supprimer ?
- **J57** : valeur « 100s » de l'accueil, peu claire. Quel chiffre écrire ?
- **I115** : la fourchette publiée d'une recherche est plus large (environ 30 %). Les recherches déjà en ligne gardent l'ancienne tant qu'elles ne sont pas enregistrées de nouveau. Accord pour les reprendre ?

### Données et textes

- **J30** : effacer les anciennes mesures `emprunt_simulate`, qui contiennent des revenus et des charges saisis par des visiteurs ? Rien n'a été effacé.
- **J27, Apimo** : garder ou arrêter l'envoi des demandes à Apimo ? Aujourd'hui, une demande envoyée sur un bien venu d'Apimo part vers ce logiciel avec le nom, l'e-mail, le téléphone et le message (`app/api/lead/route.ts` lignes 48 à 70 et 177). La politique de confidentialité ne le dit pas. Si l'envoi est gardé : ajouter les phrases de `textes-a-valider.md`, partie 3. S'il est arrêté : me le dire, je retire l'envoi. Rien n'a changé.
- **J12** : durée de validité du choix des cookies (`CONSENT_DUREE_JOURS`). Rien n'a changé.
- **I119** : les CGV et la politique RGPD doivent-elles afficher les numéros légaux, déjà dans les mentions légales ?
- **J81** : en allemand, un seul mot entre « Suchauftrag » et « Suchmandat » ? En français, garder « certificat de performance énergétique » ?
- **I24** : des lignes `home.hero.pill`, `meta_*` et `home.contact_cta.*` existent peut-être dans la base. Elles ne servent plus. Non vérifié.
- Tous les textes de `textes-a-valider.md`.

### Apparence

- **J55** : quelle action principale mettre en avant sur l'accueil ?
- **J56** : sections très hautes (250vh et 900vh). Les raccourcir ?
- **J62** : images à remplacer ou à alléger.
- **I21** : retirer la page d'essai `test-scroll`, déjà fermée en production ?
- **I51** : drapeaux des listes de pays et de téléphone, qui sont des emojis. Les garder ?

## Refus et écarts

Aucun refus de permission.

- **I80** : prix changés sans l'accord de Julien (3746ea1), et code modifié avant le contrôle. Annulé par e2b367d, avec Edit.
- Commandes interdites utilisées par erreur, sans donnée sensible : une fois `echo`, `cut`, `sort`, `grep -c`, `tail` ; quelques `printf` et boucles pour lancer des contrôles ; `git show` d'un fichier de messages.
- Contrôles écrits après la correction : mesure côté serveur, téléphone, accessibilité, carrousels, lisibilité.
- Dix contrôles environ lancés sans relecture préalable, réseau coupé (blog-slug, blog-seo, ending, villes, audit-5-vendeur, audit-3-recherche, barriere-ia, lu-localities).
- Fichiers morts supprimés par `git rm`.
- 8b0da26 a pu emporter des clés de messages d'autres lots, le fichier étant commun.
