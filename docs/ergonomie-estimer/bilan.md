# Bilan : mise en page du site public et ergonomie de l'estimation (27 décembre 2026)

Branche `ergonomie-estimer-20261227`, depuis 29ecfb9. Rien n'est poussé, rien n'est en ligne. Aucun nouveau SQL.

## À décider par Julien

1. **E-mail du client pour un immeuble.** La page dit « dans un délai convenu avec vous ». L'e-mail automatique, commun à tous les biens, promet encore l'avis de valeur « sous 24 heures (48 heures le week-end) » (`messages/estimation/fr.json`, ligne 8). L'échéance de l'admin suit aussi ce délai. La mission interdisait de toucher aux e-mails : rien n'est changé.
2. **Nombre de lots.** Il est enregistré avec la demande et s'affiche dans l'admin sous le nom « logements ». L'e-mail interne ne le donne pas.
3. **Rendu à l'écran.** Aucun navigateur n'a pu être ouvert ici. Le rendu visuel, le menu au survol et les débordements sont jugés sur le code : les captures ci-dessous sont à regarder avant la mise en ligne.

## Cause de la colonne étroite

Il n'y avait pas de largeur commune : chaque page fixait la sienne. Lignes d'origine :

| Fichier | Largeur d'origine |
|---|---|
| `components/legal/LegalLayout.tsx:37` (toutes les pages légales) | 768 px |
| `services/estimer/page.tsx:38, 50, 72, 73` | 896, 672 et 768 px |
| `components/forms/EstimateQuestionnaire.tsx:502` | 760 px |
| `villes/[ville]/page.tsx:202`, `off-market/arcova/page.tsx:52`, `faq/page.tsx:25`, `liste-attente/page.tsx:42`, `services/rendement-locatif/page.tsx:39`, `quiz/[code]/page.tsx:40` | 768 px |
| `mentions-acquisition/page.tsx:57` | 800 px |
| `services/capacite-emprunt/page.tsx:37`, `services/simulateurs/page.tsx:40`, `contact/page.tsx:33`, `recherches/[reference]/page.tsx:102` | 1024 px |
| `services/page.tsx:53`, `recherches/page.tsx:32` | 1152 px |
| `simulateurs/financement:44`, `qui-sommes-nous:49`, `auteur:36` | 1100 px |
| `blog/[slug]/page.tsx:102, 124, 133, 135, 151`, `components/blog/BookletReader.tsx:63` | 65 caractères, 768 px |
| `components/seo/LongContent.tsx:19`, `components/seo/IntentSections.tsx:43, 85`, `components/faq/FaqSection.tsx:17`, `components/not-found/PageIntrouvable.tsx:61`, `MarketsSection.tsx:16`, `QuoteBand.tsx:8` | 672 à 896 px |
| `garder-contact`, `espace-vendeur` (2 pages), `preferences-email` | 672 à 768 px |

## Ce qui a changé

- **Partout** : un seul système dans `app/globals.css` (conteneur de 1360 px, marges fluides, mesure de lecture de 70 caractères pour les longs paragraphes).
- **Accueil** : même conteneur et mêmes marges pour toutes les sections.
- **Pages légales, mentions d'acquisition, agence, acheter, vendre, louer, courtier international** : sommaire collant à gauche dès 1024 px, rubrique lue soulignée en cuivre, volet repliable en dessous.
- **Honoraires** : tarifs en tableaux, libellé à gauche, montant à droite. Les montants viennent toujours des mêmes textes.
- **Villes** : texte à gauche, prix et boutons collants à droite, puis grilles en pleine largeur.
- **Blog** : titre et image côte à côte, puis repères, texte et articles liés.
- **FAQ, contact, recherches, biens, simulateurs, off-market, page introuvable, espace vendeur** : même conteneur, grilles sur la largeur disponible.
- **Estimer** : quatre cartes tout de suite, ligne « Immeuble de rapport », « Continuer », puis « Comment ça se passe » en quatre étapes.
- **Questions** : question à gauche, repères et réponses avec crayon à droite. Sur téléphone, « Vos réponses (n) » se replie. Au-delà de trois réponses possibles, la liste passe sur deux colonnes.
- **Immeuble de rapport** : nouvelle page en trois langues, huit documents à préparer, formulaire court, aucun envoi de fichier. La demande utilise la route et les tables existantes, avec « devis à envoyer » en Convenance. Les anciens liens vers les questions de l'immeuble mènent à cette page.
- **Route de l'estimation** : pour cette page seulement, l'adresse, l'état et la surface ne sont plus exigés ; le nombre de lots l'est. Rien ne change pour les autres biens.
- **Typographie** : règle unique dans `lib/format/typographie.ts`, à l'affichage, pour les traductions françaises et les textes de la base.

Le téléphone reste facultatif sur la page immeuble, comme dans le questionnaire. Les phrases des quatre étapes, validées auparavant, ont été raccourcies comme demandé.

## Titre fantôme

Cause trouvée en lisant le code, pas confirmée à l'écran : « Honoraires » est une entrée du menu « L'Agence » (`lib/navigation.ts:42`). Après un clic, la liste du menu restait ouverte sous la souris et se superposait au titre, avec un en-tête à moitié transparent. Toutes les pages ouvertes depuis ces listes étaient concernées. Correction dans `components/layout/Header.tsx:201-240` : la liste se ferme au clic et l'en-tête a un fond plein.

## Commande des captures

À lancer dans Terminal.app, depuis `~/Projects-Claude/mapa-property-nextjs`. Données fictives, aucun réseau.

```
node --import tsx scripts/captures-nuit/construire-mise-en-page.tsx && CAPTURES_DOSSIER=docs/ergonomie-estimer/captures CAPTURES_LARGEURS=1440,1920,390 node scripts/captures-2b/capturer.mjs
```

Résultat : 45 images dans `docs/ergonomie-estimer/captures/` (11 écrans, plus l'estimation, l'immeuble et les honoraires en mode clair, en trois largeurs).

## Vérifications

- Types : aucune erreur.
- Nouveau contrôle `scripts/test-mise-en-page.mts` : 15 sur 15. Moteur de calcul et tests du parcours, des tarifs, des honoraires, du menu, des villes et du plan du site : verts.
- `test-confort-visuel` (6 échecs) et `test-faq` (1 échec) échouaient déjà avant ce chantier, avec le même nombre d'échecs.
- Lint : une même règle de React (`set-state-in-effect`) est signalée dans cinq fichiers, sur du code qui existait avant (`PlaceCombobox`, `AnimatedStat`, `FeaturedCarousel`, `HeaderBurger`, `ThemeToggle`).
- Quatre tests ont été adaptés, car la règle qu'ils vérifiaient a changé à votre demande : questionnaire, corrections 5, honoraires, nombre d'adresses du plan du site.
- Non lancés, à faire par Julien : build, test:security, test:fuites, test:seo.

## Rapport de l'agent de contrôle

Verdicts rendus avant les dernières corrections (il n'a pas repassé ensuite) :

| Point | Verdict | Suite donnée |
|---|---|---|
| 1. Largeurs | Partiel | Corrigé : contenu qui pouvait s'écraser dans 220 px sans FAQ sur « acheter », marges de l'accueil |
| 2. Titre fantôme | Conforme | Sur lecture du code |
| 3. Typographie | Partiel | Corrigé : réponses d'Elena, titres des recherches |
| 4. Choix du bien | Conforme | Corrigé : la consigne « Choisissez votre bien » restait affichée pendant les questions |
| 5. Deux colonnes | Conforme | |
| 6. Immeuble | Partiel | E-mail de 24 h : à décider par Julien |
| 7. Transversal | Partiel | Corrigé : erreurs du formulaire immeuble annoncées aux lecteurs d'écran |

Un défaut signalé était une fausse alerte : le petit titre cuivre en mode clair est déjà remplacé par le cuivre foncé (5,40:1) dans `app/globals.css`, vers la ligne 1134.

Restes connus :

- « Marchés actifs » et les pages de mandat utilisent le conteneur large, mais n'ont pas de sommaire.
- Une traduction qui sert aussi de nom d'accessibilité ou de description contient l'espace insécable. C'est sans effet visible, mais ce n'est pas strictement « jamais dans un attribut ».
- Les listes du menu s'ouvrent au survol seulement, pas au clavier. C'était déjà le cas.

## Refus (jamais retentés)

1. Une commande groupée qui listait aussi un dossier interdit (`~/Library/Caches`) : présence du navigateur de capture non vérifiée.
2. Une recherche groupée refusée par la barrière IA (motif pris pour un fichier de clés).
3. Le lancement de tous les tests d'un coup, refusé par la barrière IA (motif sur le chargement des clés). Seuls les tests liés au chantier ont été lancés, par leur nom.

L'agent de contrôle a aussi eu une comparaison finale de `git status` bloquée par le système ; il ne l'a pas relancée.

## Commits et tag

- Tag de retour : `avant-mise-en-page-20261227` (29ecfb9)
- `f8a4c28` Typographie française
- `d3474ec` Titre fantôme
- `3a137b0` Gabarit commun
- `a497790` Estimer et immeuble de rapport
- `1e73a91` Contrôle et captures
- `d40e578` Corrections du contrôle neutre
- `071e0db` Bilan, puis un dernier commit pour la marge des biens à la une
