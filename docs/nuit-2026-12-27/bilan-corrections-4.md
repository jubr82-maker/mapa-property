# Bilan des corrections n° 4 (27 décembre 2026)

Branche `nuit-2026-12-27-admin`. Rien n'est en ligne, aucun SQL n'a été lancé, aucune donnée réelle n'a été lue, aucun réseau.

| Point | État | Avis de l'agent neutre |
|---|---|---|
| 1. Prix HT + TVA 17 % | Fait | Bon |
| 2. Accord toujours tracé | Fait, corrigé une fois après relecture | Partiel, puis bon |
| 3. Plus de réouverture automatique | Fait | Partiel : un autre bouton rouvre l'avis (défaut 1) |
| 4. Vente et Facturée impossible | Fait | Bon à la lecture |
| 5. Choix et journal inséparables | Fait | Bon |
| 6. Deux boutons pour tous les e-mails | Fait | Bon |
| 7. SQL 74 rejouable | Fait | Bon, une réserve (défaut 3) |
| 8. Copie dans Éléments envoyés | Fait, éteint par défaut | Bon, une réserve (défaut 5) |
| 9. Deux tests voisins | Fait | Bon pour le journal, partiel pour les contacts |
| 10. Vérifications | Faites | |
| 11. Agent neutre | Fait | Aucun défaut grave |

Limite importante : le SQL 74 a été relu et imité en mémoire, mais PostgreSQL ne l'a jamais exécuté. Les verrous réels (points 4 et 5) ne sont donc pas prouvés par un essai.

## 1. Prix HT + TVA 17 %

- Une seule écriture du prix pour tout le site : `lib/estimation/tarifs-visite.ts:75`.
- Case d'accord : `messages/fr.json:10505`, texte exact demandé.
- Le total n'existe que dans « Copier les données de facturation » : `app/admin/estimations/[id]/VisiteEtRapport.tsx:131`. **Ce bloc n'existait pas, je l'ai créé.** Il apparaît quand un tarif est accepté et qu'il ne reste rien à confirmer.
- Page Honoraires : seuls les textes du tarif de visite ont changé.
- Contrôle : aucun total ni « TTC » dans le formulaire, les e-mails, Eléna, les honoraires et le bloc des tarifs, en fr, en, de et lb.

## 2. Accord toujours tracé

- Montant HT, taux, texte exact et date du serveur sont gardés : `lib/estimation/tarifs-visite.ts:138` et la fonction `poserVisite` juste après.
- L'admin affiche « Accepté par le client » et « Tarif actuel » : `app/admin/estimations/[id]/page.tsx:173`. Bouton « Confirmer le tarif accepté » : `VisiteEtRapport.tsx:97`.
- Cache de 5 minutes, vidé à chaque enregistrement dans Pilotage : `lib/estimation/tarifs-visite-publics.ts:33`, `app/admin/reglages-prix/actions.ts:60`.
- Contrôle : tarifs lus, base en panne, tarif manquant, cache périmé, taux changé.
- Correction après relecture : l'accord pouvait être refusé ou perdu si le navigateur du client écrivait une autre sorte d'espace dans le prix. L'agent l'avait classé « moyen ». Je l'ai traité comme grave, car il contredisait « toujours enregistré ». L'agent a relu : bon.

## 3. Plus de réouverture automatique

- Aucun délai ne rouvre un envoi : `lib/estimation/envoi-unique.ts:97` et `:129`.
- Contrôle : envoi lent de 10 minutes, 1 heure et 1 jour, pour l'avis, le rapport, l'affinage, une relance de vendeur et une relance du CRM. Un seul e-mail à chaque fois.
- Conséquence de la règle : si le serveur s'arrête en plein envoi, le site ne pourra plus renvoyer ce message. Après 15 minutes, seul « Il est bien parti » apparaît. Si rien n'est parti, il faut l'envoyer depuis Outlook. L'écran le dit.

## 4. Vente et Facturée impossible

- Deux déclencheurs en base : SQL 74, lignes 196 et 220. Une fonction unique qui verrouille la demande : ligne 230, appelée par `lib/estimation/visite-suivi.ts:84`.
- Contrôle : deux onglets en même temps, dans les deux ordres. Une seule modification, l'autre onglet reçoit un message écrit.

## 5. Choix et journal inséparables

- Fonctions `estimation_changer` (SQL 74, ligne 230) et `envoi_trancher` (ligne 315).
- Contrôle : journal en panne, rien ne change et le message le dit (`messages/fr.json:12092` et `:12186`). Testé pour la raison, la facturation, la visite, le devis, le tarif et les envois.
- Hors de cette règle : « Marquer envoyé » et « brouillon supprimé » restent notés dans le journal de sécurité, écrit à part.

## 6. Deux boutons pour tous les e-mails

- Avis `AvisDeValeur.tsx:244`, rapport `VisiteEtRapport.tsx:154`, affinage `EstimationDetailClient.tsx:412`, relances de l'estimateur et du CRM `app/admin/vendeurs/page.tsx:83` (nouvelle liste « Relances à vérifier »).
- Les relances et l'e-mail d'affinage ont maintenant eux aussi besoin du SQL 74 : sans lui, ils ne partent pas et l'écran le dit.

## 7. Contenu final du SQL 74, en mots simples

- Six petites tables : suivi des visites et de la facturation, envois des e-mails d'estimation et leur journal, changements de raison, envois des relances du CRM et leur journal.
- Une colonne de plus dans le journal des e-mails : copie faite, ratée ou non activée.
- Deux fonctions qui écrivent le choix et sa ligne de journal ensemble : tout, ou rien.
- Deux déclencheurs qui refusent « Vente » avec « Facturée » ou « Payée ».
- Les quatre valeurs de départ (350, 500, 650 et 17 %), sans toucher à une valeur déjà réglée.
- Accès pour le serveur seulement. Aucune donnée personnelle.
- Il se relance sans risque et complète une version incomplète. Le contrôle final écrit « présent » ou « absent » sans s'arrêter. Le retour en arrière est en commentaire.

## 8. Preuve dans Outlook

- Copie après chaque envoi réussi : `lib/email/outlook.ts:154`, appelée par `lib/email/smtp.ts:397`. Dossier reconnu par son marqueur `\Sent` : `outlook.ts:145`.
- Copie ratée : l'e-mail reste envoyé, c'est noté au journal des e-mails et signalé dans Aujourd'hui (`Journee.tsx:66`) et dans la liste des e-mails (`EmailJournalTable.tsx:28`).
- Phrases avant de rouvrir : `EnvoiNonConfirme.tsx:36`.
- Contrôle avec un faux serveur IMAP. Le vrai marqueur de la boîte IONOS n'a pas pu être vérifié.

## 9. Deux tests voisins

- **Journal de sécurité.** Apparus sur la branche et corrigés : la suppression d'un import de prix officiels n'était pas notée (`app/admin/reglages-prix/actions.ts:124`), et deux libellés manquaient. Il reste un échec, déjà en production : `imports_contacts` (`046dd21:app/admin/contacts/importer/page.tsx:26`) et `crm_contacts` (`046dd21:app/admin/vendeurs/actions.ts:64`). Laissé.
- **Textes des contacts.** L'échec existait déjà en production : le test, les écrans des contacts et la liste de leurs 280 textes sont identiques à 046dd21. Laissé.

## 10. Vérifications

- Types : aucune erreur. Lint des fichiers touchés : aucune erreur.
- Corrections 4 : 30 réussis. Corrections 3 : 23. Corrections 2 : 27. Parcours et tarifs : 22. Aucun échec. Les trois anciens contrôles ont été adaptés aux nouvelles règles.
- Contrôles voisins relancés, tous verts : avis, journée, questionnaire, e-mails, CRM, Eléna, annonces, barrière IA, estimateur, séries 2 à 6. Quatre d'entre eux attendaient l'ancienne écriture et ont été adaptés.
- Encore rouges : contacts et journal (point 9) ; FAQ, 1 échec déjà en production (`lib/data.ts` identique à 046dd21) ; confort visuel, 5 échecs présents avant cette mission, hors sujet et non traités.

Commandes à lancer dans Terminal.app :

```
cd ~/Projects-Claude/mapa-property-nextjs
node --import tsx scripts/test-vendeurs.mts
pnpm test:engine
node --import tsx scripts/captures-nuit/construire-1227.tsx
CAPTURES_DOSSIER=docs/nuit-2026-12-27/captures node scripts/captures-2b/capturer.mjs
```

## 11. Ce qui reste, du plus grave au moins grave

1. **Moyen, d'avant.** « J'ai supprimé le brouillon sans l'envoyer » rend l'envoi de l'avis de nouveau possible, sans limite. Si vous aviez en fait envoyé ce brouillon depuis Outlook, puis validez l'envoi sur le site, le client reçoit deux e-mails (`app/admin/estimations/avis-actions.ts:120`).
2. **Mineur, choix assumé.** Un envoi coupé en plein milieu ne se rouvre jamais (voir point 3).
3. **Mineur.** Si la toute première version du SQL 74 avait été lancée et utilisée, une ancienne ligne `rapport_envoye` ferait échouer le script : tout serait annulé, rien ne serait abîmé. Sans effet si elle n'a jamais servi.
4. **Mineur.** Un rapport pourrait partir si la raison passe de Vente à Convenance à la même milliseconde. Raisonnement, non reproduit.
5. **Mineur.** Copie allumée et boîte IONOS muette : l'envoi peut durer jusqu'à 10 secondes de plus.
6. **Mineur.** Un tarif encore à confirmer peut déjà être cité dans un e-mail au client : c'est le montant qu'il a accepté.
7. **Mineur, d'avant.** Une demande fabriquée à la main peut annoncer 350 avec un texte à 1 350. Le formulaire ne peut pas le faire, et le texte exact reste visible dans l'admin (`tarifs-visite.ts:146`).
8. **Mineur.** Trois commentaires du code parlent encore de TTC. Invisibles pour le client.

## Variables d'environnement à créer (noms seulement)

- `OUTLOOK_COPIE_ENVOYES_ACTIF` (nouvelle ; vide : éteint, 1 : allumé)
- Rappel, communes avec les brouillons : `IONOS_IMAP_HOST`, `IONOS_IMAP_USER`, `IONOS_IMAP_PASSWORD`, et `OUTLOOK_BROUILLONS_ACTIF`

## Refus

- Pour moi : aucun. Une commande de modification a été tapée par erreur dans le terminal, vers `/dev/null` : aucun fichier modifié.
- Pour l'agent : trois commandes de lecture refusées (extraction de 046dd21 dans un dossier temporaire, comparaison des textes des contacts, recherche groupée qui contenait un nom de clé). Aucune n'a été retentée.

## Commits et tag

Tag de départ : `avant-corrections-4-20261227` (sur `b90e181`, rien n'était à commiter).

- `6aad090` SQL 74
- `72ae6ea` Prix HT + TVA
- `50d781e` Accord tracé
- `3ccae1c` Envois et deux boutons
- `c54985d` Raison et facturation
- `7572aea` Copie dans Éléments envoyés
- `f3e4bde` Journal de sécurité
- `91ef89c` Textes
- `14b2c6d` Contrôles
- `9f21bb5` Accord : sorte d'espace ignorée
- puis le commit de ce bilan
