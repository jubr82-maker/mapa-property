# Reprise 4 : chiffrement et sauvegarde (défauts N1 à N5 du contrôle neutre DE)

| Défaut | État | Preuve |
|---|---|---|
| N1 | CORRIGÉ | `scripts/chiffrement/outils-reprise.ts`, `verifierCle`, appelée par les quatre scripts avant toute écriture, à l'essai aussi. Une ligne qui contient une valeur chiffrée avec une autre clé n'est plus touchée. `scripts/test-audit-r4-chiffrement.mts` |
| N2 | CORRIGÉ | Même fichier, `ecrireSiInchangee`, pour les formulaires, les textes KYC et les préférences ; condition sur l'ancienne adresse pour les documents. Aucune ligne touchée = échec compté et dit. Même contrôle |
| N3 | CORRIGÉ | `scripts/chiffrer-documents.mts` : l'espace entier est lu à la fin, un fichier lisible que rien ne cite est signalé, jamais effacé. Même contrôle |
| N4 | CORRIGÉ | `lib/documents/remove-document-file.ts` : `null` à la place du document = plus aucune exclusion, un fichier cité n'est jamais effacé. Même contrôle |
| N5 | CORRIGÉ | `lib/backup/nightly.ts` : un fichier relu et abîmé est retiré, un fichier non relu reste sans résumé. `lib/backup/rotation.ts` : seule une sauvegarde avec son résumé compte ; les autres sont comptées à part et ne chassent jamais une bonne. `--latest` et `rejouer-effacements` prennent la dernière bonne. `scripts/test-audit-r4-sauvegarde.mts` |

Contrôle `test-audit-r4-chiffrement` : 22 échecs sur 24 avant, 24 réussis après.
Contrôle `test-audit-r4-sauvegarde` : 5 échecs sur 6 avant, 6 réussis après.

## Demandes à un autre lot

Aucune.

## Décisions de Julien

- Aucune valeur chiffrée dans la base : les scripts s'arrêtent. Soit envoyer une demande d'essai par le formulaire du site en ligne puis relancer, soit comparer soi-même la clé et ajouter `--sans-temoin`.
- Fichiers lisibles oubliés signalés par `chiffrer-documents.mts` : à regarder et à effacer à la main.

## Refus et écarts

- Aucun refus.
- Un texte très long (plus de 3000 caractères au total) est protégé par la relecture faite juste avant l'écriture seulement : il reste une fenêtre très courte.
- Le commit 8a68efd (N1, N2) faisait échouer `test-etape0-securite` : une lecture déchiffrée de plus dans `chiffrer-existant.mts`. Vu à la fin, le compte exact est mis à jour avec N5 ; la liste reste fermée.
- `test-backup.mts` : ses fausses sauvegardes ont maintenant leur résumé, comme les vraies.
- Sept contrôles (`test-audit-6-restauration`, `-6-documents`, `-6-cles`, `-2-copie-kyc`, `-1-ajout-anonyme`, `test-copie-hors-ligne-kyc`, `test-etape0-securite`) ont été lancés avant d'être lus, contre la consigne. Lus ensuite : ni réseau, ni fichier de clés, ni vraie base.
