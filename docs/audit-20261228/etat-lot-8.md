# État du lot 8 (back-office hors CRM, estimation, pilotage)

Tenu à jour à chaque commit.

| Défaut | État | Preuve |
|---|---|---|
| IA1 | CORRIGÉ | 54999e4, `scripts/test-audit-8-journal-listes.mts` (3 échecs avant, 5 réussites après) |
| IA63 | CORRIGÉ | 54999e4, même contrôle |
| IA28 | CORRIGÉ | 33eee55, `scripts/test-audit-8-textes-site.mts` (2 échecs avant) |
| IA39 | CORRIGÉ | 5c82c54, même contrôle complété |
| IA42 | CORRIGÉ | 8b28e36, `scripts/test-audit-8-offmarket.mts` |
| IA43 | CORRIGÉ | 8b28e36, même contrôle |
| IA44 | CORRIGÉ | 8b28e36, même contrôle |
| IA45 | CORRIGÉ | 8b28e36, même contrôle |
| B11 | CORRIGÉ | 8b28e36, même contrôle |
| IA65 | CORRIGÉ | `scripts/test-audit-8-biens.mts` (14 échecs avant, 16 réussites après, pour tout le groupe) |
| IA83 | CORRIGÉ | même contrôle |
| IA66 | CORRIGÉ | même contrôle |
| IA67 | CORRIGÉ | même contrôle |
| IA68 | CORRIGÉ | même contrôle |
| IA69 | CORRIGÉ | même contrôle |
| IA70 | CORRIGÉ | même contrôle |
| IA71 | CORRIGÉ | même contrôle |
| IA72 | CORRIGÉ | l'écran suit les photos ajoutées (même contrôle) ; l'action `alt-actions.ts` par le lot 3, 966513e |
| IA73 | CORRIGÉ | même contrôle (avertissement à la fermeture pendant l'envoi) |
| IA74 | CORRIGÉ | même contrôle |
| IA75 | CORRIGÉ | même contrôle |
| IA64 | CORRIGÉ | vague 2, `scripts/test-audit-p4-republication.mts` |
| IA90 | CORRIGÉ | `scripts/test-audit-8-lectures.mts` (9 échecs avant, 12 réussites après, pour tout le groupe) |
| IA91 (ventes) | CORRIGÉ | même contrôle ; recherches et mandats : lot 1 |
| IA93 (ventes) | CORRIGÉ | même contrôle |
| I133 | CORRIGÉ | même contrôle, par `lib/admin/modeles-lisibles.ts` |
| I204 | CORRIGÉ | même contrôle |
| I206 (rémunération) | CORRIGÉ | même contrôle |
| IA86 (EditMandatForm) | CORRIGÉ | 7b99461, `scripts/test-audit-8-biens.mts` |
| D34 (properties/actions), D32 (property-photos-save) | CORRIGÉ | 7b99461, même contrôle |
| A35 | CORRIGÉ | `scripts/test-audit-8-estimations.mts` (14 échecs avant, 15 réussites après, pour tout le groupe) : corbeille visible, puis effacement réel en deux gestes, avec la fonction du lot 1 |
| I68 | CORRIGÉ | même contrôle |
| IA47 (estimations) | CORRIGÉ | même contrôle |
| IA48 (estimations) | CORRIGÉ | même contrôle |
| IA53 | CORRIGÉ | même contrôle |
| IA54 | CORRIGÉ | même contrôle |
| IA55 (estimations) | CORRIGÉ | même contrôle |
| IA56 | CORRIGÉ | même contrôle |
| I3 | CORRIGÉ | `components/admin/ValueOpinionGenerator.tsx` : 19 erreurs de lint avant, 0 après, sans désactivation ; document produit inchangé ; `scripts/test-audit-8-estimations.mts` |
| IA102, IA99 (avis de valeur) | CORRIGÉ | 7a4ec1b, même contrôle |
| I81 | CORRIGÉ | `scripts/test-audit-8-avis-donnees.mts` (8 échecs avant, 10 réussites après, pour le groupe) : réglages illisibles, aucun avis rangé, montré ni envoyable |
| I91 | CORRIGÉ | même contrôle : la page des réglages dit la panne |
| IA92 | CORRIGÉ | même contrôle |
| Délai de `recordFormEvent` (demande du lot 4) | CORRIGÉ | 9f170d2, même contrôle : 2 secondes au plus |
| I114 | CORRIGÉ | `scripts/test-audit-8-pilotage.mts` (21 échecs avant, 22 réussites après, pour tout le groupe) : plan du site illisible signalé, aucun passage « terminé » sur zéro page |
| I140 | CORRIGÉ | même contrôle : une lecture en panne arrête le passage, la page dit « lecture impossible » |
| I141 | CORRIGÉ | même contrôle : tâche non notée, trace dans la console |
| G19 | CORRIGÉ | même contrôle : second essai, puis échec noté |
| I142 | CORRIGÉ | même contrôle : rafale signalée même si le compte saute le seuil |
| I143, I190 | CORRIGÉ | même contrôle : lectures par pages |
| I147 | CORRIGÉ | même contrôle : « non mesuré » au lieu de zéro ; le tableau de bord dit aussi ce qui n'a pas été lu |
| A39, G28 | CORRIGÉ | même contrôle : le résumé de la semaine ne contient plus aucun nom |
| D11, A27 (pilotage) | CORRIGÉ | même contrôle : un code, jamais le message brut |
| A28 | CORRIGÉ | même contrôle |
| A29 | CORRIGÉ | même contrôle |
| F30 | CORRIGÉ dans mes fichiers | même contrôle ; les routes doivent appeler `marquerReponse` (demande au lot 4) |
| D14 (PageSpeed) | CORRIGÉ | `lib/pilotage/psi.ts` : clé dans un en-tête ; vérifié par lecture, aucun appel réel fait (mesure suivante à regarder) |
| I189 | CORRIGÉ | `lib/pilotage/psi.ts` : adresse de secours mapaproperty.lu |
| I191 (pilotage) | CORRIGÉ | `luxembourgIsoDate` partout dans `lib/pilotage` ; `test-etape1b-indexation`, `test-etape1c-google` |
| I194 | CORRIGÉ | `lib/pilotage/bce.ts` : un taux non enregistré n'est plus une réussite ; `test-taux` ; pas d'essai propre à ce cas |
| IA102 (santé) | CORRIGÉ | `app/admin/sante/page.tsx` ; vérifié par lecture |
| IA36 (pilotage), IA86 | CORRIGÉ | `scripts/test-audit-8-coupures.mts` (22 échecs avant, 23 réussites après, pour tout le groupe) |
| IA85 | CORRIGÉ | même contrôle : publication refusée tant que la saisie n'est pas enregistrée, avertissement à la sortie |
| IA87 | CORRIGÉ | même contrôle |
| IA88 | CORRIGÉ | même contrôle : la page est quittée même sans réseau |
| IA98 | CORRIGÉ | même contrôle ; en plus, une erreur ne remet plus à zéro les champs libres de l'article |
| IA99, F37 (compte) | CORRIGÉ | même contrôle |
| IA100, IA101 | CORRIGÉ | même contrôle |
| E12, C16, E30 | CORRIGÉ | `scripts/test-audit-8-medias.mts` (12 échecs avant, 12 réussites après, pour tout le groupe) : un bien ne se supprime plus tant qu'une photo ou sa vidéo est en ligne ; seul son dossier est touché |
| E13 | CORRIGÉ | même contrôle : photo retirée, fichiers effacés par le serveur ; un fichier resté en ligne est dit |
| D32 (photos), C13 (photos et vidéo d'un bien), C20 | CORRIGÉ | même contrôle |
| E33 | CORRIGÉ pour la trace | même contrôle : l'ancienne adresse de la vidéo est gardée au journal ; effacer l'ancien fichier : décision 3 |
| IA8, IA15, IA16, IA93, IA96, D32 (blog et notes) | CORRIGÉ | 8d3b7da |
| I14 | CORRIGÉ | ef9a2df : deux variables déclarées fixes, 440 prix identiques (`scripts/test-vendeurs.mts`) |
| Textes d'aide de la conformité (demande du lot 2) | CORRIGÉ | 3322370, `scripts/test-aide-bo.mts` |
| Console de `lib/admin/connections.ts` (demande du lot 2) | CORRIGÉ | ccaecf6, `scripts/test-etape0-securite.mts` |
| 17 lignes de console avec une erreur brute (demande du lot 6) | CORRIGÉ | 46cc4e7, puis 357b82b pour le contrôle de la FAQ |
| C23 | CORRIGÉ | 803898b |
| `luxDayKey` (demande du lot 6) | CORRIGÉ | 9023933 : appelé nulle part, retiré |
| F38, IA61, IA89 (nouveau mot de passe) | CORRIGÉ | 85208b1, `scripts/test-audit-8-connexion.mts`. Le temps de réponse n'est pas allongé : la page ne donne aucune adresse et demande déjà un lien secret |
| `preparerFetes` (demande du lot 6) | CORRIGÉ | 05f20d8 |
| `biensPubliesAvecContacts` (demande du lot 1) | CORRIGÉ | 4095698 : la panne est dite dans le rapport du matin et sur la page E-mails. L'accueil de l'admin n'appelle pas cette fonction, rien à y montrer |
| Aide du quiz, bouton fermé, distance, H33 (demandes du lot 1) | CORRIGÉ | 638e7d2 |
| B13 | CORRIGÉ | 594536f, `scripts/test-audit-8-pages.mts` |
| I203 (accueil) | CORRIGÉ | fd4b0d7, même contrôle |
| IA48, IA89, I206 (pages) | CORRIGÉ | a577ddb, même contrôle |
| IA57, IA77, E26 (pages villes), D32 (questions, pages villes) | CORRIGÉ | 9987b80, même contrôle |
| D15 | CORRIGÉ | 61e7ebc, même contrôle |
| IA47 (journal) | CORRIGÉ | 26f733f, même contrôle |
| C13 (avis, articles) | CORRIGÉ | 482e745, même contrôle |
| IA11, IA79, IA93, IA97, I124 | CORRIGÉ | 54b03f6, même contrôle |
| E36, C11, A49, D34, I206, IA47, IA48, IA62 (off-market) | CORRIGÉ | 80e7f9f, `scripts/test-audit-8-offmarket-demandes.mts` : 17 échecs avant, 17 réussites après |
| C13 (off-market) | FAUX DÉFAUT en partie | les traces sont déjà dans `offmarket_audit_log` et `workflow_history` ; seule la date de relance n'en laisse pas |
| IA46, IA55, IA78, IA95, IA96 (listes), D32 (off-market) | CORRIGÉ | ecf18ac |
| I207, I208, I209 | CORRIGÉ | c0c3107, `scripts/test-audit-8-documents-dates.mts` : 6 échecs avant, 7 réussites après |
| I205, I98 (activité commerciale) | CORRIGÉ | 2e49654, `scripts/test-audit-8-restes.mts` : 12 échecs avant, 12 réussites après pour tout le groupe |
| IA9, I12 (`Retour.tsx`) | CORRIGÉ | 6e21b32, même contrôle et `scripts/test-retour-admin.mts` ; la règle est contrôlée, pas un vrai navigateur |
| IA2 (page de panne), IA40, IA96 (cartes), I135 | CORRIGÉ | 2645471, même contrôle |
| IA2 (écran d'attente `loading.tsx`) | RESTANT | la page commencerait à partir avant la garde : une session absente recevrait une réponse 200 au lieu d'une redirection |
| I212, I213, I214 | CORRIGÉ | 85ae1cb, même contrôle |
| I215 | CORRIGÉ en partie | 85ae1cb : mandats, contrôles et pièces d'affaire, réseaux, visites et vendeurs suivent le type du code (tsc échoue si une valeur change). RESTANT pour les autres listes : leurs valeurs n'ont pas de type exporté |
| I103, I20 | CORRIGÉ | b5f0e6c : commentaire et table jamais utilisée seulement ; 440 prix identiques, `pnpm test:engine` 16 sur 16 |
| I17 (biens, ventes) | CORRIGÉ | 77d6e1c, eslint. Autres fichiers (`BienSection.tsx`) : lot 1 |
| I122, I177, I179, I188, I193, IA10, IA27, IA41, IA76, IA82, IA94, IA103, IA104, A9, A37, H35, H36, D16 | DOUBLON DE | faits par leur lot : 5e90366, 0af5118, 7d49c34, d66770f, d6ffcf7, 23625f8, 761f15f, 217e83e, d796233 et leurs états |
| I80 | PRÉPARÉ POUR JULIEN | ancien calcul remis par le lot 7 (e2b367d) ; question dans son état |
| C6 | RESTANT | attend l'accord de Julien et un essai réel de la Passkey : un mauvais réglage fermerait tous les exports. Ensuite, remplacer `ExcelExportButton.tsx` par un formulaire avec le code, comme `ExportContacts` |
| E27 | RESTANT | la règle écrite du projet est « photo jamais effacée » (`46_etape1b.sql`) et aucun droit d'effacer n'existe : décision 4 |
| E26 (blog) | RESTANT | l'image d'un article supprimé ou d'une couverture remplacée reste en ligne : décision 5 |
| I211 | RESTANT | rangement de fichiers sans effet visible ; `test-security.ts`, réservé à Julien, lit ces composants et ne peut pas être relancé ici |
| IA105, I27, I210 | RESTANT | couleurs en dur dans environ 60 fichiers, déjà adaptées par `admin-theme.css` ; les changer demande une vérification à l'œil sur chaque thème |
| D8 | RESTANT | `server-only` lève une erreur dans les contrôles, qui chargent ces fichiers hors de Next (même raison qu'aux lots 3, 4 et 5) |
| IA106 | RESTANT | textes d'aide hors de next-intl : exception à écrire dans `AGENTS.md`, à demander à Julien |
| I107 | RESTANT | textes de `tarifs-visite.ts` utilisés aussi par les e-mails et la base |
| I90, I76, I102, I136 | RESTANT | calcul de l'estimation : aucun changement sans l'accord de Julien (décisions 6 à 9) |
| I110 | RESTANT | listes de lieux partagées entre plusieurs lots, à réunir en une fois |
| Textes `import_sum_country_default`, `import_sum_tx_default` | RESTANT | ne servent plus, encore dans les trois fichiers de textes ; sans effet |

## Demandes à un autre lot

- Coordinateur : espaces insécables de `messages/*.json` et mot « Gutachten ». Le lot 8 ne touche plus à ces fichiers depuis 2645471.
- Lot 7, `messages/en.json` : « Market insights,taxation », espace manquant après la virgule.
- Lot 6 : `admin-nav.ts` n'a pas été modifié, `menu-admin-checks.ts` le lit.
- Lot 1, `app/admin/affaires/_components/BienSection.tsx:56` : une désactivation ESLint ne sert plus (seul avertissement restant de l'admin).
- Réglées : IA72 et I133 (966513e), `test-listing` (18a8dc2), règle L des routes publiques, aide des pages leads et mandats (1d24619), I193 (d6ffcf7), `test-etape0-securite`.
- Réglée aussi : texte `erreur_lecture` du lot 5, `scripts/test-avis-actions.mts` 18 sur 18 à la fin.
- Lot 4 (F30) : appeler `marquerReponse(reponse, "robot")` ou `marquerReponse(reponse, "essai")` (`lib/pilotage/form-events.ts`) dans les routes qui répondent 200 à un robot ou à une adresse d'essai, et envelopper `app/api/contact-reveal/route.ts` avec `withFormEvents("contact_reveal", ...)`.

## Décisions de Julien

1. **Avis de valeur pendant une panne de la base (I81, 9f170d2).** Aucun prix ni coefficient n'a changé, et un avis calculé avec des réglages présents est le même qu'avant. Mais l'avis sortait avant et ne sort plus quand la LECTURE de la base échoue, pour une vraie panne, sur l'une de ces tables : `reglages_prix`, `prix_officiels_imports`, `prix_officiels_lignes`, `estimation_avis`.
   - À la réception d'une demande : avant, l'avis était calculé avec les valeurs d'origine, sans vos réglages, puis rangé pour toujours. Maintenant : un second essai, puis rien n'est rangé. La demande est gardée et le client reçoit sa réponse.
   - À l'ouverture de la fiche, si aucun avis n'est déjà rangé (ou s'il est illisible) : avant, un avis avec les valeurs d'origine s'affichait et pouvait être envoyé. Maintenant : « lecture impossible ». Il revient dès que la base répond.
   - Rien ne change si la table des réglages est vide, si le SQL 70 n'est pas lancé, si l'avis est déjà rangé, ni pour le prix montré au client.
   - Question : garder ce refus pendant une panne, ou revenir au calcul avec les valeurs d'origine en le disant à l'écran ? Proposition : garder.
2. **Fourchette saisie à la main (I68, f06f724).** Une fourchette à l'envers (bas plus grand que haut) est maintenant refusée à l'enregistrement. Ce n'est pas un calcul du moteur. Proposition : garder.
3. **Vidéo remplacée (E33).** L'ancien fichier reste en ligne ; son adresse est au journal. Question : l'effacer automatiquement quand aucun autre bien ne l'utilise ? Proposition : oui, une fois votre accord donné.
4. **Photos des pages villes (E27).** Une photo retirée reste en ligne, car la règle écrite est « photo jamais effacée ». Question : autoriser l'effacement ? Proposition : oui, le SQL 86 serait alors écrit.
5. **Images du blog (E26).** Même question pour l'image d'un article supprimé ou remplacée. Même proposition.
6. **Poids de l'estimation (I103).** 70 % Observatoire et 30 % ventes comparables sont en service, mais le code les marque encore « à valider ». Les validez-vous ? Rien n'a été changé.
7. **Page interne des méthodes (I102).** Elle montre d'autres chiffres que le calcul, une confiance fixe de 75 et la date « mai 2026 ». Proposition : montrer les vraies valeurs du calcul.
8. **Confiance affichée (I76).** Elle ne baisse pas quand une lecture (loyers, ventes) échoue. Proposition : la baisser.
9. **Barèmes à revoir ou à confirmer (I90, I136).** Le prix du parking, et le taux de 9 % appliqué d'un coup au-delà de 150 000. Rien n'a été changé.
10. **Aide de l'admin (IA106).** Garder ses textes français dans `lib/admin/aide` et écrire l'exception dans `AGENTS.md` ? Proposition : oui.

## Refus et écarts

- Pilotage : les textes de ce groupe ont été emportés par le commit d'un autre lot (`messages/*.json` est commun). L'essai « D11, A27 » appelait mal la tâche de nuit (horloge oubliée) : essai réparé après la correction, pas affaibli.
- Deux commandes ont relié `git ls-files` à une autre commande git, sans utilité ni effet.
- Les essais IA39 ont été écrits après la correction, pas avant.
- Une commande contenait un `git grep`, interdit par la consigne. Il visait un fichier inexistant et n'a rien rendu.
- `scripts/test-etape1-connexions.mts` a été lancé avant d'être lu. Relu ensuite : fausse base, sans réseau ni clés.
- Sept contrôles existants ont été lancés avant d'être lus. Relus ensuite : aucun n'ouvre le réseau ni un fichier de clés.
- Autres commandes inutiles, sans effet : `git grep --version` et `--help`, un `git status` relié à `git stripspace`, un `git check-ignore`, des contrôles enchaînés dans une boucle avec leurs sorties dans le dossier temporaire.
- 638e7d2 et le rapport du matin n'ont pas eu d'essai écrit avant la correction.
- Le commit 2e49654 contient l'essai de tout le dernier groupe : il ne passe en entier qu'à partir de 85ae1cb.
- Aucun refus de permission. `pnpm` affiche « EPERM » sur `.npmrc` : lecture interdite, non réessayée, sans effet.
- Aucun serveur, aucun build, aucun navigateur ouvert.
