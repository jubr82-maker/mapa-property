# Chantier 2A : bilan

Branche `chantier2a-20261209`, préparée la nuit du 9 décembre 2026. Rien n'a été poussé ni mis en ligne. Aucune commande SQL n'a été lancée sur Supabase, et aucune variable d'environnement n'a été modifiée. Aucun écran n'a été construit.

## 1. Ce qui est fait, phase par phase

**Phase 0, sauvegarde.** Fait.
- Les modèles non suivis sont commités (« Ajout des modèles de conformité et documents existants »).
- Le tag `avant-chantier2a-20261209` est posé.
- Le bundle `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-chantier2a-20261209.bundle` est créé et vérifié (historique complet).
- Écart : la branche a été créée juste avant ce premier commit, et non juste après. Le commit est donc sur `chantier2a-20261209`, pas sur `etape1d-20261209`. C'est sans effet pratique, car le tag et le bundle le contiennent.

**Phase 1, inventaire.** Fait : `docs/chantier2a/inventaire.md`.
- Il n'existait aucune conformité en service, et rien de Verifex.
- Tous les envois vers une IA passent par `lib/claude/client.ts`. Il n'y a plus de Mistral.
- Le fichier 09 de Julien est absent du projet.

**Phase 2, SQL 49.** Fait : `supabase/sql/49_crm_conformite.sql`.
- Le fichier est rejouable et se termine par un tableau de contrôle, avec une ligne OK ou ERREUR par point.
- Il crée les 20 tables, avec les règles d'accès admin partout.
- Les alertes sont réservées au responsable et au suppléant.
- Les références C, B, A, KYC et AL sont attribuées sans trou ni doublon et ne se modifient jamais.
- La référence B est ajoutée aux biens existants.
- Le journal ne peut pas être modifié.
- Les envois ne peuvent aller que vers l'adresse de Julien.
- La base refuse tout nom en clair dans les champs personnels.
- Les colonnes des registres ont été déduites des modèles 04 à 07, faute du fichier 09. Elles sont à comparer avec ce fichier.

**Phase 3, logique serveur.** Fait : `lib/conformite/`.
- Chaque champ personnel est chiffré avec son propre contexte.
- Les empreintes du téléphone et de l'e-mail servent à trouver les doublons sans déchiffrer.
- Risque proposé : un seul « oui » donne le risque élevé. Revue à 2 ans, 1 an ou 6 mois.
- Règle du seuil : la vente toujours, la location dès 10 000 € par mois.
- Règle de blocage, avec les raisons en français simple et des références seulement. Elle est appliquée par l'action `changerStatutAffaireAction` : passer une affaire à compromis, bail ou acte signé est refusé tant qu'une raison reste.
- Le filtrage doit être refait avant l'acte s'il a plus de 30 jours.
- `versIA()` est une liste blanche, branchée sur :
  - Elena ;
  - la recherche ;
  - les deux traductions ;
  - l'import d'annonce (e-mails et téléphones masqués avant l'envoi ; l'adresse, la commune, les dates et les prix restent pour la reconnaissance) ;
  - une dernière barrière sur tout appel à Claude.

**Phase 4, sanctions.** Fait : `lib/conformite/sanctions/`.
- Lecteurs des fichiers XML de l'Union européenne et des Nations unies, aux adresses exactes données.
- Rien n'a été téléchargé. Les tests utilisent deux fichiers fabriqués, `scripts/exemples/exemple-liste-*.xml`.
- Le User-Agent est neutre et ne contient aucun nom.
- Recherche par nom normalisé, avec un seuil réglable (`conformite_reglages.seuil_ressemblance`, 0,85). Chaque recherche est enregistrée dans `kyc_filtrages` avec la version de la liste. Le nom ne quitte jamais le serveur.
- La route de mise à jour est protégée par un secret, sans planification.
- Personne politiquement exposée : réponse du client, case « contrôle fait » et dépôt de la preuve PDF (chiffrée), avec l'action `enregistrerControlePpeAction`.

**Phase 5, documents.** Fait : `lib/conformite/documents/`.
- Les PDF et les fichiers Word sont en A4, avec le logo centré en haut, le filet cuivre et le pied de page « MAPA PROPERTY, une marque de MAPA Synergy Sàrl » suivi de la ligne légale. Aucune bannière « à remplir ».
- Questionnaire personne physique : PDF à remplir (champs et cases à cocher) et Word.
- Questionnaire société : PDF et Word, avec les deux tableaux ajoutés.
  - Dirigeants : nom, fonction, pouvoir de signature en cases à cocher.
  - Bénéficiaires effectifs : nom, pourcentage, type de contrôle en cases à cocher.
- Liste des pièces selon le rôle, le type de client, le prêt et la présence d'un mandataire.
- Notice au nom du client, avec la date de remise et la phrase « [PHRASE SUR L'HÉBERGEMENT À VALIDER APRÈS LE CHOIX DE L'HÉBERGEUR] ».
- Pré-remplissage depuis le CRM. Pour le bien, seule la commune est connue.
- Noms de fichiers conformes à la demande.
- Dossier interne (modèle 04) avec le numéro de la pièce et sa date d'expiration.
- Exemples avec des données inventées dans `docs/chantier2a/exemples/`. Je n'ai pas pu les regarder en image cette nuit : à ouvrir pour juger la mise en page.

**Phase 6, mail.** Fait : `lib/conformite/mail.ts` et l'action `envoyerDocumentsClientAction`.
- Le destinataire est figé sur J.Brebion@mapagroup.org et vérifié deux fois. Toute autre adresse est refusée, test à l'appui. La base le refuse aussi.
- L'objet est adapté au rôle et au type d'affaire, sur le modèle « Votre achat à Dudelange : les documents à compléter ».
- Le texte est au vouvoiement :
  - il explique pourquoi la loi demande ces documents ;
  - il donne la liste numérotée des pièces jointes ;
  - il propose le questionnaire en PDF à remplir sur ordinateur ou sur téléphone, ou en Word ;
  - il indique la date de retour, soit le compromis moins 2 jours ;
  - il parle de confidentialité et de conservation pendant cinq ans ;
  - il invite à appeler ;
  - il est signé « Julien Brebion, MAPA Property ».
- Chaque envoi laisse une ligne dans `envois_documents_client`.
- Le texte du mail n'existe qu'en français.

**Phase 7, export AED.** Fait : `app/api/admin/conformite/export-aed`, POST seulement.
- Dix onglets, aux noms et dans l'ordre du fichier 09 : Dossiers, Bénéficiaires effectifs, Filtrage, Vigilance renforcée, Demandes des autorités, Formations, Contrôles internes, Incidents données, Reprise depuis 2024, Veille réglementaire.
- Les colonnes sont déduites des modèles 04 à 07 et sont à comparer avec le fichier 09.
- Les dossiers clients n'apparaissent que par leurs références, jamais par un nom.
- Triple vérification : session admin, code à 6 chiffres saisi il y a moins de 10 minutes (action `reverifierCodeAction`), Passkey.
- Un identifiant unique est caché dans les propriétés du fichier. Il n'y a aucun filigrane.
- Chaque export et chaque refus laisse une ligne dans le journal de conformité et dans le journal de sécurité.
- Le registre des alertes n'est pas exporté : il est réservé aux deux responsables et n'est pas dans le fichier 09.

**Phase 8, vérifications.**
- Tests du chantier : 9 fichiers, tous réussis.
- Typecheck : réussi.
- Lint : aucune erreur dans les fichiers du chantier. Les erreurs qui restent sont anciennes, dans des fichiers que je n'ai pas touchés.
- Tests d'attaque côté code : réussis.
  - Aucune page publique ne touche la conformité.
  - L'admin est vérifié en premier partout.
  - Une alerte n'est lisible que par les deux responsables.
  - Aucune donnée personnelle ne part vers l'IA, vérifié sur 25 personnes inventées.
- Pas fait : la compilation du site (`pnpm build`), qui ne peut pas tourner dans mon environnement. À lancer par Julien.

**Phase 9, agent neutre.**
- Il a vérifié chaque point de la demande et en a relevé 12 partiels ou non faits. Les points 1, 2, 4, 5, 7, 8, 11 et 12 sont corrigés. Le 3 (nom de la Passkey dans la session) et le 6 (colonnes du fichier 09) ne se vérifient qu'avec une vraie connexion ou avec le fichier 09 : ils sont à la section 3. Les points 9 et 10 sont notés dans ce bilan.
- Il a ensuite fait sa revérification unique. Son résultat est en section 7.

## 2. Fichiers SQL à lancer par Julien, dans l'ordre

1. **`supabase/sql/49_crm_conformite.sql`** : le coller en entier, puis Run.
   - Attendu : un seul tableau, où chaque ligne affiche OK.
   - Puis, une fois, renseigner l'adresse de Frédéric avec la requête « APRES EXECUTION » en fin de fichier. Son adresse doit aussi être ajoutée à `lib/admin/admin-emails.ts`, sinon la base la refuse.
2. **`supabase/sql/49b_test_attaque_conformite.sql`** : à lancer après le 49.
   - Attendu : un message d'erreur volontaire « FIN DU TEST (tout est annulé) », qui liste les points 1 à 8, tous à OK.
   - Ce message annule tout : rien n'est gardé dans la base.

## 3. Ce qui reste à faire par Julien

- **TRADUCTION À VALIDER** : anglais (`lib/conformite/documents/textes-en.ts`) et allemand (`textes-de.ts`). Tant qu'elles ne sont pas validées, aucun document dans ces langues ne peut partir. Après relecture :
  `UPDATE public.conformite_reglages SET traduction_en_validee = true WHERE id = 1;` (même chose avec `traduction_de_validee`).
- **Phrase sur l'hébergement** dans la notice : à écrire une fois l'hébergeur choisi, dans les trois fichiers `textes-*.ts` (clé `hebergement`).
- **Mise à jour quotidienne des sanctions** : la tâche planifiée du futur hébergeur doit appeler, une fois par jour :
  `GET https://mapaproperty.lu/api/cron/sanctions`
  avec l'en-tête `Authorization: Bearer <CRON_SECRET>`. Il faut la même valeur de CRON_SECRET que pour les autres tâches. Durée possible jusqu'à 5 minutes. La première fois, vérifier que les deux listes se chargent (réponse `ok: true`).
- **Compilation** : `! pnpm build`.
- **Passkey dans l'export** : je n'ai pas pu vérifier sur une vraie session le nom exact que Supabase donne à une connexion par Passkey (« passkey », « webauthn » ou « mfa/webauthn » sont acceptés). Il faut faire un essai d'export après une connexion par Passkey et la nouvelle saisie du code. S'il est refusé avec `passkey_absente`, il faudra ajuster `METHODES_PASSKEY` dans `lib/conformite/acces.ts`.
- **Fichier 09** : le mettre dans le projet pour comparer les colonnes des registres et de l'export.
- **Installation imprévue de 23:26.** Pendant le contrôle neutre, une installation a modifié `package.json` (exceljs `^4.4.0` devenu `4.4.0`), `package-lock.json`, `pnpm-lock.yaml` et `node_modules`. tsx est passé de 4.23.15 à 4.22.0. Je ne l'ai pas lancée et je n'ai pas commité ces trois fichiers : ils restent modifiés dans le dossier, à garder ou à annuler par Julien. Les tests du chantier passent dans les deux cas.
- **Import d'annonce** : le texte collé part maintenant vers Claude sans les e-mails ni les téléphones. Le reste est inchangé.

## 4. Commits (un par phase)

- `4b9841e` Ajout des modèles de conformité et documents existants
- `22ba815` Phase 1 : inventaire
- `fb2b04c` Phase 2 : SQL 49
- `929aee8` Phase 3 : logique serveur, versIA
- `3684e25` Phase 4 : listes de sanctions, PPE
- `73f9a6a` Phase 5 : documents client
- `1291546` Phase 6 : mail à Julien seulement
- `11f84fb` Phase 7 : export AED
- `f25cad7` Phase 8 : vérifications et tests d'attaque
- `b4681bf` Corrections après le contrôle neutre
- (dernier commit) Correction de l'import d'annonce et bilan

## 5. Tests en échec sans lien avec le chantier

- `scripts/test-luxembourg-communes.mjs` et `scripts/test-property-types.mjs` : ils ne peuvent pas tourner dans mon environnement (relance de tsx refusée).
- `scripts/seo/test-person.mts` : il lit une ancienne compilation du site à laquelle il manque une page. Il passera après `pnpm build`.

## 6. Écrans nécessaires au chantier 2B (non construits)

1. Liste des contacts, avec recherche par référence et signalement des doublons.
2. Fiche contact : identité déchiffrée à l'ouverture (avec journal), langue, source.
3. Liste des affaires, avec un indicateur « signature possible ou bloquée ».
4. Fiche affaire : bien, parties et rôles, prix, date du compromis, notaire, statut, avec les raisons du blocage affichées.
5. Ajout d'une partie : contact existant ou nouveau, rôle, société représentée, prêt.
6. Dossier de conformité, parties A à H : états, pièce d'identité, signaux, risque proposé et retenu, justification, vigilance renforcée, décision et validation.
7. Pièces du dossier : dépôt chiffré, statut reçue, manquante ou sans objet, ouverture journalisée.
8. Bénéficiaires effectifs d'une société.
9. Filtrage : lancement de la recherche sur les sanctions, résultat à examiner, faux positif ou confirmé ; contrôle PPE avec dépôt de la preuve PDF.
10. Rappels : filtrages de plus de 30 jours avant l'acte, revues à venir, pièces d'identité qui expirent.
11. Envoi des documents client : choix de la partie et de la langue, aperçu des pièces jointes, envoi à Julien.
12. Alertes internes, réservées aux deux responsables : liste, fiche, décision et goAML.
13. Registres : formations, contrôles internes, demandes des autorités, incidents, veille, reprise depuis 2024.
14. Réglages de la conformité : nomination, goAML, politique, évaluation des risques, validation des traductions, seuil de ressemblance.
15. Export AED : nouvelle saisie du code, Passkey, téléchargement.
16. Journal des accès à la conformité, en lecture seule.
17. État des listes de sanctions : version, date, nombre d'entrées, dernière mise à jour.

Tous les textes de ces écrans devront passer par next-intl. Les raisons de blocage, les motifs de doublon et les libellés des listes sont aujourd'hui en français dans `lib/conformite` : il faudra les traduire au 2B.

## 7. Revérification de l'agent neutre

Une seule revérification, sur le commit `b4681bf`.

- **Fait** :
  - Export sur les dix onglets du fichier 09.
  - Règle de blocage appliquée par le site. Il n'y a pas de garde dans la base : une modification directe en base reste possible.
  - Listes fermées alignées. Les cases du type de contrôle couvrent capital, droits de vote et autre contrôle. Les deux autres codes de la liste (capital et votes, dirigeant principal retenu) sont des cas d'analyse interne, pas des réponses du client.
  - Notice corrigée.
  - Mail corrigé.
  - Avertissements de lint corrigés.
  - Action serveur PPE.
- **Pas fait, impossible cette nuit** :
  - Triple vérification sur une vraie session Passkey (voir section 3).
  - Colonnes du fichier 09, absent du projet.
  - Commit des modèles avant la branche : il ne peut plus être corrigé après coup.
  - Compilation et lancement des SQL : à faire par Julien.
- **Régression trouvée, puis corrigée** : le masquage de l'import d'annonce effaçait l'adresse, la commune et une date de disponibilité.
  - Il ne masque plus que les e-mails et les téléphones (`texteAnnonceVersIA`).
  - Un test le prouve sur une annonce avec adresse, date et prix.
- **Installation de 23:26** : l'agent répond qu'il n'a lancé aucune installation. Il n'a utilisé que node, tsc et eslint déjà présents. Le changement d'exceljs dans `package.json` (`^4.4.0` devenu `4.4.0`) et le fichier pnpm-lock.yaml touché ressemblent à une commande pnpm lancée à la main. L'origine reste inconnue.

## Copier ce bilan

Dans Terminal.app :

```
cat ~/Projects-Claude/mapa-property-nextjs/docs/chantier2a/bilan.md | pbcopy
```
