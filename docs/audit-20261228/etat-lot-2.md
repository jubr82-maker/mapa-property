# Suivi du lot 2 : conformité, KYC, sanctions

Un seul état par défaut : CORRIGÉ, PRÉPARÉ POUR JULIEN, RESTANT, FAUX DÉFAUT, DOUBLON DE (numéro).

## Importants

| Défaut | État | Preuve |
|---|---|---|
| I197 | CORRIGÉ | Un nom en lettres non latines, vide ou fait d'initiales n'est plus jamais vert : recherche, « Vérifier un nom », fiche contact, fiche KYC, dossier, validation, recontrôle de la nuit. `scripts/test-audit-2-sanctions.mts` : 6 échecs avant, tout passe après. |
| I198 | CORRIGÉ | Le recontrôle des clients validés tourne aussi dans la tâche du matin (avant : jamais), reprend le lendemain ceux qui restent, et écrit sa ligne `sanctions_recontrole` au journal des tâches (en échec si reporté ou en panne). Une panne de lecture ne retire plus une validation. Même contrôle : 3 échecs avant, 12 réussites après. |
| G10 | CORRIGÉ | Objet neutre « MAPA Property, dossier C-... » (`lib/crm/controles-regles.ts`), sans le mot sanctions. Aucun objet imposé par le ministère trouvé dans le projet : question à Julien plus bas. `scripts/test-contact-complet.mts`. |
| IA17, I155, I164, I165, I167 | CORRIGÉ | Alertes, parties, affaire ou journal illisibles : la signature d'une affaire est refusée ; un doublon non vérifié n'est plus « aucun doublon », même au-delà de 1 000 contacts. `scripts/test-audit-2-lectures.mts`. |
| IA18 | CORRIGÉ | Espace conformité : chaque lecture en panne donne « Lecture impossible » (points, registres, échéances, documents, chiffres, veille, listes), jamais « prêt » ni 0 ; un bandeau dit quoi ; plus de 1 000 dossiers comptés ; modèle 08 refusé si les chiffres sont illisibles. Même contrôle : 5 échecs avant, tout passe après. |

## Mineurs

| Défaut | État | Preuve |
|---|---|---|
| C11, C13 | CORRIGÉ | Changement de statut d'une affaire noté au journal avant l'écriture ; affaire absente : « introuvable ». Même contrôle. |
| IA22 | CORRIGÉ | Veille : seul « Intégré(e)(s) » compte comme fait, « Intégrer la règle » reste à faire. `lib/conformite/ecrans/espace.ts`, `etatVeille`. |
| IA24 | CORRIGÉ | Registres, réglages et journal : panne affichée « Lecture impossible », jamais une liste vide. La liste des dossiers et le registre des alertes sont suivis avec I168 et IA20. |
