// Chantier 2B (dec. 2026) : ecrans du dossier de conformite pour les
// captures (rendu statique, donnees de demonstration fictives, aucune vraie
// personne). Lu par scripts/captures-2b/construire.tsx.
import type { ReactElement } from "react";
import { DossierView } from "../../app/admin/conformite/dossiers/_components/DossierView";
import { DossiersListeView } from "../../app/admin/conformite/dossiers/_components/DossiersListeView";
import { correspond, FILTRES_LISTE, rappelsDossiers, type DossierVue, type FiltreListe, type LigneDossier } from "../../lib/conformite/ecrans/dossier";

type Ecran = { nom: string; chemin?: string; responsable?: boolean; rendu: () => ReactElement };

const AUJOURDHUI = "2026-12-10";
const ID = "0b8f3c1e-5d2a-4f6b-9c7e-1a2b3c4d5e6f";

const signauxNon = {
  signal_ppe: false,
  signal_pays_haut_risque: false,
  signal_information_defavorable: false,
  signal_montage_complexe: false,
  signal_jamais_rencontre: false,
  signal_paiement_tiers: false,
  signal_prix_anormal: false,
  signal_financement_incoherent: false,
};

/** Dossier incomplet, comme la maquette 4 : accord de pret, risque et decision manquent. */
const incomplet: DossierVue = {
  aujourdhui: AUJOURDHUI,
  sql50: true,
  cleAbsente: false,
  dossier: {
    id: ID,
    reference: "KYC-2026-0058",
    cree_le: "2026-12-08T09:12:00Z",
    etats: { A: "fait", B: "fait", C: "sans_objet", D: "fait", E: "a_faire", F: "a_faire", G: "sans_objet", H: "a_faire" },
    mode_rencontre: "en_personne",
    objet: "residence",
    piece_vue_original_le: "2026-12-08",
    piece_type: "carte_identite",
    piece_numero: "AB123456",
    piece_expiration: "2031-05-14",
    etat_piece: "valide",
    ppe_reponse: "non",
    ppe_controle_fait: true,
    signaux: signauxNon,
    niveau_risque: null,
    justification_risque: null,
    vr: { origine: false, justificatifs: false, raison: false, accord: false, accord_le: null, suivi: false },
    decision: null,
    conditions_decision: null,
    valide_par: null,
    valide_le: null,
    prochaine_revue: null,
    fin_conservation: null,
    e_compte_payeur_au_nom: true,
    e_coherence: true,
    compte_recoit_au_nom: null,
    compte_titulaire: null,
    compte_raison: null,
  },
  origineFonds: { applicable: true, paie: "prix" },
  contact: { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", reference: "C-2026-0142", nom: "Client Exemple 1", type_contact: "personne_physique", consentement_offres: true },
  partie: { role: "acquereur", avec_pret: true, est_societe: false },
  affaire: { reference: "A-2026-0017", type_affaire: "vente" },
  bien: { reference: "B-2026-0031", titre: "Maison 4 chambres, Hagen", prix: 1490000 },
  charge_par: "Julien",
  pieces: {
    piece_identite: { id: "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a", statut: "recue", date_reception: "2026-12-08", a_fichier: true },
    justificatif_domicile: { id: "3e4f5a6b-7c8d-4e9f-0a1b-2c3d4e5f6a7b", statut: "recue", date_reception: "2026-12-02", a_fichier: true },
    titre_sejour: { id: "4f5a6b7c-8d9e-4f0a-1b2c-3d4e5f6a7b8c", statut: "sans_objet", date_reception: null, a_fichier: false },
    procuration_mandataire: { id: "5a6b7c8d-9e0f-4a1b-2c3d-4e5f6a7b8c9d", statut: "sans_objet", date_reception: null, a_fichier: false },
    questionnaire_client: { id: "6b7c8d9e-0f1a-4b2c-3d4e-5f6a7b8c9d0e", statut: "recue", date_reception: "2026-12-08", a_fichier: true },
    preuve_fonds_propres: { id: "7c8d9e0f-1a2b-4c3d-4e5f-6a7b8c9d0e1f", statut: "recue", date_reception: "2026-12-08", a_fichier: true },
    accord_pret: { id: "8d9e0f1a-2b3c-4d4e-5f6a-7b8c9d0e1f2a", statut: "manque", date_reception: null, a_fichier: false },
    notice_donnees_remise: { id: "9e0f1a2b-3c4d-4e5f-6a7b-8c9d0e1f2a3b", statut: "recue", date_reception: "2026-12-08", a_fichier: false },
  },
  beneficiaires: [],
  filtrages: [
    { id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", source: "sanctions_ue", contact_reference: "C-2026-0142", fait_le: "2026-12-08T09:42:00Z", resultat: "aucune_correspondance", version_liste: "2026-12-05", revue: null, revue_le: null },
    { id: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e", source: "sanctions_onu", contact_reference: "C-2026-0142", fait_le: "2026-12-08T09:42:00Z", resultat: "aucune_correspondance", version_liste: "2026-12-04", revue: null, revue_le: null },
    { id: "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f", source: "ppe", contact_reference: "C-2026-0142", fait_le: "2026-12-08T09:45:00Z", resultat: "aucune_correspondance", version_liste: null, revue: null, revue_le: null },
    { id: "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f8a", source: "pays_haut_risque", contact_reference: "C-2026-0142", fait_le: "2026-12-08T12:00:00Z", resultat: "aucune_correspondance", version_liste: null, revue: null, revue_le: null },
    { id: "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8a9b", source: "presse_defavorable", contact_reference: "C-2026-0142", fait_le: "2026-12-08T12:00:00Z", resultat: "aucune_correspondance", version_liste: null, revue: null, revue_le: null },
  ],
  refiltrage: [],
  signature: "compromis",
  blocageInconnu: false,
  raisons: [
    { cle: "dossier_non_valide", dossier: "KYC-2026-0058", contact: "C-2026-0142", role: "acquereur" },
    { cle: "piece_manquante", contact: "C-2026-0142", role: "acquereur", piece: "accord_pret" },
  ],
  alerteOuverte: false,
  validateurs: { responsable: "Frédéric Mannis", suppleant: "Julien Brebion" },
  documents: [
    { cle: "pieces", envoye_le: "2026-12-07T15:10:00Z", recue_le: null },
    { cle: "questionnaire", envoye_le: "2026-12-07T15:10:00Z", recue_le: "2026-12-08" },
    { cle: "notice", envoye_le: "2026-12-07T15:10:00Z", recue_le: "2026-12-08" },
  ],
  journal: [
    { qui: "Julien", objet: "dossier", action: "ouverture", le: "2026-12-09T17:52:00Z" },
    { qui: "Julien", objet: "piece", action: "ouverture", le: "2026-12-08T09:40:00Z" },
    { qui: "Julien", objet: "dossier", action: "modification", le: "2026-12-08T09:43:00Z" },
    { qui: "Julien", objet: "piece", action: "creation", le: "2026-12-08T09:15:00Z" },
  ],
  proposition: { niveau: "faible", cle: "aucun", n: 0 },
  niveauxPermis: ["faible", "moyen", "eleve"],
};

/** Societe avec un beneficiaire et une correspondance a examiner (vue d'un administrateur non responsable). */
const societe: DossierVue = {
  ...incomplet,
  dossier: {
    ...incomplet.dossier,
    reference: "KYC-2026-0061",
    etats: { A: "fait", B: "a_faire", C: "a_faire", D: "a_faire", E: "a_faire", F: "a_faire", G: "a_faire", H: "a_faire" },
    mode_rencontre: "a_distance",
    objet: "investissement",
    piece_vue_original_le: null,
    piece_expiration: "2027-01-20",
    etat_piece: "expire_bientot",
    ppe_reponse: "sans_reponse",
    ppe_controle_fait: false,
    signaux: { ...signauxNon, signal_jamais_rencontre: true, signal_montage_complexe: null },
    niveau_risque: "eleve",
    justification_risque: "Client rencontré seulement à distance, montage à vérifier.",
  },
  contact: { id: "2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f", reference: "C-2026-0150", nom: "Client Exemple 11", type_contact: "societe", consentement_offres: null },
  partie: { role: "acquereur", avec_pret: false, est_societe: true },
  affaire: { reference: "A-2026-0019", type_affaire: "vente" },
  bien: { reference: "B-2026-0040", titre: "Immeuble de rapport, Esch-sur-Alzette", prix: 2350000 },
  pieces: { extrait_rcs: { id: "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f8a9b0c", statut: "recue", date_reception: "2026-12-09", a_fichier: true } },
  beneficiaires: [
    { id: "a7b8c9d0-e1f2-4a3b-4c5d-6e7f8a9b0c1d", personne_reference: "C-2026-0151", personne_nom: "Client Exemple 12", pourcentage: 60, type_controle: "capital_et_votes", identite_verifiee: true, conforme_rbe: null, rbe_extrait_depose: false, rbe_date: null },
  ],
  filtrages: [
    { id: "b8c9d0e1-f2a3-4b4c-5d6e-7f8a9b0c1d2e", source: "sanctions_ue", contact_reference: "C-2026-0150", fait_le: "2026-12-09T10:02:00Z", resultat: "aucune_correspondance", version_liste: "2026-12-05", revue: null, revue_le: null },
    { id: "c9d0e1f2-a3b4-4c5d-6e7f-8a9b0c1d2e3f", source: "sanctions_ue", contact_reference: "C-2026-0151", fait_le: "2026-12-09T10:02:00Z", resultat: "a_examiner", version_liste: "2026-12-05", revue: null, revue_le: null },
    { id: "d0e1f2a3-b4c5-4d6e-7f8a-9b0c1d2e3f4a", source: "sanctions_onu", contact_reference: "C-2026-0150", fait_le: "2026-12-09T10:02:00Z", resultat: "aucune_correspondance", version_liste: "2026-12-04", revue: null, revue_le: null },
  ],
  raisons: [
    { cle: "dossier_non_valide", dossier: "KYC-2026-0061", contact: "C-2026-0150", role: "acquereur" },
    { cle: "accord_gerant_risque", contact: "C-2026-0150", role: "acquereur" },
    { cle: "filtrage_a_examiner", contact: "C-2026-0150", role: "acquereur", source: "sanctions_ue" },
    { cle: "ppe_absent", contact: "C-2026-0150", role: "acquereur" },
  ],
  alerteOuverte: undefined,
  documents: [
    { cle: "pieces", envoye_le: "2026-12-09T08:30:00Z", recue_le: null },
    { cle: "questionnaire", envoye_le: "2026-12-09T08:30:00Z", recue_le: null },
    { cle: "notice", envoye_le: null, recue_le: null },
  ],
  journal: [{ qui: "exemple20@domaine-test.lu", objet: "dossier", action: "ouverture", le: "2026-12-10T08:05:00Z" }],
  proposition: { niveau: "eleve", cle: "oui", n: 1 },
  niveauxPermis: ["eleve"],
};

const sansSanction: LigneDossier["filtrages"] = [];
const lignes: LigneDossier[] = [
  { reference: "KYC-2026-0061", contact_reference: "C-2026-0150", contact_nom: "Client Exemple 11", affaire_reference: "A-2026-0019", role: "acquereur", avancement: 1, niveau_risque: "eleve", decision: null, prochaine_revue: null, piece_expiration: "2027-01-20", date_acte: null, filtrages: sansSanction , ppe_controle_fait: false, beneficiaires_a_faire: true },
  { reference: "KYC-2026-0058", contact_reference: "C-2026-0142", contact_nom: "Client Exemple 1", affaire_reference: "A-2026-0017", role: "acquereur", avancement: 5, niveau_risque: null, decision: null, prochaine_revue: null, piece_expiration: "2031-05-14", date_acte: null, filtrages: sansSanction , ppe_controle_fait: false, beneficiaires_a_faire: false },
  { reference: "KYC-2026-0057", contact_reference: "C-2026-0139", contact_nom: "Client Exemple 3", affaire_reference: "A-2026-0017", role: "vendeur", avancement: 8, niveau_risque: "faible", decision: "accepter", prochaine_revue: "2028-11-30", piece_expiration: "2029-03-02", date_acte: "2026-12-22", filtrages: [{ source: "sanctions_ue", fait_le: "2026-11-12T09:00:00Z", resultat: "aucune_correspondance" }, { source: "sanctions_onu", fait_le: "2026-11-12T09:00:00Z", resultat: "aucune_correspondance" }] , ppe_controle_fait: true, beneficiaires_a_faire: false },
  { reference: "KYC-2026-0049", contact_reference: "C-2026-0121", contact_nom: "Client Exemple 13", affaire_reference: "A-2026-0012", role: "bailleur", avancement: 8, niveau_risque: "moyen", decision: "sous_conditions", prochaine_revue: "2026-12-28", piece_expiration: "2028-07-19", date_acte: null, filtrages: sansSanction , ppe_controle_fait: true, beneficiaires_a_faire: false },
  { reference: "KYC-2026-0044", contact_reference: "C-2026-0110", contact_nom: "Client Exemple 14", affaire_reference: "A-2026-0010", role: "locataire", avancement: 7, niveau_risque: "faible", decision: "accepter", prochaine_revue: "2028-06-15", piece_expiration: "2026-12-31", date_acte: null, filtrages: sansSanction , ppe_controle_fait: true, beneficiaires_a_faire: false },
];
const compteurs = Object.fromEntries(FILTRES_LISTE.map((f) => [f, lignes.filter((l) => correspond(l, f, AUJOURDHUI)).length])) as Record<FiltreListe, number>;

export const ecrans: Ecran[] = [
  { nom: "dossier-kyc", chemin: "/admin/conformite/dossiers/KYC-2026-0058", responsable: true, rendu: () => <DossierView {...incomplet} /> },
  { nom: "dossier-kyc-societe", chemin: "/admin/conformite/dossiers/KYC-2026-0061", responsable: false, rendu: () => <DossierView {...societe} /> },
  {
    nom: "dossiers-liste",
    chemin: "/admin/conformite/dossiers",
    rendu: () => <DossiersListeView lignes={lignes} rappels={rappelsDossiers(lignes, AUJOURDHUI)} filtre="tous" compteurs={compteurs} aujourdhui={AUJOURDHUI} sql50 cleAbsente={false} />,
  },
];
