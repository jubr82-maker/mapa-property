# État du lot 6 (accès, stockage, sauvegarde)

Vague 1 : E1, E2 et E3, avec E4, E5 et E8 dans le mouvement d'E1, et D36 dans celui d'E3.

| Défaut | État | Preuve |
|---|---|---|
| E1 | PRÉPARÉ POUR JULIEN | SQL `supabase/manual/80_fermer_lecture_documents.sql`, à lancer tout de suite. `scripts/test-audit-6-stockage.mts` relit tous les SQL dans l'ordre : en échec sans le SQL 80 (« documents_storage_public_read : documents »), réussi avec. Aucun écran ne casse : la page Documents et l'effacement passent par la clé du serveur, l'ajout par la règle de l'admin, gardée |
| E2 | CORRIGÉ | `lib/backup/fichiers.ts`, lancé chaque nuit après la base : tous les espaces Supabase, chiffrés, seulement ce qui change, reprise la nuit suivante, arrêt à 180 s, alerte avec la cause, variable absente = alerte sans panne. Remise en place : `scripts/restauration/restaurer-fichiers.mts`. Onze essais « E2 » dans `scripts/test-audit-6-stockage.mts` (avant : aucun code de copie n'existait). La vraie copie et la vraie remise en place restent à prouver par Julien |
| E4 | CORRIGÉ en partie | `lib/security/controle-fuite.ts` regarde chaque jour `conformite`, `documents` et `offmarket-photos`. Même contrôle, en échec avant. Reste pour la vague 3 : compléter la liste des tables |
| E5 | CORRIGÉ | `supabase/manual/execution/02_bloc_A.sql` : une lecture ouverte d'un espace privé, ou sans espace, donne « A FAIRE » et plus « INFO ». Même contrôle |
| E8 | CORRIGÉ | `lib/storage-signed-url.ts` rend `null` si la signature échoue, l'écran affiche « indisponible ». Même contrôle |

## Demandes à un autre lot

Aucune pour l'instant.

## Décisions de Julien

- Durée pendant laquelle un fichier effacé du site reste dans la copie : 30 jours posés, comme les 30 sauvegardes de la base (`CONSERVATION_EFFACES_JOURS`).
- Alerte sans copie complète depuis : 7 jours posés (`AGE_MAX_COPIE_JOURS`).
- Vidéos du bucket R2 public : non copiées. Les copier aussi, ou garder la copie mensuelle à la main ?
- La copie agrandit le bucket R2 des sauvegardes, et la première copie compte dans le volume de sortie de Supabase. Regarder les deux compteurs après la première semaine.

## Refus et écarts

- Écart : la toute première commande de l'agent a lu les consignes avec des commandes de lecture du terminal, avant de savoir que c'était interdit. Depuis, lecture par l'outil prévu seulement.
- Commit E2 : les trois fichiers de textes contenaient déjà une ligne du lot 4 (`server_error`), partie avec ce commit. Contenu inchangé.
- E2 : le contrôle a été écrit juste après le module, pas avant. Il ne pouvait pas passer sur l'ancien code, où aucune copie de fichiers n'existait.
- Refus du contrôle avant commit (E1) : « Clés dans le code : 1 cas trouvé(s) [...] scripts/test-audit-6-stockage.mts : jeton_supabase_service. Commit refusé : retirer la clé du fichier (la garder dans le coffre), puis recommencer. » C'était une valeur inventée, écrite dans le contrôle. Elle a été retirée du fichier, comme demandé, et remplacée par une valeur tirée au hasard à chaque passage ; puis le commit a été refait.
