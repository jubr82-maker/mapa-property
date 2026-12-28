# Reprise 6 : cache du site public, formulaires, textes (28 décembre 2026)

Suite du contrôle neutre (`controle-neutre-I1.md`, `controle-neutre-F.md`, `controle-neutre-J.md`).

| Défaut | État | Preuve |
|---|---|---|
| I1, N1 : page vide gardée jusqu'à 30 jours après une panne de la base | CORRIGÉ | `lib/lecture-publique.ts` : une panne lève une erreur, Next.js garde la page précédente (guide ISR, « Handling uncaught exceptions »). Liste vide seulement si la base répond, si la table n'existe pas encore, ou si le site est construit sans clé. `test-reprise6-cache-panne` : 20 échecs avant, 36 réussites après, sur les vraies pages |
| F24 : champ piège absent du formulaire de contact | CORRIGÉ | `ContactForm.tsx` : même champ que la liste d'attente (hors écran, hors tabulation, sans remplissage automatique), envoyé à la route qui le lisait déjà. `test-audit-4-navigateur` : 1 échec avant, 11 réussites après, sur les trois formulaires |
| F30 : cinq routes sans suivi | CORRIGÉ | `email-preferences`, `garder-contact`, leurs deux « un clic » et `espace-vendeur/confirmer` sont comptées par résultat, sans adresse ni jeton. Les noms et leurs libellés dans la page Santé existaient déjà dans les trois langues. `test-audit-5-preferences` : 1 échec avant, 15 réussites après, dont : comptage en panne, la désinscription est quand même enregistrée |
| F, N1 : page d'un autre site comptée comme un échec anti-robots | CORRIGÉ | Nouveau résultat `refuse` (autre site, ou navigateur suspect pour les coordonnées), ajouté à la colonne « Robots, essais et autres sites écartés » de la page Santé. La colonne `outcome` est un texte sans contrainte dans le SQL 06 : aucun SQL nouveau. Base réelle non vérifiée. `test-audit-4-routes`, vérification N1 : échec avant, réussite après. Huit autres vérifications du même fichier échouaient à ce moment-là, toutes sur `arcova_waitlist.first_name`, à cause de la nouvelle fausse base qu'un autre correcteur était en train d'écrire ; elles réussissaient avant ce changement. Relancé à la fin de la reprise : tout le fichier réussit |
| F37 : anti-robots bloqué, page de connexion muette | CORRIGÉ | `AdminLoginForm.tsx` et `ForgotPasswordForm.tsx` disent, avant l'envoi, que la vérification ne s'est pas chargée et quoi faire (trois langues). Le message part si la vérification arrive. Sécurité inchangée : sans jeton, le serveur reçoit un jeton vide et refuse. `test-audit-8-coupures` : 1 échec avant, 24 réussites après |
| J18 : bords des champs et interrupteur des cookies peu visibles | CORRIGÉ | Bord renforcé (`border-line-strong`, 3:1) sur tous les champs des formulaires de contact, de confidentialité et de liste d'attente, le choix du pays, la recherche d'indicatif et le champ d'Eléna. Interrupteur : fond renforcé éteint, cuivre avec bord et rond foncés allumé. Variables de couleur du projet seulement. `test-audit-7-acces` lit maintenant ces composants : 1 échec avant, 12 réussites après. `test-confort-visuel` relancé. Non vu à l'écran |
| J64 : année des copyrights écrite à la main | CORRIGÉ | `lib/legal/annee-copyright.ts` donne l'année en cours, heure de Luxembourg, aux six pages légales, à « Qui sommes-nous », « Marchés actifs » et aux mentions du simulateur. Trois autres textes, que je n'ai vus affichés nulle part, n'ont plus d'année. Dates de version, de loi et de source inchangées. Une page fixe prend l'année quand elle est fabriquée : une mise en ligne en janvier suffit. `test-reprise6-annee-copyright`, horloge placée en 2031 : 9 échecs avant, 10 réussites après |
| J, N1 : Eléna annonce en anglais une durée minimale de deux mois | CORRIGÉ | « Our sale mandates run from 2 months, renewable. », comme la page des mandats et les deux autres langues. `test-textes-d` compare maintenant Eléna et la page : 1 échec avant, 10 réussites après ; `test-elena` réussi |
| I1, N2 : phrase fausse donnée à Julien dans `etat-lot-7.md` | CORRIGÉ | Les erreurs de frais à l'étranger sont dans un code qui n'est pas affiché (`AcquisitionSimulator.tsx` ligne 79, Luxembourg seul). Question réécrite : supprimer ce code ou le sourcer. Texte seulement, aucun contrôle |
| J, N2 : question sur Apimo jamais posée | CORRIGÉ | Question ajoutée dans `etat-lot-7.md` (décisions, données et textes) et `textes-a-valider.md` (partie 3). Texte seulement |
| Description Google : textes qui disaient encore « 160 » | CORRIGÉ | Un seul texte restait, l'aperçu Google de l'annonce (`admin_listing.seo_lengths`, trois langues) : « 155 au plus ». `app/admin/properties/actions.ts` : rien. `biens-site.ts` ligne 363 parle de la description d'une photo de ville, laissée. `test-textes-d` : 1 échec avant, 11 réussites après |

## Décisions de Julien

- **Apimo** : garder ou arrêter l'envoi des demandes des visiteurs à Apimo ? Il continue aujourd'hui, et la politique de confidentialité ne le dit pas. Détail dans `etat-lot-7.md`.
- **Mise en ligne pendant une panne de la base** : la construction du site s'arrête maintenant avec une erreur, et l'ancien site reste en ligne. Avant, un site avec un accueil vide pouvait partir en ligne. Rien à faire, à savoir seulement.

## Demandes à un autre lot

- **Même famille que I1 N1, non corrigé (hors de ma liste)** : une panne y rend encore une valeur vide ou de secours, `lib/blog/standard-ending-data.ts`, `lib/city-experience.ts`, `lib/listing/public-templates.ts` et `fetchLatestInterestRates` sur les fiches de biens.
- **Aide de l'admin** : `lib/admin/aide/pages/biens-site.ts` ligne 244 dit 20 Mo au plus pour un document, les messages `admin_documents` disent 4 Mo. Un des deux est faux.

## Contrôles de fin

`tsc` : 0 erreur. 29 contrôles réussis, aucun échec : site public, formulaires, Eléna, textes, annonces, connexion. Construction réelle du site jamais lancée (interdite ici) : le cas « sans clé de base » est vérifié par `test-reprise6-cache-panne` seulement. Rien vu à l'écran.

## Refus et écarts

- Aucun refus de permission.
- Écart : contrôles lancés par des boucles, avec `printf` pour écrire leur résultat.
- Écart : neuf contrôles existants lancés pour la correction N1 sans les avoir lus avant (`test-etape1b-villes`, `-admin`, `-liens`, `-indexation`, `test-biens-proximite`, `test-serie6`, `seo/test-sitemaps`, `seo/test-sitemap-biens`, `seo/test-city-indexing`), en boucle, réseau coupé.
- Écart : `git ls-files` suivi une fois de `| cat -`, alors que `cat` est interdit. Seuls des noms de fichiers suivis ont été affichés. Non refait.
