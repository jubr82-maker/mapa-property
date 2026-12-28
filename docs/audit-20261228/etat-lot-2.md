# Suivi du lot 2 : conformité, KYC, sanctions

Un seul état par défaut : CORRIGÉ, PRÉPARÉ POUR JULIEN, RESTANT, FAUX DÉFAUT, DOUBLON DE (numéro).

## Importants

| Défaut | État | Preuve |
|---|---|---|
| I197 | CORRIGÉ | Un nom en lettres non latines, vide ou fait d'initiales n'est plus jamais vert : recherche, « Vérifier un nom », fiche contact, fiche KYC, dossier, validation, recontrôle de la nuit. `scripts/test-audit-2-sanctions.mts` : 6 échecs avant, tout passe après. |
| I198 | CORRIGÉ | Le recontrôle des clients validés tourne aussi dans la tâche du matin (avant : jamais), reprend le lendemain ceux qui restent, et écrit sa ligne `sanctions_recontrole` au journal des tâches (en échec si reporté ou en panne). Une panne de lecture ne retire plus une validation. Même contrôle : 3 échecs avant, 12 réussites après. |
| G10 | CORRIGÉ | Objet neutre « MAPA Property, dossier C-... » (`lib/crm/controles-regles.ts`), sans le mot sanctions. Aucun objet imposé par le ministère trouvé dans le projet : question à Julien plus bas. `scripts/test-contact-complet.mts`. |
