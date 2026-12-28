# Contrôle neutre : lot admin, IA1 à IA106

Contrôle par lecture du code actuel seulement. Aucun essai lancé, aucun contrôle automatique lancé.

## 1. Compte

| Verdict | Bloquants | Importants | Mineurs |
|---|---|---|---|
| CORRIGÉ ET PROUVÉ | 0 | 18 | 67 |
| CORRIGÉ, SANS CONTRÔLE (code lu, bon) | 0 | 0 | 4 |
| Corrigé d'après l'état, code non lu par moi | 0 | 0 | 12 |
| RESTANT | 0 | 0 | 4 |
| NON CONFORME | 0 | 0 | 1 |
| PRÉPARÉ POUR JULIEN | 0 | 0 | 0 |
| DOUBLON | 0 | 0 | 0 |
| Total | 0 | 18 | 88 |

Les 18 importants ont été lus dans le code. Pour les mineurs, 76 sur 88 ont été lus, parfois en partie (voir partie 5).

Défauts nouveaux : 1 important (N1), 3 mineurs (N2, N3, N4).

## 2. Tableau

### Importants

| N° | Gravité | Verdict | Preuve |
|---|---|---|---|
| IA1 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/admin/activite/page.tsx:43-49` ; test-audit-8-journal-listes |
| IA17 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/admin/conformite/actions.ts:101-103` ; test-audit-2-lectures |
| IA18 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/admin/conformite/page.tsx:108-142`, `lib/conformite/ecrans/espace.ts:205, 330` ; test-audit-2-lectures |
| IA19 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/conformite/ecrans/dossier.ts:825-828` ; test-audit-2-dossiers |
| IA20 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/admin/conformite/alertes/_components/serveur.ts:101-119, 231, 246` ; test-audit-2-alertes |
| IA21 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/conformite/ecrans/dossier.ts:350`, contrôle dans le navigateur `DossierFormulaires.tsx:292, 512` ; test-audit-2-dossiers |
| IA28 | IMPORTANT | CORRIGÉ ET PROUVÉ | `components/admin/cms/ContentTab.tsx:57-97, 174` ; test-audit-8-textes-site |
| IA29 | IMPORTANT | CORRIGÉ ET PROUVÉ | `ContactForm.tsx:129, 217-221, 617`, `lib/crm/contacts.ts:647-650` ; test-audit-1-accord-fusion |
| IA30 | IMPORTANT | CORRIGÉ ET PROUVÉ | `ListeContactsView.tsx:346, 387, 467-472` ; test-audit-p3-anonymisation |
| IA42 | IMPORTANT | CORRIGÉ ET PROUVÉ (réserve : N1) | `components/admin/OffmarketForm.tsx:139-161, 219, 257` ; test-audit-8-offmarket |
| IA43 | IMPORTANT | CORRIGÉ ET PROUVÉ | `OffmarketForm.tsx:209-214`, `app/admin/offmarket/actions.ts:276, 416` ; test-audit-8-offmarket |
| IA63 | IMPORTANT | CORRIGÉ ET PROUVÉ | `CompatiblesBien.tsx:34-35` ; test-audit-8-journal-listes |
| IA64 | IMPORTANT | CORRIGÉ ET PROUVÉ (réserve : N1, off-market) | `app/admin/properties/actions.ts:139, 143, 518-534, 881, 902`, `app/api/cron/apimo-sync/route.ts:101-109` ; test-audit-p4-republication |
| IA65 | IMPORTANT | CORRIGÉ ET PROUVÉ | `PropertyEditForm.tsx:911`, `PropertyCreateForm.tsx:215` ; test-audit-8-biens |
| IA80 | IMPORTANT | CORRIGÉ ET PROUVÉ | `app/admin/recherches/load.ts:76, 104-110, 140`, `recherches/actions.ts:164-167, 214-219` ; test-audit-p1-recherche-vide |
| IA81 | IMPORTANT | CORRIGÉ ET PROUVÉ | `lib/admin/suivi.ts:34-56`, employé par les cinq écrans ; test-audit-p2-historique |
| IA82 | IMPORTANT | CORRIGÉ ET PROUVÉ | `LeadsTable.tsx:227-242, 347-357`, `leads/[id]/page.tsx:204-224` ; test-audit-1-suivi |
| IA83 | IMPORTANT | CORRIGÉ ET PROUVÉ | `components/admin/EditMandatForm.tsx:153` ; test-audit-8-biens |

### Mineurs

| N° | Gravité | Verdict | Preuve |
|---|---|---|---|
| IA3, IA4, IA5, IA6, IA12 | MINEUR | CORRIGÉ ET PROUVÉ | `affaires/_components/EnvoiForm.tsx:50, 122`, `BienSection.tsx:47-58`, `affaires/actions.ts:99-128, 226` |
| IA7 | MINEUR | CORRIGÉ ET PROUVÉ | `affaires/_components/ListeView.tsx:94` |
| IA9, IA10, IA11 | MINEUR | CORRIGÉ ET PROUVÉ | `_k/SuiviPages.tsx:34-70`, `pilotage-actions.ts:76-89`, `activite/page.tsx:278` |
| IA22 | MINEUR | CORRIGÉ ET PROUVÉ | `lib/conformite/ecrans/espace.ts:393` |
| IA23, IA25, IA27 | MINEUR | CORRIGÉ ET PROUVÉ | `conformite/espace-actions.ts:170-200`, `SignalementForm.tsx:32-42`, `auth-actions.ts:143-145` |
| IA31, IA32, IA35, IA38 | MINEUR | CORRIGÉ ET PROUVÉ | `ListeContactsView.tsx`, `ContactForm.tsx:260-268, 383, 538`, `VendeursARappeler.tsx:12-28` |
| IA33, IA34 | MINEUR | CORRIGÉ ET PROUVÉ | `contacts/importer/ImportView.tsx:707` ; `:227-275, 691-695` (reprise sans doublon) |
| IA39 | MINEUR | CORRIGÉ ET PROUVÉ | `FontsTab.tsx:73, 106`, `ColorsTab.tsx:61-63, 137, 149` |
| IA40 | MINEUR | CORRIGÉ ET PROUVÉ | `DocumentsManager.tsx:206-211`, `documents/actions.ts:17, 36` |
| IA41 | MINEUR | CORRIGÉ ET PROUVÉ | `elena-questions/page.tsx:32-38, 56` |
| IA44, IA45, IA46 | MINEUR | CORRIGÉ ET PROUVÉ | `OffmarketForm.tsx:115, 818-842, 1342`, `offmarket/actions.ts:730`, `RequestRow.tsx:92, 252` |
| IA47, IA48 | MINEUR | CORRIGÉ ET PROUVÉ | `leads/page.tsx:114-122, 253`, `leads/[id]/page.tsx:98-99` (écrans lus en partie) |
| IA49, IA50 | MINEUR | CORRIGÉ ET PROUVÉ | `EnvoiPilote.tsx:33-46, 118, 128-147` |
| IA53, IA54 | MINEUR | CORRIGÉ ET PROUVÉ | `EstimationDetailClient.tsx:130-136, 193-206, 391-397` |
| IA57, IA77 | MINEUR | CORRIGÉ ET PROUVÉ | `faq/actions.ts:165-179`, `properties/ordre/actions.ts:42-68` |
| IA58 à IA62 | MINEUR | CORRIGÉ ET PROUVÉ | `mandats/actions.ts`, `leads/actions.ts`, `leads/page.tsx:126`, `mfa/page.tsx:23-33` |
| IA66 à IA76 | MINEUR | CORRIGÉ ET PROUVÉ | `PropertyEditForm.tsx`, `PropertiesTable.tsx`, `alt-actions.ts:35-50`, `PhotoManager.tsx:188-199`, `espace-vendeur/Formulaires.tsx:43-184` |
| IA79 | MINEUR | CORRIGÉ ET PROUVÉ | Lu en partie |
| IA84, IA85, IA86 | MINEUR | CORRIGÉ ET PROUVÉ | `recherches/actions.ts`, `SearchForm.tsx:236-288`, `EditMandatForm.tsx:81-84` |
| IA88 à IA93 | MINEUR | CORRIGÉ ET PROUVÉ | `AdminIdleWatcher.tsx:57-63`, `ventes-realisees/page.tsx:138, 163-190`, `reglages-prix/actions.ts:61-73`, `ReviewForm.tsx:100` |
| IA94 | MINEUR | CORRIGÉ ET PROUVÉ | `reseaux/_components/Atelier.tsx:26, 54-56, 99, 103` |
| IA96, IA98 | MINEUR | CORRIGÉ ET PROUVÉ | `LeadsTable.tsx:284, 337`, `AdminNotes.tsx:76-87, 126`, `BlogPostForm.tsx:103, 326` |
| IA97 | MINEUR | CORRIGÉ ET PROUVÉ | `components/admin/rapport/RapportVue.tsx:11` |
| IA100, IA101 | MINEUR | CORRIGÉ ET PROUVÉ | `BlogBodyEditor.tsx:128` ; `:86, 138` |
| IA102, IA103 | MINEUR | CORRIGÉ ET PROUVÉ | `vendeurs/page.tsx:113` et `lib/crm/vendeurs.ts:65-69` (une seule relance par vendeur) ; `vendeurs/page.tsx:38` |
| IA15, IA16 | MINEUR | CORRIGÉ, SANS CONTRÔLE | `blog/actions.ts:164-181` ; `:108` |
| IA55, IA95 | MINEUR | CORRIGÉ, SANS CONTRÔLE | `EstimationDetailClient.tsx:330-334`, `RequestRow.tsx:106` ; `useRechercheDifferee.ts`, `LeadsTable.tsx:106` |
| IA8, IA14, IA24, IA26, IA36, IA37, IA51, IA52, IA56, IA78, IA87, IA99 | MINEUR | Corrigé d'après l'état, code non lu | Contrôles cités par les correcteurs, sauf IA78 (aucun) |
| IA2 | MINEUR | RESTANT (en partie) | `app/admin/error.tsx` est bon : Next fournit bien `retry` (`error-boundary.js:114`). Reste `loading.tsx` d'après l'état. Qui agit : un agent |
| IA13 | MINEUR | RESTANT | `BienSection.tsx:27, 105`, `NouvelleForm.tsx:50`. Gardé exprès pour l'outil de captures. Qui agit : un agent, si Julien le veut |
| IA105 | MINEUR | RESTANT | Couleurs en dur, par exemple `RapportVue.tsx:23`, `ReviewForm.tsx:178`. Qui agit : un agent |
| IA106 | MINEUR | RESTANT | Exception à écrire dans AGENTS.md. Qui agit : Julien |
| IA104 | MINEUR | NON CONFORME | Voir partie 3 |

### La liste des contacts

Tri, filtres, pages et liens fonctionnent à la lecture (`ListeContactsView.tsx:96, 292, 337-338`). Les dates partent au format AAAA-MM-JJ. Deux petits défauts : N3 et N4.

## 3. NON CONFORMES

### IA104 (MINEUR) : code mort annoncé retiré, encore là en partie

- Fichiers : `app/admin/contacts/_components/ListeView.tsx:1-145`, `app/admin/contacts/_components/format.ts:57-61`, `components/admin/admin-nav.ts:1-139`.
- Preuve : `etat-lot-9.md:98` dit « CORRIGÉ ». L'ancienne liste des contacts existe toujours en entier. `resumeRecherche` aussi. L'ancien menu aussi, et son commentaire l'annonce encore comme « source unique ». Le même état demande, à la ligne 190, de retirer `ListeView.tsx`.
- Fait en revanche : `OrganisationForm.tsx` n'existe plus, `cleRegistre` est écrite une seule fois (`espace.ts:601`), et la capture montre la vraie liste d'après l'état.
- Conséquence : aucune pour les clients. Un agent peut corriger le mauvais fichier.
- Correction : vérifier qu'aucun fichier n'importe plus `ListeView.tsx`, puis le retirer avec `resumeRecherche`. Pour `admin-nav.ts`, écrire d'abord la liste des adresses dans `scripts/security/menu-admin-checks.ts`, puis le retirer.

## 4. Défauts nouveaux

### N1 (IMPORTANT) : fiche off-market, un second enregistrement remet l'ancien statut

- Fichier : `components/admin/OffmarketForm.tsx:142` (`<form action={submit}>`), menus libres `status` l.185, `country` l.222, `transaction` l.271, `sub_type` l.286, `classe_energetique` l.300.
- Preuve :
  1. React remet le formulaire à zéro après chaque action, même refusée (`react-dom-client.development.js:9365`).
  2. Pour un menu, la nouvelle valeur de départ n'est pas appliquée lors d'une mise à jour (`:22697-22705`). Le menu revient donc à la valeur de l'ouverture de la page.
  3. Le champ caché `status_from` (l.184) prend, lui, la valeur neuve après l'enregistrement.
  4. Le serveur voit alors un statut « changé » et l'écrit (`app/admin/offmarket/actions.ts:703-709`).
- Conséquence : un bien publié est passé en brouillon et enregistré. Le menu réaffiche « publié ». Julien corrige une faute et enregistre encore : le bien est remis en ligne sans accord. L'inverse arrive aussi. Classe énergie, pays, transaction et sous-type reprennent aussi leur ancienne valeur.
- Autre conséquence : après un refus (prix manquant, coupure réseau), les champs libres saisis sont perdus : ville, surfaces, prix, statut.
- Les contrôles ne le voient pas : test-audit-p4-republication et test-audit-8-offmarket n'enregistrent jamais deux fois sur le même écran.
- Le correcteur connaît cette cause : il l'a réglée dans `BlogPostForm.tsx:127-133`, pas ici.
- Prouvé par lecture, non essayé à l'écran.
- Correction : `onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}` à la place de `action={submit}`. Les menus gardent alors le choix fait. Ajouter un contrôle : passer en brouillon, enregistrer, changer le titre, enregistrer, le bien reste en brouillon.

### N2 (MINEUR) : même cause dans quatre autres formulaires

- `components/admin/ReviewForm.tsx:74` : menus `rating` l.85 et `lang` l.105. Après avoir changé la note et enregistré, le menu réaffiche l'ancienne note. Un second enregistrement la remet sur le site. Pour la langue, `previous_lang` (l.135) suit la valeur neuve : le texte repart dans l'ancienne langue et la nouvelle colonne est vidée (`lib/reviews.ts:108-110`). Un refus efface le texte saisi.
- `components/admin/PropertyCreateForm.tsx:129` : après un refus, titre, transaction, type et prix sont effacés.
- `app/admin/affaires/_components/NouvelleForm.tsx:66` : `bien` l.102, `date` l.117, `notaire` l.121 sont vidés après un refus, alors que type et prix restent. Un second envoi crée l'affaire sans son bien.
- `components/admin/DocumentsManager.tsx:60` : après un refus, titre, catégorie et fichier sont à remettre.
- Preuve : même mécanisme React que N1.
- Correction : `onSubmit` avec `preventDefault`, comme pour N1. Dans DocumentsManager, vider le formulaire seulement après réussite.

### N3 (MINEUR) : filtre de dates des contacts décalé la nuit

- Fichier : `lib/crm/liste-filtres.ts:230-232`.
- Preuve : le filtre compare le jour en temps universel. L'écran montre le jour de Luxembourg (`lib/crm/contacts-outils.ts:196`).
- Conséquence : un contact créé entre minuit et 1 h (2 h en été) est classé la veille.
- Correction : `luxembourgIsoDate()` de `lib/datetime.ts`.

### N4 (MINEUR) : « Effacer » laisse les anciens choix dans les menus des contacts

- Fichier : `app/admin/contacts/_components/ListeContactsView.tsx:194-222`, lien « Effacer » l.237.
- Preuve : les menus ont une valeur de départ mais pas de `key`. Seules les dates en ont une (l.226, 230).
- Conséquence : la liste est bien vidée de ses filtres, mais les menus montrent encore l'ancien choix. « Filtrer » le réapplique.
- Correction : une `key` sur le formulaire, faite des filtres en cours.

### Point d'attention, voulu par le code

`lib/crm/contacts.ts:629-641, 720-723` et `ContactForm.tsx:215-237` : les blocs cachés par le rôle sont vidés à l'enregistrement. C'est écrit et voulu. Mais un contact vendeur ou importé, qui a des critères de recherche en base, les perd sans que l'écran le dise. Proposition : prévenir avant de vider.

## 5. Ce que je n'ai pas pu vérifier

- Aucun contrôle automatique lancé, aucun écran ouvert : c'est interdit dans cette mission. N1 et N2 sont à confirmer à l'écran.
- Mineurs pris seulement dans l'état des correcteurs : IA8, IA14, IA24, IA26, IA36, IA37, IA51, IA52, IA56, IA78, IA87, IA99.
- Lus en partie seulement : IA25 (`FicheAlerteForm.tsx` non lu), IA33 (paramètre `vue` ou `du` : le lien mène à la liste entière, sans filtre faux), IA47, IA48, IA55 (filtres off-market non lus), IA62, IA67, IA79, IA89, IA96, IA102 (avis de valeur et page Santé non lus).
- Sans outil de recherche, je ne peux pas prouver qu'aucun fichier n'importe `ListeView.tsx` ou `admin-nav.ts`, ni l'absence de `loading.tsx`.
- Aucun refus de permission. Trois fichiers cherchés n'existent pas : `OrganisationForm.tsx`, `app/admin/emails/emails.css`, et la page de documentation `error.md` de Next à l'adresse essayée.
