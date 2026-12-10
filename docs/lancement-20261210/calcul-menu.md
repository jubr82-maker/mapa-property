# Menu du haut : calcul du seuil (10 décembre 2026)

Mesures faites avec les fichiers de police du projet (`public/fonts/Archivo-Regular.ttf` et `Archivo-SemiBold.ttf`), lus par fontkit, sans navigateur. Le menu est en graisse 500 : moyenne des largeurs 400 et 600 (l'axe de graisse d'Archivo est linéaire entre ses instances ; contrôle : la police variable du site donne exactement la même largeur que le fichier 600, 6,136 em pour VERKAUFEN). Script : `node scripts/mesure-menu.cjs`.

Largeur d'un libellé = texte en majuscules + interlettrage x nombre de lettres + marge de chaque côté + flèche (4 + 10 px) pour les rubriques à sous-menu.

## Allemand, langue la plus longue

| Libellé | Ancien réglage (17 px, 0,05em, 12 px) | Palier 1366 (15 px, 0,02em, 6 px) | Palier 1600 (17 px, 0,02em, 8 px) |
|---|---|---|---|
| KAUFEN | 112,0 | 88,6 | 101,0 |
| VERKAUFEN | 149,5 | 120,4 | 137,0 |
| MIETEN | 108,0 | 85,0 | 96,9 |
| OFF-MARKET | 143,8 | 113,2 | 130,7 |
| LEISTUNGEN | 156,1 | 125,7 | 143,0 |
| DIE AGENTUR | 163,5 | 131,8 | 149,9 |

Bloc langue et jour/nuit (pastille unique « DE » qui ouvre la liste, puis bouton jour/nuit) : trait 1 + 8 + pastille 47,6 + 4 + bouton 40 = 100,6 px, plus 8 px avant lui.

Le logo n'est centré que si les deux colonnes latérales ont la même largeur : chacune doit contenir le côté le plus large, ici la droite (menu + bloc langue).

- Palier 1 (1366 à 1599 px) : droite 371 + 8 + 101 = 479 px ; 2 x 479 + logo 305 (64 px de haut) + 16 + 2 x 12 + 2 x 16 = **1 336 px**. Écran de 1 366 px moins 17 px de barre de défilement Windows : 1 349 px, marge 13 px (30 px sur Mac).
- Palier 2 (à partir de 1600 px) : 2 x 540 + logo 362 (76 px) + 32 + 2 x 16 + 2 x 24 = **1 554 px**, marge 29 px avec barre de défilement.
- Français : 1 232 px ; anglais : 1 282 px (palier 1).

## Pourquoi pas 1280 px

Avec les seuls moyens demandés (interlettrage, écarts, pastille de langue, marges), l'allemand demande au mieux 1 453 px (libellés 17 px sans interlettrage, 6 px de marge par libellé, marges minimales, logo 76 px), au-dessus même du maximum permis de 1 366 px : le côté droit (menu + bloc langue, 479 à 510 px) est environ 185 px plus large que le côté gauche, et le logo centré oblige à réserver cette largeur des deux côtés. Pour tenir dans 1 263 px (1 280 moins la barre de défilement), il faudrait un logo de 48 px de haut (229 px de large, presque la taille du téléphone) avec des libellés de 15 px, ou des libellés de 14 px avec un logo de 56 px. Les deux cassent l'allure. Autres pistes écartées car ce sont des choix de Julien : passer OFF-MARKET à gauche du logo, ou mettre la langue et le jour/nuit à gauche.

Le seuil retenu est donc 1366 px (le maximum permis), avec deux moyens ajoutés et notés : libellés de 15 px au lieu de 17 (seulement entre 1366 et 1599 px) et logo de 64 px au lieu de 76 sur ce même palier. À partir de 1600 px, libellés et logo reprennent leur taille. Aucun libellé raccourci. Le burger reste en dessous de 1366 px (le logo y garde 76 px).

L'outil de contrôle vérifie maintenant aussi 1366 et 1600 px : menu complet visible à partir de 1366 px et logo centré à 2 px près (règle « menu », `scripts/controle-visuel/regles.mjs`).
