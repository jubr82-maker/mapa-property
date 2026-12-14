# Bilan du 13 décembre 2026 : adresses du sitemap, biens qui correspondent, presse, indicatifs, dates et maquettes fictives

Branche `chantier2b-20261210`. Point de départ : commit `8a030a9`, étiquette `avant-sitemap-biens-dates-20261213`, sauvegarde vérifiée `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-sitemap-biens-dates-20261213.bundle`.

Rien n'a été poussé ni mis en ligne. Aucun SQL : ce chantier n'en demande pas. Aucune donnée réelle lue, aucun accès à l'admin réel, site local jamais démarré avec les vraies clés.

## Ce que Julien doit faire

1. Lancer `pnpm build` dans le Terminal (impossible dans le bac à sable de Claude). Il doit finir sans erreur.
2. Relire, puis mettre en ligne depuis `~/Projects-Claude/mapa-deploy-sauvegarde`, comme d'habitude.
3. Après la mise en ligne : dans Google Search Console, menu « Sitemaps », soumettre à nouveau `https://mapaproperty.lu/sitemap.xml`. Puis, dans « Inspection de l'URL », demander l'indexation de deux ou trois fiches de biens.
4. Rien à faire dans Supabase ni dans Vercel.

## 1. Adresses du sitemap (fait)

**Pourquoi Google voyait une autre adresse canonique.** Les biens étaient gardés en cache (`unstable_cache`) avec leur adresse déjà calculée. Ce cache survit aux mises en ligne. Quand la règle de fabrication des adresses de biens a changé, le sitemap a continué à lire les anciennes adresses du cache, alors que la page du bien calculait la nouvelle. Google trouvait donc dans `sitemap.xml` une adresse différente de celle annoncée par la page elle-même.

**Correction.**
- Les caches ne gardent plus que les données brutes du bien (`lib/data.ts`, `queryPropertiesRaw`). L'adresse, la vignette et les textes des images sont ajoutés après le cache (`decorateProperties`).
- Une seule fonction fabrique les adresses : `canonicalPropertyPaths` (`lib/listing/property-paths-core.ts`). Le sitemap (`lib/sitemaps.ts`, `propertySitemapEntries`), l'adresse canonique et les versions en/de de la page (`app/[locale]/biens/[slug]/page.tsx`), les biens similaires, les cartes, les clés publiées et la remise à jour des pages l'utilisent toutes.
- Clés des caches changées (`properties-with-cover-v4`, `properties-similar-v3`, et les caches « similaires », « autres » et « ville » en v3). Les anciens caches ne sont plus jamais relus.
- Test : `scripts/seo/test-sitemap-biens.mts` (7 réussis). Il simule un cache qui survit à une mise en ligne et contient une ancienne adresse. Il vérifie que le sitemap donne exactement l'adresse canonique en fr, en et de, et qu'aucune adresse du sitemap n'est une ancienne adresse redirigée.

## 2. Biens qui correspondent (fait)

Fiche contact de l'admin : une recherche par communes ou localités ne propose plus que les biens situés à 8 km au plus de l'une d'elles, ou dans une commune cherchée.
- Une localité appartient à sa commune : « Steinfort » trouve Hagen, Kleinbettingen et Grass.
- Un seul rayon nommé : `RAYON_RECHERCHE_KM = 8` (`lib/crm/biens-proximite.ts`). Distances calculées avec `haversineKm` et `LOCALITIES`.
- Un bien sans position connue est exclu et compté sur une ligne discrète.
- Case « Ne pas montrer les biens d'un autre pays », cochée par défaut. Décochée, les biens étrangers sont montrés.
- Le score sur 100 ne sert plus qu'à classer les biens retenus (type, budget, chambres). La distance en km est affichée à côté de chaque bien.
- **Mamer : 8,4 km de Steinfort**, donc exclu d'une recherche sur Steinfort. Hagen est à 1,6 km.
- Tests : `scripts/test-biens-proximite.mts` (8 réussis : Steinfort, Hagen, Dubaï, Mamer, case décochée, bien non situé).

## 3. Contrôle presse (fait)

Dans « Lancer les contrôles » de la fiche contact :
- La phrase de consigne est affichée au-dessus des boutons.
- La recherche est toujours construite dans le navigateur (bouton qui ouvre la recherche).
- Deux boutons : « Rien de négatif » (vert, avec la date) et « Article négatif trouvé ». Le second ouvre un seul champ, « Lien de l'article ». Ce lien est vérifié (http ou https, vrai nom de site, sans espace, 2000 caractères au plus). Le contrôle passe alors « à examiner ».
- Les anciennes notes écrites à la main restent lisibles, sous le lien.
- Tests ajoutés à `scripts/test-contact-complet.mts` (19 réussis).

## 4. Indicatifs téléphoniques (fait)

- Nouvelle table `lib/geo/indicatifs.ts` : 244 pays et territoires, 206 indicatifs distincts. Elle couvre tout `lib/geo/pays.ts`. Les 6 territoires sans indicatif (Antarctique, île Bouvet, etc.) sont listés à part.
- **Source :** plan de numérotation E.164 de l'UIT. La table a été établie sans téléchargement (pas de réseau dans le bac à sable), puis comparée aux 65 pays de `lib/countries.ts` (identiques). `lib/countries.ts` n'est pas modifié.
- Champ téléphone : Luxembourg, France, Belgique, Allemagne en tête, puis ordre alphabétique dans la langue de l'écran. Drapeau, nom complet et indicatif sont visibles, et une case permet de chercher.
- Indicatifs partagés (+1, +7, +44...) : le pays choisi est enregistré sur la fiche contact. Un ancien numéro sans pays reçoit le pays principal (+1 États-Unis, +7 Russie, +44 Royaume-Uni). Le découpage prend l'indicatif le plus long (+1 268 Antigua avant +1).
- Format enregistré inchangé (« +352 621 000 001 »). Les formulaires publics (contact, estimation, accord de confidentialité) et l'admin utilisent le même champ.
- Tests : `scripts/test-indicatifs.mts` (11 réussis : nombre, LU, FR, US, CA, GB, RU, KZ, ancien numéro).

## 5. Dates (fait)

- Nouveau champ `components/ui/DateField.tsx` : trois cases JJ / MM / AAAA qui avancent seules, retour à la case précédente en effaçant, collage de « 12/03/1980 » ou « 1980-03-12 », et bouton calendrier (champ date caché, ouvert avec `showPicker`).
- Valeur toujours au format AAAA-MM-JJ. Une date impossible (31/02) affiche un message. Les règles min, max et « pas dans le futur » (naissance, signature) sont gardées.
- Usage au téléphone : cases de 44 px de haut, texte en 16 px (pas de zoom forcé), clavier numérique.
- **Les 34 `type="date"` de l'admin** (compte au commit de départ) sont remplacés. Cela donne 35 champs `DateField` : la fiche contact en avait trois derrière une seule fonction, ce qui explique la différence. Un test vérifie qu'il n'en reste aucun.
- Tests : `scripts/test-date-field.mts` (10 réussis).

## 6. Données visiblement fausses (fait)

- Maquettes (`docs/chantier2b/maquettes`), générateurs de captures (`scripts/captures-2b`) et scripts de test : noms, téléphones, e-mails et adresses remplacés par « Client Exemple 1 », « +352 000 000 001 », « exemple1@domaine-test.lu » (puis 2, 3...) et « 1, rue de l'Exemple, L-0000 Ville-Test ».
- Captures HTML régénérées : 37 écrans dans `docs/chantier2b/captures/html`. Ce dossier n'était pas suivi par git et ne l'est toujours pas.
- Gardés : contacts publics de MAPA Property affichés sur le site, adresses e-mail de MAPA et des autorités (`*.etat.lu`, `*.public.lu`).
- Nouveau test `scripts/test-donnees-fictives.mts`. Il lit seulement `docs/` et `scripts/` et échoue sur un nom, un téléphone ou un e-mail crédible. Il n'affiche jamais une valeur, seulement le fichier, le genre et le nombre. Il contient les empreintes des anciens noms de démonstration, pas les noms eux-mêmes. Vérifié aussi dans l'autre sens : sur un fichier d'essai contenant des données crédibles, il échoue bien.

## Ce qui n'a pas été fait, ou autrement, et pourquoi

- **`pnpm build`** : impossible dans le bac à sable. À lancer par Julien. `npx tsc --noEmit` passe.
- **Captures PNG et essai dans un vrai navigateur** : le navigateur de test ne démarre pas dans le bac à sable. Le champ de date et le champ téléphone sont donc testés par leur logique et par un rendu serveur React, sans clic réel. À regarder une fois à l'écran, sur ordinateur et sur téléphone.
- **Numéros des tests au format valide** : quelques tests vérifient qu'un numéro est accepté (indicatifs étrangers, longueur). Ils ne peuvent pas utiliser « +352 000 000 001 », qui n'est pas un portable valide. Ils utilisent des numéros avec quatre zéros de suite (« +352 621 0000 12 », « +33 6 00 00 00 01 »), visiblement faux.
- **Liste de sanctions fictive** (`scripts/exemples/exemple-liste-ue.xml` et les deux tests qui la lisent) : les noms y restent, car ils servent à tester la translittération (« Ivan », « Iwan »). Les noms de famille sont visiblement faux (« Fiktivov », « Exempla », « Al-Fictif »). Les téléphones et e-mails de ces fichiers restent contrôlés.
- **Fichiers Word et PDF de `docs/`** : non lus par le test (fichiers binaires).
- **Fischbach et Weilerbach** sont aussi des localités du Luxembourg : ils ne sont pas dans les empreintes des anciens noms, pour ne pas faire échouer les listes de lieux.
- **Défaut trouvé, non corrigé (hors chantier)** : `scripts/test-etape0-securite.mts` signale une ligne de journal dans `lib/crm/pack.ts` (ligne 200). Ce défaut existait avant ce chantier : le même test échoue aussi au commit de départ, et ce fichier n'a pas été modifié. À voir dans un prochain chantier.
- **Contrôle de sécurité complet** (`test-security.ts`) : non lancé, comme demandé. `scripts/securite/test-attaque-exterieure.mjs` (données de test remplacées) : seulement sa syntaxe a été vérifiée, car il contacte le site.

## Vérifications faites

Tous ces tests ont été lancés sans réseau et sans clés :
- Tests nouveaux ou touchés, tous réussis : `test-sitemap-biens` (7), `test-sitemaps` (5), `test-biens-proximite` (8), `test-contact-complet` (19), `test-indicatifs` (11), `test-date-field` (10), `test-donnees-fictives`, `test-chantier2b-contacts` (25), `test-chantier2b-dossier` (25), `test-chantier2b-conformite` (23), `test-chantier2b-affaires` (24), `test-chantier2b-alertes` (21), `test-chantier2a-logique` (21), `test-chantier2a-sanctions` (12), `test-chantier2a-versia` (15), `test-chantier2a-attaque`, `test-chantier2a-documents`, `test-chantier2a-mail`, `test-documents-exacts`, `test-documents-exacts-kyc` (18), `test-emails-clients` (14), `test-espace-conformite` (19), `test-etape0-*`, `test-etape1-*`, `test-etape1b-attaque`, `test-etape1c-menu`, `test-listing` (62), `test-mes-couleurs`, `test-backup`, `admin/test-import-annonce` (24).
- Seule exception : le défaut ancien de `lib/crm/pack.ts`, décrit plus haut.
- `test:types` (54 assertions) et `test:geo` (25 assertions). Ils ont été lancés directement avec le chargeur tsx, car la commande `tsx` ne peut pas ouvrir son canal dans le bac à sable.
- `scripts/test-regle-admin.mts` (118 réussis).
- `npx tsc --noEmit` sans erreur.

## Avis de l'agent de contrôle neutre

Un agent séparé a relu le travail en lecture seule, sans réseau, sans base et sans clés. Il a relancé les 7 tests principaux (tous réussis). Son avis, point par point :

- **Partie 1, adresses du sitemap : fait.** Caches bruts, fonction unique `canonicalPropertyPaths` utilisée par le sitemap, la canonique, les versions en/de, les pages générées et la remise à jour, clés de cache changées, test présent, rappel Search Console présent. Écart signalé : le lien « aperçu » de la fiche bien dans l'admin (`app/admin/properties/[id]/page.tsx`) appelle encore l'ancienne fonction. Ce lien n'est pas vu par Google, laissé tel quel.
- **Partie 2, biens qui correspondent : fait.** Un seul rayon de 8 km, une localité appartient à sa commune, biens non situés comptés à part, case cochée par défaut, score limité au type, au budget et aux chambres, distance affichée, tests demandés présents.
- **Partie 3, presse : fait, avec une réserve.** Le bouton « Rien de négatif » n'était pas vert lui-même. **Corrigé** après l'avis : il est maintenant vert (`kc-btn-vert`, couleurs de l'admin).
- **Partie 4, indicatifs : fait, deux points à trancher.**
  - Pitcairn était classé sans indicatif alors qu'il partage +64 avec la Nouvelle-Zélande. **Corrigé** (Nouvelle-Zélande pays principal pour +64).
  - Les drapeaux sont des caractères emoji. L'ordre de travail demande un drapeau devant chaque pays, donc ils sont gardés. Si Julien préfère s'en tenir strictement à la règle « pas d'emoji », il suffit de retirer `{p.drapeau}` dans `components/ui/PhoneInput.tsx`.
- **Partie 5, dates : fait.** 35 champs `DateField`, plus aucun autre champ date dans l'admin, cases de 44 px avec clavier numérique, logique testée.
- **Partie 6, données fictives : fait.** Limite signalée : le test accepte tout numéro contenant « 0000 ». La règle est large mais voulue, pour les numéros de test au format valide.
- **Ensemble : fait.** Textes en fr, en et de, sans tiret long ni moyen, sans texte coupé, sans SQL. Restent hors traduction deux signes, `https://` dans la case du lien et la flèche `▾` : ce ne sont pas des mots.
- L'agent rappelle aussi deux choses :
  - les fichiers temporaires `_px.tmp.mjs`, `_tw.tmp.mjs` et `scripts/_*.tmp.mts` existaient avant ce chantier : ils n'ont pas été touchés ni inclus dans le commit ;
  - `pnpm build` reste à lancer par Julien.

## Correction du 14 décembre 2026 : résultats attendus des tests après les données fictives

Étiquette de départ : `avant-correction-attendus-20261214` (commit `6d2fa1f`).

**Le défaut.** En remplaçant les données par des données fictives, le commit `6d2fa1f` a changé l'entrée de certaines vérifications sans changer le résultat attendu, ou a fait perdre ce qu'elles vérifiaient.

**Ce qui a été corrigé (32 vérifications) :**
- `scripts/security/test-security.ts` (2) :
  - section K : `maskEmail` attend maintenant « e***@d***.lu » ;
  - section P : `abbreviateAccount` attend maintenant « exe…@domaine-test.lu ».
- `scripts/proof-t7.mjs` (11) :
  - les 6 adresses de test sont de nouveau reconnues comme adresses de test (préfixe e2e., préfixe scan., domaine example.*, chaque règle testée) ;
  - les 5 vraies adresses sont gardées, dont le cas « exemple » (français) contre « example ».
- `proof-bug5.mjs` (1), `proof-bug7.mjs` (3), `proof-estimation-etapes-reel.mjs` (1), `proof-t3.mjs` (1), `proof-t4.mjs` (1), `securite/test-attaque-exterieure.mjs` (1) : les adresses saisies par ces preuves portent de nouveau le préfixe e2e. Le serveur les écarte donc, comme avant. Sans cela, une preuve lancée contre le site aurait créé de vraies demandes.
- Absences qui cherchaient encore une ancienne valeur :
  - `test-chantier2b-contacts.mts` (1) ;
  - `test-etape1-journal.mts` (2) ;
  - `test-etape0-elena.mts` (1).
- Insensibilité aux majuscules, perdue et rétablie (relevé de l'agent de contrôle) :
  - `test-chantier2a-logique.mts` (1) ;
  - `test-chantier2b-dossier.mts` (2) ;
  - `test-espace-conformite.mts` (1) ;
  - `test-etape1c-menu.mts` (1) ;
  - `test-chantier2b-contacts.mts` (2 : adresse en majuscules de la seconde demande, prénom recherché au journal).
- `test-donnees-fictives.mts` : il accepte maintenant les adresses de preuve `e2e.exempleN@...` et `scan.exempleN@...`, et les domaines réservés aux essais (example.*, *.test, *.invalid). Il les accepte toujours avec la partie locale « exempleN ». Les adresses crédibles restent refusées.

**Preuves.**
- Script temporaire `scripts/_verif-attendus.tmp.mts` : il importe seulement les fonctions pures `maskEmail`, `abbreviateAccount`, `isTestEmail`, `maskPii`, `empreinteEmail` et `annuaireDepuis`. Résultat : 24 OK, puis 2 OK, aucun échec. Il est supprimé.
- Tests relancés, tous réussis : contacts (25), journal (18), elena (22), logique (21), dossier (25), espace conformité (19), menu (11), données fictives, `proof-t7`.
- Également réussis : `test:types` (54) et `tsc`.
- `test-security.ts` n'a pas été lancé, comme demandé.

**Avis de l'agent de contrôle neutre.** Toutes les vérifications corrigées sont conformes : chaque nouveau résultat attendu est exactement celui que renvoie la fonction testée. Aucun test n'a été affaibli : aucun attendu remplacé par « vrai », aucune vérification supprimée. Chaque valeur cherchée par une absence figure bien dans l'entrée du test. Il a aussi relevé six vérifications oubliées, toutes liées aux majuscules. Elles sont corrigées ci-dessus et vérifiées par les tests relancés. Remarque sans conséquence : dans `test-espace-conformite.mts`, la liste des noms absents contenait déjà, avant ce commit, un nom absent de l'entrée.
