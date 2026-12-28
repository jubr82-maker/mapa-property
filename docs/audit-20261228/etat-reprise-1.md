# État, reprise 1 : effacement, fusion, extrait RBE, journal des envois, liste des contacts

Tous les contrôles se lancent avec `node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/<nom>`.

| Défaut | État | Preuve |
|---|---|---|
| AG N2 | CORRIGÉ | `lib/crm/effacement.ts`, `lignesFormulaires`. `test-audit-1-effacement` : fiche sans e-mail, demande au même téléphone avec un autre e-mail ; vidée avant, intacte et comptée après |
| AG N1 | CORRIGÉ | Vieille fiche (`effacerFiche`) : une demande de moins de 3 ans, ou sans date, refuse l'anonymisation avant toute écriture (`demande_recente`). Demande explicite (`effacerPersonne`) : la demande récente est montrée avec sa date, une case en plus est exigée par l'écran et par le serveur, puis l'effacement est fait. `test-audit-1-effacement` (deux essais, chacun des sept formulaires), `test-audit-6-reprise` (la restauration passe toujours) |
| AG N3 | CORRIGÉ | `chargerEffaces().juger` : l'e-mail ou la référence Apimo d'une personne effacée bloque toujours, son téléphone aussi si la ligne n'a pas d'e-mail. Avec un autre e-mail, la ligne passe et elle est signalée (aperçu de l'import, compte « à vérifier » de la reprise). `test-audit-1-effacement`, essai « conjoint » vu en échec avant |
| I2 N1 | CORRIGÉ | `lib/crm/liste-enrichie.ts`, `enrichir` : demandes, envois, choix, historique, affaires et liens KYC des fiches absorbées (toute la chaîne) comptent pour la fiche gardée, en liste complète et pour une seule fiche. Lecture en panne : `incomplet`, donc jamais « à anonymiser ». `test-audit-1-accord-fusion`, essai « I2 N1 » vu en échec avant. `anonymiser.ts` n'avait rien à changer : il refait ce calcul |
| DE E10 | CORRIGÉ | `controles-actions.ts`, `deposerRbeAction` : l'ancien chemin est lu avant tout dépôt et noté au journal (« extrait_rbe, remplace ... »), l'ancien fichier est gardé. Lecture en panne : rien n'est déposé. `test-audit-1-rbe`, essai « extrait remplace » vu en échec avant |

## Demandes à un autre lot

Aucune.

## Décisions de Julien

Aucune.

## Refus et écarts

- Aucun refus d'outil.
- Écart : un `git diff` de `messages/fr.json` a servi à situer les clés des messages, avant toute correction.
