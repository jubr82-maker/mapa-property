# Moteur d'estimation MAPA Property (version du 16 décembre 2026)

Fiche du moteur : prix affinés de l'Observatoire de l'Habitat, annexes aux valeurs officielles, vétusté par poste, plafonds communaux, travaux à prévoir et mention obligatoire.

Le moteur est pur : il ne lit aucun fichier, aucune base, aucun réseau et **aucune date système** au moment du calcul. L'année de calcul (`asOfYear`) est une entrée, fournie par la route (année de la date du serveur). Les données officielles sont intégrées au code à la compilation.

Fichiers :
- `lib/estimation/engine.ts` : calcul des appartements et des maisons ;
- `lib/data/observatoire-appartements-affines.ts` et son fichier source `observatoire-appartements-affines-2026t2.json` : prix affinés (hors annexes) par commune ;
- `lib/data/observatoire-appartements.ts` et `observatoire-appartements-2026t2.json` : prix bruts (annexes comprises) par commune, pour les plafonds ;
- `lib/estimation/land-zones.ts` : prix des terrains ;
- `app/api/estimate/route.ts` : validation des entrées, année de calcul, réponses.

## 1. Sources officielles

| Donnée | Source |
|---|---|
| Prix affinés hors annexes par commune, existant et VEFA, fourchettes | Observatoire de l'Habitat avec l'AED, `prix-affine-au-metre-carre-par-commune-2026t2-v2.xls`, ventes du 1er juillet 2025 au 30 juin 2026, publié le 2 octobre 2026, CC0 |
| Prix bruts (annexes comprises) par commune, fourchettes | Observatoire de l'Habitat avec l'AED, `prix-moyen-au-metre-carre-enregistre-par-commune-2026t2.xls`, même période, publié le 24 septembre 2026, CC0 |
| Valeurs implicites des annexes 2025 : place intérieure ou garage 62 000 €, place extérieure 30 000 €, cave 12 000 € | data.public.lu, description du jeu « prix affinés » |
| Moyennes nationales : affiné existant 7 002 (fourchette 4 312 à 10 728), affiné VEFA 8 877 ; brut existant 7 712 (fourchette 4 688 à 12 033) | mêmes fichiers (lues dans les JSON, jamais retapées) |
| Classes de surface des appartements | Logement en chiffres n°20 (septembre 2026) |
| Prix des terrains par zone | Rapport d'analyse n°26 (29 septembre 2026) |
| Balcons et terrasses : 0,4 jusqu'à 20 m², 0,3 au-delà | Administration du cadastre, « Calcul de la surface utile et de la quote-part », 03-2022 ; ILNAS 101:2016 |
| Taux de décote des prix d'annonce : 7 % | règle MAPA d'octobre 2026, `lib/data/announced-discount.ts` |

## 2. Entrées

- Type de bien, commune (et quartier à Luxembourg-Ville), surface habitable, surface du terrain (maison).
- État, classe énergétique (A+ à I), VEFA, étage, type atypique.
- Annexes : places intérieures et extérieures, cave (`cellar` ou `caveArea`), balcon, terrasse, jardin, sous-sol aménagé.
- Année de construction (`yearBuilt`, appartements et maisons), travaux réalisés (`works` : catégorie, année, montant).
- Nouveaux champs (16 décembre 2026), validés et bornés par la route, sinon ignorés :
  - `asOfYear` : fixé par la route ;
  - `caveArea` : 0 à 500 m² ;
  - `poolYear` : 1950 à l'année en cours ;
  - `futureWorks` : `categories` (catégories de travaux existantes), `amount` de 0 à 2 000 000 € ;
  - `yearBuilt` : entier de 1000 à l'année en cours + 5.
- Tous ces champs sont enregistrés dans `inputs` (aucune nouvelle colonne).

## 3. Vétusté par poste

Méthode de la valeur intrinsèque : chaque poste perd 1 % par an (durée de vie 100 ans), depuis sa dernière réalisation (année de construction s'il n'a jamais été refait). Un poste refait repart à 100 % l'année des travaux. Plancher : 40 % par poste.

Valeur restante = max(0,40 ; 1 − 0,01 × (année de calcul − année retenue)).

| Poste | Part du bâti neuf | Catégories de travaux |
|---|---|---|
| Structure (non refaisable) | 40 % | aucune |
| Toiture | 8 % | toiture |
| Façade et isolation | 7 % | facade_isolation |
| Fenêtres et portes | 8 % | menuiseries |
| Chauffage et pompe à chaleur | 8 % | pac, chauffage |
| Électricité | 6 % | electricite |
| Plomberie et salle de bain | 7 % | salle_de_bain |
| Cuisine | 6 % | cuisine |
| Sols | 6 % | sols_revetements |
| Peintures | 4 % | peinture |

- Familles : gros œuvre 55 %, second œuvre 35 %, finitions 10 %.
- `photovoltaique` et `amenagement_exterieur` : hors bâti, sans effet sur le prix, gardés pour l'avis de valeur. `piscine` : section 5.
- Les montants des travaux réalisés ne changent plus le prix : seule l'année compte.
- Maison : facteur de vétusté = somme des (part × valeur restante) des 10 postes. Maison neuve : 1.
- Appartement : seules les parties privatives comptent (fenêtres et portes, chauffage, plomberie et salle de bain, cuisine, sols, peintures : 39 %). Ajustement en euros = surface × 4 250 × somme, sur ces postes, de part × (valeur restante du bien − valeur restante de référence). Référence : construit en 1985, aucun poste refait. Année de construction absente : ajustement 0. VEFA : ajustement 0.
- Le détail interne trace chaque poste : part, année retenue, valeur restante.

## 4. Appartements (appartement, penthouse, duplex)

### 4.1 Prix de départ au m², hors annexes

1. **Existant :** prix affiné existant de la commune (au moins 10 ventes). Fiabilité HIGH.
2. **VEFA :** prix affiné VEFA de la commune (HIGH), sinon prix affiné existant × 8 877 / 7 002 (MEDIUM).
3. **Commune sans prix affiné :** prix d'annonce appartements × (1 − 0,07) × 7 002 / 7 712 (MEDIUM). En VEFA, × 8 877 / 7 002 en plus.
4. **Aucune donnée :** aucun chiffre, réponse MANUAL_ESTIMATE.

Luxembourg-Ville : prix de départ × indice de quartier (inchangé : prix d'annonce du quartier ÷ moyenne des quartiers pondérée par le nombre d'annonces). Prix affiné de la capitale : 8 920 €/m² existant, 10 932 €/m² VEFA.

### 4.2 Coefficients

Prix au m² = prix de départ × surface × énergie × étage × atypique × état, puis + vétusté (section 3) ÷ surface.

- Surface, énergie, étage, atypique : inchangés (tableaux de la version précédente, rappelés en section 8).
- Le coefficient VEFA 1,03 n'existe pas. En VEFA, énergie et état valent 1,00.
- **État :**

| État | Coefficient |
|---|---|
| Neuf, excellent, rénové, bon | 1,00 |
| À rafraîchir | 0,95 |
| À rénover | 0,88 |
| Gros travaux | 0,80 |

Si un montant de travaux à prévoir est fourni, l'état vaut 1,00 et seul le montant est déduit (section 6).

### 4.3 Annexes (ajoutées au prix, jamais à la surface)

- Place intérieure ou garage : 62 000 € ; place extérieure : 30 000 € ; 5 places au plus de chaque. Aucune place fournie : aucune annexe de parking.
- Cave : 12 000 € si `caveArea` > 0 ou `cellar` = true.
- Balcon, loggia, terrasse : (part jusqu'à 20 m² × 0,4 + part au-delà × 0,3) × prix au m² du bien (après coefficients, vétusté et plafond 1).
- Jardin : 800 €/m², plafond 50 000 € (inchangé).

### 4.4 Ordre du calcul et plafonds

1. Valeur du moteur = surface × prix au m² + annexes.
2. Mélange avec les ventes MAPA comparables : 70 % moteur, 30 % ventes (inchangé), **avant** les plafonds.
3. **Plafond 1 :** le prix au m² hors annexes (valeur mélangée − annexes, ÷ surface) ne dépasse pas le haut de la fourchette affinée de la commune (existant ou VEFA). Sans fourchette : prix de départ × 10 728 / 7 002.
4. **Plafond 2 :** total (annexes comprises) ≤ surface × haut de la fourchette brute de la commune (existant ou VEFA). Sans fourchette : surface × prix de départ × (7 712 / 7 002) × (12 033 / 7 712).
5. Travaux à prévoir (section 6).
6. Fourchette : HIGH ± 7,5 %, MEDIUM ± 10 %.

Il n'y a plus de plancher (bas de fourchette).

## 5. Maisons et villas

1. **Bâti** = surface × 4 250 €/m² × coefficient de surface × énergie maison × facteur de vétusté. Les coûts par état (3 800, 3 200, 2 200), l'ancien coefficient d'année, la position dans la fourchette et la correction de marché 2026 ne s'appliquent plus.
2. **Terrain :** prix de la zone (Rapport n°26), paliers 500 / 1 000 / 2 000 m² et coefficient 0,9 inchangés, sans prime de centre de développement.
3. **Sous-sol aménagé :** 1 750 €/m² au-delà de 30 m². **Cave ou sous-sol non aménagé :** 12 000 € si `caveArea` > 0.
4. **Terrasses et balcons :** surface pondérée du cadastre (0,4 puis 0,3 au-delà de 20 m²) × valeur du bâti au m².
5. **Coefficient de commune :** (160 × prix d'annonce maisons × 0,93) ÷ valeur de la maison de référence calculée par le moteur dans la commune avec un coefficient de 1. Maison de référence : 160 m², terrain 600 m², 1985, aucun poste refait, classe C, bon état, 2 places intérieures. Commune sans prix d'annonce maisons : MANUAL_ESTIMATE. L'ancienne table par commune et le 1,05 par défaut sont gardés en commentaire historique, hors calcul. Correctif du 16 décembre 2026 : à Luxembourg-Ville, le prix d'annonce retenu est celui des maisons du quartier (`VDL_QUARTIERS_PRICES`, `announced_maison_avg_m2`), diminué du taux unique de 7 %, s'il existe ; sinon celui de la commune Luxembourg. La maison de référence est alors calculée dans le quartier (même zone de terrain). Le plafond (point 11) reste celui de la commune.
6. **Prime de type :** villa × 1,15 (inchangé).
7. **Parkings :** norme 2 places. Chaque place intérieure au-delà : + 62 000 € ; chaque place extérieure au-delà : + 30 000 € ; chaque place manquante : − 30 000 €. Les places extérieures comblent d'abord la norme. Correctif du 16 décembre 2026 : si aucun des champs `parkingInterior`, `parkingExterior`, `parkingIndoor`, `parkingOutdoor`, `parking` n'est fourni, l'écart vaut 0 (ni malus, ni bonus). Le malus ne s'applique qu'à un nombre de places explicitement fourni, 0 compris (`parking` = false compte comme 0 place).
8. **État :** même règle qu'en 4.2, appliqué à la valeur totale (parkings compris).
9. **Piscine :** + 12,5 % × max(0 ; 1 − 0,01 × âge) de la valeur avant piscine ; âge = année de calcul − année de construction ou de dernière rénovation de la piscine (`poolYear`, sinon la catégorie de travaux `piscine`).
10. Mélange avec les ventes MAPA (70/30).
11. **Plafond :** total ≤ surface × haut de la fourchette brute des appartements existants de la commune. Sans fourchette : surface × prix d'annonce maisons × 0,93 × 12 033 / 7 712.
12. Travaux à prévoir (section 6).
13. Fourchette : LOW ± 12,5 % (coefficient issu du prix d'annonce des maisons).

Année de construction absente : année de référence 1985 (effet de vétusté neutre par rapport au calibrage).

## 6. Travaux à prévoir

- Si `futureWorks.amount` > 0 : le montant est déduit de la valeur totale après plafonds, et l'état vaut 1,00.
- Sans montant : l'état déclaré joue seul.
- La valeur finale ne descend jamais sous 30 % de la valeur avant déduction : si la déduction l'y amène, aucun chiffre (MANUAL_ESTIMATE).

## 7. Réponses sans chiffre

| Situation | Réponse |
|---|---|
| Aucune donnée de prix (appartement), commune sans prix d'annonce maisons, travaux à prévoir au-delà du garde-fou, année de calcul absente | MANUAL_ESTIMATE (422) ; demande enregistrée, e-mail interne |
| Immeuble, terrain de plus de 2 000 m² | MANUAL_ESTIMATE (inchangé) |
| Pays autre que le Luxembourg, lieu inconnu | COUNTRY_NOT_COVERED ou OUT_OF_COVERAGE (inchangé) |
| Valeur hors des seuils de vraisemblance | UNREALISTIC_ESTIMATE (inchangé) |

## 8. Mention obligatoire

Affichée sous chaque résultat du formulaire, en cuivre foncé (`text-gold-text`), jamais repliée, et dans chaque e-mail d'estimation envoyé au client (`lib/email/estimation-emails.ts`). Clé `estimate_form.online_estimate_notice` :

- FR : « Ce résultat est une estimation en ligne, donnée à titre indicatif. Pour une estimation professionnelle et précise, nous devons voir le bien et son environnement. »
- EN : « This result is an online estimate, given for information only. For a professional and accurate valuation, we need to see the property and its surroundings. »
- DE : « Dieses Ergebnis ist eine Online-Schätzung und dient nur zur Orientierung. Für eine professionelle und genaue Bewertung müssen wir die Immobilie und ihre Umgebung besichtigen. »

## 9. Coefficients inchangés (rappel)

**Énergie des appartements :** A+ et A 1,05 ; B 1,03 ; C 1,01 ; D 1,00 ; E 0,97 ; F 0,94 ; G 0,90 ; H 0,88 ; I 0,85.

**Énergie des maisons :** A+ et A 1,10 ; B 1,05 ; C 1,02 ; D 1,00 ; E 0,93 ; F 0,87 ; G 0,80 ; H et I 0,78.

**Étage :** sous-sol 0,88 ; rez-de-chaussée 0,93 ; 1er 0,97 ; 2e ou 3e 1,00 ; 4e ou 5e 1,03 ; dernier 1,05 ; penthouse 1,10.

**Atypique :** standard et studio 1,00 ; duplex 0,95 ; triplex 0,92 ; loft 1,05.

**Surface des appartements :** classes de Logement en chiffres n°20, interpolées entre les milieux de classe (40 à 140 m²), palier en dessous et au-dessus.

**Surface des maisons :** moins de 40 m² 1,25 ; moins de 65 m² 1,15 ; moins de 100 m² 1,05 ; moins de 140 m² 0,95 ; moins de 200 m² 0,90 ; moins de 300 m² 0,82 ; au-delà 0,75.

## 10. CHOIX MAPA (valeurs non sourcées officiellement)

Choix du 16/12/2026, validés par Julien :
1. Parts des postes du bâti (structure 40 %, toiture 8 %, façade et isolation 7 %, fenêtres et portes 8 %, chauffage 8 %, électricité 6 %, plomberie et salle de bain 7 %, cuisine 6 %, sols 6 %, peintures 4 %) ; totaux par famille conformes à Travaux.com 2026.
2. Vétusté de 1 % par an, durée de vie 100 ans (méthode de la valeur intrinsèque).
3. Plancher de 40 % par poste.
4. Bien de référence : construit en 1985, aucun poste refait (appartements et maison de calibrage).
5. Maison de référence du calibrage : 160 m², terrain 600 m², 1985, classe C, bon état, 2 places intérieures.
6. Valeurs officielles des places (62 000 / 30 000 €, mesurées pour les appartements) appliquées aux maisons ; place manquante − 30 000 €.
7. Piscine : + 12,5 % réduit de 1 % par an d'âge (étude MeilleursAgents 2022 : + 18,1 % en France, réduit pour le Luxembourg).
8. Garde-fou des travaux à prévoir : 30 % de la valeur avant déduction.

Valeurs existantes, toujours sans source officielle :
- jardin privatif 800 €/m², plafond 50 000 € ;
- coefficients d'état à rafraîchir, à rénover, gros travaux ;
- barèmes d'étage, d'atypique et d'énergie ;
- coût du neuf 4 250 €/m², sous-sol aménagé 1 750 €/m², coefficients de surface des maisons ;
- paliers du terrain et coefficient de terrain construit 0,9 ;
- prime villa 1,15, norme de 2 places des maisons ;
- taux de décote des annonces 7 % (règle MAPA d'octobre 2026).

## 11. Décisions d'application à valider

Points que la consigne ne tranchait pas, appliqués ainsi :
- **VEFA :** pas d'ajustement de vétusté (le prix VEFA est déjà celui d'un neuf, comme l'état et l'énergie à 1,00).
- **Maison sans année de construction :** année de référence 1985 (effet neutre par rapport au calibrage), comme l'ajustement 0 des appartements.
- **VEFA sans fourchette affinée ou brute :** plafonds calculés sur le prix de départ VEFA retenu, avec les ratios nationaux de l'existant (10 728 / 7 002 et 12 033 / 7 002).
- **VEFA sans aucun prix affiné :** prix d'annonce × 0,93 × 7 002 / 7 712 × 8 877 / 7 002.
- **Plus de plancher :** l'ancienne borne basse (bas de fourchette) est supprimée ; seuls les plafonds demeurent.
- **Balcons et terrasses des appartements :** valorisés au prix au m² limité par le plafond 1.
- **Maisons :** l'état s'applique aussi aux parkings (valeur totale) ; la piscine s'ajoute après l'état.
- **Parkings des maisons :** `parkingInterior` / `parkingExterior`, sinon `parkingIndoor` / `parkingOutdoor` (champs du formulaire).
- **Méthodes informatives (poids 0, détail admin) :** les montants de travaux n'y comptent plus ; leurs seuils d'année (2020, 2010...) sont exprimés en âge à la date de calcul (mêmes valeurs en 2026).
- **Horodatage `computed_at` :** posé par la route, plus par le moteur.

## 12. Limites connues

- Le formulaire public ne demande ni l'année de construction, ni la surface de cave, ni l'année de la piscine, ni les travaux à prévoir, ni les places des maisons : en production, ces champs sont absents tant que le formulaire n'est pas complété. Depuis le correctif du 16 décembre 2026, une maison sans place renseignée n'a plus de malus de parking.
- Quartiers de Luxembourg-Ville sans prix d'annonce maisons (Clausen, Grund, Pfaffenthal, Pulvermühle) : prix de la commune Luxembourg.
- Au-delà de 140 m², l'effet de surface des appartements n'a pas de donnée (palier).
- Rattachement des communes du sud et de la zone 5 aux zones foncières : inchangé (voir version précédente).

## 13. Tests et contrôle

- `node --import tsx scripts/test-estimateur-2026-12.mts` : règles de la présente fiche.
- `node --import tsx scripts/test-engine.mjs` : cas de non-régression.
- `node --import tsx scripts/controle-estimateur.mts` : tableaux avant (version c5a8600) et après sur cas fictifs ; signale sans ajuster les écarts de plus de 20 %. Section f : maisons de 160 m² à Belair, Gare et Cents, et maison récente de Steinfort sans champ parking, avant (version 82e496c) et après les correctifs.
