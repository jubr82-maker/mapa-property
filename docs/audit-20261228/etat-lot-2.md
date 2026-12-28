# Suivi du lot 2 : conformité, KYC, sanctions

Un seul état par défaut : CORRIGÉ, PRÉPARÉ POUR JULIEN, RESTANT, FAUX DÉFAUT, DOUBLON DE (numéro).

## Importants

| Défaut | État | Preuve |
|---|---|---|
| I197 | CORRIGÉ | Un nom en lettres non latines, vide ou fait d'initiales n'est plus jamais vert : recherche, « Vérifier un nom », fiche contact, fiche KYC, dossier, validation, recontrôle de la nuit. `scripts/test-audit-2-sanctions.mts` : 6 échecs avant, tout passe après. |
