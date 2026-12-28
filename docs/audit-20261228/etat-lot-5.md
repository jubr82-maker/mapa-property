# Audit du 28 décembre 2026, lot 5 : état des corrections

Vague 1 : G1 et G2 seulement.

| Défaut | État | Preuve |
|---|---|---|
| G1 | CORRIGÉ | `scripts/test-audit-5-refus.mts`, tests « G1 » : 5 échecs avant la correction, 0 après. Le serveur relit le refus juste avant l'envoi (`app/admin/estimations/actions.ts`). |
| G2 | CORRIGÉ | `scripts/test-audit-5-refus.mts`, tests « G2 » : 6 échecs avant la correction, 0 après. Le serveur décide et prépare le message (`lib/email/proposer-bien.ts`, `proposerBienAction`). `scripts/test-emails-clients.mts` exige maintenant le lien personnel dans cet e-mail et refuse tout nouvel e-mail sans lien non prévu. |

## Demandes à un autre lot

- Propriétaire de `scripts/test-chantier2b-contacts.mts` : le contrôle « traductions » échoue. Il cherche dans `admin_contacts` des clés d'autres écrans (`filtre.projet`, `client_mapa`, `saluer_prenom`...). Aucune des clés signalées ne vient de G1 ou G2. Les 24 autres contrôles de ce fichier passent.

## Décisions de Julien

- Bas de page du message « Proposer » : il porte le lien de désinscription, sans phrase « Vous recevez cet e-mail suite à votre demande », qui peut être fausse pour un contact du CRM. La phrase exacte est à décider avec G40.

## Refus et écarts

- Aucun refus de permission.
- Écart : la toute première commande de lecture a utilisé `cat`, `ls`, `grep` et `head` dans le terminal, avant la lecture de l'interdiction. Aucun fichier interdit n'a été ouvert. Plus tard, `printf` a servi une fois à séparer des résultats de contrôles.
- Un contact sans adresse mais avec accord : le bien est noté dans l'historique, aucun message n'est préparé (comme avant).
- Un bien retiré du site ne peut plus être proposé.
