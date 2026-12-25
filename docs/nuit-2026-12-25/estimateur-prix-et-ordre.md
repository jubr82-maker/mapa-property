# Estimateur : données officielles, écarts par commune, ordre des questions

Nuit du 25 décembre 2026. Aucun coefficient ni calcul modifié. VÉRIFIÉ : aucun fichier de `lib/estimation` ni de `lib/data` ne diffère de la production 8d34d3a (contrôlé par `scripts/test-vendeurs.mts`).

## 1. Données officielles utilisées

| Donnée | Période | Publication | Où | Sert à |
|---|---|---|---|---|
| Prix « affinés » des appartements par commune (ventes signées, sans garage ni cave) | 1er juillet 2025 au 30 juin 2026 | 2 octobre 2026 | `lib/data/observatoire-appartements-affines.ts` | base du calcul des appartements |
| Prix enregistrés des appartements par commune (ventes signées, annexes comprises) | 1er juillet 2025 au 30 juin 2026 | 24 septembre 2026 | `lib/data/observatoire-appartements.ts` | repère et secours |
| Prix annoncés, appartements et maisons, par commune | année 2025 | 26 mars 2026 | `lib/data/luxembourg-prices.ts` | base du calcul des maisons, moins 7 % (`lib/data/announced-discount.ts`) |

Source : Observatoire de l'Habitat, licence CC0. VÉRIFIÉ dans l'en-tête de ces fichiers. NON VÉRIFIÉ : l'existence d'une publication plus récente (aucune requête réseau cette nuit).

Point à retenir : pour les **maisons**, le calcul part de prix **annoncés** de 2025. Il n'existe pas de prix de vente officiel au m² par commune pour les maisons (`lib/data/announced-discount.ts`).

## 2. Où l'estimateur s'écarte le plus

Mesure faite avec un bien inventé, partout le même. À refaire avec `node --import tsx scripts/controle-ecarts-communes.mts`.

**Appartement** de 85 m², 2 chambres, bon état, année 2000, classe C, comparé aux ventes signées, dans les 51 communes où le prix est publié. Écart médian : 7,9 % en dessous.

| Commune | Estimateur, € par m² | Ventes signées, € par m² | Écart | Ventes |
|---|---|---|---|---|
| Luxembourg | 8 947 | 10 269 | -12,9 % | 613 |
| Schuttrange | 6 751 | 7 597 | -11,1 % | 10 |
| Sandweiler | 7 148 | 7 997 | -10,6 % | 19 |
| Bertrange | 9 021 | 10 081 | -10,5 % | 45 |
| Helperknapp | 6 127 | 6 841 | -10,4 % | 13 |
| Roeser | 7 355 | 8 207 | -10,4 % | 48 |

**Maison** de 180 m² sur 4 ares, 4 chambres, comparée aux prix **annoncés**, dans 80 communes. Écart médian : 17,1 % en dessous.

| Commune | Estimateur, € par m² | Prix annoncés, € par m² | Écart | Annonces |
|---|---|---|---|---|
| Luxembourg | 6 131 | 8 669 | -29,3 % | 818 |
| Kopstal | 6 668 | 8 559 | -22,1 % | 92 |
| Walferdange | 5 866 | 7 529 | -22,1 % | 95 |
| Steinsel | 5 400 | 6 931 | -22,1 % | 102 |
| Hesperange | 6 127 | 7 864 | -22,1 % | 279 |
| Strassen | 6 805 | 8 734 | -22,1 % | 61 |

Comment lire ces écarts :
- Un écart n'est pas forcément une erreur. Le bien inventé n'est pas le bien moyen de la commune.
- Appartements : le prix officiel comparé ici comprend garages et caves, alors que le bien inventé n'en a pas. Une partie de l'écart vient de là.
- Maisons : 7 points viennent de la décote voulue entre prix annoncé et prix de vente. Le reste vient des réglages du moteur pour ce bien.
- **À regarder en premier : les maisons à Luxembourg-Ville**, nettement plus basses que partout ailleurs. Je signale, je n'ai rien corrigé : le calibrage est ta décision.

**Fiabilité plus faible**
- 49 communes n'ont pas de prix de vente publié pour les appartements existants (moins de 10 ventes). Parmi tes priorités : Garnich.
- 20 communes n'ont pas pu être comparées pour les maisons (pas de prix annoncé publié ou pas d'estimation en ligne), par exemple Biwer, Larochette, Saeul et Weiswampach.

## 3. Ordre des questions

VÉRIFIÉ (`components/forms/estimate-questionnaire-logic.ts`, `stepsFor`) : les coordonnées étaient déjà demandées **en dernier**, après toutes les questions sur le bien. Elles ne sont donc pas demandées trop tôt dans la liste. En revanche, elles sont obligatoires **avant de voir le résultat** : c'est là que des gens peuvent partir.

Ordre appliqué : le bien, puis achat (facultatif), puis « Quand envisagez-vous de vendre ? », puis adresse et coordonnées, puis résultat. Aucun calcul ne change.

Ordre **non appliqué**, à toi de décider : montrer la fourchette d'abord, puis demander les coordonnées pour recevoir le détail. Plus de gens verraient un résultat, mais tu recevrais moins de coordonnées par résultat affiché. L'écran « Parcours » te dira si l'arrêt se fait vraiment aux coordonnées : attends au moins 30 visites mesurées.

## 4. Prix et année d'achat

Aucun indice officiel d'évolution des prix n'est présent dans le projet. La réponse est donc enregistrée et **rien n'est affiché** au visiteur. J'ai ajouté à ton texte : « Facultatif : nous en parlons lors du rendez-vous. », pour ne pas laisser croire qu'un chiffre va s'afficher.

## 5. Import des prix annoncés

Admin, Estimations, « Prix annoncés » : fichier .xlsx ou .csv, appartements ou maisons, vérification à l'écran avant d'enregistrer. L'ancien format .xls doit d'abord être enregistré en .xlsx. L'import est gardé à part (SQL 65) et **ne change pas** l'estimateur. ChatHome n'est pas intégré.
