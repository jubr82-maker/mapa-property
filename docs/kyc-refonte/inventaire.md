# Refonte KYC : étape 1 sur 5, inventaire

23 décembre 2026. Branche `chantier2b-20261210`. Sauvegarde avant travail : tag `avant-kyc-etape1-20261223` et `~/Projects-Claude/sauvegardes/avant-kyc-etape1-20261223.bundle`.

Ce document dit, pour chaque question du nouveau parcours, où la réponse est déjà lue et enregistrée, ce qui manque, et prouve qu'aucune réponse déjà saisie ne sera perdue. Il a été établi en lisant **seulement le code et les fichiers SQL du dépôt**. Aucune donnée réelle n'a été lue ni comptée, aucun SQL n'a été exécuté, aucun fichier de l'application n'a été modifié.

**Où est le schéma.** Les tables de conformité ne sont pas dans `supabase/migrations` (ce dossier ne contient rien sur le KYC). Elles sont créées par les fichiers `supabase/sql/49_crm_conformite.sql` à `60_emails_crm.sql`, qui ont servi de référence (lecture seule). Les numéros « SQL 49 », « SQL 54 »... renvoient à ces fichiers.

## Abréviations

- **P** : le client est une personne ; **S** : une société.
- **ACH** : rôle Acquéreur ou Locataire ; **VEN** : rôle Vendeur ou Bailleur.
- **Dossier** : table `kyc_dossiers` (un dossier par partie d'une affaire, référence `KYC-AAAA-NNNN`).
- **Fiche** : la fiche du contact, table `crm_contacts`. Beaucoup de champs d'identité sont dans **une seule colonne chiffrée**, `crm_contacts.fiche_complete` (texte « f1: », contenu JSON décrit par le type `FicheComplete` de `lib/crm/fiche.ts`). Les écrire ne demande donc aucun SQL : seulement le code.
- **Pièces** : table `kyc_pieces` (une ligne par dossier et par type de pièce ; statut `recue` / `manque` / `sans_objet`, fichier chiffré facultatif).
- **Écran dossier** : `/admin/conformite/dossiers/[ref]` (`DossierView.tsx` + `DossierFormulaires.tsx`, actions `app/admin/conformite/dossiers/actions.ts`, moteur `lib/conformite/ecrans/dossier.ts`).
- **Fiche KYC** : `/admin/contacts/[ref]/kyc/[etape]` (`KycView.tsx`, moteur `lib/crm/kyc4.ts`, lecture et actions `lib/crm/kyc4-serveur.ts`). Elle n'écrit presque rien elle-même : ses boutons renvoient vers le formulaire du contact (`/admin/contacts/[ref]/modifier#champ-...`) ou vers une partie de l'écran dossier (`#kyc-A` à `#kyc-H`).
- **Formulaire contact** : `/admin/contacts/[ref]/modifier` (enregistrement par `enregistrerContact`, `lib/crm/contacts.ts`).

## Verdicts : résumé

| Verdict | Nombre | Questions |
|---|---|---|
| Existe telle quelle | 6 | prix, rencontre, fiche, piece, expiration, signaux |
| Existe mais valeurs à faire correspondre | 18 | role, forme, pouvoirs, original, domicile, profession (valeur Investisseur à ajouter, code seulement), rcs, statuts, rbe, ube, filtrage, presse, justif, compte, titre, recoit, vr (2 choix sur 4 manquent en base, voir 4.1), decision |
| Manque | 2 | pourautrui, financement |

Manquent aussi, en dehors des questions : le statut « en attente » par question, une trace « niveau calculé automatiquement / retenu à la main », et deux choix de la vigilance renforcée (voir la liste finale).

---

## 1. Les questions, partie par partie

### A. La partie et l'opération

| Question | Où c'est rangé aujourd'hui | Type et valeurs permises | Écran actuel qui la remplit | Verdict et correspondance |
|---|---|---|---|---|
| **role** | `crm_parties.role` (une partie = un contact dans une affaire) | domaine `crm_role` : `vendeur`, `acquereur`, `bailleur`, `locataire`, `mandataire` | Fiche de l'affaire, ajout d'une partie (`/admin/affaires/[ref]`) ; repris en lecture par le dossier | **À faire correspondre.** Acquéreur = `acquereur`, Vendeur = `vendeur`, Bailleur = `bailleur`, Locataire = `locataire`. La valeur `mandataire` n'existe pas dans la maquette : un dossier existant de rôle `mandataire` s'affiche dans « Autres informations » et répond Oui à **pourautrui**. Rôle du contact côté CRM (`crm_contacts.roles` : `acheteur`, `investisseur`...) : sert seulement de repli quand il n'y a pas d'affaire. |
| **forme** | `crm_contacts.type_contact` ; une personne qui représente une société a aussi `crm_parties.societe_representee_id` | domaine `crm_type_contact` : `personne_physique`, `societe` | Formulaire contact (création) | **À faire correspondre.** Une personne = `personne_physique`, Une société = `societe`. Le dossier traite déjà une personne qui représente une société comme S (`est_societe`, `chargerEcranDossier`). |
| **prix** | `crm_affaires.prix` | `NUMERIC(14,2)`, ≥ 0 ; contrainte `crm_affaires_seuil_location` (location ≥ 10 000 € si `location_10000_plus`, < 10 000 € si `location_inferieure`) | Fiche de l'affaire | **Existe telle quelle.** Montant en euros. Pour une location, c'est le loyer mensuel (il décide si la partie E s'applique au locataire). |
| **rencontre** | `kyc_dossiers.mode_rencontre` | domaine `kyc_mode_rencontre` : `en_personne`, `a_distance` | Écran dossier, partie A (`ChoixPuces champ="mode_rencontre"`) | **Existe telle quelle.** En personne = `en_personne`, À distance = `a_distance`. |
| **pourautrui** | Aucune colonne. Seul indice : rôle `mandataire` ou pièce `procuration_mandataire` | | Aucun | **Manque.** Proposé : `kyc_dossiers.pour_autrui BOOLEAN` (Oui = `true`, Non, pour elle-même = `false`). |
| **pouvoirs** (si pourautrui = Oui ou S) | Pièces : `procuration_mandataire` (P qui agit pour autrui) ; `pouvoir_signataire` (S) | statut `recue` / `manque` / `sans_objet` ; fichier chiffré facultatif | Écran dossier, partie B (`PieceStatutDepot`) | **À faire correspondre.** Oui, déposé = pièce `recue` avec fichier ; Non (document joint) = pièce `manque`. P : type `procuration_mandataire` ; S : type `pouvoir_signataire`. |

### B. Identité vérifiée

| Question | Où c'est rangé aujourd'hui | Type et valeurs permises | Écran actuel | Verdict et correspondance |
|---|---|---|---|---|
| **fiche** (P) | `crm_contacts` : `nom`, `prenom` (chiffrés), `adresse_rue`, `adresse_code_postal`, `adresse_ville`, `adresse_pays` (SQL 53) ; dans `fiche_complete` : `nom_naissance`, `prenoms`, `date_naissance`, `ville_naissance`, `pays_naissance`, `nationalites` | textes chiffrés ; pays en code ISO ; dates AAAA-MM-JJ | Formulaire contact ; la fiche KYC étape 1 section A montre ce qui manque (`champsManquants`) | **Existe telle quelle** (lecture et renvoi vers le formulaire contact pour corriger). |
| **piece** (P) | **Deux endroits** : `fiche_complete.piece_type` (fiche) et `kyc_dossiers.piece_type` (dossier) ; numéro : `fiche_complete.piece_numero` et `kyc_dossiers.piece_numero` (chiffré) ; pays : `fiche_complete.piece_pays` | `carte_identite`, `passeport`, `titre_sejour` (même liste des deux côtés) | Fiche : formulaire contact `#champ-piece`. Dossier : partie B (`PieceIdentiteForm`) | **Existe telle quelle.** Passeport = `passeport`, Carte d'identité = `carte_identite`, Titre de séjour = `titre_sejour`. Doublon : voir section 2.5. |
| **original** (P) | `kyc_dossiers.piece_vue_original_le` (SQL 50) | date ou vide | Écran dossier, partie B (`PieceVueOriginalForm`) | **À faire correspondre.** Oui, en sa présence = date du jour enregistrée ; Pas encore = vide, avec une ligne « en attente » (sinon on ne distingue pas « Pas encore » de « pas répondu »). Si rencontre = À distance, la fiche KYC demande à la place une copie certifiée (pièce `piece_identite` reçue) : règle à garder. |
| **expiration** (P) | **Deux endroits** : `fiche_complete.piece_expiration` et `kyc_dossiers.piece_expiration` (chiffré) | date AAAA-MM-JJ | Formulaire contact ; écran dossier partie B | **Existe telle quelle.** Alerte 60 jours avant (`etatPieceIdentite`, `lignePiece`). |
| **domicile** (P) | Pièce `justificatif_domicile` | statut + fichier | Écran dossier, partie B | **À faire correspondre.** Oui, déposé = `recue` avec fichier ; Non = `manque`. « Moins de 3 mois » n'est vérifié nulle part : à afficher comme consigne, la date de réception (`date_reception`) est déjà gardée. |
| **profession** (P) | `fiche_complete.secteur` (liste fermée) et `fiche_complete.profession` (texte libre) | `SECTEURS` : `salarie_prive`, `fonction_publique`, `independant`, `profession_liberale`, `dirigeant`, `retraite`, `etudiant`, `sans_activite`, `immobilier`, `finance`, `autre` | Formulaire contact `#champ-profession` | **À faire correspondre.** Salarié = `salarie_prive` ou `fonction_publique` ; Indépendant ou dirigeant = `independant`, `profession_liberale` ou `dirigeant` ; Retraité = `retraite` ; Sans activité = `sans_activite` (et `etudiant`) ; **Investisseur : aucune valeur**, proposé : ajouter le code `investisseur` à `SECTEURS` (code seulement, la colonne est chiffrée, aucun SQL). Les valeurs `immobilier`, `finance`, `autre` déjà saisies restent affichées telles quelles et ne sont jamais réécrites. |
| **rcs** (S) | Pièce `extrait_rcs` ; numéro et pays dans `fiche_complete.rcs_numero`, `rcs_pays` | statut + fichier | Écran dossier, partie B (sociétés) ; formulaire contact `#champ-rcs` | **À faire correspondre.** Oui, déposé = pièce `extrait_rcs` `recue` avec fichier ; Non = `manque`. |
| **statuts** (S) | Pièce `statuts_coordonnes` | statut + fichier | Écran dossier, partie B (sociétés) | **À faire correspondre.** Oui, déposés = `recue` avec fichier ; Non = `manque`. |

### C. Bénéficiaires effectifs

| Question | Où c'est rangé aujourd'hui | Type et valeurs permises | Écran actuel | Verdict et correspondance |
|---|---|---|---|---|
| **rbe** (S) | **Trois endroits** : 1) fichier sur le contact société `crm_contacts.rbe_fichier_chemin`, `rbe_fichier_type`, `rbe_depose_le` (SQL 54) ; 2) pièce `extrait_rbe` du dossier ; 3) par bénéficiaire `kyc_beneficiaires.rbe_extrait_depose` + `rbe_date`. Comparaison avec le registre : `crm_controles_manuels` contrôle `rbe_comparaison` (fiche) et `kyc_beneficiaires.conforme_rbe` (dossier) | booléens, dates, fichier chiffré | Fiche contact, panneau Contrôles (dépôt RBE, `app/admin/contacts/controles-actions.ts`) ; écran dossier partie B (pièce `extrait_rbe`) et partie C (`BeneficiaireForm`) ; fiche KYC étape 1 section C (boutons Identique / Différent) | **À faire correspondre.** Oui, déposé = fichier présent (source à fixer, voir 2.5) ; Non = absent. |
| **ube** (S) | Pièce `identite_beneficiaire` (type existant mais **absent de la liste de l'écran** `PIECES_ECRAN`) ; par bénéficiaire `kyc_beneficiaires.identite_verifiee` ; pour chaque personne liée, la fiche KYC regarde si sa propre pièce d'identité est saisie | booléens, statut de pièce | Écran dossier partie C (`identite_verifiee` dans `BeneficiaireForm`) ; fiche KYC étape 1 section C | **À faire correspondre.** Oui, toutes = chaque ligne `kyc_beneficiaires` a `identite_verifiee = true` (et pièce `identite_beneficiaire` reçue si on garde le document) ; Pas encore = au moins une à `false`, avec ligne « en attente ». |

### D. Filtrage

| Question | Où c'est rangé aujourd'hui | Type et valeurs permises | Écran actuel | Verdict et correspondance |
|---|---|---|---|---|
| **filtrage** (action) | Sanctions : `kyc_filtrages` (sources `sanctions_ue`, `sanctions_onu`, une ligne datée par liste et par personne, version de la liste, score) ; côté fiche : `crm_controles` (lignes JSON) et `crm_sanctions_revues` (Ce n'est pas lui / C'est lui). PPE : `kyc_dossiers.ppe_reponse`, `ppe_reponse_detail`, `ppe_controle_fait`, `ppe_preuve_chemin` + ligne `kyc_filtrages` source `ppe` ; côté fiche : `fiche_complete.ppe_reponse` | résultat `aucune_correspondance` / `a_examiner` / `confirmee` ; revue `faux_positif` / `confirme` | Écran dossier partie D (`LancerFiltrage`, `RevueFiltrage`, `PpeForm`) ; fiche KYC étape 2 « Lancer les contrôles » (`lancerTout` : contrôles du contact **puis** filtrage du dossier, même moteur `sanctionsDe`) | **À faire correspondre.** Le bouton du parcours appelle `lancerTout` (client, société, signataires et bénéficiaires effectifs : `personnesAFiltrer`). **Attention :** les listes UE et ONU ne contiennent pas les personnes politiquement exposées. Le contrôle PPE reste manuel : réponse du client + recherche + preuve PDF obligatoire (contrainte de base `kyc_dossiers_ppe_preuve`). Voir décision 5. |
| **presse** | **Deux endroits** : `crm_controles_manuels` contrôle `presse` (fiche, `rien_trouve` / `a_signaler`) et `kyc_filtrages` source `presse_defavorable` (dossier, avec date) | voir colonne précédente | Fiche KYC étape 2 (« Rien de négatif ») ; écran dossier partie D (`FiltrageManuelForm`) | **À faire correspondre.** Oui, rien trouvé = `rien_trouve` / `aucune_correspondance` ; Oui, quelque chose trouvé = `a_signaler` / `a_examiner`. |

### E. Origine des fonds ou du bien

| Question | Où c'est rangé aujourd'hui | Type et valeurs permises | Écran actuel | Verdict et correspondance |
|---|---|---|---|---|
| **financement** (ACH) | Rien d'équivalent. Proches : `fiche_complete.origine_fonds` (`epargne`, `vente_bien`, `pret_bancaire`, `heritage_donation`, `revenus_activite`, `autre`), `fiche_complete.mode_paiement` (`virement_compte_client`, `pret_bancaire`, `virement_tiers`, `pret_particulier`, `especes`, `crypto_actifs`), `crm_parties.avec_pret` | | Formulaire contact `#champ-origine-fonds` | **Manque.** La maquette demande **comment** l'achat est payé, ce qui n'est ni l'origine du patrimoine ni le mode de paiement. Proposé : `kyc_dossiers.financement` avec `pret_bancaire`, `fonds_propres`, `pret_societe`, `vente_bien`, `mixte`. Les champs `origine_fonds` et `mode_paiement` existants restent visibles et modifiables (« Autres informations ») ; `mode_paiement` garde son rôle de signal d'alerte. |
| **justif** (ACH) | Pièces `PIECES_ORIGINE_FONDS` : `questionnaire_client`, `preuve_fonds_propres`, `accord_pret`, `origine_apport`, `identite_payeur_tiers`, `justificatifs_revenus` | statut + fichier | Écran dossier partie E (seulement `questionnaire_client`, `preuve_fonds_propres`, `accord_pret`, `justificatifs_revenus` ont un bouton de dépôt) | **À faire correspondre.** Oui, déposé = toutes les pièces demandées pour ce financement sont `recue` avec fichier ; Non = au moins une `manque`. Pièces demandées selon financement : Prêt bancaire = `accord_pret` ; Fonds propres = `preuve_fonds_propres` ; Prêt d'une société = `origine_apport` + `identite_payeur_tiers` ; Vente d'un autre bien = `origine_apport` ; Mixte = l'union des pièces concernées. Table de correspondance à valider à l'étape 2. |
| **compte** (ACH) | `kyc_dossiers.e_compte_payeur_au_nom` (SQL 50) ; si Non : `compte_titulaire` et `compte_raison` (chiffrés, SQL 55) | booléen ; titulaire 2 à 200 caractères, raison 3 à 500 | Écran dossier partie E (`CompteForm`) | **À faire correspondre.** Oui = `true` ; Non = `false` **et** deux sous-questions obligatoires (titulaire, raison : `validerCompte`). Aujourd'hui refusé pour un locataire de moins de 10 000 € par mois (`champCompteDuRole`) : voir décision 4. |
| **titre** (VEN) | Pièce `titre_propriete` (type existant, **pas de bouton sur l'écran** : absent de `PIECES_ECRAN`, mais `deposerPiece` l'accepte) | statut + fichier | Aucun | **À faire correspondre.** Oui, déposé = `recue` avec fichier ; Non = `manque`. |
| **recoit** (VEN) | `kyc_dossiers.compte_recoit_au_nom` (SQL 55) ; si Non : `compte_titulaire`, `compte_raison` | booléen | Écran dossier partie E, vendeur seulement | **À faire correspondre.** Oui = `true` ; Non = `false` + titulaire et raison. Aujourd'hui **refusé pour un bailleur** (`champCompteDuRole` ne connaît que `vendeur`). Pièce liée pour un bailleur : `compte_reception_loyers`. Voir décision 4. |

### F. Niveau de risque

| Question | Où c'est rangé aujourd'hui | Type et valeurs permises | Écran actuel | Verdict et correspondance |
|---|---|---|---|---|
| **signaux** (8) | `kyc_dossiers.signal_ppe`, `signal_pays_haut_risque`, `signal_information_defavorable`, `signal_montage_complexe`, `signal_jamais_rencontre`, `signal_paiement_tiers`, `signal_prix_anormal`, `signal_financement_incoherent` | booléen ; vide = pas encore répondu | Écran dossier partie F (`OuiNonPuces`) ; `signal_paiement_tiers` aussi en partie E | **Existe telle quelle.** Oui = `true`, Non = `false`. Niveau calculé : `niveau_risque` (`faible` / `moyen` / `eleve`), avec `justification_risque` et `prochaine_revue`. Le calcul de la maquette est déjà celui de `niveauRisquePropose` (`lib/conformite/regles.ts`) : Élevé dès un Oui, Faible quand les 8 sont Non. Ce sont les règles d'enregistrement qui gênent : voir 2.3. |

### G. Vigilance renforcée (seulement si risque Élevé)

| Question | Où c'est rangé aujourd'hui | Type et valeurs permises | Écran actuel | Verdict et correspondance |
|---|---|---|---|---|
| **vr** (plusieurs choix) | `kyc_dossiers.vr_origine_patrimoine`, `vr_justificatifs_supplementaires`, `vr_raison_economique`, `vr_accord_gerant` + `vr_accord_gerant_le` (date obligatoire, contrainte `kyc_dossiers_accord_gerant`), `vr_suivi_renforce` | 5 booléens, une date | Écran dossier partie G (`VigilanceForm`) | **À faire correspondre.** Origine des fonds documentée = `vr_origine_patrimoine` ; Validation par le responsable LBC/FT = `vr_accord_gerant` + date du jour dans `vr_accord_gerant_le` ; **Contrat de prêt et décision obtenus** et **Comptes de la société vérifiés** : aucune colonne, proposé `vr_pret_documente` et `vr_comptes_societe_verifies`. `vr_justificatifs_supplementaires`, `vr_raison_economique` et `vr_suivi_renforce` ne sont pas dans la maquette : ils restent visibles et modifiables dans « Autres informations » et ne sont jamais remis à zéro. |

### H. Décision

| Question | Où c'est rangé aujourd'hui | Type et valeurs permises | Écran actuel | Verdict et correspondance |
|---|---|---|---|---|
| **decision** | `kyc_dossiers.decision`, `conditions_decision`, `valide_par`, `valide_le`, `motif_refus` (SQL 58) ; côté fiche : `crm_contacts.valide_le`, `valide_par`, table `crm_validations`, et pour un refus sans affaire `crm_contacts.kyc_refus_motif`, `kyc_refus_le` | `kyc_decision` : `accepter`, `sous_conditions`, `suspendre`, `refuser` ; `kyc_validateur` : `responsable`, `suppleant` ; motif de refus : 6 codes (`MOTIFS_REFUS`) | Écran dossier partie H (`DecisionForm`) ; fiche KYC étape 4 (Accepter / Refuser, `accepter()` et `refuser()` de `kyc4-serveur.ts`) | **À faire correspondre.** Accepter = `accepter` ; Accepter sous conditions = `sous_conditions` + texte des conditions (3 caractères minimum) ; Refuser = `refuser` + motif obligatoire (exigé par le code ; la base, SQL 58, limite seulement la liste des valeurs et accepte un motif vide). Sous-question obligatoire dans tous les cas : qui valide (responsable ou suppléant ; contrainte de base `kyc_dossiers_decision_validee`). `suspendre` n'est pas dans la maquette : une décision déjà « Suspendre » reste affichée dans le récapitulatif, et peut être remplacée. Bloquée tant qu'un point manque : déjà fait par `decisionPossible` (fiche KYC), qui doit aussi compter les questions « en attente ». |

---

## 2. Points transversaux

### 2.1 Le statut « en attente » et la reprise au premier point manquant

- **Aujourd'hui** : rien ne range « Je n'ai pas encore l'info ». Un vide en base veut dire « pas encore répondu ». La fiche KYC a bien une pastille « En attente », mais elle est **calculée** (pas de dossier, pièce bientôt expirée, revue à venir), jamais saisie. Pour les pièces, le statut `manque` est aussi la valeur par défaut : il ne distingue pas « le client ne l'a pas » de « je ne sais pas encore ».
- **Proposé** : une table `kyc_parcours_attentes` (une ligne par dossier et par question, `depuis_le`, `par`, `levee_le`). Question en attente = ligne présente et `levee_le` vide. Quand la réponse arrive, la valeur est écrite dans sa vraie colonne et `levee_le` est rempli : la réponse reste à un seul endroit, la table ne garde que l'état d'attente. Les 8 signaux ont chacun leur code (un signal peut être en attente et pas les autres).
- **Reprise** : aucun stockage nécessaire. Le premier point manquant se calcule à l'ouverture, dans l'ordre de la maquette, après les branchements (P/S, ACH/VEN, G seulement si Élevé) : la première question qui n'a **ni réponse ni attente**. Les questions en attente sont listées à part (« à relancer ») et comptent comme manquantes pour la décision. Même principe que `premiereEtapeAFaire` de la fiche KYC aujourd'hui.

### 2.2 Les documents déposés et leur lien avec « Oui, déposé »

| Document | Où le fichier est rangé | Comment il est relié |
|---|---|---|
| Pièces du dossier (identité, domicile, RCS, statuts, pouvoirs, extrait RBE, justificatifs, titre de propriété...) | `kyc_pieces.fichier_chemin`, espace privé `conformite`, fichier chiffré `.enc` (`cheminFichier(référence, "piece")`, `chiffrerFichier`) ; ouverture par `/api/admin/conformite/pieces/[id]` (journalisée) | Une ligne par (dossier, `type_piece`) ; la plus récente compte. `deposerPiece` met `statut = recue` et `date_reception` = jour du dépôt. `changerStatutPiece` peut mettre `recue` **sans fichier** (original papier vu). |
| Preuve du contrôle PPE | `kyc_dossiers.ppe_preuve_chemin` et `kyc_filtrages.preuve_chemin` (PDF chiffré) | `enregistrerControlePpe` (`lib/conformite/ppe.ts`) |
| Extrait RBE déposé depuis la fiche contact | `crm_contacts.rbe_fichier_chemin` (`contacts/C-.../rbe/<id>.enc`) | `app/admin/contacts/controles-actions.ts` ; lu par la fiche KYC (`rbe_depose_le`) |
| Documents signés du gérant | `conformite_documents_signes` | Hors parcours (étape 4 de la fiche KYC, section Signatures) |

**Règle proposée pour « Oui, déposé »** : la question lit la pièce du dossier de son type (tableau de la section 1). « Oui, déposé » enregistre le fichier par `deposerPiece` (journal, chiffrement, statut `recue`). « Non » enregistre `manque`. Une pièce déjà `recue` sans fichier (original vu) est affichée « Reçue, sans fichier » et compte comme répondue : rien de ce qui a été saisi n'est déclassé. Pour l'extrait RBE, voir 2.5.

### 2.3 Les règles actuelles qui gênent le parcours

1. **Erreur `signal_niveau`.** `modifierOuiNon` (`lib/conformite/ecrans/dossier.ts`) refuse un signal à Oui si un niveau autre que `eleve` est déjà enregistré. Ce n'est pas seulement le code : la **base** a la même règle (contrainte `kyc_dossiers_signal_eleve`, SQL 49). On ne peut donc pas passer un signal à Oui puis recalculer le niveau en deux écritures.
   **Proposé, sans rien affaiblir** : le parcours n'utilise pas `modifierOuiNon` pour les signaux. Il écrit **dans une seule mise à jour** le signal, le niveau calculé, la justification, `niveau_risque_mode = 'auto'` et la `prochaine_revue` recalculée (même formule que `enregistrerRisque`). La contrainte de base est respectée à chaque instant et reste en place. Règles du calcul : un Oui donne `eleve` tout de suite ; les 8 à Non donnent `faible` ; tant qu'il reste des signaux sans réponse et aucun Oui, le niveau n'est pas touché. **Le calcul ne baisse jamais un niveau retenu à la main** (`niveau_risque_mode = 'manuel'` ou niveau ancien sans mode) : pour baisser, il faut une justification écrite (décision 3).
2. **Justification de 10 caractères minimum.** Exigée par le code (`validerRisque`) **et** par la base (contrainte `kyc_dossiers_justification`). Proposé : en mode automatique, le serveur écrit une justification construite à partir de codes, par exemple « Calcul automatique du parcours : 2 signaux à oui (signal_ppe, signal_paiement_tiers) » ou « Calcul automatique du parcours : 8 signaux à non ». Elle dépasse 10 caractères, ne contient aucun nom, et dit exactement pourquoi. Le mode manuel garde l'exigence d'un vrai texte. La traçabilité légale est même renforcée : `niveau_risque_mode` dit qui a fixé le niveau, le journal dit quand.
3. **Prochaine revue.** La base ne la recalcule que si elle est vide (déclencheur `mapa_kyc_dates`). Le calcul automatique doit donc la recalculer lui-même à chaque changement de niveau, comme `enregistrerRisque` le fait déjà.
4. **Partie E et rôles.** `origineFonds()` classe d'office « Sans objet » le bailleur et le locataire de moins de 10 000 € par mois, et `modifierEtatPartie` / `modifierCompte` refusent alors d'écrire (erreur `role`). La maquette pose les questions ACH à tout locataire et la question `recoit` au bailleur. Décision 4.
5. **Vigilance renforcée.** Aujourd'hui la partie G s'applique si le risque est Élevé **ou** si la personne est exposée (réponse PPE Oui dans la fiche ou le dossier) **ou** si un pays demande une vigilance (`vigilanceApplicable` + `kyc4.ts`). La maquette dit « seulement si Élevé ». Proposé : garder la règle actuelle, plus prudente (un Oui PPE met de toute façon `signal_ppe` à Oui, donc Élevé, dans le cas normal). La fiche KYC juge G « faite » quand les 5 cases existantes sont cochées : cette règle devra suivre les 4 choix de la maquette.
6. **Accord du gérant daté.** `vr_accord_gerant` exige une date (code et base). Le choix « Validation par le responsable LBC/FT » doit enregistrer la date du jour.
7. **Compte « Non ».** Titulaire et raison obligatoires (`validerCompte`) : deux sous-questions dans le même écran.
8. **Contrôle PPE.** `ppe_controle_fait = true` exige un PDF de preuve (contrainte `kyc_dossiers_ppe_preuve`). Le bouton « filtrage » ne peut pas cocher le contrôle PPE seul.
9. **Décision.** Exige un niveau de risque déjà retenu, un validateur, et des conditions pour « sous conditions » (code et contrainte `kyc_dossiers_decision_validee`) ; un refus exige un motif (exigence du code ; SQL 58 fixe seulement la liste fermée). « Accepter » relance d'abord les contrôles et refuse si tout n'est pas au vert (`accepter()` de `kyc4-serveur.ts`) : à garder tel quel.
10. **État des parties A à H.** Huit colonnes `etat_*` saisies à la main sur l'écran dossier, remplies aussi par « Accepter » (`etatsDossierDepuisFiche`). Le parcours doit les calculer de la même façon (jamais remettre une partie « Fait » à « À faire » sans raison).

### 2.4 Le journal de conformité

- Table `journal_acces_conformite` (ajout seulement, aucune modification ni suppression possible, SQL 49). Écrite par `journaliser()` (`lib/conformite/journal.ts`).
- **Règle actuelle du dossier** : une ligne est écrite **avant** chaque écriture (`tracer()`, objet `dossier` ou `piece`, action `modification` ou `creation`, détail = nom de la colonne) ; si le journal est indisponible, rien n'est écrit. Le contact suit la même règle (`enregistrerContact`, `enregistrerManuel`, `lancerControles`, `validerClient`, objet `contact`). Les ouvertures (dossier, fiche, fiche KYC) sont journalisées avant toute lecture déchiffrée.
- **Pour le parcours** : chaque réponse passe par une fonction serveur qui journalise d'abord. Proposé : détail `parcours:<question>=<code>` pour les listes fermées (un code, jamais un nom ni un montant), `parcours:attente:<question>` pour « Je n'ai pas encore l'info », `parcours:risque_auto:<niveau>` pour le calcul automatique. La limite de 300 caractères du détail est largement suffisante.
- **Défaut existant repéré** (à corriger à l'étape du code, pas maintenant) : `enregistrerControlePpe` (`lib/conformite/ppe.ts`) écrit le dossier **puis** le journal, avec l'action `ouverture` au lieu de `modification`. Le parcours ne doit pas reprendre ce modèle.

### 2.5 Les doublons entre la fiche KYC du contact et le dossier A à H

Principe proposé : **ce qui décrit la personne** (identité, pièce, profession, réponse PPE du client) fait foi sur la **fiche contact**, car une personne peut avoir plusieurs dossiers ; **ce qui prouve le contrôle pour une opération** (filtrages datés, presse, extrait RBE, pièces, vigilance, risque, décision) fait foi dans le **dossier**, car c'est ce que lit l'export des registres pour l'AED (`lib/conformite/export-aed.ts` lit `kyc_dossiers`, `kyc_filtrages`, `kyc_beneficiaires`).

| Doublon | Fiche contact | Dossier | Qui fait foi (proposé) |
|---|---|---|---|
| Type, numéro, expiration de la pièce d'identité | `fiche_complete.piece_*` | `kyc_dossiers.piece_type`, `piece_numero`, `piece_expiration` | **Fiche.** La fiche KYC la lit déjà. La copie du dossier reste lisible comme « pièce vue pour cette opération » ; les rappels d'expiration de la liste des dossiers lisent aujourd'hui le dossier : ils devront lire la fiche. |
| Réponse PPE du client | `fiche_complete.ppe_reponse` | `kyc_dossiers.ppe_reponse` (+ preuve) | **Les deux, la plus prudente l'emporte** (règle actuelle de `kyc4.ts`, à garder). La preuve du contrôle reste dans le dossier. |
| Filtrage sanctions | `crm_controles` (lignes) | `kyc_filtrages` sources `sanctions_*` | **Dossier** pour la preuve (export AED) ; un seul moteur, `lancerTout` écrit les deux. |
| Presse | `crm_controles_manuels` `presse` | `kyc_filtrages` `presse_defavorable` | **Dossier** (date, export AED). Le parcours écrit les deux tant que la fiche KYC existe. |
| Pays à haut risque | ligne `pays_risque` de `crm_controles`, `crm_controles_manuels` `vigilance_pays` | `kyc_filtrages` `pays_haut_risque`, `signal_pays_haut_risque` | **Dossier** (`signal_pays_haut_risque`) ; le contrôle automatique de la fiche sert de suggestion. |
| Extrait RBE | `crm_contacts.rbe_fichier_*`, `rbe_depose_le` | pièce `extrait_rbe` ; `kyc_beneficiaires.rbe_extrait_depose`, `rbe_date` | **À trancher (décision 2).** Proposé : le fichier de la fiche société (un seul extrait par société) ; le dossier garde la date vue au moment de l'opération. |
| Comparaison avec le RBE | `crm_controles_manuels` `rbe_comparaison` | `kyc_beneficiaires.conforme_rbe`, `kyc_filtrages` source `rbe` | **Dossier** (`kyc_beneficiaires`, exporté). |
| Liste des bénéficiaires effectifs | `fiche_complete.beneficiaires` (références et %) | `kyc_beneficiaires` (type de contrôle, identité vérifiée) | **Dossier** pour la vérification ; la fiche sert de liste de départ. |
| Origine des fonds / mode de paiement | `fiche_complete.origine_fonds`, `mode_paiement` | pièces d'origine des fonds, `signal_paiement_tiers`, futur `financement` | **Dossier** pour `financement` et les pièces ; la fiche garde l'origine du patrimoine. |
| Décision et validation | `crm_contacts.valide_le`, `valide_par` (`julien_brebion` / `frederic_mannis`), `crm_validations`, `kyc_refus_motif` | `kyc_dossiers.decision`, `valide_par` (`responsable` / `suppleant`), `valide_le`, `motif_refus` | **Dossier** pour l'opération ; la validation du contact reste la validation de la personne (règle actuelle de `accepter()` : l'une puis l'autre). Deux listes de validateurs différentes : à garder telles quelles. |
| Prix normal du marché | `crm_affaires.prix_conforme_marche` (affaire) | `signal_prix_anormal` | **Dossier** pour le signal ; le contrôle de l'affaire reste affiché. |

### 2.6 Liens et boutons qui mènent aux écrans actuels (pour l'étape 4)

| Fichier | Ligne | Lien ou bouton | Mène à |
|---|---|---|---|
| `components/admin/admin-nav.ts` | 82 | Menu « Dossiers KYC » | `/admin/conformite/dossiers` |
| `app/admin/contacts/_components/FicheView.tsx` | 149 | Bouton « Ouvrir la fiche KYC » | `/admin/contacts/[ref]/kyc` |
| `app/admin/contacts/_components/ControlesPanel.tsx` | 384 | Bouton vers les contrôles de la fiche KYC | `/admin/contacts/[ref]/kyc/controles` |
| `app/admin/contacts/[ref]/kyc/page.tsx` | 20 | Redirection vers la première étape à faire | `/admin/contacts/[ref]/kyc/[etape]` |
| `app/admin/contacts/[ref]/kyc/[etape]/page.tsx` | 23 | Redirection d'une fiche fusionnée | idem |
| `app/admin/contacts/_components/KycView.tsx` | 195, 238 | Onglets des 4 étapes, bouton « Étape suivante » | idem |
| `lib/crm/kyc4.ts` | 118-127, 206, 212, 473, 480 | Liens des lignes : `#kyc-A` à `#kyc-H` du dossier, formulaire contact, créer une affaire, ouvrir le dossier, alerte interne | écran dossier, `/admin/contacts/[ref]/modifier#...`, `/admin/affaires/nouvelle?contact=`, `/admin/conformite/alertes/nouvelle?dossier=` |
| `lib/crm/kyc4-listes.ts` | 63, 71-82 | `lienEtape`, `lienRappelKyc` (rapport du jour) | `/admin/contacts/[ref]/kyc/[etape]` ; `/admin/conformite/dossiers/[KYC]/kyc?etape=` |
| `components/admin/rapport/RapportVue.tsx` | 40 | Lignes KYC du rapport du jour | via `lienRappelKyc` |
| `app/admin/conformite/dossiers/[ref]/kyc/page.tsx` | 18-25 | Redirection dossier vers fiche KYC | `/admin/contacts/[ref]/kyc/[etape]` |
| `app/admin/conformite/dossiers/_components/DossiersListeView.tsx` | 40, 61, 81 | Lignes de rappel, filtres, lignes de la liste | `/admin/conformite/dossiers/[ref]`, `?filtre=` |
| `app/admin/conformite/dossiers/_components/DossierView.tsx` | 113, 164 | Liens vers la fiche KYC (filtrage, fiche) | `/admin/contacts/[ref]/kyc/controles#section-filtrage`, `/kyc/client` |
| `app/admin/affaires/_components/FicheView.tsx` | 87 | Avancement du dossier de chaque partie | `/admin/conformite/dossiers/[ref]` |
| `app/admin/affaires/_components/FicheActions.tsx` | 60 | Après « Ouvrir le dossier de conformité » | `/admin/conformite/dossiers/[ref]` |
| `app/admin/conformite/alertes/_components/FicheAlerteForm.tsx` | 102, 107 | Depuis une alerte interne | `/admin/contacts/[ref]/kyc/decision#section-doute`, `/admin/conformite/dossiers/[ref]` |
| `app/admin/conformite/_components/EspaceView.tsx` | 319, 382, 404, 410 | Espace conformité : dossiers, revues | `/admin/conformite/dossiers`, `?filtre=revue` |
| `lib/conformite/ecrans/signatures.ts` | 116-118, 131-133 | Tâches de l'espace conformité | `/admin/conformite/dossiers?filtre=incomplets`, `sans_beneficiaires`, `sans_filtrage`, `sans_ppe`, `sans_presse` |
| `lib/security/rapport-quotidien.ts` | 121 | Rapport quotidien | `/admin/conformite/dossiers` |
| `app/admin/page.tsx` (tableau de bord) | 23-27 | Alertes « listes » et « actes à venir » | `/admin/conformite#listes-sanctions` (`AlerteListesTableau.tsx` l. 29), `/admin/affaires/[ref]` (`AlerteActesTableau.tsx` l. 19) : pas de lien direct vers un écran KYC |

---

## 3. Preuve que rien ne se perd

Destinations utilisées :
- **Q <code>** : la question du parcours qui reprend la colonne (lecture et écriture).
- **Récap** : le récapitulatif du parcours (affiché, calculé ou en lecture seule).
- **Autres** : la rubrique « Autres informations » du parcours, affichée et modifiable avec les formulaires actuels.
- **Fiche contact** : reste sur `/admin/contacts/[ref]` (hors KYC), inchangée.
- **Technique** : identifiant ou date interne, jamais saisi.

### 3.1 `kyc_dossiers` (53 colonnes après SQL 58, toutes listées)

| Colonne | Destination |
|---|---|
| `id`, `partie_id`, `cree_le`, `modifie_le` | Technique (`partie_id` porte role et forme) |
| `reference` | Récap (en-tête) |
| `etat_a_partie_operation`, `etat_b_identite`, `etat_c_beneficiaires`, `etat_d_filtrage`, `etat_e_origine_fonds`, `etat_f_risque`, `etat_g_vigilance_renforcee`, `etat_h_decision` | Récap (avancement, calculé par le parcours) ; modifiables dans Autres |
| `mode_rencontre` | Q rencontre |
| `objet` (résidence, investissement, autre) | Autres (pas dans la maquette, demandé aujourd'hui par la fiche KYC) |
| `piece_type`, `piece_numero` | Q piece (le numéro sur le même écran) |
| `piece_expiration` | Q expiration |
| `piece_vue_original_le` | Q original |
| `ppe_reponse`, `ppe_reponse_detail`, `ppe_controle_fait`, `ppe_preuve_chemin` | Q filtrage (sous-étape PPE) |
| `signal_ppe`, `signal_pays_haut_risque`, `signal_information_defavorable`, `signal_montage_complexe`, `signal_jamais_rencontre`, `signal_paiement_tiers`, `signal_prix_anormal`, `signal_financement_incoherent` | Q signaux |
| `niveau_risque`, `justification_risque` | Récap F (calcul automatique) ; modifiables dans Autres (niveau manuel justifié) |
| `vr_origine_patrimoine` | Q vr |
| `vr_accord_gerant`, `vr_accord_gerant_le` | Q vr (Validation par le responsable, date du jour) |
| `vr_justificatifs_supplementaires`, `vr_raison_economique`, `vr_suivi_renforce` | Autres (G) |
| `decision`, `conditions_decision`, `valide_par`, `motif_refus` | Q decision (et ses sous-questions) |
| `valide_le`, `prochaine_revue`, `fin_conservation` | Récap (calculés) |
| `refiltrage_avant_acte_le` | Autres (lu seulement par l'export AED aujourd'hui, aucun écran ne l'écrit) |
| `fin_relation` | Autres (aucun écran ne l'écrit aujourd'hui ; la fin de relation saisie est celle de l'affaire, `crm_affaires.fin_relation`) |
| `e_compte_payeur_au_nom` | Q compte |
| `compte_recoit_au_nom` | Q recoit |
| `compte_titulaire`, `compte_raison` | Q compte / Q recoit (sous-questions si Non) |
| `e_coherence` (cohérence du financement) | Autres (E) |

### 3.2 Tables liées au dossier

| Table et colonnes | Destination |
|---|---|
| `kyc_pieces` : `type_piece`, `statut`, `fichier_chemin`, `date_reception` | Q pouvoirs, domicile, rcs, statuts, rbe, ube, justif, titre (selon le type) ; les autres types (`titre_sejour`, `organigramme`, `comptes_annuels`, `certificat_energetique`, `extrait_cadastral`, `compte_reception_prix`, `documents_copropriete`, `autorisation_batir`, `pret_hypothecaire`, `acte_succession_donation`, `accord_conjoint`, `compte_reception_loyers`, `reglement_copropriete`, `attestation_employeur`, `garant`, `notice_donnees_remise`, `piece_identite`) : Autres (liste « Autres pièces », dépôt et statut comme aujourd'hui) |
| `kyc_pieces` : `bloquante`, `demandee_le`, `relance_le` | Récap (pièces manquantes, relances, déjà affichés sur la fiche de l'affaire) |
| `kyc_pieces` : `id`, `dossier_id`, `cree_le`, `modifie_le` | Technique |
| `kyc_filtrages` : `source`, `resultat`, `fait_le`, `version_liste`, `meilleur_score`, `sanctions_liste_id`, `contact_id` | Q filtrage (sanctions, PPE), Q presse ; sources `pays_haut_risque` et `rbe` : Autres (D) |
| `kyc_filtrages` : `revue`, `revue_le`, `revue_par` | Q filtrage (revue d'une correspondance) |
| `kyc_filtrages` : `preuve_chemin` | Q filtrage (preuve PPE) |
| `kyc_filtrages` : `id`, `dossier_id`, `cree_le` | Technique |
| `kyc_beneficiaires` : `personne_id`, `pourcentage`, `type_controle` | Récap C (liste des bénéficiaires) ; modifiables dans Autres (`BeneficiaireForm`) |
| `kyc_beneficiaires` : `identite_verifiee` | Q ube |
| `kyc_beneficiaires` : `rbe_extrait_depose`, `rbe_date`, `conforme_rbe` | Q rbe |
| `kyc_beneficiaires` : `id`, `societe_id`, `cree_le`, `modifie_le` | Technique |

### 3.3 `crm_contacts` (fiche du contact), toutes les colonnes

| Colonne | Destination |
|---|---|
| `type_contact` | Q forme |
| `nom`, `prenom`, `adresse_rue`, `adresse_code_postal`, `adresse_ville`, `adresse_pays`, `date_naissance`, `lieu_naissance`, `nationalite` | Q fiche (lecture ; correction par le formulaire contact). `date_naissance`, `lieu_naissance`, `nationalite`, `adresse` sont les colonnes d'avant SQL 53/54 : elles restent affichées par la fiche contact comme aujourd'hui |
| `adresse` (ancienne adresse sur une ligne) | Fiche contact (inchangée) ; Q fiche affiche l'adresse en 4 champs |
| `fiche_complete` (JSON chiffré) : voir 3.4 | |
| `rbe_fichier_chemin`, `rbe_fichier_type`, `rbe_depose_le` | Q rbe |
| `valide_le`, `valide_par`, `validation_retiree_le`, `validation_retiree_motif` | Récap H (validation du client) |
| `kyc_refus_motif`, `kyc_refus_le` | Récap H (refus d'un client sans affaire) |
| `dernier_controle_le`, `dernier_controle_etat`, `empreinte_controle` | Récap D (dernier contrôle) ; `empreinte_controle` : technique |
| `id`, `reference`, `cree_le`, `modifie_le`, `empreinte_telephone`, `empreinte_email` | Technique / en-tête |
| `telephone`, `email`, `langue`, `source`, `roles`, `projet`, `types_bien`, `communes`, `chambres_min`, `budget_min`, `budget_max`, `options_bien`, `prochaine_action`, `prochaine_action_le`, `consentement_offres`, `consentement_le`, `reference_externe`, `charge_par`, `premiere_ouverture_le`, `dernier_echange_le`, `fusionne_dans`, `fusionne_le`, `origine_table`, `origine_id`, `vend_types_bien`, `vend_commune`, `vend_prix`, `import_lot_id`, `importe_le`, `consentement_a_demander`, `reference_apimo`, `telephone_a_verifier`, `langue_a_corriger`, `saluer_prenom`, `anonymise_le`, `anonymise_par` | Fiche contact (CRM, hors KYC, inchangée). `budget_max` sert aussi au seuil de 10 000 € d'un locataire sans affaire : lu par le parcours, non modifié |

### 3.4 Champs de `fiche_complete` (chiffrés, une seule colonne)

| Champ | Destination |
|---|---|
| `nom_naissance`, `prenoms`, `date_naissance`, `ville_naissance`, `pays_naissance`, `nationalites` | Q fiche |
| `civilite`, `nom_usage`, `raison_nom_usage`, `etat_civil`, `regime_matrimonial`, `telephone_pays` | Autres (identité complémentaire, formulaire contact) |
| `profession`, `secteur` | Q profession (`secteur` = la liste ; `profession` = précision libre) |
| `piece_type`, `piece_numero`, `piece_pays` | Q piece |
| `piece_expiration` | Q expiration |
| `origine_fonds`, `origine_fonds_precision`, `banque`, `banque_pays`, `mode_paiement` | Autres (E) ; `mode_paiement` reste une source de suggestion pour `signal_paiement_tiers` |
| `ppe_reponse` | Q filtrage (sous-étape PPE) |
| `forme_juridique`, `rcs_numero`, `rcs_pays`, `tva_numero`, `date_constitution`, `activite` | Q rcs (numéro et pays) ; le reste : Autres (société) |
| `representants` | Récap B (signataires de la société) ; Autres pour modifier |
| `beneficiaires` | Récap C ; Q ube et Q rbe s'appuient dessus |

### 3.5 Tables de contrôle du contact

| Table et colonnes | Destination |
|---|---|
| `crm_controles` : `fait_le`, `etat`, `lignes`, `versions`, `declencheur`, `par` | Q filtrage (dernier contrôle, résultat par liste) ; Récap D |
| `crm_controles` : `id`, `contact_id` | Technique |
| `crm_controles_manuels` : `controle = presse`, `resultat`, `le` | Q presse |
| `crm_controles_manuels` : `rbe_comparaison` | Q rbe |
| `crm_controles_manuels` : `vigilance_pays`, `vigilance_ppe` | Autres (G) |
| `crm_controles_manuels` : `note`, `par`, `empreinte`, `id`, `contact_id` | Autres (note, lecture) ; le reste technique |
| `crm_sanctions_revues` : `liste`, `identifiant_source`, `version_liste`, `decision`, `motif`, `automatique`, `le`, `par`, `empreinte_entree` | Q filtrage (revue « Ce n'est pas lui / C'est lui », via le panneau Contrôles) |
| `crm_sanctions_revues` : `id`, `contact_id` | Technique |
| `crm_validations` : `valide_le`, `valide_par`, `saisi_par`, `controle_id`, `retire_le`, `retire_motif` | Récap H (historique des validations) |
| `crm_validations` : `id`, `contact_id` | Technique |

### 3.6 Colonnes d'autres tables lues par le parcours

| Table et colonnes | Destination |
|---|---|
| `crm_parties.role` | Q role |
| `crm_parties.avec_pret` | Autres (E), suggestion pour Q financement |
| `crm_parties.societe_representee_id` | Q forme (S) |
| `crm_affaires.prix`, `type_affaire` | Q prix ; `type_affaire` : Récap A |
| `crm_affaires.prix_conforme_marche`, `flux_paiement_coherents` | Fiche de l'affaire (inchangée) ; affichés en Autres (F) comme aide au signal |

**Conclusion** : chaque colonne actuelle du dossier et de la fiche KYC a une destination. Aucune n'est supprimée, renommée ni réécrite par le SQL proposé. Les seules nouvelles écritures du parcours sur des colonnes existantes passent par les règles déjà en place (journal avant écriture, contraintes de base inchangées).

---

## 4. Ce qui manque

### 4.1 En base (SQL proposé : `docs/kyc-refonte/sql-propose.sql`, non exécuté)

1. Table `kyc_parcours_attentes` : statut « en attente » par dossier et par question (33 codes de question, dont les 8 signaux), RLS administrateur comme les autres tables de conformité.
2. `kyc_dossiers.pour_autrui` (booléen) : question **pourautrui**.
3. `kyc_dossiers.financement` (liste `pret_bancaire`, `fonds_propres`, `pret_societe`, `vente_bien`, `mixte`) : question **financement**.
4. `kyc_dossiers.vr_pret_documente` et `vr_comptes_societe_verifies` (booléens) : deux choix de **vr**.
5. `kyc_dossiers.niveau_risque_mode` (`auto` / `manuel`) : trace du calcul automatique du niveau.

Retour en arrière exact : `docs/kyc-refonte/sql-retour.sql`.

### 4.2 En code seulement (étapes suivantes, rien de fait maintenant)

1. Code `investisseur` dans `SECTEURS` (`lib/crm/fiche.ts`) : colonne chiffrée, aucun SQL.
2. Écriture groupée « signal + niveau + justification + mode + revue » (section 2.3, point 1).
3. Dépôt des pièces `titre_propriete`, `identite_beneficiaire`, `origine_apport`, `identite_payeur_tiers` (types existants, écran à prévoir).
4. Question `recoit` ouverte au bailleur et questions ACH du locataire, selon la décision 4.
5. Règle « G faite » alignée sur les 4 choix de la maquette.
6. Comptage des questions « en attente » dans `decisionPossible`.
7. Correction de l'ordre journal puis écriture dans `enregistrerControlePpe`.
8. Liens de la section 2.6 redirigés vers le parcours.

### 4.3 Décisions demandées

1. **Parcours sans affaire.** Le parcours vit sur le dossier (il faut une affaire : rôle, prix). Recommandation : un client sans affaire garde la validation actuelle de la fiche contact ; le parcours propose « Créer l'affaire » comme aujourd'hui.
2. **Sources qui font foi** (section 2.5), en particulier l'extrait RBE. Recommandation : identité sur la fiche contact, preuves du contrôle dans le dossier ; extrait RBE = fichier de la fiche société, le dossier garde la date vue.
3. **Calcul automatique du risque.** Recommandation : Élevé dès un Oui, Faible quand les 8 sont Non, justification écrite par le serveur, **jamais de baisse automatique** d'un niveau retenu à la main ; « Moyen » reste possible seulement à la main avec justification.
4. **Locataire et bailleur.** Recommandation : questions ACH pour un locataire seulement si le loyer est d'au moins 10 000 € par mois (règle actuelle de la partie E) ; question `recoit` ouverte au bailleur (compte qui reçoit les loyers).
5. **Filtrage PPE.** Les listes UE et ONU ne contiennent pas les personnes exposées. Recommandation : le bouton lance le filtrage sanctions ; le contrôle PPE reste une sous-étape manuelle avec preuve PDF, comme l'exige la base.
