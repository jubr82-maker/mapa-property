# État du lot 7 : site public (28 décembre 2026)

États : CORRIGÉ, PRÉPARÉ POUR JULIEN, RESTANT, FAUX DÉFAUT, DOUBLON DE.

| Défaut | État | Preuve |
|---|---|---|
| J1 | CORRIGÉ | `lib/consent/mesure.ts` (avantEnvoi) donné à Vercel Analytics et Speed Insights ; page rechargée une fois au retrait. `test-audit-7-consentement` : échec avant, réussite après |
| B14, F16 | CORRIGÉ dans mes fichiers | texte libre et ville retirés de GA4, Vercel et `page_view` (même contrôle). Reste `lib/tracking/track.ts` ligne 150 : demande au lot 4 |

## Demandes à un autre lot

- **Lot 4**, `lib/tracking/track.ts` ligne 150 : `page` envoie encore l'adresse complète, avec le texte tapé dans la recherche. Remplacer `window.location.search` par `rechercheMesuree(window.location.search)` (`lib/consent/mesure.ts`), et appliquer la même fonction côté serveur dans `app/api/track`.

## Décisions de Julien

## Refus et écarts
