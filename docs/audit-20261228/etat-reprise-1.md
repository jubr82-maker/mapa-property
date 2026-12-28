# État, reprise 1 : effacement, fusion, extrait RBE, journal des envois, liste des contacts

Tous les contrôles se lancent avec `node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/<nom>`.

| Défaut | État | Preuve |
|---|---|---|
| AG N2 | CORRIGÉ | `lib/crm/effacement.ts`, `lignesFormulaires`. `test-audit-1-effacement` : fiche sans e-mail, demande au même téléphone avec un autre e-mail ; vidée avant, intacte et comptée après |
| AG N1 | CORRIGÉ | Vieille fiche (`effacerFiche`) : une demande de moins de 3 ans, ou sans date, refuse l'anonymisation avant toute écriture (`demande_recente`). Demande explicite (`effacerPersonne`) : la demande récente est montrée avec sa date, une case en plus est exigée par l'écran et par le serveur, puis l'effacement est fait. `test-audit-1-effacement` (deux essais, chacun des sept formulaires), `test-audit-6-reprise` (la restauration passe toujours) |
| AG N3 | CORRIGÉ | `chargerEffaces().juger` : l'e-mail ou la référence Apimo d'une personne effacée bloque toujours, son téléphone aussi si la ligne n'a pas d'e-mail. Avec un autre e-mail, la ligne passe et elle est signalée (aperçu de l'import, compte « à vérifier » de la reprise). `test-audit-1-effacement`, essai « conjoint » vu en échec avant |
| I2 N1 | CORRIGÉ | `lib/crm/liste-enrichie.ts`, `enrichir` : demandes, envois, choix, historique, affaires et liens KYC des fiches absorbées (toute la chaîne) comptent pour la fiche gardée, en liste complète et pour une seule fiche. Lecture en panne : `incomplet`, donc jamais « à anonymiser ». `test-audit-1-accord-fusion`, essai « I2 N1 » vu en échec avant. `anonymiser.ts` n'avait rien à changer : il refait ce calcul |
| DE E10 | CORRIGÉ | `controles-actions.ts`, `deposerRbeAction` : l'ancien chemin est lu avant tout dépôt et noté au journal (« extrait_rbe, remplace ... »), l'ancien fichier est gardé. Lecture en panne : rien n'est déposé. `test-audit-1-rbe`, essai « extrait remplace » vu en échec avant |
| DE E11 | CORRIGÉ | `lib/crm/effacement.ts` : le dossier `contacts/<référence>/rbe/` de chaque société effacée (extraits remplacés et fiches absorbées compris) est effacé puis relu, les trois colonnes sont vidées, avant la date d'anonymisation. Stockage en panne ou muet : erreur, fiche non marquée. Fiche liée à une affaire, un KYC, un filtrage ou une validation : extrait gardé, et l'écran le dit. `test-audit-1-effacement`, trois essais « E11 » vus en échec avant |
| I2 N3 | CORRIGÉ dans `lib/crm/pack.ts` et `app/admin/conformite/actions.ts` : la ligne « envoi » est écrite juste avant l'envoi, après la création des documents. Journal en panne : rien ne part. RESTANT dans `app/admin/affaires/actions.ts`, voir « Demandes » | `test-audit-p5-textes-provisoires`, essai « journal » vu en échec avant |
| IA N3 | CORRIGÉ | `lib/crm/liste-filtres.ts`, `appliquer` : les filtres « du » et « au » comparent le jour de Luxembourg de la demande. `test-audit-r1-liste`, essai « IA N3 » (hiver et été) vu en échec avant |
| IA N4 | CORRIGÉ | `ListeContactsView.tsx` : le formulaire des filtres se refait quand les filtres de l'adresse changent, donc « Effacer » vide aussi les listes, les cases et les montants. `test-audit-r1-liste`, essai « IA N4 » vu en échec avant. Il lit le code ; pas d'essai dans un navigateur |
| IA104 | CORRIGÉ | `ListeView.tsx` et `resumeRecherche` retirés : la page Contacts et les captures utilisent `ListeContactsView`, et `tsc` ne trouve aucun import après le retrait. Deux contrôles lisaient l'ancien fichier par son nom : `test-import-apimo` lit maintenant la vraie liste (bouton « Importer »), `test-contact-complet` ne le cite plus. Les anciens textes `admin_contacts` de cette liste restent dans `messages/` |

## Demandes à un autre lot

- FAIT le 28 décembre pour les deux premiers points (affaires et `parti_corps`) : `test-audit-p5-textes-provisoires`, essai « journal », vu en échec avant ; `test-chantier2b-affaires` ; `test-vendeurs`, essai « une espace après chaque point ». L'anglais et l'allemand étaient corrects.
- `app/admin/affaires/actions.ts`, `envoyerDocumentsChoisisAction`, lignes 435 à 439 : même défaut que I2 N3. C'est l'écran d'envoi d'une affaire. Déplacer le journal après `genererDocumentsClient`, juste avant `envoyerDocumentsAJulien`, puis ajouter ce chemin à l'essai « journal » de `test-audit-p5-textes-provisoires`.
- `messages/fr.json`, `vendeur_relances.parti_corps` : il manque une espace avant « Nous espérons » (e-mail à un client). À vérifier aussi en anglais et en allemand.
- Au correcteur de `scripts/test-helpers/fake-supabase.ts` et `colonnes-sql.ts` (travail pas encore enregistré le 28 décembre) : la vérification des colonnes fait échouer cinq contrôles du CRM. `test-audit-1-effacement`, `test-audit-1-attente-arcova` et `test-audit-1-mandats` : `arcova_waitlist.first_name`, `last_name`, `phone`, `company`, `message`, et `estimation_requests.admin_notes`. `test-chantier2b-contacts` : `crm_contacts.created_at`, que la fausse base ajoute elle-même à chaque ligne. `test-fiche-kyc4` : `crm_controles.le`, ajouté par l'essai. À régler avant d'enregistrer ce travail.
- Vraie question derrière ces échecs : le SQL du dépôt crée `arcova_waitlist` avec `full_name` et `reason`, alors que la route du site y écrit `first_name`, `last_name`, `phone`, `company`, `message`. Les colonnes de la vraie base sont à vérifier. Si elles manquent, l'inscription Arcova échoue (plus aucune page du site ne l'appelle). L'effacement n'en dépend pas : il vide les colonnes de sa liste qui existent dans la ligne lue, anciennes et nouvelles.
- `components/admin/AdminLoginForm.tsx` ligne 78 et `components/admin/ForgotPasswordForm.tsx` ligne 64 : le texte `antirobots_bloque` doit passer par `TexteEntier`. `test-confort-visuel` échoue sur ce seul point (54 réussis sur 55).

## Décisions de Julien

- Durée de garde de l'extrait RBE. Aujourd'hui : société sans affaire, KYC, filtrage ni validation, l'extrait part avec la fiche ; sinon il est gardé sans limite automatique. À confirmer.
- Vieille société « à anonymiser » qui a un extrait RBE et une validation de client ou un filtrage, mais aucune affaire : l'anonymisation est refusée, avec la raison à l'écran. Quand pourra-t-elle être effacée ?
- Sociétés anonymisées avant cette correction : leur extrait est peut-être encore dans l'espace privé. Le site ne les cherche plus. À regarder une fois à la main, dossiers `contacts/C-.../rbe/`.
- Extrait remplacé par un nouveau : l'ancien fichier est gardé, son chemin est au journal. Aucune durée n'est fixée.

## Refus et écarts

- Aucun refus d'outil.
- Écart : un `git diff` de `messages/fr.json` a servi à situer les clés des messages, avant toute correction.
- Écart : `test-date-field` a été lancé une fois avant d'être relu. Lu ensuite : ni fichier de clés, ni réseau.
- Écart : les sorties de contrôles ont été rangées dans le dossier temporaire, et des boucles ont servi à les lancer à la suite.
