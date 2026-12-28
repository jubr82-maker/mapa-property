# Domaine H, seconde partie : preuves de l'agent 2 (section « Clients, admin, conformité »)

Un seul défaut à la fois, posé puis retiré avec Edit. « Annulé et relancé » : `git diff --stat` vide sur le fichier, puis même résultat qu'au départ.
scripts/test-backup.mts n'est pas lancé (interdit : il ouvre le fichier de clés par un import).

| Contrôle | Défaut introduit (fichier:ligne, avant, après) | Vérification qui a échoué | Verdict | Annulé et relancé |
|---|---|---|---|---|
| test-acquereurs.mts | lib/crm/avant-premiere.ts:12, `JOUR_MS = 86_400_000` devient `43_200_000` (12 h) | « 24 heures comptees depuis le DEPART de l'e-mail » | VU | oui, 10 / 0 |
| test-aide-bo.mts | app/admin/journal-securite/page.tsx:32, `<AidePage route="/admin/journal-securite" />` retiré | « 114 pages lues, chacune avec AidePage » et « chaque ecran d'une page porte AidePage », page nommée | VU | oui, 41 / 0 |
| test-alertes-telephone.mts | lib/security/alertes-suivi.ts:25, `RELAIS_MS = 60 * MIN` devient `50 * MIN` | « sans reponse au bout d'une heure : e-mail au relais » (« rien avant une heure ») | VU | oui, 19 / 0 |
| test-avis-actions.mts | app/admin/estimations/avis-actions.ts:43, garde `consent === false ? "sans_accord"` retirée | « sans adresse ou sans accord : aucun envoi » | VU | oui, 18 / 0 |
| test-avis-de-valeur.mts | lib/estimation/avis-calcul.ts:62, `base = prixAjuste * a.surface` devient `a.prix * a.surface` | « calcul de l'avis : prix x ajustement x surface » (500000 au lieu de 550000) | VU | oui, 25 / 0 |
| test-bandeaux.mts | lib/property-banner.ts:78, `[...open, ...closed]` devient `[...closed, ...open]` | arrêt sur « Vendu et Loue apres les disponibles » (:48) | VU | oui, 8 / 0 |
| test-biens-proximite.mts | lib/crm/biens-proximite.ts:137, condition `plusPres <= rayon` retirée | « bien a Dubai exclu », « bien a Mamer selon la distance », « case pays cochee » | VU | oui, 8 / 0 |
| test-chantier-admin.mts | lib/admin/property-photos-save.ts:43, `update({ sort: p.sort })` devient `sort: 0` | « la fiche suit exactement l'ordre de l'admin » et « photo principale = premiere de la liste » | VU | oui, 20 / 0 |
| test-barriere-ia.mts, 1er défaut | lib/security/formulaires-crypto.ts:40, `"company"` retiré des champs chiffrés de arcova_waitlist (la société serait écrite en clair) | aucune, 34 / 0 | NON VU | oui, 34 / 0 |
| test-barriere-ia.mts, 2e défaut | lib/security/formulaires-crypto.ts:30, `"phone"` retiré des champs chiffrés de leads | « chaque champ personnel des 5 tables chiffre », « contexte table.champ », « insertScelle ecrit chiffre », « reprise » | VU | oui, 34 / 0 |
| test-chantier2a-attaque.mts | lib/conformite/versia.ts:101, longueur minimale d'une valeur connue `>= 2` devient `>= 12` (« nom » en liste blanche écarté : CHAMP_INTERDIT le refuse déjà) | « IA : un texte libre qui contient les donnees d'un client connu ne garde que sa reference » | VU | oui, 11 / 0 |
| test-chantier2a-documents.mts | lib/conformite/documents/generer.ts:31, `langue === "fr"` devient `langue` (toute langue permise) | « anglais et allemand bloques tant que la traduction n'est pas validee » | VU | oui, 15 / 0 |
| test-chantier2a-export.mts | lib/conformite/acces.ts:40, délai du code `10` devient `60` minutes | « triple verification : session, code recent, Passkey » | VU | oui, 7 / 0 |
| test-chantier2a-logique.mts | lib/conformite/regles.ts:76, seuil `10_000` devient `12_000` | « seuil : vente toujours ; location des 10 000 euros par mois » | VU | oui, 21 / 0 |
| test-chantier2a-mail.mts | lib/conformite/mail.ts:19, comparaison avec l'adresse de Julien remplacée par `to.length > 0` | « seule l'adresse de Julien est acceptee » et « tout autre destinataire est refuse » | VU | oui, 7 / 0 |
| test-chantier2a-sanctions.mts | lib/conformite/sanctions/recherche.ts:69, seuil `0.85` devient `0.99` | « recherche : accents, majuscules... » et « seuil reglable » | VU | oui, 12 / 0 |
