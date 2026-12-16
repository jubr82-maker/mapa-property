# Moteur d'estimation MAPA Property (décembre 2026)

Fiche du moteur recalé sur les données officielles de septembre 2026. Le moteur est pur : il ne lit aucun fichier, aucune base, aucun réseau au moment du calcul. Les données officielles sont intégrées au code à la compilation. Il peut donc être repris tel quel dans un autre projet.

Fichiers :
- `lib/estimation/engine.ts` : calcul des appartements et des maisons ;
- `lib/data/observatoire-appartements.ts` et son fichier source `observatoire-appartements-2026t2.json` : prix des appartements par commune ;
- `lib/estimation/land-zones.ts` : prix des terrains, zones et terrains à bâtir ;
- `lib/estimation/parking-coeff.ts` : valeur des places de parking.

## 1. Entrées

- **Type de bien :** appartement, penthouse, duplex, maison, villa. Les terrains et les immeubles sont traités à part (section 5).
- **Lieu :** commune officielle du registre national et, pour Luxembourg-Ville, le quartier.
- **Surfaces :** surface habitable ; pour une maison, surface du terrain.
- **État et énergie :** état du bien, classe énergétique de A+ à I, neuf en VEFA ou non.
- **Appartement :** étage, type atypique (duplex, triplex, loft, studio).
- **Annexes :** places de parking intérieures et extérieures, cave, balcon ou loggia, terrasse, jardin.
- **Maison :** année de construction, travaux récents.

## 2. Sorties

- **Pour le visiteur :**
  - une fourchette basse, médiane et haute ;
  - un niveau de fiabilité (HIGH, MEDIUM ou LOW).
- **Pour l'administration seulement :** le détail du calcul, avec la source, le nombre de ventes de référence, la période, l'indice de quartier, chaque coefficient et chaque annexe. Le nombre de ventes n'est jamais montré au visiteur.

## 3. Appartements, pas à pas

### 3.1 Prix de départ au m²

1. **Prix notarié de la commune** pour les logements existants, s'il repose sur au moins 10 ventes.
   - Source : Observatoire de l'Habitat avec l'AED, ventes du 1er juillet 2025 au 30 juin 2026, publiées le 24 septembre 2026, licence CC0.
2. **Sinon, prix d'annonce de la commune moins 7 %.** C'est le taux unique de `lib/data/announced-discount.ts`.
3. **Sinon, aucune estimation.** La réponse est « données de marché indisponibles ».

**Luxembourg-Ville et ses quartiers :**
- Le prix de départ est le prix notarié de Luxembourg-Ville (10 269 €/m², 613 ventes) multiplié par un indice de quartier.
- Indice = prix d'annonce moyen du quartier ÷ moyenne des prix d'annonce de tous les quartiers, pondérée par leur nombre d'annonces. Cette moyenne vaut 10 548,96 €/m².
- Exemples d'indice : Belair 1,3530 ; Kirchberg 1,0814 ; Gare 1,0265 ; Bonnevoie 1,0011.
- Un quartier sans prix d'annonce a l'indice 1.

**Neuf (VEFA) :**
- Le prix de départ est le prix notarié VEFA de la commune, s'il existe.
- Sinon, c'est le prix existant ci-dessus multiplié par 9 839 ÷ 7 712, soit 1,2758. Ce sont les moyennes nationales VEFA et existant.
- À Luxembourg-Ville, l'indice de quartier s'applique ensuite.

**Noms des communes :** deux noms de l'Observatoire diffèrent du registre officiel. Une table de correspondance explicite les relie (`NOMS_OFFICIELS_OBSERVATOIRE`, `lib/data/observatoire-appartements.ts`) :
- « Redange » correspond à « Redange/Attert » ;
- « Luxembourg-Ville » correspond à « Luxembourg ».

Un test vérifie que les 100 communes du fichier sont toutes reconnues.

### 3.2 Coefficients

Prix = surface × prix de départ × énergie × état × étage × type atypique × coefficient de surface.

**Énergie** (logements existants) :

| Classe | A+ | A | B | C | D | E | F | G | H | I |
|---|---|---|---|---|---|---|---|---|---|---|
| Coefficient | 1,05 | 1,05 | 1,03 | 1,01 | 1,00 | 0,97 | 0,94 | 0,90 | 0,88 | 0,85 |

- Une ancienne demande en « A++ » est lue comme A+. Cette classe n'existe pas au Luxembourg : les classes officielles vont de A+ à I (guichet.lu).

**État** (logements existants) :

| État | Coefficient |
|---|---|
| Neuf | 1,08 |
| Excellent ou rénové | 1,05 |
| Bon | 1,00 |
| À rafraîchir | 0,95 |
| À rénover | 0,88 |
| Gros travaux | 0,80 |

- **En VEFA**, l'énergie et l'état valent 1,00 : le prix VEFA est déjà celui d'un neuf.

**Étage :**

| Étage | Coefficient |
|---|---|
| Sous-sol | 0,88 |
| Rez-de-chaussée | 0,93 |
| 1er | 0,97 |
| 2e ou 3e | 1,00 |
| 4e ou 5e | 1,03 |
| Dernier | 1,05 |
| Penthouse | 1,10 |

**Type atypique :**

| Type | Coefficient |
|---|---|
| Standard | 1,00 |
| Studio | 1,00 |
| Duplex | 0,95 |
| Triplex | 0,92 |
| Loft | 1,05 |

**Surface :**
- Source : Logement en chiffres n°20 (septembre 2026), prix au m² par classe de surface, du 1er juillet 2025 au 30 juin 2026.
- Coefficient de classe = prix de la classe ÷ moyenne nationale, calculé dans le code.
- Chaque classe est placée en son milieu. Entre deux points, le coefficient est interpolé en ligne droite :
  - sous 40 m², on garde la valeur du point 40 ;
  - au-delà de 140 m², on garde la valeur du point 140, faute de donnée.
- Résultat : la valeur totale augmente toujours avec la surface.

| Classe | Point | Existant €/m² | Coefficient | VEFA €/m² | Coefficient |
|---|---|---|---|---|---|
| moins de 50 m² | 40 | 9 435 | 1,2234 | 11 573 | 1,1762 |
| 50 à 69 m² | 60 | 8 108 | 1,0513 | 10 362 | 1,0532 |
| 70 à 89 m² | 80 | 7 534 | 0,9769 | 9 245 | 0,9396 |
| 90 à 109 m² | 100 | 7 181 | 0,9311 | 9 148 | 0,9298 |
| 110 à 129 m² | 120 | 6 861 | 0,8897 | 8 879 | 0,9024 |
| 130 m² et plus | 140 | 6 441 | 0,8352 | 8 063 | 0,8195 |
| moyenne nationale | | 7 712 | | 9 839 | |

### 3.3 Borne par la fourchette de la commune

- Après tous les coefficients (prix de départ, indice de quartier, surface, état, énergie, étage, type atypique) et avant les annexes, le prix au m² est ramené dans la fourchette officielle de la commune.
- Fourchette = 5e et 95e percentiles des prix au m² des ventes, Observatoire de l'Habitat, 1er juillet 2025 au 30 juin 2026 : fourchette existant, ou fourchette VEFA pour le neuf.
- Exemple, Luxembourg-Ville : existant 6 991 à 14 126 €/m² ; VEFA 8 932 à 15 957 €/m².
- Pas de fourchette publiée (moins de 10 ventes) : pas de borne.
- Le détail interne garde le prix au m² avant la borne, l'indication « borne appliquée » oui ou non, et la fourchette utilisée.

### 3.4 Annexes (ajoutées au prix, jamais à la surface habitable)

**Balcon ou loggia, terrasse :**
- Valeur = (part jusqu'à 20 m² × 0,4 + part au-delà de 20 m² × 0,3) × prix au m² retenu pour le bien. Ce prix au m² est celui obtenu après tous les coefficients et la borne, avant les annexes.
- Le calcul compte dès le premier m².
- Sources :
  - norme ILNAS 101:2016 : ces surfaces sont exclues de la surface habitable ;
  - pondérations du cadastre (Administration du cadastre et de la topographie, « Calcul de la surface utile et de la quote-part », 03-2022).

**Parking :**
- Valeur par place selon la strate de la commune ; c'est la même table que pour les maisons.
- 5 places au plus par type de place.

| Strate | Intérieure | Extérieure |
|---|---|---|
| Prime | 85 000 € | 45 000 € |
| 1re couronne | 80 000 € | 35 000 € |
| 2e couronne | 45 000 € | 22 000 € |
| Nord-est | 28 000 € | 14 000 € |
| Ouest | 25 000 € | 12 000 € |
| Sud | 22 000 € | 12 000 € |
| Autres | 20 000 € | 10 000 € |

**Cave :** forfait de 3 000 €.

**Jardin privatif :** 800 €/m², avec un plafond de 50 000 €.

### 3.5 Fourchette et fiabilité

| Fiabilité | Quand | Fourchette |
|---|---|---|
| HIGH | Prix de départ notarié (au moins 10 ventes) | ± 7,5 % |
| MEDIUM | Prix d'annonce moins 7 %, ou VEFA déduite du prix existant | ± 10 % |
| LOW | (maisons, section 4) | ± 12,5 % |

Si des ventes comparables de l'agence existent, le prix est mélangé avant la fourchette : 70 % moteur et 30 % ventes comparables (règle inchangée).

## 4. Maisons

Le calcul des maisons est inchangé, à trois exceptions près (les villas suivent le même calcul) :

**1. Terrain :**
- Le prix au m² de la zone vient de l'Observatoire de l'Habitat, Rapport d'analyse n°26 (29 septembre 2026). Ce sont les prix médians par are de 2023 à 2025 :

| Zone | Nom | Prix médian par are | Prix au m² |
|---|---|---|---|
| 1 | Luxembourg-Ville | 259 159 € | 2 592 € |
| 2 | 1re couronne | 139 652 € | 1 397 € |
| 3 | 2e couronne | 105 987 € | 1 060 € |
| 4 | 3e couronne | 97 231 € | 972 € |
| 5 | Centre-nord | 67 219 € | 672 € |
| 6 | Nord | 45 981 € | 460 € |

- Pour une maison ou une villa, le terrain vaut le prix de la zone, **sans** l'écart du centre de développement. Les coefficients de marché des maisons ont été calés sans cet écart.
- L'écart du centre de développement (Tableau 4 du rapport) ne s'applique qu'aux terrains à bâtir seuls (section 5) :

| Centre de développement | Écart |
|---|---|
| Nordstad (Ettelbruck, Erpeldange-sur-Sûre, Diekirch) | +38 % |
| Esch-sur-Alzette | +29 % |
| Mersch | +21 % |
| Remich | +20 % |
| Junglinster | +18 % |
| Mondorf-les-Bains | +16 % |
| Echternach | +15 % |
| Dudelange | +12 % |
| Wiltz | +11 % |
| Clervaux | +9 % |

- Les communes de l'ancienne zone « Sud » passent en zone 4, sauf Dudelange en zone 3. Le rapport ne connaît pas de zone « Sud ».
- Zone 5 (Centre-nord) : Bissen, Colmar-Berg et Schieren. Rattachement géographique, non vérifié sur la carte officielle.
- Les paliers (500, 1 000 et 2 000 m²) et le coefficient de terrain construit 0,9 sont inchangés.

**2. Énergie des maisons :**

| Classe | A+ | A | B | C | D | E | F | G | H | I |
|---|---|---|---|---|---|---|---|---|---|---|
| Coefficient | 1,10 | 1,10 | 1,05 | 1,02 | 1,00 | 0,93 | 0,87 | 0,80 | 0,78 | 0,78 |

**3. Fiabilité :**
- MEDIUM (± 10 %) si la commune a un coefficient propre ou un coefficient de zone ;
- LOW (± 12,5 %) si son coefficient vient du prix d'annonce.

## 5. Terrains à bâtir et immeubles

**Terrain à bâtir :**
- Valeur = surface × prix au m² de la zone × écart du centre de développement éventuel.
- Le calcul n'applique ni paliers ni coefficient de terrain construit.
- La fourchette va de moins 15 % à plus 15 %.

**Immeuble, ou terrain de plus de 2 000 m² :**
- Aucun chiffre n'est calculé : la réponse est « estimation sur visite » (MANUAL_ESTIMATE, code 422).
- Le formulaire propose un avis de valeur personnalisé, avec un lien vers la page contact.
- La demande est enregistrée et l'e-mail interne est envoyé.

## 6. Refus

| Situation | Réponse |
|---|---|
| Pays autre que le Luxembourg | COUNTRY_NOT_COVERED ou OUT_OF_COVERAGE |
| Lieu inconnu ou approximatif | OUT_OF_COVERAGE, avec des suggestions à confirmer |
| Aucune donnée de prix (appartement ou maison) | NO_MARKET_DATA |
| Valeur hors des seuils de vraisemblance | UNREALISTIC_ESTIMATE |
| Immeuble, ou terrain de plus de 2 000 m² | MANUAL_ESTIMATE |

## 7. Valeurs encore sans source officielle

- **État « neuf » hors VEFA :** coefficient 1,08.
- **Barèmes d'étage et de type atypique** des appartements, et coefficients d'énergie des appartements.
- **Énergie des maisons :** barème lissé E 0,93 et F 0,87 ; les extrêmes D 1,00, G 0,80, H et I 0,78 sont gardés.
- **Parkings :** les montants par strate n'ont pas de source officielle récente.
- **Jardin privatif** (800 €/m², plafond 50 000 €) et **cave** (3 000 €) : valeurs à valider.
- **Maisons :**
  - coûts de construction ;
  - coefficients de marché par commune ;
  - coefficient de terrain construit 0,9 et paliers du terrain ;
  - correction de marché 2026 ;
  - année de construction ;
  - travaux.
- **Rattachement des communes du sud :** il est vérifié seulement pour Dudelange (zone 3) et Esch-sur-Alzette (zone 4). Les autres communes du sud sont en zone 4 par défaut, la carte officielle n'étant pas lisible.
- **Zone 5 (Centre-nord) :** Bissen, Colmar-Berg et Schieren y sont rattachées géographiquement, sans vérification sur la carte officielle.
- **Très grandes surfaces :** au-delà de 140 m², l'effet de la surface n'a pas de donnée (palier).
