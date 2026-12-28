# Contrôle neutre, domaines D et E

Contrôle fait à la lecture seule. Aucun test, aucun script, aucun SQL n'a été lancé. « Prouvé » veut dire : code lu, et contrôle lu qui le surveille, ou preuve directe à la lecture. Cela ne veut pas dire que j'ai vu le contrôle réussir.

## 1. Compte

76 défauts : 3 bloquants, 24 importants, 49 mineurs.

| Verdict | Bloquants | Importants | Mineurs | Total |
|---|---|---|---|---|
| CORRIGÉ ET PROUVÉ | 1 | 20 | 39 | 60 |
| CORRIGÉ, SANS CONTRÔLE | 0 | 0 | 2 | 2 |
| PRÉPARÉ POUR JULIEN | 2 | 2 | 3 | 7 |
| RESTANT | 0 | 0 | 4 | 4 |
| DOUBLON | 0 | 0 | 1 | 1 |
| NON CONFORME | 0 | 2 | 0 | 2 |

Défauts nouveaux : 5 (2 importants, 3 mineurs).

## 2. Tableau

### Domaine D

| N° | Gravité | Verdict | Preuve (fichier:ligne) |
|---|---|---|---|
| D1 | Important | CORRIGÉ ET PROUVÉ | `lib/security/motifs-cles.mjs:40-67` ; contrôle `scripts/test-audit-6-cles.mts:34-60` |
| D2 | Important | CORRIGÉ ET PROUVÉ | `scripts/securite-ia/cherche-cles.mjs:22-112` ; contrôle `test-audit-6-cles.mts:86-129` |
| D3 | Important | CORRIGÉ ET PROUVÉ | `docs/securite/rotation-des-cles.md:41-52` ; contrôle `scripts/test-audit-6-documents.mts:39-48` |
| D4 | Important | CORRIGÉ ET PROUVÉ | `docs/securite/rotation-des-cles.md:95-110` ; contrôle `test-audit-6-documents.mts:72-81` |
| D5 | Important | CORRIGÉ ET PROUVÉ | `scripts/test-etape0-securite.mts:356-373` |
| D6 | Important | CORRIGÉ ET PROUVÉ | `scripts/test-tout.mjs:17-38, 76-95` |
| D7 | Important | CORRIGÉ ET PROUVÉ | `tests/seo/serveur-protege.mjs:18-51`, `tests/seo/server-process.mts:7-9` ; contrôle `scripts/test-serveur-protege.mts:20-54` |
| D8 | Mineur | RESTANT | Gardé exprès : `server-only` lève une erreur dans les scripts lancés hors du site. Personne n'a à agir, un contrôle surveille |
| D9 | Mineur | CORRIGÉ ET PROUVÉ | Même liste que D1 |
| D10 | Mineur | CORRIGÉ ET PROUVÉ | `lib/security/controle-fuite.ts:238-283` |
| D11, D33 | Mineur | CORRIGÉ ET PROUVÉ | `lib/security/safe-log.ts:11-17`, `lib/backup/nightly.ts:78`, `lib/backup/fichiers.ts:119`, `lib/pilotage/psi.ts:106` ; contrôle `scripts/test-audit-6-sauvegarde.mts:203-210` |
| D12 | Mineur | CORRIGÉ ET PROUVÉ | `lib/turnstile.ts:52-63` |
| D13 | Mineur | CORRIGÉ ET PROUVÉ | `app/api/cron/apimo-sync/route.ts:96-99, 148-159, 199-253` |
| D14 | Mineur | CORRIGÉ, SANS CONTRÔLE | `lib/pilotage/psi.ts:77-83`, clé dans un en-tête et plus dans l'adresse |
| D15 | Mineur | CORRIGÉ ET PROUVÉ | `lib/admin/db-error.ts:11-40` |
| D16 | Mineur | CORRIGÉ ET PROUVÉ | `app/admin/auth-actions.ts:225, 264, 308, 368` |
| D17 | Mineur | CORRIGÉ ET PROUVÉ | `app/api/health/route.ts:10-28` |
| D18 | Mineur | CORRIGÉ ET PROUVÉ | `docs/securite/rotation-des-cles.md:112-117` ; contrôle `test-audit-6-documents.mts:82-86`. `fingerprint.ts` garde l'ancien usage, exprès et écrit |
| D19 | Mineur | DOUBLON DE E8 | |
| D20 | Mineur | CORRIGÉ ET PROUVÉ | `scripts/restauration/outils-pg.mjs:14-50` ; contrôle `test-audit-6-sauvegarde.mts:213-236` |
| D21 | Mineur | CORRIGÉ ET PROUVÉ | `scripts/security/adresse-purge.mjs:4-14`, `scripts/purge-offmarket-isr.mjs:24-40` |
| D22 | Mineur | CORRIGÉ ET PROUVÉ | `app/api/admin/revalidate/route.ts:44-48` |
| D23, D24 | Mineur | CORRIGÉ ET PROUVÉ | Les deux scripts sont retirés |
| D25, D26 | Mineur | CORRIGÉ ET PROUVÉ | Par le contrôle seulement : `test-audit-6-documents.mts:87-97`. `.env.example` m'est interdit, je ne l'ai pas ouvert |
| D27 | Mineur | PRÉPARÉ POUR JULIEN | `package.json:33, 36, 50, 51` porte encore les quatre paquets inutiles ; commande `pnpm remove` à lancer |
| D28 | Mineur | CORRIGÉ ET PROUVÉ | `README.md:37-42, 98-100` |
| D29 | Mineur | CORRIGÉ ET PROUVÉ | `scripts/test-etape1-documents.mts:27-41` ; contrôle `test-audit-6-documents.mts:49-64` |
| D30 | Mineur | CORRIGÉ, SANS CONTRÔLE | `docs/chantier2b/maquettes/5-affaire.html:82`, « Client Exemple 2 » |
| D31 | Mineur | CORRIGÉ ET PROUVÉ | `scripts/seed-cms.ts:181-185` |
| D32 | Mineur | CORRIGÉ ET PROUVÉ | `lib/admin/property-photos-save.ts:130-135`, `app/admin/pages-villes/actions.ts:37-42` ; les autres endroits sont pris dans l'état du lot 8 |
| D34 | Mineur | CORRIGÉ ET PROUVÉ | `app/admin/offmarket/actions.ts:238, 593` |
| D35 | Mineur | CORRIGÉ ET PROUVÉ | `scripts/seo/test-host-redirect.mts:1-15` |
| D36 | Mineur | CORRIGÉ ET PROUVÉ | `scripts/restore-backup.mjs:347-350` |
| D37 | Mineur | CORRIGÉ ET PROUVÉ | `scripts/test-helpers/confirmer-envoi.mjs:9-31` |

### Domaine E

| N° | Gravité | Verdict | Preuve (fichier:ligne) |
|---|---|---|---|
| E1 | Bloquant | PRÉPARÉ POUR JULIEN | `supabase/manual/80_fermer_lecture_documents.sql`, à lancer en premier ; contrôle `scripts/test-audit-6-stockage.mts:138-174` |
| E2 | Bloquant | CORRIGÉ ET PROUVÉ | `lib/backup/fichiers.ts`, `app/api/cron/backup/route.ts:23` ; contrôle `test-audit-6-stockage.mts:313-498`. Vraie copie et vraie remise en place jamais essayées |
| E3 | Bloquant | PRÉPARÉ POUR JULIEN | `scripts/restore-backup.mjs:308`, SQL 80b. Vraie restauration jamais essayée |
| E4 | Important | CORRIGÉ ET PROUVÉ | `lib/security/controle-fuite.ts:44-48, 106-131` ; contrôle `test-audit-6-stockage.mts:223-241` |
| E5 | Important | CORRIGÉ ET PROUVÉ | `supabase/manual/execution/02_bloc_A.sql:422-430` ; contrôle `test-audit-6-stockage.mts:246-251` |
| E6 | Important | PRÉPARÉ POUR JULIEN | Nouveaux documents chiffrés : `app/admin/documents/actions.ts:42-55`, contrôle `scripts/test-audit-6-fichiers.mts:74-91`. Les anciens restent lisibles dans le stockage jusqu'à `scripts/chiffrer-documents.mts` |
| E7 | Important | CORRIGÉ ET PROUVÉ | `app/api/admin/documents/[id]/route.ts:20-51` ; contrôle `test-audit-6-fichiers.mts:92-139` |
| E8 | Important | CORRIGÉ ET PROUVÉ | `lib/storage-signed-url.ts`, plus aucun lien signé |
| E9 | Important | CORRIGÉ ET PROUVÉ | `lib/conformite/ecrans/dossier.ts:394-459, 1339-1382` ; contrôle `scripts/test-audit-2-dossiers.mts:132-234` |
| E10 | Important | NON CONFORME | Pièces KYC bonnes ; extrait RBE remplacé sans trace, voir partie 3 |
| E11 | Important | NON CONFORME | Erreurs d'étape bonnes ; extrait RBE oublié, voir partie 3 |
| E12 | Important | CORRIGÉ ET PROUVÉ | `app/admin/properties/actions.ts:924-1011`, `lib/admin/property-media.ts:22-48` ; contrôle `scripts/test-audit-8-medias.mts:66-119` |
| E13 | Important | CORRIGÉ ET PROUVÉ | `lib/admin/property-photos-save.ts:73-88, 122-128` ; contrôle `test-audit-8-medias.mts:124-153` |
| E14 | Important | CORRIGÉ ET PROUVÉ | `lib/images/video-position.ts:37-57` ; contrôle `test-audit-6-fichiers.mts:256-298` |
| E15 | Important | CORRIGÉ ET PROUVÉ | `outils-pg.mjs:53-61`, `.gitignore:63-67`, `.vercelignore:22-26` ; contrôle `test-audit-6-sauvegarde.mts:237-251` |
| E16 | Important | CORRIGÉ ET PROUVÉ | `lib/backup/export.ts:68-102` ; contrôle `test-audit-6-sauvegarde.mts:71-103` |
| E17 | Important | CORRIGÉ ET PROUVÉ | `scripts/copie-hors-ligne-kyc.mts:155-163` ; contrôle `scripts/test-audit-2-copie-kyc.mts:81-105` |
| E18 | Important | CORRIGÉ ET PROUVÉ | `lib/conformite/copie-hors-ligne.ts:445-578` ; contrôle `test-audit-2-copie-kyc.mts:146-198`. SQL produit jamais lancé sur une vraie base |
| E19 | Important | CORRIGÉ ET PROUVÉ | `docs/securite/plan-de-reprise.md:48-64`, `docs/sauvegarde.md:138-258` |
| E39 | Important | PRÉPARÉ POUR JULIEN | SQL 80b |
| E20 | Mineur | CORRIGÉ ET PROUVÉ | `lib/backup/nightly.ts:39-74`, avec une suite : N5 |
| E21, E22 | Mineur | CORRIGÉ ET PROUVÉ | `lib/backup/rotation.ts:29-38, 45-52` ; contrôle `test-audit-6-sauvegarde.mts:184-202` |
| E23 | Mineur | CORRIGÉ ET PROUVÉ | Comme D20 |
| E24, E25 | Mineur | PRÉPARÉ POUR JULIEN | `supabase/manual/80e_limites_des_espaces_de_fichiers.sql`, après la mise en ligne |
| E26 | Mineur | RESTANT | Documents et villes corrigés (`documents/actions.ts:66-70`, `pages-villes/actions.ts:108-113`). Reste le blog : décision de Julien |
| E27 | Mineur | RESTANT | `pages-villes/actions.ts:5-6, 137` : décision de Julien |
| E28 | Mineur | CORRIGÉ ET PROUVÉ | `documents/actions.ts:42-45, 71-78` ; contrôle `test-audit-6-fichiers.mts:158-172` |
| E29 | Mineur | CORRIGÉ ET PROUVÉ | `lib/security/file-type.ts:67-122` ; contrôle `test-audit-6-fichiers.mts:201-215` |
| E30 | Mineur | CORRIGÉ ET PROUVÉ | `property-photos-save.ts:45-48` ; contrôle `test-audit-8-medias.mts:154-159` |
| E31 | Mineur | CORRIGÉ ET PROUVÉ | `lib/images/process-upload.ts:82-91, 139-160`, `lib/images/enhance.ts:19` ; part ZIP prise dans l'état du lot 3 |
| E32 | Mineur | CORRIGÉ ET PROUVÉ | `lib/import-listing/fetch-image.ts:24-74` |
| E33 | Mineur | CORRIGÉ ET PROUVÉ | `app/api/admin/upload-video/route.ts` ; contrôles `test-audit-6-fichiers.mts:272-298` et `test-audit-8-medias.mts:160-166` |
| E34 | Mineur | CORRIGÉ ET PROUVÉ | `lib/image-hosts.ts:10-12` |
| E35 | Mineur | CORRIGÉ ET PROUVÉ | `app/api/admin/exports/_lecture.ts:17-33` |
| E36 | Mineur | CORRIGÉ ET PROUVÉ | `lib/admin/offmarket-fichiers.ts:26-43`, `app/admin/offmarket/actions.ts:766-789` |
| E37 | Mineur | CORRIGÉ ET PROUVÉ | `lib/conformite/ecrans/dossier.ts:1028-1047, 1084-1085` ; contrôle `test-audit-2-dossiers.mts:292-300` |
| E38 | Mineur | RESTANT | Julien : vérifier les vidéos, puis effacer à la main l'espace `property-videos` |

### SQL préparés pour Julien

Tous lus. L'ordre écrit dans `etat-lot-6.md:132-140` est cohérent avec les en-têtes des SQL et des scripts.

| SQL | Rejouable | Données modifiées et copie de secours | Site en ligne |
|---|---|---|---|
| 80, 80c, 80d, 80e, 78b, 78c, 85 | Oui | Aucune ligne modifiée au lancement | Rien de cassé trouvé. 80e : après la mise en ligne seulement |
| 80b | Oui | Aucune ligne modifiée | Rien de cassé trouvé |
| 78, 81, 81b, 83 | Oui | Copie faite avant la modification | À leur place dans l'ordre |
| 79, 82 | Oui | S'arrêtent seuls s'il reste du texte en clair | Après la reprise seulement |
| 48b | Oui, tout ou rien | Efface dix anciennes copies, sans retour possible : c'est son but | Sans effet |

- 80c : l'écran affiche le même prix avant et après, contrôle `scripts/test-audit-6-sql.mts:219-229`.
- 78c : dans les diff, les formulaires écrivaient déjà avec la clé du serveur avant la correction (contact, lead, estimation, Eléna, off-market, accord de confidentialité, liste d'attente, ARCOVA). Fermer l'ajout anonyme ne les casse donc pas.

### Scripts de reprise, de sauvegarde et de restauration

- Essai à blanc par défaut : oui pour les quatre scripts `chiffrer-*.mts`.
- Reprise après coupure : oui, sauf le cas N3.
- Aucune perte possible : non, voir N1, N2 et N4.
- Restauration : base vide exigée, tout est annulé à la première erreur.

## 3. NON CONFORMES

### E10, important : un extrait RBE remplacé ne laisse aucune trace

- Où : `app/admin/contacts/controles-actions.ts:108, 121`.
- Preuve : le journal écrit seulement `detail: "extrait_rbe"` (ligne 108). La ligne 121 remplace `rbe_fichier_chemin` sans garder l'ancien. L'inventaire demande de garder l'ancien chemin. C'est fait pour les pièces KYC (`dossier.ts:1061-1095`), pas ici.
- Conséquence : l'ancien extrait, un document personnel, reste dans le stockage sans aucun lien. Rien ne le liste ni ne l'efface.
- L'autre moitié est bonne : écriture en échec, nouveau fichier retiré (lignes 121-128, contrôle `scripts/test-audit-1-rbe.mts:63-79`).
- Correction : lire l'ancien chemin sur la fiche et l'ajouter au `detail` du journal avant de le remplacer. Ajouter un essai de remplacement dans `test-audit-1-rbe.mts`.

### E11, important : l'anonymisation oublie l'extrait RBE

- Où : `lib/crm/effacement.ts:243-248`, et aussi lignes 54 et 97.
- Preuve : `FICHE_VIDE` ne contient ni `rbe_fichier_chemin`, ni `rbe_fichier_type`, ni `rbe_depose_le`. Aucun appel au stockage. Les listes `A_LA_MAIN` et `HORS_DU_SITE` n'en parlent pas à l'écran. L'état du lot 1 écrit « CORRIGÉ » tout en demandant à Julien une décision sur ce fichier.
- Conséquence : la fiche est dite anonymisée alors que l'extrait, avec des noms de personnes, reste dans le stockage et lié à la fiche.
- L'autre moitié est bonne : une étape en échec est dite (lignes 273-306, contrôle `scripts/test-audit-1-effacement.mts:139-152`).
- Correction : pour une fiche sans affaire ni dossier KYC, lister et effacer `contacts/<référence>/rbe/`, puis vider les trois colonnes, avant de marquer la fiche anonymisée. Stockage en panne : erreur, fiche non marquée. En attendant la décision de Julien sur la durée de garde, le dire au moins à l'écran. Ajouter un essai.

## 4. Défauts nouveaux

### N1, important : les scripts de chiffrement ne vérifient pas que la clé est celle du site

- Où : `scripts/chiffrer-existant.mts:63, 107, 128-134` ; même manque dans `chiffrer-documents.mts:30-34`, `chiffrer-existant-kyc.mts:45-51`, `chiffrer-preferences.mts:33-38`.
- Preuve : seule la forme de `FIELD_ENCRYPTION_KEY` est vérifiée. L'essai à blanc ne signale rien.
- Conséquence : avec une autre clé valable, ancienne ou de test, tout le texte clair est chiffré avec la mauvaise clé et le site ne sait plus le lire. Dans une ligne déjà chiffrée en partie, les champs chiffrés le sont une seconde fois (`lib/security/formulaires-crypto.ts:118-133`). Une copie de secours n'existe que pour les mandats et recherches (SQL 78) et les préférences (SQL 81). Pour le reste, il faut la même mauvaise clé ou une sauvegarde pour revenir en arrière.
- Correction : avant toute écriture, déchiffrer une valeur `f1:` déjà en base, et s'arrêter si elle ne s'ouvre pas. Sans valeur témoin, demander une confirmation. Le vérifier aussi pendant l'essai.
- À corriger avant l'étape 4 de l'ordre de lancement.

### N2, important : la reprise peut écraser une modification faite pendant qu'elle tourne

- Où : `scripts/chiffrer-existant.mts:89, 107-109`.
- Preuve : les lignes sont lues par pages de 500, puis écrites avec `update(patch).eq(cle, ...)`, sans comparer l'ancienne valeur. `chiffrer-existant-kyc.mts:73-77` fait cette comparaison. Seul l'en-tête (ligne 12) demande de ne rien modifier pendant ce temps.
- Conséquence : une note ou un suivi écrit dans l'admin entre la lecture et l'écriture est perdu, sans message. Une ligne non touchée est aussi comptée comme écrite.
- Correction : relire la ligne juste avant, ou filtrer sur les anciennes valeurs comme le script KYC. Compter un échec si aucune ligne n'est touchée.

### N3, mineur : après une coupure, un ancien document lisible peut rester sans que personne le sache

- Où : `scripts/chiffrer-documents.mts:68-71, 79-86`.
- Preuve : la ligne est mise à jour, puis l'ancien fichier est effacé (ligne 85). Coupure entre les deux, ou effacement en échec : au passage suivant, la ligne est vue « chiffrée » et l'ancien fichier n'est plus cherché. L'en-tête (lignes 12-13) promet pourtant une reprise.
- Correction : à la fin, lister l'espace `documents` et signaler tout fichier non chiffré qu'aucune ligne ne cite.

### N4, mineur, avec perte d'accès possible : une réponse perdue fait effacer le bon fichier

- Où : `scripts/chiffrer-documents.mts:79-83`, `lib/documents/remove-document-file.ts:29-32`.
- Preuve : si la base a enregistré la mise à jour mais que la réponse se perd, le script croit à un échec et efface le nouveau fichier. La vérification exclut la ligne elle-même, donc elle ne protège pas.
- Conséquence : le document ne s'ouvre plus. L'ancien fichier existe encore mais n'est plus lié. Le message dit « ancien fichier gardé ».
- Correction : relire `file_url` avant d'effacer le nouveau fichier.

### N5, mineur : une sauvegarde abîmée compte comme une bonne sauvegarde

- Où : `lib/backup/nightly.ts:63-66`, `lib/backup/rotation.ts:16-37`.
- Preuve : quand la relecture échoue, le fichier reste sous son nom normal. Il devient la sauvegarde retenue pour ce jour et peut chasser une bonne sauvegarde du même jour au passage suivant. `--latest` le choisirait. Le commentaire (lignes 64-65) dit le contraire. Le contrôle (`test-audit-6-sauvegarde.mts:161-169`) vérifie seulement que les anciennes restent.
- Correction : effacer ce fichier après l'échec de relecture, ou ne compter que les sauvegardes qui ont leur fichier `.counts.json`. Ajouter l'essai.

## 5. Ce que je n'ai pas pu vérifier

- Aucun contrôle lancé, aucun SQL exécuté : c'est interdit par ma mission. Je n'ai donc vu aucun résultat de mes yeux.
- L'état réel de la base, des règles d'accès, des espaces de fichiers et de R2.
- Une vraie restauration, une vraie remise en place des fichiers, une vraie reprise KYC (E2, E3, E18).
- `.env.example` (D25, D26) : interdit de lecture.
- Pris en partie dans l'état des correcteurs : D18 (part import), D32 (autres endroits), E31 (part ZIP).
- Pour plusieurs mineurs, le code a été lu mais pas le contrôle en entier.
- SQL 83 : il masque aussi des réponses d'Eléna, après copie. Je n'ai trouvé aucun écran gêné, sans pouvoir l'exclure.
- `chiffrer-existant-kyc.mts:75` met le texte entier dans l'adresse de la requête. Un texte très long pourrait échouer. Rien ne serait perdu, mais le SQL 82 resterait bloqué.
- Aucun refus d'outil. Un nom de fichier SQL deviné n'existait pas, sans suite.
