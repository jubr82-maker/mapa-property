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

## Demandes à un autre lot

- **Lot 4**, `lib/tracking/track.ts` ligne 150 : `page` envoie encore l'adresse complète, avec le texte tapé dans la recherche. Remplacer `window.location.search` par `rechercheMesuree(window.location.search)` (`lib/consent/mesure.ts`), et appliquer la même fonction côté serveur dans `app/api/track`.

## Décisions de Julien

## Refus et écarts
