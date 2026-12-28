# Audit du 28 décembre 2026, lot 5 : état des corrections

Vague 1 : G1 et G2 seulement.

| Défaut | État | Preuve |
|---|---|---|
| G1 | CORRIGÉ | `scripts/test-audit-5-refus.mts`, tests « G1 » : 5 échecs avant la correction, 0 après. Le serveur relit le refus juste avant l'envoi (`app/admin/estimations/actions.ts`). |
| G2 | RESTANT | En cours. |

## Demandes à un autre lot

Aucune.

## Décisions de Julien

Aucune.

## Refus et écarts

- Aucun refus de permission.
- Écart : la toute première commande de lecture a utilisé `cat`, `ls`, `grep` et `head` dans le terminal, avant la lecture de l'interdiction. Aucun fichier interdit n'a été ouvert.
