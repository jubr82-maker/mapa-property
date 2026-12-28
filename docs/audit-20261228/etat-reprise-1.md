# État, reprise 1 : effacement, fusion, extrait RBE, journal des envois, liste des contacts

Tous les contrôles se lancent avec `node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/<nom>`.

| Défaut | État | Preuve |
|---|---|---|
| AG N2 | CORRIGÉ | `lib/crm/effacement.ts`, `lignesFormulaires`. `test-audit-1-effacement` : fiche sans e-mail, demande au même téléphone avec un autre e-mail ; vidée avant, intacte et comptée après |

## Demandes à un autre lot

Aucune.

## Décisions de Julien

Aucune.

## Refus et écarts

- Aucun refus d'outil.
- Écart : un `git diff` de `messages/fr.json` a servi à situer les clés des messages, avant toute correction.
