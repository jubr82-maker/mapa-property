# Bilan de l'étape 1B (7 décembre 2026)

Branche `etape1b-20261207`, partie du commit `4addcb9` (celui de la production). Un commit par phase. Rien n'est poussé, rien n'est déployé, aucun SQL n'a été exécuté, aucune variable Vercel n'a été touchée.

**À savoir avant tout** : exécutez le SQL 46 **avant** la mise en ligne. Sans lui, le site fonctionne, mais le suivi des demandes reste limité à la date, et le texte « Notre expérience ici » et les photos des communes ne peuvent pas être enregistrés. Les anciens résultats du contrôle de la nuit ne sont plus purgés du tout, et un e-mail de test réussi n'éteint pas tout de suite le bandeau rouge.

## Avancement par phase

### Phase 0 : sauvegarde (100 %)
- Dossier propre, départ `4addcb9`, tag `avant-etape1b-20261207`.
- Copie complète du code créée et vérifiée : `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-property-2026-12-07-avant-etape1b.bundle`.

### Phase 1 : demandes d'indexation suivies (95 %)
- Liste « À soumettre aujourd'hui » : 10 adresses au plus, dans l'ordre d'importance demandé. Jamais une page indexée, jamais une page demandée depuis moins de 14 jours, jamais une page que Google a visitée après la demande.
- Bouton « Demander à Google » : un clic copie l'adresse, ouvre Search Console dans un nouvel onglet et enregistre la demande avec la date. La case reste pour corriger une erreur.
- Suivi : « Demandée le », « Google est repassé le », « Indexée le ». Après 14 jours sans passage, l'adresse revient avec « 2e demande ».
- Compteur du jour, et blocage à 10 sur l'écran et sur le serveur.
- Limite : aucun lien direct documenté vers l'inspection d'une adresse n'existe dans le projet. Un ancien lien vers la page d'inspection a été retiré en novembre, car son adresse contient un jeton interne à Google. Le bouton ouvre donc l'accueil de la propriété `sc-domain:mapaproperty.lu`, et vous collez l'adresse dans la barre d'inspection, en haut. Ce n'est pas exactement la page demandée.
- Limite : le site enregistre votre clic. Il ne peut pas savoir si vous avez vraiment appuyé sur « Demander une indexation » dans Search Console.

### Phase 2 : faux signalement (100 %)
- Une liste filtrée dont Google garde la liste principale passe dans « Normal, rien à faire », avec l'explication demandée.
- Les anciens résultats changent au prochain contrôle Google de la nuit, pas tout de suite.

### Phase 3 : liens internes (90 %)
- Chaque page que Google peut indexer reçoit au moins 3 liens dans sa langue. La recherche R-2026-002 passe de 2 à 6.
- Liens ajoutés : recherches ouvertes sur les pages de la commune, du type de bien et des services ; articles plus anciens à la fin des articles ; mentions du simulateur dans le pied de page.
- Limite : le calcul part du code et de biens et d'articles de démonstration, car je n'ai pas accès à la base. Le vrai chiffre se lit dans le contrôle du site, après la mise en ligne.

| Groupe de pages (par langue) | Pages | Minimum de liens avant | Après | Pages sous 3 liens avant | Après |
|---|---|---|---|---|---|
| Autres pages fixes | 20 | 0 | 3 | 1 | 0 |
| Services et mandats | 16 | 87 | 87 | 0 | 0 |
| Off-market | 3 | 4 | 4 | 0 | 0 |
| Recherches | 2 | 2 | 6 | 1 | 0 |
| Villes et quartiers | 27 | 4 | 4 | 0 | 0 |
| Biens (démonstration) | 12 | 3 | 3 | 0 | 0 |
| Articles (démonstration) | 8 | 1 | 3 | 4 | 0 |

Les chiffres sont les mêmes en français, en anglais et en allemand. La page à 0 est « Mentions du simulateur » : elle avait déjà des liens depuis le simulateur des biens en vente, que le calcul ne voit pas.

### Phase 4 : pages villes uniques (85 %)
- Les « 81 pages par langue » sont très probablement 27 pages montrées à Google dans 3 langues, soit 81 au total : 25 pages du Luxembourg, plus les communes étrangères où un bien est publié. Le site a 56 pages villes par langue, dont 31 hors du Luxembourg, montrées à Google seulement si un bien y est publié.
- Résultat : les pages ne sont pas des copies. La plus forte ressemblance est de 30 % (Strassen avec Mamer, en français). Le vrai point faible est leur longueur : beaucoup ont moins de 140 mots.
- Chaque page ville affiche maintenant, si la donnée existe : biens à vendre ou à louer, biens vendus ou loués par MAPA, recherches publiées, prix officiels de l'Observatoire de l'Habitat.
- Ventes de MAPA : seulement les biens encore publiés qui portent le bandeau « Vendu » ou « Loué ». Un bien vendu puis retiré du site n'apparaît pas : je n'ai pas trouvé en base de preuve qu'il était public. Pour montrer une vente, gardez le bien publié avec son bandeau. La table des ventes historiques vient d'actes confidentiels et rien n'y dit que le bien était public : elle n'est jamais affichée.
- Admin, page « Pages villes » : score par commune, les moins uniques en premier et en rouge, un texte libre par langue et vos photos. Une photo retirée est masquée, pas effacée.
- Le tableau ci-dessous vient des textes du projet. La page de l'admin ajoute ce qui est en base.

**Les 15 communes à compléter en priorité par vous** : 1. Strassen, 2. Mamer, 3. Bertrange, 4. Eich, 5. Walferdange, 6. Neudorf, 7. Pfaffenthal, 8. Merl, 9. Hamm, 10. Cents, 11. Grund, 12. Dudelange, 13. Clausen, 14. Weimerskirch, 15. Hollerich.

Le tableau complet est à la fin de ce bilan.

### Phase 5 : corrections de l'admin (90 %)
1. **Connexion notée deux fois.** Au premier affichage après la mise en ligne, votre navigateur a envoyé plusieurs demandes en même temps. Chaque serveur a cru voir un nouvel appareil. Maintenant, une session n'a qu'un repère et la base refuse un doublon. Les deux lignes du 07/12 à 11 h 32 s'affichent comme une seule, effacée d'un seul clic.
2. **Bandeau de la panne des e-mails.** Un seul envoi noté « réussi » suffisait à éteindre le bandeau. C'est la seule explication possible dans le code quand la liste des demandes s'affiche sans le bandeau. Je n'ai pas pu le vérifier dans la base. Maintenant, un succès isolé n'éteint plus le bandeau, et chaque envoi dit d'où il part (site en ligne ou essai). Un test reproduit la situation exacte.
3. **Texte de l'agence.** Remplacé en trois langues par les seuls faits vérifiés. La même phrase non vérifiée était aussi dans « Qui sommes-nous » : corrigée aussi.

La panne elle-même continue tant que le mot de passe de la boîte d'envoi n'est pas mis à jour dans IONOS puis dans Vercel.

### Phase 6 : test d'attaque de l'extérieur (95 %)
- Script prêt : `scripts/securite/test-attaque-exterieure.mjs`. Il essaie de lire, ajouter, modifier et supprimer dans chaque table, d'appeler chaque fonction et de créer un compte, comme un visiteur anonyme.
- Le contenu de vos vraies données n'est pas modifié : fausses lignes « TEST-ATTAQUE-MAPA », modification avec la même valeur, suppression d'aucune vraie ligne, fonctions appelées en lecture seule. Si une porte est ouverte, seule la date de mise à jour d'une ligne publique peut changer.
- Si la clé publique est fausse, il s'arrête au lieu d'afficher du vert partout.
- Limite : si le droit de supprimer est ouvert sur une table publique, le script affiche « à vérifier » (orange), car un vrai essai effacerait une vraie ligne.
- Vérifié contre une fausse base, jamais contre la vraie.

### Phase 7 : purge du contrôle (100 %)
- Résultats de plus de 90 jours retirés chaque nuit par une fonction SQL, passages de plus de 12 mois aussi. Le dernier contrôle complet du site et celui de Google sont toujours gardés. L'ancienne règle pouvait les effacer : elle est retirée.

### Phase 8 : fichier SQL unique (90 %)
- `supabase/sql/46_etape1b.sql`, rejouable, tableau final OK ou MANQUANT (13 lignes).
- Relu par un test, jamais exécuté sur une vraie base. En cas d'erreur, rien n'est appliqué (tout ou rien) : copiez-moi le message.

### Phase 9 : contrôles (90 %)
- Types : aucune erreur. Lint des fichiers touchés : aucune erreur, 1 avertissement ancien.
- Tests sans réseau : 74 suites sur 76 réussissent. Les deux autres ne démarrent pas dans mon environnement (`test-luxembourg-communes`, `test-property-types`) et sont dans la commande du point 2.
- Pas fait : la compilation complète et le contrôle visuel des écrans. Ils demandent le réseau et un serveur, interdits ici.

## Résultat de l'agent de contrôle neutre

Un agent séparé, qui n'a pas fait le travail, a tout relu. **Premier passage** : aucun défaut grave, trois moyens, sept faibles.

| Défaut signalé | Suite |
|---|---|
| Moyen : le test d'attaque pouvait afficher « refusée » à tort sur les tables dont le public ne lit que certains champs | Corrigé, avec test |
| Moyen : six tables manquaient dans la liste du test d'attaque | Corrigé, avec test |
| Moyen : les ventes d'un bien retiré du site ne s'affichent pas | **Non corrigé** : voir phase 4 |
| Faible : le bouton ouvre Search Console, pas la page d'inspection | **Non corrigé** : voir phase 1 |
| Faible : un clic avec la molette ouvrait Google sans noter la demande | Corrigé. Le menu du clic droit reste sans enregistrement |
| Faible : une fonction annoncée mais mal appelée était comptée en vert | Corrigé : « à vérifier » |
| Faible : un code de refus technique compté comme une preuve | Corrigé : « à vérifier » |
| Faible : réécrire la même valeur peut changer une date de mise à jour | Écrit dans le script et en phase 6 |
| Faible : un ancien e-mail de test d'origine inconnue éteignait le bandeau | Corrigé, avec test |
| Faible : une photo remise en ligne pouvait dépasser la limite de 12 | Corrigé, avec test |

**Second et dernier passage** : aucun défaut grave. Sept défauts sur dix corrigés, un partiel (clic droit), deux non corrigés et expliqués. L'agent a demandé cinq retouches de ce bilan et de la commande du test d'attaque. Je les ai faites ensuite : **il ne les a pas relues**, car vous aviez demandé un seul second contrôle.

| Point | Verdict final | Raison |
|---|---|---|
| 0 Sauvegarde | FAIT | |
| 1.1 Liste du jour | FAIT | |
| 1.2 Bouton « Demander à Google » | **PARTIEL** | ouvre l'accueil de la propriété, pas la page d'inspection |
| 1.3 à 1.5 Suivi, compteur, tests | FAIT | |
| 2 Faux signalement | FAIT | |
| 3.1 à 3.3 Liens internes | FAIT, avec réserve | données de démonstration, à confirmer en ligne |
| 4.1 Ressemblance | FAIT | |
| 4.2 Données propres à MAPA | **PARTIEL** | une vente dont le bien a été retiré du site n'apparaît pas |
| 4.3 et 4.4 Admin, aucun texte généré | FAIT | |
| 5.1 Connexion en double | FAIT | |
| 5.2 Bandeau des e-mails | FAIT, avec réserve | cause déduite du code, pas lue en base |
| 5.3 Texte de l'agence | FAIT | |
| 6.1 à 6.5 Test d'attaque | FAIT, avec réserve | démarré une fois par erreur, voir plus bas ; catégorie orange en plus |
| 7 Purge | FAIT | |
| 8 SQL 46 | FAIT à la lecture | jamais exécuté |
| 9.1 Lint, types, tests | FAIT, avec réserve | 2 suites à relancer chez vous |
| 9.2 Agent neutre | FAIT | deux passages |
| Règles 1, 2, 4, 8 | Aucun manquement visible | |
| Règle 3, aucun réseau | **PARTIEL** | une tentative par erreur, arrêtée |
| Règle 5, outils de lecture | **PARTIEL** | Grep et Glob absents |
| Règles 6, 7, 9, 10, 12 | FAIT | |
| Règle 11, écrans | FAIT dans le code | rendu à l'écran jamais vu |
| Bilan et journal | **PARTIEL** au second passage | retouches faites ensuite |

## Blocages et écarts

- **Le script d'attaque a démarré une fois, par erreur.** La commande qui lance tous les tests prend chaque fichier dont le nom commence par « test- », et elle l'a pris aussi. Le réseau est coupé dans cette commande : l'appel a été arrêté avant de partir, rien n'a été lu dans la base ni envoyé. Le script a seulement lu l'adresse et la clé publique dans `.env.local`, sans les afficher. Corrigé : cette commande l'ignore, et il refuse de démarrer dans une série de tests.
- Outils de recherche Grep et Glob absents de cette session. J'ai utilisé la lecture de fichiers, la liste des fichiers de git et de petits scripts de lecture ; `ls` et `wc` ont servi une fois chacun.
- Compilation, contrôle visuel, exécution du SQL et vrai test d'attaque : impossibles ici, ils sont dans votre liste.
- Vu en passant, non modifié : `/mentions-acquisition` affiche les numéros légaux de l'agence, alors que la règle du projet les réserve aux mentions légales. À décider par vous.
- Vu par l'agent, non modifié : « Qui sommes-nous » dit « Près de dix ans d'expérience » et « plusieurs centaines de clients ». Depuis avril 2018, cela fait un peu plus de 8 ans, et aucun fichier du projet ne prouve le nombre de clients. À confirmer ou à corriger par vous.

## Ce que Julien doit faire, dans l'ordre

Les commandes se collent dans Terminal.app, une ligne à la fois. Le résultat est copié tout seul.

### 1. Déplacer la sauvegarde
```
( mkdir -p ~/Backups-MAPA && mv ~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-property-2026-12-07-avant-etape1b.bundle ~/Backups-MAPA/ && git -C ~/Projects-Claude/mapa-property-nextjs bundle verify ~/Backups-MAPA/mapa-property-2026-12-07-avant-etape1b.bundle ) 2>&1 | tee /dev/tty | pbcopy
```

### 2. Compiler et tester en local
```
( cd ~/Projects-Claude/mapa-property-nextjs && test "$(git branch --show-current)" = etape1b-20261207 && pnpm build && node scripts/test-tout.mjs && echo "TOUT EST BON" || echo "ARRET : ne pas mettre en ligne" ) 2>&1 | tee /dev/tty | pbcopy
```
La dernière ligne doit être « TOUT EST BON ». Sinon, arrêtez-vous là et collez-moi le résultat.

### 3. Exécuter le SQL 46
```
pbcopy < ~/Projects-Claude/mapa-property-nextjs/supabase/sql/46_etape1b.sql
```
Puis Supabase, SQL Editor, coller, Run. Chaque ligne doit être OK. Si seule la ligne « stockage » est MANQUANT, l'explication est à la fin du fichier et la mise en ligne reste possible. Toute autre ligne MANQUANT : ne mettez pas en ligne, envoyez-moi le tableau.

### 4. Mettre en ligne
Relisez d'abord les nouveaux textes :

- **Français, page agence** : MAPA Property est une agence immobilière basée au Luxembourg qui vend, loue et recherche des biens sur l'ensemble du Grand-Duché, et qui accompagne aussi ses clients à l'étranger comme broker international. MAPA Property a été créée en janvier 2023. Julien Brebion, directeur immobilier et co-fondateur, exerce l'immobilier depuis avril 2018, après un parcours dans le secteur financier.
- **Français, Qui sommes-nous** : MAPA Property a été créée en janvier 2023. Julien Brebion, directeur immobilier et co-fondateur, exerce l'immobilier depuis avril 2018, après un parcours dans le secteur financier. La rigueur du détail vérifié et le sens de la discrétion fondent notre façon de travailler.
- **Anglais, page agence** : MAPA Property is a real estate agency based in Luxembourg that sells, lets and searches for properties across the Grand Duchy, and also supports clients abroad as an international broker. MAPA Property was created in January 2023. Julien Brebion, Real Estate Director and co-founder, has worked in real estate since April 2018, after a career in the financial sector.
- **Anglais, Qui sommes-nous** : MAPA Property was created in January 2023. Julien Brebion, Real Estate Director and co-founder, has worked in real estate since April 2018, after a career in the financial sector. The discipline of the verified detail and a sense of discretion shape the way we work.
- **Allemand, page agence** : MAPA Property ist eine Immobilienagentur mit Sitz in Luxemburg, die im ganzen Großherzogtum Immobilien verkauft, vermietet und für ihre Kunden sucht und sie als internationaler Broker auch im Ausland begleitet. MAPA Property wurde im Januar 2023 gegründet. Julien Brebion, Immobiliendirektor und Mitgründer, ist seit April 2018 in der Immobilienbranche tätig, nach einer Laufbahn im Finanzsektor.
- **Allemand, Qui sommes-nous** : MAPA Property wurde im Januar 2023 gegründet. Julien Brebion, Immobiliendirektor und Mitgründer, ist seit April 2018 in der Immobilienbranche tätig, nach einer Laufbahn im Finanzsektor. Die Sorgfalt des geprüften Details und der Sinn für Diskretion prägen unsere Arbeitsweise.

Puis :
```
( cd ~/Projects-Claude/mapa-deploy-sauvegarde && test "$(git branch --show-current)" = deploiement-sauvegarde && test -z "$(git status --porcelain)" && git tag avant-prod-20261207c && git merge --ff-only etape1b-20261207 && git tag prod-20261207c-$(git rev-parse --short HEAD) && vercel deploy --prod && git push origin deploiement-sauvegarde etape1b-20261207 avant-prod-20261207c prod-20261207c-$(git rev-parse --short HEAD) && echo "MISE EN LIGNE TERMINEE" || echo "ARRET : une etape a echoue, la suite n'a pas ete faite" ) 2>&1 | tee /dev/tty | pbcopy
```
Si la dernière ligne dit « ARRET », ne relancez pas la commande (les étiquettes existent peut-être déjà) : collez-moi le résultat.

Pour revenir en arrière : Vercel, Deployments, le déploiement précédent, « Promote to Production ». Le SQL 46 peut rester.

### 5. Lancer le test d'attaque de l'extérieur
```
cd ~/Projects-Claude/mapa-property-nextjs && node scripts/securite/test-attaque-exterieure.mjs
```
Le script copie lui-même le résultat avec pbcopy, même s'il s'arrête sur une erreur : collez-le-moi. Rouge : une porte est ouverte, le script dit laquelle et comment retirer une fausse ligne. Les tables `leads`, `arcova_waitlist`, `nda_requests`, `mandate_requests` et `mandates_requests` peuvent être rouges si leurs anciennes règles existent encore : les commandes pour les fermer sont à la fin de `supabase/sql/45_securite.sql`.

### 6. Vérifier en ligne
**Admin**
1. Contrôle Google : un clic sur « Demander à Google » ouvre Search Console, l'adresse est copiée, le compteur monte de 1 et la ligne « Demandée le » apparaît.
2. Accueil : le bandeau rouge « Les e-mails du site ne partent plus depuis le » est là tant que la panne dure. L'alerte du nouvel appareil n'apparaît qu'une fois.
3. Pages villes : ouvrir Strassen, écrire un texte, ajouter une photo, puis regarder `/fr/villes/strassen`.

**Site**
1. `/fr/agence-immobiliere-luxembourg` et « Qui sommes-nous », dans les trois langues. Si l'ancien texte reste dans « Qui sommes-nous », il vient de l'éditeur de textes de l'admin : corrigez-le là.
2. Une page ville avec un bien en vente, et une recherche, par exemple `/fr/recherches/R-2026-002`.
3. Sur téléphone : aucun texte coupé sur ces pages.

**Le lendemain** : Contrôle Google, les listes filtrées sont dans « Normal, rien à faire ».

**Ensuite, à votre rythme** : les 15 communes prioritaires, avec votre vraie expérience et vos photos.

## Tableau de l'unicité des pages villes

Unicité : part du texte qu'aucune autre page de la même langue ne reprend. Ressemblance : part du texte commune avec la page la plus proche. Comparaison par groupes de 5 mots, sans le nom de la commune ni les chiffres.

### Pages toujours montrées à Google

| Page | Unicité FR | EN | DE | Ressemblance la plus forte (FR) | EN | DE | Mots FR |
|---|---|---|---|---|---|---|---|
| Strassen | 60 % | 83 % | 74 % | 30 % avec Mamer | 10 % avec Bonnevoie | 17 % avec Mamer | 88 |
| Mamer | 68 % | 70 % | 73 % | 27 % avec Strassen | 18 % avec Merl | 16 % avec Merl | 106 |
| Bertrange | 70 % | 84 % | 88 % | 23 % avec Walferdange | 13 % avec Hollerich | 12 % avec Hollerich | 77 |
| Eich | 71 % | 85 % | 85 % | 19 % avec Cents | 10 % avec Bonnevoie | 10 % avec Bonnevoie | 99 |
| Walferdange | 72 % | 76 % | 87 % | 19 % avec Bertrange | 11 % avec Hollerich | 10 % avec Hollerich | 81 |
| Neudorf | 73 % | 95 % | 85 % | 19 % avec Eich | 5 % avec Dudelange | 15 % avec Dudelange | 73 |
| Pfaffenthal | 75 % | 83 % | 76 % | 17 % avec Clausen | 14 % avec Clausen | 21 % avec Clausen | 89 |
| Merl | 76 % | 80 % | 84 % | 16 % avec Mamer | 18 % avec Mamer | 16 % avec Mamer | 104 |
| Hamm | 76 % | 98 % | 90 % | 22 % avec Eich | 2 % avec Bonnevoie | 7 % avec Cents | 99 |
| Cents | 76 % | 83 % | 80 % | 14 % avec Eich | 13 % avec Mamer | 11 % avec Mamer | 127 |
| Grund | 77 % | 86 % | 86 % | 20 % avec Clausen | 13 % avec Clausen | 11 % avec Clausen | 129 |
| Dudelange | 78 % | 85 % | 88 % | 14 % avec Neudorf | 9 % avec Walferdange | 10 % avec Neudorf | 92 |
| Clausen | 78 % | 81 % | 83 % | 20 % avec Grund | 14 % avec Grund | 11 % avec Pfaffenthal | 130 |
| Weimerskirch | 80 % | 92 % | 90 % | 17 % avec Differdange | 6 % avec Differdange | 6 % avec Gasperich | 75 |
| Hollerich | 82 % | 88 % | 91 % | 12 % avec Gasperich | 9 % avec Bertrange | 9 % avec Bertrange | 109 |
| Differdange | 82 % | 86 % | 88 % | 13 % avec Weimerskirch | 8 % avec Hollerich | 7 % avec Hollerich | 101 |
| Bonnevoie | 89 % | 82 % | 92 % | 7 % avec Hollerich | 8 % avec Eich | 8 % avec Eich | 136 |
| Cessange | 84 % | 93 % | 92 % | 15 % avec Esch-sur-Alzette | 7 % avec Esch-sur-Alzette | 8 % avec Esch-sur-Alzette | 113 |
| Esch-sur-Alzette | 86 % | 93 % | 92 % | 12 % avec Cessange | 6 % avec Cessange | 6 % avec Cessange | 139 |
| Kirchberg | 91 % | 92 % | 89 % | 5 % avec Limpertsberg | 3 % avec Limpertsberg | 10 % avec Luxembourg-Ville | 183 |
| Gasperich | 90 % | 92 % | 93 % | 10 % avec Hollerich | 4 % avec Bonnevoie | 3 % avec Weimerskirch | 127 |
| Limpertsberg | 91 % | 92 % | 97 % | 6 % avec Merl | 4 % avec Kirchberg | 2 % avec Clausen | 176 |
| Belair | 95 % | 95 % | 96 % | 3 % avec Luxembourg-Ville | 3 % avec Cents | 3 % avec Cents | 235 |
| Steinfort | 96 % | 97 % | 96 % | 4 % avec Metz | 3 % avec Metz | 2 % avec Metz | 134 |
| Luxembourg-Ville | 98 % | 99 % | 98 % | 1 % avec Clausen | 1 % avec Clausen | 1 % avec Kirchberg | 1441 |

### Pages hors du Luxembourg, montrées à Google seulement si un bien y est publié

| Page | Unicité FR | EN | DE | Ressemblance la plus forte (FR) | EN | DE | Mots FR |
|---|---|---|---|---|---|---|---|
| Saint-Barthélemy | 77 % | 80 % | 80 % | 15 % avec Genève | 9 % avec Cannes | 14 % avec Genève | 87 |
| Londres | 83 % | 79 % | 88 % | 17 % avec Monaco | 13 % avec Monaco | 12 % avec Monaco | 55 |
| Miami | 79 % | 88 % | 88 % | 19 % avec Dubaï | 10 % avec Bruxelles | 12 % avec Dubaï | 71 |
| Cannes | 85 % | 82 % | 85 % | 7 % avec Paris | 12 % avec Paris | 13 % avec Paris | 92 |
| Vienne | 85 % | 86 % | 89 % | 15 % avec Monaco | 11 % avec Bruxelles | 11 % avec Monaco | 56 |
| Genève | 87 % | 85 % | 87 % | 13 % avec Saint-Barthélemy | 9 % avec Saint-Barthélemy | 13 % avec Saint-Barthélemy | 101 |
| Rome | 90 % | 90 % | 86 % | 10 % avec Monaco | 10 % avec Cannes | 14 % avec Nice | 43 |
| Bruxelles | 86 % | 90 % | 91 % | 14 % avec Monaco | 10 % avec Vienne | 9 % avec Monaco | 61 |
| Dubaï | 86 % | 88 % | 91 % | 13 % avec Miami | 9 % avec New York | 7 % avec New York | 96 |
| Paris | 94 % | 90 % | 86 % | 6 % avec Cannes | 10 % avec Cannes | 12 % avec Cannes | 112 |
| Berlin | 88 % | 91 % | 89 % | 12 % avec Madrid | 9 % avec Cannes | 11 % avec Nice | 49 |
| Florence | 93 % | 88 % | 90 % | 7 % avec Monaco | 12 % avec Dubaï | 10 % avec Nice | 49 |
| Madrid | 88 % | 93 % | 92 % | 9 % avec Berlin | 7 % avec Cannes | 8 % avec Nice | 54 |
| Amsterdam | 88 % | 93 % | 93 % | 9 % avec Nice | 7 % avec Cannes | 7 % avec Nice | 57 |
| New York | 88 % | 89 % | 93 % | 12 % avec Dubaï | 10 % avec Dubaï | 7 % avec Dubaï | 92 |
| Munich | 93 % | 89 % | 91 % | 7 % avec Monaco | 7 % avec Cannes | 9 % avec Nice | 58 |
| Hambourg | 94 % | 90 % | 93 % | 6 % avec Monaco | 10 % avec Anvers | 7 % avec Nice | 52 |
| Monaco | 91 % | 90 % | 90 % | 9 % avec Genève | 8 % avec Genève | 10 % avec Genève | 81 |
| Saint-Tropez | 90 % | 90 % | 91 % | 7 % avec Saint-Barthélemy | 8 % avec Saint-Barthélemy | 9 % avec Saint-Barthélemy | 104 |
| Anvers | 93 % | 91 % | 92 % | 7 % avec Cannes | 9 % avec Hambourg | 8 % avec Nice | 67 |
| Algarve | 91 % | 92 % | 92 % | 9 % avec Île Maurice | 8 % avec Île Maurice | 8 % avec Île Maurice | 106 |
| Francfort | 94 % | 93 % | 92 % | 6 % avec Monaco | 7 % avec Cannes | 8 % avec Nice | 57 |
| Milan | 92 % | 94 % | 93 % | 8 % avec Zurich | 6 % avec Cannes | 7 % avec Nice | 61 |
| Île Maurice | 92 % | 92 % | 93 % | 8 % avec Algarve | 8 % avec Algarve | 7 % avec Algarve | 118 |
| Lausanne | 93 % | 94 % | 94 % | 8 % avec Nice | 6 % avec Cannes | 6 % avec Nice | 68 |
| Barcelone | 93 % | 96 % | 95 % | 4 % avec Saint-Tropez | 4 % avec Cannes | 5 % avec Nice | 79 |
| Zurich | 93 % | 96 % | 96 % | 5 % avec Milan | 4 % avec Cannes | 4 % avec Nice | 91 |
| Nice | 93 % | 97 % | 96 % | 4 % avec Lausanne | 3 % avec Cannes | 4 % avec Saint-Tropez | 107 |
| Porto | 95 % | 94 % | 94 % | 5 % avec Monaco | 6 % avec Cannes | 6 % avec Nice | 70 |
| Lisbonne | 96 % | 94 % | 95 % | 4 % avec Monaco | 6 % avec Cannes | 5 % avec Nice | 72 |
| Metz | 95 % | 96 % | 97 % | 5 % avec Steinfort | 4 % avec Steinfort | 3 % avec Steinfort | 109 |

## Journal

Entrée du 07/12/2026 dans `docs/journal-projet.md`.
