# Contrôle neutre, domaines A (A1 à A50) et G (G1 à G41)

Contrôle par lecture seule, le 28 décembre 2026. Aucun contrôle automatique lancé, aucun SQL exécuté, aucun écran ouvert.

## 1. Compte

91 défauts : 4 bloquants, 45 importants, 42 mineurs.

| Verdict | Bloquants | Importants | Mineurs | Total |
|---|---|---|---|---|
| CORRIGÉ ET PROUVÉ | 4 | 35 | 25 | 64 |
| CORRIGÉ, SANS CONTRÔLE | 0 | 0 | 0 | 0 |
| PRÉPARÉ POUR JULIEN | 0 | 4 | 3 | 7 |
| RESTANT | 0 | 5 | 9 | 14 |
| DOUBLON | 0 | 1 | 0 | 1 |
| NON CONFORME | 0 | 0 | 0 | 0 |
| Pris dans l'état des correcteurs, pas vérifié par moi | 0 | 0 | 5 | 5 |

« Prouvé » veut dire : code lu, faute absente, et un contrôle existe ou la lecture suffit. Je n'ai pas vu les contrôles passer.

Défauts nouveaux : 3 (2 importants, 1 mineur), tous dans l'effacement d'une personne.

## 2. Tableau

### Domaine A

| N° | Gravité | Verdict | Preuve |
|---|---|---|---|
| A1 | BLOQUANT | CORRIGÉ ET PROUVÉ pour le code. Lignes déjà en base : à chiffrer par Julien | app/admin/leads/actions.ts:238 ; app/admin/mandats/actions.ts:193, 256 ; lib/security/formulaires-crypto.ts:45 ; test-audit-1-mandats. SQL 78, reprise, SQL 79 |
| A2 | BLOQUANT | CORRIGÉ ET PROUVÉ pour le code. Même suite pour Julien | app/admin/recherches/actions.ts:201-211 ; load.ts:79, 111 ; formulaires-crypto.ts:46 ; même contrôle |
| A3 | IMPORTANT | CORRIGÉ ET PROUVÉ, avec une réserve | L'alerte par e-mail part : lib/lead-insert.ts:70-72, lib/forms/alerte-panne.ts. Réserve : l'inventaire demandait aussi de le montrer dans Santé, et rien n'y est (app/admin/sante/page.tsx, lib/pilotage/health.ts) |
| A4 | IMPORTANT | RESTANT, Julien décide | Une contrainte en base ferait perdre une demande si la clé manque |
| A5 | IMPORTANT | PRÉPARÉ POUR JULIEN | supabase/manual/78c_fermer_ajouts_anonymes.sql ; test-audit-1-ajout-anonyme |
| A6, A7, A36, A45 | IMPORTANT | CORRIGÉ ET PROUVÉ, voir N1 et N2 | lib/crm/effacement.ts:273-326 ; lib/crm/anonymiser.ts:22-33 ; test-audit-1-effacement |
| A8 | IMPORTANT | CORRIGÉ ET PROUVÉ, voir N3. SQL 78b obligatoire avant la mise en ligne | lib/crm/import-apimo-serveur.ts:215, 231, 585, 653 ; lib/crm/contacts.ts:1403 |
| A9 | IMPORTANT | RESTANT en partie. Julien choisit les durées, puis un correcteur les ajoute | Dossiers KYC : corrigé (test-audit-2-dossiers:132-234). Les demandes du site, les mandats et les autres tables n'ont toujours aucune durée (lib/pilotage/config.ts:73-85), alors que lib/legal/rgpd.ts:63 promet 3 ans |
| A10 | IMPORTANT | CORRIGÉ ET PROUVÉ | app/admin/leads/[id]/page.tsx:255-259 |
| A11 | IMPORTANT | PRÉPARÉ POUR JULIEN | supabase/sql/48b_suppression_copies_anciennes.sql:69-70 |
| A12 | IMPORTANT | PRÉPARÉ POUR JULIEN | SQL 81, scripts/chiffrer-preferences.mts, SQL 81b |
| A13 | IMPORTANT | CORRIGÉ ET PROUVÉ | scripts/test-fuites.mjs:39, 256-289 ; test-audit-6-fuites |
| A14 | IMPORTANT | CORRIGÉ ET PROUVÉ | app/api/contact/route.ts:40, 60-78 ; offmarket-request:44, 54 ; nda-offmarket:44, 62 ; arcova-waitlist:40, 56 ; test-audit-4-routes |
| A15 | IMPORTANT | CORRIGÉ ET PROUVÉ | app/admin/leads/actions.ts:176 ; test-audit-1-mandats |
| A16 | MINEUR | PRÉPARÉ POUR JULIEN, code fait | lib/conformite/chiffrement.ts:33-35 ; scripts/chiffrer-existant-kyc.mts ; SQL 82 lu, il s'arrête s'il reste du clair |
| A17 | MINEUR | CORRIGÉ ET PROUVÉ | lib/tracking/nettoyer.ts:34-62 |
| A18 | MINEUR | CORRIGÉ ET PROUVÉ | app/api/contact/route.ts:56 |
| A19 | MINEUR | RESTANT, Julien compte puis supprime | Tables sans usage, citées dans aucun état lu. Le 78c ferme seulement l'ajout |
| A20 | MINEUR | RESTANT, Julien choisit la durée | Cité dans aucun état lu. Navigateur toujours en clair (lib/pilotage/audit.ts:112, 124), aucune durée pour bo_audit_log (config.ts:73-85) |
| A21 | MINEUR | CORRIGÉ ET PROUVÉ | app/admin/leads/actions.ts:247 |
| A22 | MINEUR | CORRIGÉ ET PROUVÉ | lib/crm/vues-contacts.ts:15, 46 |
| A23 | IMPORTANT | DOUBLON DE F1 | app/api/estimate/route.ts:850-862 |
| A24, A43 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/security/controle-fuite.ts:73-98 ; test-audit-6-fuites |
| A25 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/ia/contacts-base.ts:63-77, 156 ; test-audit-3-contacts |
| A26 | MINEUR | RESTANT, Julien décide | Supprimer ou garder les lignes de fusion après 30 jours |
| A27, A28, A29 | MINEUR | CORRIGÉ ET PROUVÉ | lib/pilotage/daily-task.ts:52 ; audit.ts:78-79 ; estimation-demand.ts:16 |
| A30, A31, A32 | MINEUR | CORRIGÉ ET PROUVÉ | lib/vendeur/gestion.ts:211 ; lib/security/journal.ts:97-101 ; scripts/restauration/rejouer-effacements.mts et lib/conformite/copie-hors-ligne.ts:500 |
| A33 | MINEUR | Pris dans l'état : corrigé | etat-lot-1.md, test-audit-1-affaires |
| A34 | MINEUR | Pris dans l'état : corrigé. Une partie lue | lib/crm/effacement.ts:97 |
| A35 | IMPORTANT | CORRIGÉ ET PROUVÉ | app/api/admin/estimations/[id]/route.ts:148-154 |
| A37 | IMPORTANT | CORRIGÉ ET PROUVÉ | Liste, rappel et effacement confirmé des dossiers KYC ; lib/security/rapport-quotidien.ts:156, 191 ; test-audit-2-dossiers |
| A38, A39, A40 | MINEUR | CORRIGÉ ET PROUVÉ | lib/email/accord-demande.ts et avis-actions.ts:45 ; lib/pilotage/weekly-summary.ts:31-43 ; copie-hors-ligne.ts:57-90 |
| A41 | MINEUR | RESTANT, correcteur après accord de Julien | Le nom cherché passe encore dans l'adresse. Le changer touche les vues, les pages et les liens |
| A42 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/admin/suivi.ts ; test-audit-p2-historique |
| A44 | IMPORTANT | CORRIGÉ ET PROUVÉ pour le blocage. La phrase sur l'hébergement reste à donner par Julien | lib/documents/texte-provisoire.ts:14-66 ; lib/crm/pack.ts:204 |
| A46 | IMPORTANT | PRÉPARÉ POUR JULIEN | supabase/manual/80c_vue_publique_off_market.sql:60-129 ; test-audit-6-sql |
| A47, A48, A50 | MINEUR | CORRIGÉ ET PROUVÉ | ROLLBACK.sql:12-15 ; 14_frederic_lecture.sql, nombres seulement ; tables-base.mjs:28 |
| A49 | MINEUR | Pris dans l'état : corrigé | test-audit-8-offmarket-demandes |

### Domaine G

| N° | Gravité | Verdict | Preuve |
|---|---|---|---|
| G1 | BLOQUANT | CORRIGÉ ET PROUVÉ | app/admin/estimations/actions.ts:99-102 ; test-audit-5-refus |
| G2 | BLOQUANT | CORRIGÉ ET PROUVÉ | lib/email/proposer-bien.ts ; app/admin/contacts/actions.ts:169-181 ; test-audit-5-refus |
| G3, G4, G11, G12 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/email/campagnes.ts:368, 697, 715, 722, 760 ; modeles-clients.ts:77-85 ; test-audit-5-campagnes |
| G5 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/crm/contacts.ts:802, 806, 811, 1099, 1251 ; test-audit-1-accord-fusion |
| G6, G13, G14 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/email/smtp.ts:125-136, 382-390, 400-409, 423-431 ; test-audit-5-envoi |
| G7 | IMPORTANT | RESTANT, Julien décide | Quels e-mails de service portent le lien de désinscription (smtp.ts:192) |
| G8, G9 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/email/lead-emails.ts:185-187, 47-131 ; test-audit-5-envoi |
| G10 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/crm/controles-regles.ts:317-319 ; test-contact-complet |
| G15 | IMPORTANT | CORRIGÉ ET PROUVÉ | outlook-actions.ts:51-55 ; test-audit-5-outlook |
| G16 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/crm/liste-enrichie.ts ; anonymiser.ts:28 |
| G17 | IMPORTANT | RESTANT, Julien décide | Pièces jointes personnelles envoyées en clair (lib/crm/pack.ts:215 ; lib/conformite/mail.ts:255) |
| G18 | IMPORTANT | RESTANT, Julien décide | Même question des pièces jointes |
| G19 | IMPORTANT | CORRIGÉ ET PROUVÉ | alerts.ts:66 ; overuse-alert.ts:55-60 ; controle-run.ts:173-177 |
| G20, G21 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/email/journal.ts:27-47 ; liste fermée dans test-audit-5-envoi |
| G22 | IMPORTANT | CORRIGÉ ET PROUVÉ | supabase/manual/61a_kyc_parcours.sql et 61b_emails_clients.sql présents |
| G23 | MINEUR | RESTANT, Julien décide | Rien de changé, d'après l'état du lot 1 |
| G24, G25 | MINEUR | CORRIGÉ ET PROUVÉ | campagnes.ts:688-693, 614, 667 |
| G26 | MINEUR | RESTANT en partie, Julien décide | Objet interne corrigé. La commune reste dans l'objet d'e-mails aux clients (mail.ts:55, 251) |
| G27 | MINEUR | CORRIGÉ ET PROUVÉ | modeles-clients.ts:100-106 |
| G28 | MINEUR | RESTANT en partie, Julien décide | Résumé de la semaine corrigé. Coordonnées du client encore dans les e-mails internes |
| G29, G30, G34 | MINEUR | CORRIGÉ ET PROUVÉ | smtp.ts:293-298, 450-452, 471 ; test-audit-5-envoi |
| G31, G41 | MINEUR | Pris dans l'état : corrigé | test-audit-5-modeles |
| G32, G33 | MINEUR | CORRIGÉ ET PROUVÉ | app/api/estimate/route.ts:385, 850 |
| G35 | MINEUR | PRÉPARÉ POUR JULIEN, code fait | SQL 81 |
| G36 | MINEUR | CORRIGÉ ET PROUVÉ | lib/crm/vendeurs.ts:82-131 |
| G37 | MINEUR | RESTANT, Julien décide | Deux accords demandés, sans aucun e-mail derrière |
| G38 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/conformite/mail.ts:46-149, 248-254 ; test-audit-2-mail |
| G39 | MINEUR | PRÉPARÉ POUR JULIEN | Textes luxembourgeois à faire relire |
| G40 | MINEUR | RESTANT en partie, Julien donne la phrase | La phrase fausse est retirée (smtp.ts:216) |

## 3. Non conformes

Aucun.

## 4. Défauts nouveaux

### N1. IMPORTANT. Une nouvelle demande peut être effacée avec une vieille fiche

- Fichier : `lib/crm/effacement.ts:313-326`, avec `lib/crm/liste-enrichie.ts:272, 309` et `lib/crm/anonymiser.ts:30-31`.
- Preuve : la règle « plus de 3 ans » regarde l'historique, les demandes déjà reprises, les choix et l'accord. Elle ne regarde jamais `leads` ni `estimation_requests`. La reprise des demandes se fait à la main. Ensuite, `effacerFiche` vide tous les formulaires de la personne (ligne 323), sans regarder leur date et sans les montrer.
- Conséquence : une personne ancienne écrit aujourd'hui sur le site. Sa fiche est encore proposée à l'anonymisation. Julien confirme, et la nouvelle demande est vidée. C'est définitif, et le client est perdu.
- Correction : dans `effacerFiche`, avant le journal, refuser si une ligne de formulaire a moins de 3 ans (`created_at`). Rendre un code `demande_recente` et demander la reprise. Ajouter l'essai dans `scripts/test-audit-1-effacement.mts`.

### N2. IMPORTANT. Un téléphone partagé peut faire effacer la demande d'une autre personne

- Fichier : `lib/crm/effacement.ts:229`.
- Preuve : `const autre = !!emails.size && !!e && !emails.has(e);`. Si la fiche n'a pas d'e-mail, `emails` est vide et `autre` vaut toujours faux. Une ligne au même téléphone, avec l'e-mail d'une autre personne, devient « effacable ». Le commentaire des lignes 211 à 215 promet le contraire. Dans `effacerFiche` (ligne 323), elle est vidée sans être montrée.
- Conséquence : les données d'un conjoint peuvent être effacées sans qu'il l'ait demandé. C'est définitif.
- Correction : `const autre = !!e && !emails.has(e);`. Ajouter un essai avec une fiche sans e-mail et une demande au même téléphone avec un autre e-mail.

### N3. MINEUR. Le conjoint d'une personne effacée est ensuite ignoré

- Fichier : `lib/crm/effacement.ts:323` et `433` (le téléphone est noté comme effacé), et `149-155` (une seule empreinte suffit pour bloquer). Effet dans `lib/crm/import-apimo-serveur.ts:653` et `lib/crm/contacts.ts:1403`.
- Preuve : le blocage ne regarde pas si la ligne porte un autre e-mail, jamais effacé.
- Conséquence : une personne qui partage ce téléphone n'entre plus par l'import Apimo ni par la reprise. Si l'export n'a pas de date, c'est pour toujours. L'écran la compte seulement parmi les « effacés ».
- Correction : une correspondance par téléphone seul ne bloque pas si la ligne porte un autre e-mail non effacé. La montrer « à vérifier ».

## 5. Ce que je n'ai pas pu vérifier

- L'état réel de la base. Aucun SQL n'a été exécuté, ni par moi ni par les correcteurs. Tant que la reprise n'est pas faite, les anciens mandats et recherches restent en clair en base.
- Les contrôles : je les ai lus en partie, je n'en ai lancé aucun. C'est interdit par la consigne.
- N1, N2 et N3 viennent de la lecture du code. Je ne les ai pas reproduits par un essai.
- Aucun écran et aucun vrai e-mail n'ont été vus.
- A33, A49, G31 et G41 : pris seulement dans l'état des correcteurs. A34 : lu en partie.
- `scripts/test-vendeurs.mts`, `test-audit-5-preferences`, `test-audit-5-outlook`, `test-audit-5-modeles` et d'autres contrôles cités par les états n'ont pas été lus en entier.
- Aucun outil n'a été refusé.
