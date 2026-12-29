# Estimateur : données officielles du marché

Préparé dans la nuit du 29 au 30 décembre 2026. **Rien n'est branché** : l'estimateur du site calcule exactement comme avant. L'interrupteur est éteint, aucun fichier n'a été téléchargé, aucun SQL n'a été exécuté.

## 1. Les fichiers à télécharger

Tous viennent de l'Observatoire de l'Habitat, sur data.public.lu (licence CC0, réutilisation libre).

Je n'avais pas accès à Internet cette nuit. Le seul nom de fichier que j'ai pu vérifier est celui déjà utilisé par le site. Pour les autres, je donne le sujet à chercher : **le titre exact du jeu est à vérifier sur data.public.lu**, en cherchant « Observatoire de l'Habitat ».

| Ce qu'il faut | Valeur de `jeu` | Nom du fichier |
|---|---|---|
| Prix de vente enregistrés des appartements, par commune (existants) | `appartements_existants` | Vérifié pour le 2e trimestre 2026 : `prix-moyen-au-metre-carre-enregistre-par-commune-2026t2.xls` |
| Les mêmes prix, pour les appartements en construction (VEFA) | `appartements_vefa` | Le même fichier, autre colonne |
| Prix « affinés » hors annexes, par commune | `appartements_affines` | À vérifier sur le site |
| Prix annoncés des appartements, par commune | `appartements_annonces` | À vérifier sur le site |
| Prix des terrains, par commune | `terrains` | À vérifier sur le site |
| Prix des maisons, par région | `maisons_region` | À vérifier sur le site |

Pour calculer une tendance sur 4 et 8 trimestres, il faut aussi le même fichier publié un an et deux ans plus tôt (2025T2 et 2024T2 pour 2026T2).

## 2. Où les poser

1. Créez le dossier `data/opendata/` dans le projet. Il n'est jamais envoyé sur GitHub.
2. Posez-y les fichiers. Un fichier `.xls` (ancien format) n'est pas lu : ouvrez-le dans Excel ou Numbers et enregistrez-le en `.xlsx`.
3. À côté, créez `manifeste.json`. Il dit, pour chaque fichier, ce qu'il contient et le titre exact des colonnes. Ces titres sont à recopier depuis le fichier : le programme ne devine rien.

Exemple (les titres de colonnes sont inventés, à remplacer) :

```json
{
  "fichiers": [
    {
      "fichier": "prix-appartements-2026t2.xlsx",
      "jeu": "appartements_existants",
      "unite": "eur_m2",
      "source": "Observatoire de l'Habitat, data.public.lu",
      "publie_le": "2026-09-24",
      "trimestre": "2026T2",
      "feuille": "Feuille 1",
      "ligne_titres": 3,
      "colonnes": { "zone": "Commune", "valeur": "Prix moyen", "ventes": "Nombre de ventes", "min": "Bas", "max": "Haut" }
    }
  ]
}
```

- `unite` : `eur_m2` (euros par m²), `eur_are` (euros par are) ou `eur` (prix total).
- `ventes`, `min`, `max`, `feuille`, `ligne_titres` sont facultatifs.
- Si le fichier a une colonne « trimestre », mettez son titre dans `colonnes.trimestre` et retirez `trimestre`.
- Si deux colonnes portent le même titre (existants et VEFA, par exemple), renommez-en une dans votre copie : le programme s'arrête au lieu de choisir à votre place.

## 3. Lancer l'import

1. `pnpm import:marche`
2. Le programme affiche, par fichier, les valeurs lues, les cases masquées et les lignes ignorées. Au moindre doute (colonne absente, nombre illisible, doublon), il s'arrête et n'écrit rien.
3. S'il va au bout, il écrit deux fichiers dans `data/opendata/sortie/` : `marche-officiel.json` et `import-marche.sql`. Il n'envoie rien en base.
4. Après relecture : exécuter d'abord `supabase/manual/86_donnees_officielles_marche.sql`, puis coller `import-marche.sql`.

## 4. Ce que produit chaque calcul (`lib/marche/officiel.ts`)

| Calcul | Résultat | Quand il ne répond pas |
|---|---|---|
| `tendance` | Hausse ou baisse sur 4 ou 8 trimestres, et par an | S'il manque un des deux trimestres exacts |
| `margeNegociation` | Écart moyen entre prix annoncés et prix payés dans la commune | S'il n'y a pas de trimestre commun |
| `indiceConfiance` | Niveau de confiance selon le nombre de ventes | Nombre inconnu : niveau « inconnue » |
| `elargirFourchette` | Fourchette plus large quand il y a peu de ventes, avec la mention « peu de ventes » | |

Paliers de confiance :

| Ventes | Niveau | Fourchette | Mention « peu de ventes » |
|---|---|---|---|
| 100 et plus | élevée | inchangée | non |
| 30 à 99 | moyenne | 1,25 fois plus large | non |
| 10 à 29 | faible | 1,6 fois plus large | oui |
| moins de 10 | insuffisante | 2 fois plus large | oui |

Le seuil de 10 ventes est celui de l'Observatoire. **Les seuils de 30 et 100 et les coefficients sont mon choix : à valider par Julien.**

## 5. À savoir avant de brancher

- **La « marge de négociation » est une indication, pas une vérité.** Les biens annoncés et les biens vendus ne sont pas les mêmes, et les annexes ne sont pas toujours comptées pareil. Un écart négatif ou de plus de 25 % est marqué « à vérifier » et ne doit jamais être montré à un client.
- Les prix enregistrés sont des moyennes sur douze mois. La tendance compare donc deux années entières, jamais deux trimestres voisins.
- L'interrupteur est la variable `DONNEES_OFFICIELLES_ESTIMATEUR` : éteint sauf si elle vaut `1`. Aujourd'hui, l'allumer ne change rien, car aucune page ne lit encore ces calculs.
- Avant tout branchement : valider les paliers, comparer sur des biens déjà vendus, puis relancer `pnpm test:engine`.
