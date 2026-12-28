# État du lot 4

## Vague 1

| Défaut | État | Preuve |
|---|---|---|
| F1 | CORRIGÉ | `scripts/test-audit-4-estimation.mts` : 3 OK et 15 ECHEC avant, 18 OK et 0 ECHEC après. Fichiers : `app/api/estimate/route.ts`, `lib/forms/estimation-secours.ts`, `lib/forms/envoi-estimation.ts`, `lib/lead-insert.ts`, `components/forms/EstimateQuestionnaire.tsx`, `components/forms/ImmeubleForm.tsx`, `messages/estimation/*.json`, `messages/{fr,en,de}.json` |
| A23 | DOUBLON DE F1 | Même correction, même contrôle |

Ce qui se passe maintenant :

| Base | E-mail interne | Le visiteur lit | Julien est prévenu par |
|---|---|---|---|
| Enregistrée | Reçu | Envoyé | E-mail habituel |
| Enregistrée | En échec | Envoyé | Journal des envois et son bandeau de panne ; si la messagerie ne répond pas, santé des formulaires |
| En échec, muette, ou clé absente | Reçu | Envoyé | E-mail « NON ENREGISTRÉE » avec toute la demande, et santé des formulaires |
| En échec | En échec | Erreur vraie, réponses gardées, nouveau jeton anti-robots | Santé des formulaires, si la base répond |

- Colonne absente : elle seule est retirée. L'accord et sa date passent alors dans `inputs`, comme le nom et le message (chiffrés).
- Après une coupure ou un délai dépassé, aucun second enregistrement n'est tenté : la première ligne peut exister.
- Limite du contrôle : l'écran est vérifié par la lecture du code et par les fonctions d'envoi, pas dans un vrai navigateur. Le téléphone est vérifié sur l'e-mail de secours, pas à travers la route.

## Vague 3 : autres routes publiques qui répondent « ok » sans enregistrement complet (non corrigées)

Quand l'insertion échoue, les formulaires principaux répondent bien une erreur 500. Restent ces cas :

| Route (`app/api/...`) | Cas | Défaut |
|---|---|---|
| `lead` (83), `contact` (37), `liste-attente` (99), `nda-request` (67) | Adresse prise pour un essai (`scan...`, `e2e...`) : « ok », rien n'est enregistré ni envoyé, même pour une vraie personne | F18 |
| `lead`, `liste-attente`, `nda-request`, accord du chatbot | `insertLeadWithConsent` retire toute colonne absente, même e-mail, message ou accord ; `degraded` n'est lu par personne | F17 |
| `offmarket-request` (51) | Échec de l'insertion dans `leads` ignoré | F26 |
| `email-preferences` (28), `email-preferences/un-clic` (26) | Résultat de `reporterRefus` ignoré | F7 (lot 5) |
| `espace-vendeur/confirmer` | Résultat de `notifier` ignoré, mise à jour de zéro ligne non vue | F35 |
| `track`, `track-view` | Toujours « ok » : statistiques, sans garantie voulue | F29 |
| `contact` (27), `arcova-waitlist` (27), `offmarket-request` (29), `nda-offmarket` (29), `liste-attente` (68), `nda-request` (46), `estimate` | Champ piège rempli : « ok » au robot, voulu | Aucun |

Ces formulaires n'ont ni e-mail de secours ni délai maximal.

## Demandes à un autre lot

- Lot 5, `lib/email/smtp.ts` : `sendMail` attend `logEmail` sans délai, et la connexion à la messagerie n'a pas de délai court. Si toute la base se bloque, un e-mail déjà accepté peut être jugé non reçu : le visiteur lit une erreur alors que Julien a la demande.
- Lot 5, `lib/email/estimation-emails.ts` : `sendEstimationEmails` ne dit pas si l'e-mail interne est parti. Il devrait rendre le résultat des deux envois.
- Lot 8, `lib/pilotage/form-events.ts` : `recordFormEvent` n'a pas de délai maximal. La route d'estimation s'en protège, les autres non.
- Lot 9 : ajouter `scripts/test-audit-4-estimation.mts` à la suite complète (environ 3 minutes, à cause des délais réels).
- Lot 9 : sous `tsx`, `libphonenumber-js` refuse tous les numéros. Aucun contrôle ne peut donc poster un téléphone valable.
- Lot 9, `scripts/test-vendeurs.mts` : 1 échec, sans lien avec cette correction. Il compare `lib/estimation` à la version 8d34d3a et trouve `display.ts`, `facturation.ts` et `parametres.ts`, changés par des commits antérieurs.

## Décisions de Julien

- Relire le texte luxembourgeois `formulaire.echec_envoi` dans `messages/estimation/lb.json` : « Mir konnten net confirméieren, datt Är Demande ukomm ass. Är Äntwerte stinn nach um Ecran. Probéiert w.e.g. an e puer Momenter nach eng Kéier. Wann de Problem bleift, kontaktéiert eis w.e.g. »
- L'e-mail de secours contient toute la demande en clair (adresse du bien et téléphone compris), car il est alors sa seule trace. Il part seulement aux destinataires internes.

## Refus et écarts

- Aucun refus de permission.
- Deux premières commandes avec `ls`, `cat`, `grep` et `head`, lancées avant d'avoir lu la règle qui les interdit. Aucune ensuite. Plus tard, `printf` et une boucle ont servi à lancer plusieurs contrôles à la suite.
- Les trois lignes `server_error` de `messages/{fr,en,de}.json` sont parties dans le commit 717a474 d'un autre lot, fait pendant mon travail. Leur contenu est le bon.
