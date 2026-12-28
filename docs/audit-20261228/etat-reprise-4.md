# Reprise 4 : chiffrement et sauvegarde (défauts N1 à N5 du contrôle neutre DE)

| Défaut | État | Preuve |
|---|---|---|
| N1 | CORRIGÉ | `scripts/chiffrement/outils-reprise.ts`, `verifierCle`, appelée par les quatre scripts avant toute écriture, à l'essai aussi. Une ligne qui contient une valeur chiffrée avec une autre clé n'est plus touchée. `scripts/test-audit-r4-chiffrement.mts` |
| N2 | CORRIGÉ | Même fichier, `ecrireSiInchangee`, pour les formulaires, les textes KYC et les préférences ; condition sur l'ancienne adresse pour les documents. Aucune ligne touchée = échec compté et dit. Même contrôle |
| N3 | CORRIGÉ | `scripts/chiffrer-documents.mts` : l'espace entier est lu à la fin, un fichier lisible que rien ne cite est signalé, jamais effacé. Même contrôle |
| N4 | CORRIGÉ | `lib/documents/remove-document-file.ts` : `null` à la place du document = plus aucune exclusion, un fichier cité n'est jamais effacé. Même contrôle |
| N5 | RESTANT | En cours |

Contrôle `test-audit-r4-chiffrement` : 22 échecs sur 24 avant, 24 réussis après.
