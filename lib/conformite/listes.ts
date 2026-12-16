// Chantier 2A (dec. 2026) : listes fermees du CRM et de la conformite
// anti-blanchiment. SOURCE UNIQUE cote code : chaque choix (role, type de
// client, statut, niveau de risque, decision, type de piece, source de
// filtrage, langue...) vient d'ici. Le fichier SQL 49 porte exactement les
// memes valeurs dans ses contraintes CHECK : scripts/test-chantier2a-sql.mts
// verifie que les deux restent identiques.
//
// Valeur stockee : code court sans accent. Libelle : francais simple.
// Aucun texte libre la ou une de ces listes s'applique.
// Fichier sans import serveur : utilisable partout (tests compris).

import { CRM_SEARCH_TYPES } from "../taxonomy/property-types";

export type Liste<C extends string> = readonly { code: C; libelle: string }[];

function liste<const C extends string>(items: readonly { code: C; libelle: string }[]): Liste<C> {
  return items;
}

/** Codes d'une liste, dans l'ordre. */
export function codes<C extends string>(l: Liste<C>): C[] {
  return l.map((x) => x.code);
}

/** Libelle d'un code ; code inconnu : chaine vide. */
export function libelle<C extends string>(l: Liste<C>, code: string | null | undefined): string {
  return l.find((x) => x.code === code)?.libelle ?? "";
}

/** Le code appartient-il a la liste ? */
export function estDans<C extends string>(l: Liste<C>, code: unknown): code is C {
  return typeof code === "string" && l.some((x) => x.code === code);
}

// ---------------------------------------------------------------------------
// Contacts et affaires
// ---------------------------------------------------------------------------

export const TYPES_CONTACT = liste([
  { code: "personne_physique", libelle: "Personne physique" },
  { code: "societe", libelle: "Société" },
]);
export type TypeContact = (typeof TYPES_CONTACT)[number]["code"];

export const LANGUES = liste([
  { code: "fr", libelle: "Français" },
  { code: "en", libelle: "Anglais" },
  { code: "de", libelle: "Allemand" },
  // E-mails clients (SQL 60)
  { code: "lb", libelle: "Luxembourgeois" },
]);
export type Langue = (typeof LANGUES)[number]["code"];

export const SOURCES_CONTACT = liste([
  { code: "site_internet", libelle: "Site internet" },
  { code: "portail_immobilier", libelle: "Portail immobilier" },
  { code: "appel_entrant", libelle: "Appel entrant" },
  { code: "recommandation", libelle: "Recommandation d'un client" },
  { code: "reseau_personnel", libelle: "Réseau personnel" },
  { code: "agence_partenaire", libelle: "Agence partenaire" },
  { code: "panneau_vitrine", libelle: "Panneau ou vitrine" },
  { code: "reprise_dossier", libelle: "Reprise d'un ancien dossier" },
  { code: "autre", libelle: "Autre" },
  // Import Apimo (SQL 57).
  { code: "import_apimo", libelle: "Import Apimo" },
]);
export type SourceContact = (typeof SOURCES_CONTACT)[number]["code"];

export const TYPES_AFFAIRE = liste([
  { code: "vente", libelle: "Vente" },
  { code: "location_10000_plus", libelle: "Location de 10 000 € par mois ou plus" },
  { code: "location_inferieure", libelle: "Location inférieure à 10 000 € par mois" },
]);
export type TypeAffaire = (typeof TYPES_AFFAIRE)[number]["code"];

export const STATUTS_AFFAIRE = liste([
  { code: "en_cours", libelle: "En cours" },
  { code: "compromis_signe", libelle: "Compromis signé" },
  { code: "bail_signe", libelle: "Bail signé" },
  { code: "acte_signe", libelle: "Acte signé" },
  { code: "abandonnee", libelle: "Abandonnée" },
]);
export type StatutAffaire = (typeof STATUTS_AFFAIRE)[number]["code"];

export const ROLES = liste([
  { code: "vendeur", libelle: "Vendeur" },
  { code: "acquereur", libelle: "Acquéreur" },
  { code: "bailleur", libelle: "Bailleur" },
  { code: "locataire", libelle: "Locataire" },
  { code: "mandataire", libelle: "Mandataire" },
]);
export type Role = (typeof ROLES)[number]["code"];

// ---------------------------------------------------------------------------
// Dossier de conformite (modele 04)
// ---------------------------------------------------------------------------

/** Etat de chaque partie A a H du dossier de conformite. */
export const ETATS_PARTIE = liste([
  { code: "fait", libelle: "Fait" },
  { code: "a_faire", libelle: "À faire" },
  { code: "sans_objet", libelle: "Sans objet" },
]);
export type EtatPartie = (typeof ETATS_PARTIE)[number]["code"];

/** Les huit parties du modele 04, avec leur colonne dans kyc_dossiers. */
export const PARTIES_DOSSIER = [
  { lettre: "A", colonne: "etat_a_partie_operation", libelle: "La partie et l'opération" },
  { lettre: "B", colonne: "etat_b_identite", libelle: "Identité vérifiée" },
  { lettre: "C", colonne: "etat_c_beneficiaires", libelle: "Bénéficiaires effectifs" },
  { lettre: "D", colonne: "etat_d_filtrage", libelle: "Filtrage sanctions et personnes politiquement exposées" },
  { lettre: "E", colonne: "etat_e_origine_fonds", libelle: "Origine des fonds ou du bien" },
  { lettre: "F", colonne: "etat_f_risque", libelle: "Niveau de risque" },
  { lettre: "G", colonne: "etat_g_vigilance_renforcee", libelle: "Vigilance renforcée" },
  { lettre: "H", colonne: "etat_h_decision", libelle: "Décision" },
] as const;

export const MODES_RENCONTRE = liste([
  { code: "en_personne", libelle: "En personne" },
  { code: "a_distance", libelle: "À distance" },
]);
export type ModeRencontre = (typeof MODES_RENCONTRE)[number]["code"];

export const OBJETS_OPERATION = liste([
  { code: "residence", libelle: "Résidence" },
  { code: "investissement", libelle: "Investissement" },
  { code: "autre", libelle: "Autre" },
]);
export type ObjetOperation = (typeof OBJETS_OPERATION)[number]["code"];

/** Les huit signaux d'alerte du modele 04, partie F (reponse oui ou non). */
export const SIGNAUX = [
  { colonne: "signal_ppe", libelle: "Personne politiquement exposée, membre de sa famille ou proche associé" },
  { colonne: "signal_pays_haut_risque", libelle: "Lien avec un pays à haut risque (résidence, nationalité, banque, origine des fonds)" },
  { colonne: "signal_information_defavorable", libelle: "Information défavorable sérieuse" },
  { colonne: "signal_montage_complexe", libelle: "Société ou montage complexe qui masque le bénéficiaire effectif" },
  { colonne: "signal_jamais_rencontre", libelle: "Client jamais rencontré en personne" },
  { colonne: "signal_paiement_tiers", libelle: "Paiement par un tiers, prêt entre particuliers, espèces ou crypto-actifs" },
  { colonne: "signal_prix_anormal", libelle: "Prix anormal, urgence injustifiée ou revente rapide sans raison économique" },
  { colonne: "signal_financement_incoherent", libelle: "Financement incohérent avec le profil ou explications floues" },
] as const;
export type ColonneSignal = (typeof SIGNAUX)[number]["colonne"];

export const OUI_NON = liste([
  { code: "oui", libelle: "Oui" },
  { code: "non", libelle: "Non" },
]);
export type OuiNon = (typeof OUI_NON)[number]["code"];

export const NIVEAUX_RISQUE = liste([
  { code: "faible", libelle: "Faible" },
  { code: "moyen", libelle: "Moyen" },
  { code: "eleve", libelle: "Élevé" },
]);
export type NiveauRisque = (typeof NIVEAUX_RISQUE)[number]["code"];

export const DECISIONS = liste([
  { code: "accepter", libelle: "Accepter" },
  { code: "sous_conditions", libelle: "Accepter sous conditions" },
  { code: "suspendre", libelle: "Suspendre" },
  { code: "refuser", libelle: "Refuser" },
]);
export type Decision = (typeof DECISIONS)[number]["code"];

export const TYPES_PIECE_IDENTITE = liste([
  { code: "carte_identite", libelle: "Carte d'identité" },
  { code: "passeport", libelle: "Passeport" },
  { code: "titre_sejour", libelle: "Titre de séjour" },
]);
export type TypePieceIdentite = (typeof TYPES_PIECE_IDENTITE)[number]["code"];

// ---------------------------------------------------------------------------
// Beneficiaires effectifs
// ---------------------------------------------------------------------------

export const TYPES_CONTROLE = liste([
  { code: "capital", libelle: "Plus de 25 % du capital" },
  { code: "droits_vote", libelle: "Plus de 25 % des droits de vote" },
  { code: "capital_et_votes", libelle: "Capital et droits de vote" },
  { code: "autre_controle", libelle: "Contrôle par un autre moyen" },
  { code: "dirigeant_principal", libelle: "Dirigeant principal retenu (aucun bénéficiaire identifié)" },
]);
export type TypeControle = (typeof TYPES_CONTROLE)[number]["code"];

export const POUVOIRS_SIGNATURE = liste([
  { code: "statuts", libelle: "Statuts" },
  { code: "decision", libelle: "Décision" },
  { code: "procuration", libelle: "Procuration" },
]);
export type PouvoirSignature = (typeof POUVOIRS_SIGNATURE)[number]["code"];

// ---------------------------------------------------------------------------
// Pieces (modele 02, documents a fournir)
// ---------------------------------------------------------------------------

export const TYPES_PIECE = liste([
  // 1. Pour tout le monde
  { code: "piece_identite", libelle: "Pièce d'identité en cours de validité" },
  { code: "justificatif_domicile", libelle: "Justificatif de domicile" },
  { code: "titre_sejour", libelle: "Titre de séjour" },
  { code: "procuration_mandataire", libelle: "Procuration et pièce d'identité du mandataire" },
  // 2. Societe
  { code: "extrait_rcs", libelle: "Extrait du registre de commerce (RCS)" },
  { code: "extrait_rbe", libelle: "Extrait du registre des bénéficiaires effectifs (RBE)" },
  { code: "statuts_coordonnes", libelle: "Statuts coordonnés à jour" },
  { code: "pouvoir_signataire", libelle: "Pouvoir du signataire" },
  { code: "identite_beneficiaire", libelle: "Pièce d'identité de chaque bénéficiaire effectif" },
  { code: "organigramme", libelle: "Organigramme signé et daté" },
  { code: "comptes_annuels", libelle: "Derniers comptes annuels" },
  // 3. Vente
  { code: "titre_propriete", libelle: "Titre de propriété" },
  { code: "certificat_energetique", libelle: "Certificat de performance énergétique (passeport énergétique)" },
  { code: "extrait_cadastral", libelle: "Extrait et plan cadastral" },
  { code: "compte_reception_prix", libelle: "Coordonnées du compte qui recevra le prix" },
  { code: "documents_copropriete", libelle: "Documents de la copropriété" },
  { code: "autorisation_batir", libelle: "Autorisation de bâtir et plans" },
  { code: "pret_hypothecaire", libelle: "Prêt hypothécaire en cours" },
  { code: "acte_succession_donation", libelle: "Acte de succession ou de donation" },
  { code: "accord_conjoint", libelle: "Accord du conjoint ou partenaire" },
  // 4. Achat
  { code: "questionnaire_client", libelle: "Questionnaire client sur le financement" },
  { code: "preuve_fonds_propres", libelle: "Preuve des fonds propres" },
  { code: "accord_pret", libelle: "Accord de principe ou offre de prêt" },
  { code: "origine_apport", libelle: "Justificatif de l'origine de l'apport" },
  { code: "identite_payeur_tiers", libelle: "Identité de la personne qui paie à votre place" },
  // 5. Mise en location
  { code: "compte_reception_loyers", libelle: "Coordonnées du compte qui recevra les loyers" },
  { code: "reglement_copropriete", libelle: "Règlement de copropriété" },
  // 6. Location
  { code: "justificatifs_revenus", libelle: "Justificatifs de revenus" },
  { code: "attestation_employeur", libelle: "Attestation de l'employeur" },
  { code: "garant", libelle: "Identité et revenus du garant" },
  // Remise par l'agence
  { code: "notice_donnees_remise", libelle: "Notice données personnelles remise" },
]);
export type TypePiece = (typeof TYPES_PIECE)[number]["code"];

export const STATUTS_PIECE = liste([
  { code: "recue", libelle: "Reçue" },
  { code: "manque", libelle: "Manque" },
  { code: "sans_objet", libelle: "Sans objet" },
]);
export type StatutPiece = (typeof STATUTS_PIECE)[number]["code"];

// ---------------------------------------------------------------------------
// Filtrage
// ---------------------------------------------------------------------------

export const SOURCES_FILTRAGE = liste([
  { code: "sanctions_ue", libelle: "Sanctions de l'Union européenne" },
  { code: "sanctions_onu", libelle: "Sanctions des Nations unies" },
  { code: "ppe", libelle: "Personne politiquement exposée" },
  { code: "pays_haut_risque", libelle: "Pays à haut risque" },
  { code: "presse_defavorable", libelle: "Presse défavorable" },
  { code: "rbe", libelle: "Registre des bénéficiaires effectifs" },
]);
export type SourceFiltrage = (typeof SOURCES_FILTRAGE)[number]["code"];

export const RESULTATS_FILTRAGE = liste([
  { code: "aucune_correspondance", libelle: "Aucune correspondance" },
  { code: "a_examiner", libelle: "Correspondance à examiner" },
  { code: "confirmee", libelle: "Correspondance confirmée" },
]);
export type ResultatFiltrage = (typeof RESULTATS_FILTRAGE)[number]["code"];

/** Reponse du client a la question sur les fonctions publiques (PPE). */
export const REPONSES_PPE = liste([
  { code: "non", libelle: "Non" },
  { code: "oui_lui_meme", libelle: "Oui, lui-même" },
  { code: "oui_famille", libelle: "Oui, un membre de sa famille proche" },
  { code: "oui_proche_associe", libelle: "Oui, un proche associé" },
  { code: "sans_reponse", libelle: "Pas encore de réponse" },
]);
export type ReponsePpe = (typeof REPONSES_PPE)[number]["code"];

export const LISTES_SANCTIONS = liste([
  { code: "ue", libelle: "Liste consolidée de l'Union européenne" },
  { code: "onu", libelle: "Liste consolidée des Nations unies" },
]);
export type ListeSanctions = (typeof LISTES_SANCTIONS)[number]["code"];

export const TYPES_ENTREE_SANCTIONS = liste([
  { code: "personne", libelle: "Personne" },
  { code: "entite", libelle: "Entité" },
]);
export type TypeEntreeSanctions = (typeof TYPES_ENTREE_SANCTIONS)[number]["code"];

// ---------------------------------------------------------------------------
// Alertes internes (modele 06)
// ---------------------------------------------------------------------------

export const DECISIONS_ALERTE = liste([
  { code: "en_analyse", libelle: "En cours d'analyse" },
  { code: "declaration_crf", libelle: "Déclaration à la CRF" },
  { code: "pas_de_declaration", libelle: "Pas de déclaration" },
]);
export type DecisionAlerte = (typeof DECISIONS_ALERTE)[number]["code"];

export const STATUTS_ALERTE = liste([
  { code: "ouverte", libelle: "Ouverte" },
  { code: "close", libelle: "Close" },
]);
export type StatutAlerte = (typeof STATUTS_ALERTE)[number]["code"];

// ---------------------------------------------------------------------------
// Registres et journal
// ---------------------------------------------------------------------------

export const TYPES_FORMATION = liste([
  { code: "premier_dossier", libelle: "Avant le premier dossier" },
  { code: "annuelle", libelle: "Formation annuelle" },
  { code: "changement_loi", libelle: "Après un changement de la loi" },
]);
export type TypeFormation = (typeof TYPES_FORMATION)[number]["code"];

export const AUTORITES = liste([
  { code: "aed", libelle: "Administration de l'enregistrement, des domaines et de la TVA (AED)" },
  { code: "crf", libelle: "Cellule de renseignement financier (CRF)" },
  { code: "ministere_finances", libelle: "Ministère des Finances" },
  { code: "cnpd", libelle: "Commission nationale pour la protection des données (CNPD)" },
  { code: "parquet_police", libelle: "Parquet ou police" },
  { code: "autre", libelle: "Autre autorité" },
]);
export type Autorite = (typeof AUTORITES)[number]["code"];

export const GRAVITES_INCIDENT = liste([
  { code: "faible", libelle: "Faible" },
  { code: "moyenne", libelle: "Moyenne" },
  { code: "grave", libelle: "Grave" },
]);
export type GraviteIncident = (typeof GRAVITES_INCIDENT)[number]["code"];

export const RESULTATS_CONTROLE = liste([
  { code: "conforme", libelle: "Conforme" },
  { code: "corrections_demandees", libelle: "Corrections demandées" },
  { code: "non_conforme", libelle: "Non conforme" },
]);
export type ResultatControle = (typeof RESULTATS_CONTROLE)[number]["code"];

export const ETATS_REPRISE = liste([
  { code: "a_reprendre", libelle: "À reprendre" },
  { code: "en_cours", libelle: "En cours" },
  { code: "complet", libelle: "Complet" },
  { code: "impossible", libelle: "Impossible (motif noté)" },
]);
export type EtatReprise = (typeof ETATS_REPRISE)[number]["code"];

export const OBJETS_JOURNAL = liste([
  { code: "dossier", libelle: "Dossier de conformité" },
  { code: "piece", libelle: "Pièce" },
  { code: "alerte", libelle: "Alerte interne" },
  { code: "contact", libelle: "Contact" },
  { code: "export_registres", libelle: "Export des registres" },
  { code: "envoi_documents", libelle: "Envoi des documents client" },
  // Chantier 2B (SQL 50)
  { code: "affaire", libelle: "Affaire" },
  { code: "registre", libelle: "Registre" },
  // E-mails clients (SQL 60)
  { code: "email_modele", libelle: "Modèle d'e-mail" },
]);
export type ObjetJournal = (typeof OBJETS_JOURNAL)[number]["code"];

export const ACTIONS_JOURNAL = liste([
  { code: "ouverture", libelle: "Ouverture" },
  { code: "telechargement", libelle: "Téléchargement" },
  { code: "export", libelle: "Export" },
  { code: "envoi", libelle: "Envoi" },
  { code: "refus", libelle: "Accès refusé" },
  // Chantier 2B (SQL 50)
  { code: "creation", libelle: "Création" },
  { code: "modification", libelle: "Modification" },
  { code: "fusion", libelle: "Fusion" },
  { code: "reprise", libelle: "Reprise des demandes" },
  // Import Apimo (SQL 57)
  { code: "import", libelle: "Import de contacts" },
  { code: "annulation_import", libelle: "Annulation d'un import" },
  // E-mails clients (SQL 60)
  { code: "accord_envois", libelle: "Accord pour les envois" },
  { code: "refus_envois", libelle: "Refus des envois" },
  { code: "anonymisation", libelle: "Anonymisation" },
]);
export type ActionJournal = (typeof ACTIONS_JOURNAL)[number]["code"];

/** Qui a valide un dossier : le responsable du controle ou son suppleant. */
export const VALIDATEURS = liste([
  { code: "responsable", libelle: "Responsable du contrôle" },
  { code: "suppleant", libelle: "Suppléant" },
]);
export type Validateur = (typeof VALIDATEURS)[number]["code"];

export const RESULTATS_ENVOI = liste([
  { code: "envoye", libelle: "Envoyé" },
  { code: "echec", libelle: "Échec de l'envoi" },
]);
export type ResultatEnvoi = (typeof RESULTATS_ENVOI)[number]["code"];

/** Financement de l'achat (liste des pieces a fournir). */
export const FINANCEMENTS = liste([
  { code: "pret", libelle: "Avec un prêt" },
  { code: "sans_pret", libelle: "Sans prêt" },
]);
export type Financement = (typeof FINANCEMENTS)[number]["code"];

// ---------------------------------------------------------------------------
// Chantier 2B (dec. 2026, SQL 50) : ecrans du CRM
// ---------------------------------------------------------------------------

/** Couleurs de l'admin (un choix par administrateur, onglet « Mes couleurs »).
 *  « creme » : palette d'avant le chantier 2B, ajoutee par le SQL 51. */
export const FONDS_ECRAN = liste([
  { code: "creme", libelle: "Crème d'origine" },
  { code: "gris", libelle: "Gris très clair" },
  { code: "blanc", libelle: "Blanc" },
  { code: "perle", libelle: "Gris perle" },
  { code: "brume", libelle: "Bleu brume" },
  { code: "sauge", libelle: "Vert sauge" },
  { code: "rose", libelle: "Rosé poudré" },
]);
export type FondEcran = (typeof FONDS_ECRAN)[number]["code"];

/** Ce que cherche ou propose le contact (filtres de la liste des contacts). */
export const ROLES_CONTACT = liste([
  { code: "acheteur", libelle: "Acheteur" },
  { code: "vendeur", libelle: "Vendeur" },
  { code: "locataire", libelle: "Locataire" },
  { code: "bailleur", libelle: "Bailleur" },
  { code: "investisseur", libelle: "Investisseur" },
]);
export type RoleContact = (typeof ROLES_CONTACT)[number]["code"];

export const PROJETS = liste([
  { code: "achat", libelle: "Achat" },
  { code: "location", libelle: "Location" },
]);
export type Projet = (typeof PROJETS)[number]["code"];

/**
 * Types de bien recherches (colonne tableau, verifiee par le SQL 50) : les
 * types larges de la source unique des types (CRM_SEARCH_TYPES,
 * lib/taxonomy/property-types.ts), dans l'ordre du SQL. Liste fermee en
 * base : un bien du site y est rattache par crmSearchTypeOf. Libelles
 * d'ecran : admin_listes.types_bien_recherche.
 */
export const TYPES_BIEN_RECHERCHE = liste(CRM_SEARCH_TYPES.map((code) => ({ code, libelle: code.charAt(0).toUpperCase() + code.slice(1) })));
export type TypeBienRecherche = (typeof TYPES_BIEN_RECHERCHE)[number]["code"];

export const OPTIONS_BIEN = liste([
  { code: "jardin", libelle: "Jardin" },
  { code: "terrasse", libelle: "Terrasse" },
  { code: "balcon", libelle: "Balcon" },
  { code: "garage", libelle: "Garage" },
  { code: "parking", libelle: "Parking" },
  { code: "ascenseur", libelle: "Ascenseur" },
  { code: "cave", libelle: "Cave" },
  { code: "piscine", libelle: "Piscine" },
]);
export type OptionBien = (typeof OPTIONS_BIEN)[number]["code"];

export const TYPES_ECHANGE = liste([
  { code: "appel", libelle: "Appel" },
  { code: "email_envoye", libelle: "E-mail envoyé" },
  { code: "email_recu", libelle: "E-mail reçu" },
  { code: "visite", libelle: "Visite" },
  { code: "rendez_vous", libelle: "Rendez-vous" },
  { code: "demande", libelle: "Demande" },
  { code: "note", libelle: "Note" },
  { code: "action_faite", libelle: "Action faite" },
  { code: "documents_envoyes", libelle: "Documents envoyés" },
  { code: "fusion", libelle: "Fusion de fiches" },
  { code: "reprise", libelle: "Reprise d'une demande" },
]);
export type TypeEchange = (typeof TYPES_ECHANGE)[number]["code"];

/** Tables d'ou viennent les contacts repris (une demande, un contact). */
export const ORIGINES_REPRISE = liste([
  { code: "leads", libelle: "Demandes du site" },
  { code: "estimations", libelle: "Demandes d'estimation" },
  { code: "mandats", libelle: "Mandats" },
]);
export type OrigineReprise = (typeof ORIGINES_REPRISE)[number]["code"];
/** Import Apimo (SQL 57) : origine des contacts importes d'un fichier (valeur du domaine crm_origine_reprise). */
export const ORIGINE_IMPORT = "import_apimo";

/** Revue d'une correspondance « a examiner » sur une liste de sanctions. */
export const REVUES_FILTRAGE = liste([
  { code: "faux_positif", libelle: "Faux positif" },
  { code: "confirme", libelle: "Correspondance confirmée" },
]);
export type RevueFiltrage = (typeof REVUES_FILTRAGE)[number]["code"];

/**
 * Toutes les listes portees aussi par le SQL 49 (et 50), avec le nom de leur domaine
 * SQL (CHECK) : le test compare les valeurs une a une.
 */
export const LISTES_SQL: Record<string, readonly string[]> = {
  crm_type_contact: codes(TYPES_CONTACT),
  crm_langue: codes(LANGUES),
  crm_source_contact: codes(SOURCES_CONTACT),
  crm_type_affaire: codes(TYPES_AFFAIRE),
  crm_statut_affaire: codes(STATUTS_AFFAIRE),
  crm_role: codes(ROLES),
  kyc_etat_partie: codes(ETATS_PARTIE),
  kyc_mode_rencontre: codes(MODES_RENCONTRE),
  kyc_objet: codes(OBJETS_OPERATION),
  kyc_niveau_risque: codes(NIVEAUX_RISQUE),
  kyc_decision: codes(DECISIONS),
  kyc_validateur: codes(VALIDATEURS),
  kyc_type_piece_identite: codes(TYPES_PIECE_IDENTITE),
  kyc_type_controle: codes(TYPES_CONTROLE),
  kyc_pouvoir_signature: codes(POUVOIRS_SIGNATURE),
  kyc_type_piece: codes(TYPES_PIECE),
  kyc_statut_piece: codes(STATUTS_PIECE),
  kyc_source_filtrage: codes(SOURCES_FILTRAGE),
  kyc_resultat_filtrage: codes(RESULTATS_FILTRAGE),
  kyc_reponse_ppe: codes(REPONSES_PPE),
  sanctions_liste: codes(LISTES_SANCTIONS),
  sanctions_type_entree: codes(TYPES_ENTREE_SANCTIONS),
  kyc_decision_alerte: codes(DECISIONS_ALERTE),
  kyc_statut_alerte: codes(STATUTS_ALERTE),
  reg_type_formation: codes(TYPES_FORMATION),
  reg_autorite: codes(AUTORITES),
  reg_gravite_incident: codes(GRAVITES_INCIDENT),
  reg_resultat_controle: codes(RESULTATS_CONTROLE),
  reg_etat_reprise: codes(ETATS_REPRISE),
  journal_objet: codes(OBJETS_JOURNAL),
  journal_action: codes(ACTIONS_JOURNAL),
  envoi_resultat: codes(RESULTATS_ENVOI),
  // SQL 50 (chantier 2B)
  admin_fond_ecran: codes(FONDS_ECRAN),
  crm_role_contact: codes(ROLES_CONTACT),
  crm_projet: codes(PROJETS),
  crm_type_echange: codes(TYPES_ECHANGE),
  crm_origine_reprise: [...codes(ORIGINES_REPRISE), ORIGINE_IMPORT],
  kyc_revue_filtrage: codes(REVUES_FILTRAGE),
};

/** Listes portees par une colonne tableau du SQL 50 (contrainte <@ ARRAY[...]). */
export const LISTES_TABLEAUX_SQL: Record<string, readonly string[]> = {
  crm_contacts_roles_liste: codes(ROLES_CONTACT),
  crm_contacts_types_bien_liste: codes(TYPES_BIEN_RECHERCHE),
  crm_contacts_options_liste: codes(OPTIONS_BIEN),
};
