# État du lot 7 : site public (28 décembre 2026)

États : CORRIGÉ, PRÉPARÉ POUR JULIEN, RESTANT, FAUX DÉFAUT, DOUBLON DE.

| Défaut | État | Preuve |
|---|---|---|
| J1 | CORRIGÉ | `lib/consent/mesure.ts` (avantEnvoi) donné à Vercel Analytics et Speed Insights ; page rechargée une fois au retrait. `test-audit-7-consentement` : échec avant, réussite après |
| B14, F16 | CORRIGÉ dans mes fichiers | texte libre et ville retirés de GA4, Vercel et `page_view` (même contrôle). Reste `lib/tracking/track.ts` ligne 150 : demande au lot 4 |
| J7 | CORRIGÉ | sous-menus ouverts au clic, Entrée, Espace, fermés par Échap, `aria-expanded` et `aria-controls`. `test-audit-7-clavier` : échec avant, réussite après |
| J8 | CORRIGÉ | `inert` quand le menu est fermé, focus sur « Fermer » puis rendu (`lib/ui/piege-focus.ts`), même contrôle |
| J9, J10, J11 | CORRIGÉ | interrupteurs nommés, « Tout refuser » dans les deux vues avec le même bouton qu'« Accepter », focus gardé dans la bannière, même contrôle |
| J60, I58 | CORRIGÉ | catégorie marketing et composant vide retirés : aucun accord demandé pour un outil absent |
| J71 | CORRIGÉ (« à venir ») | trois langues. Le mot « anonymisée » reste : texte proposé avec J2 |
| I12 (bannière) | CORRIGÉ | `useSyncExternalStore`, plus de `setState` dans l'effet |
| I99 (store.ts) | CORRIGÉ | commentaire « GA4 à venir » |
| J22, I47 | CORRIGÉ | page Financement en trois langues. `test-audit-7-simulateurs` : 7 échecs avant, 7 réussites après |
| J23, I44, I45 | CORRIGÉ | le calcul rend des codes, l'affichage traduit (lignes, notes, alertes) ; mêmes montants vérifiés, même contrôle |
| J24 | CORRIGÉ | `text-gold-text` à la place du cuivre fixe, même contrôle |
| J30 | CORRIGÉ dans la page | seule la durée est mesurée, même contrôle. Refus côté serveur : lot 4. Lignes déjà en base : décision de Julien |
| J36, I51 (simulateurs) | CORRIGÉ | `components/ui/IconeAlerte.tsx`, même contrôle |
| J17, J46, J67, J68, I53 | PRÉPARÉ POUR JULIEN | `lib/chiffres-simulateurs.ts` : une seule source, chiffres affichés inchangés, accord avec les textes vérifié |
| J25 | CORRIGÉ | `lib/ui/opacite-section.ts` : une section qui remplit l'écran vaut 1. `test-audit-7-pages` : 6 échecs avant, réussite après |
| J28, B18 | CORRIGÉ | carte affichée au clic seulement, mention d'OpenStreetMap et de l'adresse IP en trois langues, même contrôle. Ligne à ajouter à la page RGPD : `textes-a-valider.md` |
| J34 | CORRIGÉ dans les pages | variable `--erreur` de jour et de nuit, contraste mesuré, même contrôle. Formulaires : lot 5 |
| J19 | CORRIGÉ | `color-scheme` suit le thème choisi, même contrôle |
| J51, H37 | CORRIGÉ | trois liens de texte ; `test-etape1b-liens` et `compte-liens-internes` : 3 liens au moins, sans rien changer au contrôle |
| J45 | CORRIGÉ | lien vers le simulateur existant, « Une version plus complète incluera » |
| J70 | CORRIGÉ | « jamais publiés sur les portails », trois langues, quatre textes, même contrôle |
| I46 | CORRIGÉ | base en panne : la fiche lève une erreur, la page précédente est gardée, jamais « introuvable » pendant 30 jours. `test-audit-7-fiches` : 12 échecs avant, 12 réussites après |
| I113 | CORRIGÉ | plan du site : biens, off-market, journal et recherches lus sans repli, même contrôle. `seo/test-sitemaps`, `seo/test-sitemap-biens` réussis |
| I4, F45 | CORRIGÉ | loyer « / mois » traduit, même contrôle |
| I5 | CORRIGÉ | message rempli d'avance traduit, même contrôle |
| I6 | CORRIGÉ | huit types de transaction traduits (`property.tx_detail`), même contrôle |
| I7 | CORRIGÉ | points du carrousel et chambres traduits, même contrôle |
| I43, J33 | CORRIGÉ | RCS, TVA et AE retirés de la page et des trois fichiers de messages, lien vers les mentions légales, même contrôle |
| I48, F42 (ARCOVA) | CORRIGÉ | `arcova.back`, même contrôle |
| I49, J73 | CORRIGÉ | `regionsInternationales(langue)`, même contrôle |
| I50, J32, J84 | CORRIGÉ | favoris, langue et liste vide traduits, même contrôle. `OffmarketPlaceholder` : voir J84 plus bas |
| J39 | CORRIGÉ | recherche et ancre gardées, menu fermé `inert`, même contrôle |
| I51 (recherche de l'accueil), J41 (idem) | CORRIGÉ | flèche à la place de l'emoji, `aria-pressed` sur le mode choisi |

## Demandes à un autre lot

- **Lot 5**, `components/email/EmailPreferencesForm.tsx` lignes 46 et 50, `components/email/ChoixContactForm.tsx` ligne 42 : rouge illisible la nuit. Remplacer `border-red-600` et `text-red-800` par `border-erreur` et `text-erreur` (J34).

- **Lot 4**, `app/api/track` : refuser côté serveur les champs `income_monthly`, `charges_monthly`, `down_payment`, `rate_pct`, `capacity_estimated` et `debt_ratio_pct` de `emprunt_simulate` (J30).
- **Lot 4**, `lib/tracking/track.ts` ligne 150 : `page` envoie encore l'adresse complète, avec le texte tapé dans la recherche. Remplacer `window.location.search` par `rechercheMesuree(window.location.search)` (`lib/consent/mesure.ts`), et appliquer la même fonction côté serveur dans `app/api/track`.

## Décisions de Julien

- **J30** : faut-il effacer les anciennes mesures `emprunt_simulate`, qui contiennent des revenus et des charges saisis par des visiteurs ? Rien n'a été effacé.
- **J17, J67, frais d'acquisition** : les textes et l'onglet « Capacité d'emprunt » disent environ 7 % (droits seuls), le plan de financement d'un bien et la page Honoraires disent 8 % (droits et notaire). Quel chiffre afficher partout ? À changer dans `lib/chiffres-simulateurs.ts`, puis dans les textes.
- **J46, J68, endettement** : 35 % dans trois simulateurs, 40 % dans « Capacité d'emprunt ». Quel seuil retenir ? Même fichier.

## Refus et écarts
