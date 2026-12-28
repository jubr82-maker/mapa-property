# Contrôle neutre, domaine I, défauts I111 à I215

Contrôle fait par lecture seule du code actuel. Aucun essai lancé, aucun fichier du site modifié. Un contrôle cité ici existe dans `scripts/`. Je ne l'ai pas lancé.

## 1. Compte

105 défauts : 1 bloquant, 35 importants, 69 mineurs.

| Verdict | Bloquant | Importants | Mineurs | Total |
|---|---|---|---|---|
| CORRIGÉ ET PROUVÉ | 1 | 31 | 10 | 42 |
| CORRIGÉ, SANS CONTRÔLE (code lu) | 0 | 0 | 23 | 23 |
| Corrigé selon l'état des correcteurs, non relu par moi | 0 | 0 | 21 | 21 |
| PRÉPARÉ POUR JULIEN | 0 | 3 | 2 | 5 |
| RESTANT | 0 | 1 | 12 | 13 |
| DOUBLON | 0 | 0 | 1 | 1 |
| NON CONFORME | 0 | 0 | 0 | 0 |

Défauts nouveaux : 1 important (N1), 3 mineurs (N2 à N4).

Le bloquant et les 35 importants ont tous été lus dans le code. Mineurs : 42 sur 69 regardés, parfois en partie quand le défaut cite beaucoup de fichiers.

## 2. Tableau

### Bloquant et importants

| N° | Gravité | Verdict | Preuve |
|---|---|---|---|
| I196 | BLOQUANT | CORRIGÉ ET PROUVÉ (blocage) | `lib/documents/texte-provisoire.ts`, appelé dans pdf.ts:305, docx.ts:138, generer.ts:124, pack.ts:204, value-opinion-pdf.ts:177-184. test-audit-p5-textes-provisoires. Les trois phrases restent à écrire par Julien (textes-fr.ts:312, textes-en.ts:306, textes-de.ts:306). En attendant, le pack d'un contact est entièrement bloqué |
| I113 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/sitemaps.ts:127-170. test-audit-7-fiches |
| I114 | IMPORTANT | CORRIGÉ ET PROUVÉ | controle-site.ts:92-121, controle-google.ts:141-144, controle-run.ts:130-135. test-audit-8-pilotage |
| I115 | IMPORTANT | CORRIGÉ ET PROUVÉ | searches/search.ts:87-106. test-audit-7-robustesse. Les anciennes recherches publiées sont à réenregistrer par Julien |
| I116, I117, I118 | IMPORTANT | PRÉPARÉ POUR JULIEN | Textes complets dans textes-a-valider.md, parties 1, 2, 7 et 10. Les pages légales sont inchangées : rgpd.ts:46, 155, 247 ; cgu.ts:73 ; cgv.ts:14-18 ; honoraires.ts:115-116, 206-207 |
| I145, I146 | IMPORTANT | CORRIGÉ ET PROUVÉ | security/tables-base.mjs:11-57, 116-121 ; controle-fuite.ts:41, 73-203. test-audit-6-fuites |
| I147, I148 | IMPORTANT | CORRIGÉ ET PROUVÉ | leads-control.ts:102-107 ; weekly-summary.ts:33, 58-65 ; rapport-quotidien.ts:41-43, 79-91, 224-265. test-audit-8-pilotage, test-audit-6-rapport |
| I149, I150 | IMPORTANT | CORRIGÉ ET PROUVÉ | campagnes.ts:645-678, 717-768. test-audit-5-campagnes |
| I151, I152 | IMPORTANT | CORRIGÉ ET PROUVÉ | effacement.ts:44-51, 251-306. test-audit-1-effacement. SQL 78b à lancer par Julien avant la mise en ligne ; sans lui, l'effacement s'arrête avec un message |
| I153, I154 | IMPORTANT | CORRIGÉ ET PROUVÉ | liste-enrichie.ts:57-85, 150-152, 186-194, 309. test-audit-1-accord-fusion:222-250. Voir N1 pour un cas voisin |
| I155 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/crm/pages.ts, contacts.ts:221-225, 1374-1376 ; affaires.ts:173-174 ; donnees.ts:65-74 ; import-apimo-serveur.ts:65, 135, 812. test-audit-2-lectures |
| I156 | IMPORTANT | CORRIGÉ ET PROUVÉ | contacts.ts:971-992, 1097-1258. test-audit-1-accord-fusion:148-197. Voir N1 |
| I157 à I160 | IMPORTANT | CORRIGÉ ET PROUVÉ | controles.ts:141-150, 183-215, 542-584 ; controles-regles.ts:57-78. test-audit-2-sanctions:167-230. La règle d'I160 est à confirmer par Julien |
| I161 | IMPORTANT | CORRIGÉ ET PROUVÉ | kyc4-serveur.ts:111-337 ; parcours/serveur.ts:809-830. test-audit-1-pannes, test-audit-2-parcours |
| I162, I163 | IMPORTANT | CORRIGÉ ET PROUVÉ | affaires.ts:169-200, 303-350 ; contacts.ts:345-381, 502-513 ; demandes.ts:39-67. test-audit-1-affaires, test-audit-1-accord-fusion:198-210 |
| I164, I165, I167 | IMPORTANT | CORRIGÉ ET PROUVÉ | donnees.ts:60-92, 192-207, 257-262 ; app/admin/conformite/actions.ts:99-104. test-audit-2-lectures |
| I166 | IMPORTANT | CORRIGÉ ET PROUVÉ | export-aed.ts:261-294. test-audit-2-export |
| I168, I169, I170 | IMPORTANT | CORRIGÉ ET PROUVÉ | ecrans/dossier.ts:585-735, 816-889, 1164-1247. test-audit-2-dossiers |
| I197, I198 | IMPORTANT | CORRIGÉ ET PROUVÉ | noms.ts:30-45, recherche.ts:88-90, controles-regles.ts:139-140 ; planification.ts:48-110. test-audit-2-sanctions |
| I199 | IMPORTANT | RESTANT (Julien) | pdf.ts:33, 64-77 : « č » devient « c ». Un autre alphabet donne encore « ? ». L'orthographe exacte demande le paquet `@pdf-lib/fontkit`, à décider par Julien |

### Mineurs

| N° | Verdict | Preuve |
|---|---|---|
| I137, I138, I139 | CORRIGÉ ET PROUVÉ | reseaux/publications.ts:91-95, 122-133 ; push/envoi.ts:89-93 ; quiz/donnees.ts:26-31, 66-71 ; semaine.ts:61-66. test-audit-5-reseaux |
| I142 | CORRIGÉ ET PROUVÉ | pilotage/alerts.ts:97-111. test-audit-8-pilotage |
| I144 | CORRIGÉ ET PROUVÉ | search/parse-query.ts:162-167. test-audit-3-recherche |
| I171, I202 | CORRIGÉ ET PROUVÉ | pays-risque.ts:26-31 ; mise-a-jour.ts:42-46, 113-115 ; filtrer.ts:18-62. test-audit-2-listes |
| I177 | CORRIGÉ ET PROUVÉ | contacts.ts:173, 560. test-audit-1-accord-fusion:211-215 |
| I180 | CORRIGÉ ET PROUVÉ | liste-filtres.ts:84-85. test-audit-1-pannes |
| I187 | CORRIGÉ ET PROUVÉ | email/journal.ts:27-47. Un type oublié arrête la compilation |
| I122, I123, I125, I126, I127 | CORRIGÉ, SANS CONTRÔLE | fichier inutile supprimé ; meta-text.ts:41 ; use-favorites.ts:22-26 ; image-compress.ts:34-36 ; lead-insert.ts:20-37, 120 |
| I132, I134, I140, I141, I143 | CORRIGÉ, SANS CONTRÔLE | listing-seo.ts ; writing-check.ts:6, 26-72 ; controle-store.ts:52-145 ; controle-run.ts:119-178 et health.ts:86-93 ; health.ts:25-28 et estimation-demand.ts:72-83 |
| I174, I176, I178, I185 | CORRIGÉ, SANS CONTRÔLE | dossier.ts:1055-1094 ; contacts.ts:229-257, 789-900 ; demandes.ts:54-67 et controles.ts:310-328 ; campagnes.ts:233-255, 435-450, 686-694 |
| I189, I190, I191, I195 | CORRIGÉ, SANS CONTRÔLE | psi.ts:42-45, layout.ts:18-21, jetons.ts:12 ; seo.ts:73, 160, outage-store.ts:81, index-requests-store.ts:40 ; export-aed.ts:296-298 ; une seule protection HTML |
| I203, I204, I207, I213, I214 | CORRIGÉ, SANS CONTRÔLE | connections.ts:207-215 ; menu-prefs.ts:24-39 ; exports/http.ts:34-41, generer.ts:49-55 ; textes d'aide lus |
| I112, I135, I175, I179, I188, I200, I208, I209 | Corrigé selon l'état, avec un contrôle | Pris seulement dans l'état des correcteurs |
| I111, I129, I131, I133, I183, I184, I186, I193, I194, I201, I205, I206, I212 | Corrigé selon l'état, sans contrôle cité | Pris seulement dans l'état des correcteurs. I193 : déplacement du fichier vu dans la liste des changements |
| I120, I121 | PRÉPARÉ POUR JULIEN | Textes dans textes-a-valider.md, parties 5 et 6 |
| I119 | RESTANT (Julien) | cgv.ts:34 et rgpd.ts:29 : numéros toujours là |
| I124 | RESTANT (agent) | `&amp;` est bien décodé en dernier (controle-core.ts:97-105). Les fonctions multiples sont gardées |
| I130 | RESTANT (Julien) | Commentaire corrigé. La règle « disponible immédiatement » est à décider. Pris dans l'état |
| I136 | RESTANT (Julien) | Règle fiscale à vérifier. Pris dans l'état |
| I172 | RESTANT (Julien) | Erreurs lues (parcours/serveur.ts:160-167, 352-366). La transaction en base est à décider |
| I173 | RESTANT (Julien) | acces.ts:33 : le nom de la clé d'accès est à décider |
| I181 | RESTANT (agent) | Commentaires corrigés. Réexport inutile gardé, import-apimo-serveur.ts:938 |
| I182, I211, I215 | RESTANT (agent) | Rangement du code, sans effet pour le client. Pris dans l'état |
| I192 | RESTANT (Julien) | Exception à écrire ou textes à déplacer. Pris dans l'état |
| I210 | RESTANT (agent) | admin/offmarket.ts:21, 23 : couleurs encore écrites en dur |
| I128 | DOUBLON DE E8 | storage-signed-url.ts : plus aucun lien signé ni lien permanent rendu |

## 3. NON CONFORMES

Aucun.

## 4. Défauts nouveaux

### N1. IMPORTANT. Après une fusion, une fiche encore active peut être proposée à l'effacement

- Où : `lib/crm/liste-enrichie.ts:169-183, 248-258, 266-272, 309-311`, `lib/crm/anonymiser.ts:23-31`, `lib/crm/contacts.ts:1141-1179`.
- Preuve : `fusionner` déplace les affaires et l'historique, mais pas les demandes (`crm_demandes`) ni les envois d'e-mails (`email_envoi_destinataires`). La liste range ces lignes par `contact_id` et ne garde que les fiches non fusionnées. La demande de la fiche absorbée n'est donc comptée nulle part. `lib/crm/demandes.ts:58-66` lit pourtant bien les fiches absorbées.
- Exemple : une vieille fiche est gardée, et la fiche absorbée porte une demande récente venue d'Apimo. La fiche gardée est marquée « à anonymiser ». `anonymiserContact` refait le même calcul et accepte. La fiche, la fiche absorbée et ses demandes sont effacées, sans retour possible.
- Autres effets : le message de suivi d'une demande peut repartir une seconde fois. Le nombre de demandes est faux.
- Ce défaut existait avant l'audit. Aucun contrôle ne le couvre.
- Correction : dans `enrichir`, lire `id, fusionne_dans` et rattacher les demandes, les envois et les choix des fiches absorbées à la fiche gardée, aussi quand le calcul porte sur une seule fiche.
- Contrôle à ajouter dans test-audit-1-accord-fusion : une fusion avec une demande récente sur la fiche absorbée. `a_anonymiser` doit être faux et l'effacement refusé.
- En attendant : ne pas anonymiser une fiche issue d'une fusion.

### N2. MINEUR. Une description Google écrite à la main peut dépasser 155 caractères

- Où : `components/admin/PropertyEditForm.tsx:1240-1252`, `lib/listing/listing-seo.ts:208-209`.
- Preuve : le champ accepte 300 caractères. La longueur est affichée, sans alerte au-delà de 155. Le site rend ensuite ce texte tel quel. La limite de 155 (`META_MAX`, ligne 53) ne vaut que pour les textes construits par le site.
- Correction : prévenir dans l'écran au-delà de `META_MAX`.

### N3. MINEUR. Le journal peut noter un envoi qui n'a pas eu lieu

- Où : `lib/crm/pack.ts:198` (journal) avant `:204` (contrôle du texte provisoire) ; `app/admin/conformite/actions.ts:48` avant `:51`.
- Preuve : la ligne « envoi » est écrite, puis le contrôle bloque le document. Aucun document ne part, mais le journal dit le contraire. Cela arrivera à chaque essai tant que la notice est provisoire.
- Correction : faire le contrôle avant d'écrire la ligne.

### N4. MINEUR. Une lecture de plus de 1 000 lignes reste sans pages

- Où : `lib/admin/pending-counts.ts:130`, lecture de `g_canonical_other` avec `.limit(5000)`.
- Preuve : la base rend 1 000 lignes au plus par lecture. Au-delà, la pastille serait trop basse, sans le dire.
- Correction : utiliser `toutesPages`, comme pour les biens à compléter.

## 5. Ce que je n'ai pas pu vérifier

- Aucun contrôle lancé. Leur réussite vient de l'état du lot 9. J'ai lu en entier seulement test-audit-2-sanctions et test-audit-1-accord-fusion.
- N1 vient de la lecture du code. Il n'a pas été reproduit.
- Les « 160 » : `META_MAX` vaut 155. Aucun « 160 » dans PropertyEditForm.tsx, check-titles.mjs, measure-meta.mts, test-description.mts, ni dans le début de l'aide des biens (biens-site.ts:1-130). Je n'ai pas lu les textes `seo_*` de `messages/fr.json`, `en.json` et `de.json`, ni `app/admin/properties/actions.ts`, ni la fin de biens-site.ts. Une recherche de « 160 » dans ces cinq fichiers finirait ce point.
- check-titles et check-alts lisent l'ancien site construit. À relancer après `pnpm build` par Julien.
- La vraie base : SQL lancés ou non, colonnes présentes, nombre de lignes.
- textes-a-valider.md : les numéros de ligne cités sont décalés d'environ 10 lignes. À chercher par le texte. La ligne allemande honoraires.ts:208 (« Autonom: 1 % zzgl. MwSt. ») ne dit pas la base du calcul, et la partie 10 ne le propose pas.
- Les 21 mineurs « corrigés selon l'état » et les restants marqués « pris dans l'état » ne sont pas confirmés par ma lecture.
