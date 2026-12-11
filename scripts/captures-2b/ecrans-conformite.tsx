// Chantier 2B (dec. 2026) : ecrans de l'espace conformite pour les captures
// (rendu statique hors de Next, donnees de demonstration fictives).
import { EspaceView, type EspaceProps } from "../../app/admin/conformite/_components/EspaceView";
import { JournalView, type LigneJournalEcran } from "../../app/admin/conformite/_components/JournalView";
import { RegistreView, type LigneRegistreEcran } from "../../app/admin/conformite/_components/RegistreView";
import { ReglagesView } from "../../app/admin/conformite/_components/ReglagesView";
import {
  bilanAED, calculerPointsAED, chiffresAnnee, documentsReference, echeances, etatsRegistres, fraicheurListes, jourLux,
  type DossierResume, type EtatListe, type LigneVeille, type ReglagesConformite,
} from "../../lib/conformite/ecrans/espace";
import { dernieresSignatures, type Signature } from "../../lib/conformite/ecrans/signatures";

const maintenant = new Date("2026-12-10T09:30:00Z");

const reglages: ReglagesConformite = {
  responsable_nom: "Frédéric Mannis",
  responsable_fonction: "gérant",
  responsable_email: null,
  suppleant_nom: "Julien Brebion",
  suppleant_email: "j.brebion@mapagroup.org",
  nomination_signee_le: null,
  goaml_acces_le: null,
  politique_version: null,
  politique_approuvee_le: null,
  evaluation_risques_le: null,
  traduction_en_validee: true,
  traduction_de_validee: false,
  seuil_ressemblance: 0.85,
};

// Espace conformite utilisable (dec. 2026) : deux etats de l'espace.
//   - vide : rien de signe, listes jamais telechargees, registres vides ;
//   - tout signe : nomination, politique et evaluation deposees, listes
//     du matin, goAML et registres a jour (9 points sur 9).
const listes: EtatListe[] = [
  { liste: "ue", version: "2026-12-09T17:02:11", telecharge_le: "2026-12-10T05:00:00Z", nb_entrees: 5832, active: true },
  { liste: "onu", version: "2026-12-08T09:00:02", telecharge_le: "2026-12-10T05:01:00Z", nb_entrees: 1004, active: true },
];

const etats = (a: number) => ["fait", "fait", "sans_objet", "fait", a ? "a_faire" : "fait", "fait", "sans_objet", "fait"] as DossierResume["etats"];
const dossiers: DossierResume[] = Array.from({ length: 12 }, (_, i) => ({
  id: `d${i}`,
  contact_id: `c${i}`,
  affaire_id: `a${i % 8}`,
  affaire_statut: "en_cours",
  etats: etats(i < 2 ? 1 : 0),
  mode_rencontre: i === 3 ? "a_distance" : "en_personne",
  prochaine_revue: i === 4 ? "2026-12-28" : "2027-06-30",
  fin_relation: null,
  fin_conservation: null,
  expiration: i === 5 ? "2027-01-15" : "2030-05-01",
}));
const dossiersComplets: DossierResume[] = dossiers.map((d) => ({ ...d, etats: etats(0) }));
const tousFiltres = dossiers.flatMap((d) => [{ dossier_id: d.id, source: "sanctions_ue" }, { dossier_id: d.id, source: "sanctions_onu" }]);

const chiffres = chiffresAnnee({
  annee: 2026,
  affaires: [
    ...Array.from({ length: 14 }, (_, i) => ({ id: `v${i}`, type_affaire: "vente", prix: 650000 + i * 120000, statut: "acte_signe", cree_le: "2026-03-01T10:00:00Z" })),
    ...Array.from({ length: 6 }, (_, i) => ({ id: `l${i}`, type_affaire: "location_inferieure", prix: 2400, statut: "bail_signe", cree_le: "2026-05-01T10:00:00Z" })),
  ],
  parties: Array.from({ length: 28 }, (_, i) => ({ affaire_id: i < 14 ? `v${i}` : `l${i - 14}`, contact_id: `c${i}`, role: i % 2 ? "acquereur" : "vendeur", type_contact: i % 9 === 0 ? "societe" : "personne_physique" })),
  dossiers: [{ contact_id: "c3", affaire_id: "v3", mode_rencontre: "a_distance" }],
  declarationsCrf: 0,
});

const veille: LigneVeille[] = [
  { id: "v1", date_veille: "2026-12-10", source: "Journal officiel de l'Union européenne", texte_reference: "Règlement (UE) 2024/1624, applicable le 10 juillet 2027", resume: "Paiement en espèces plafonné à 10 000 €, identification dès 3 000 € payés en espèces.", impact: null, action_prevue: "À intégrer", faite_le: null },
  { id: "v2", date_veille: "2026-12-10", source: "AED", texte_reference: "Circulaire AED 792 quater du 26 janvier 2026", resume: "Identification et vérification, dont l'identification à distance.", impact: null, action_prevue: "À relire", faite_le: null },
  { id: "v3", date_veille: "2026-12-10", source: "GAFI", texte_reference: "Listes du GAFI, octobre 2026", resume: "Pays à haut risque et pays sous surveillance renforcée, mis à jour trois fois par an.", impact: null, action_prevue: "Intégrées", faite_le: null },
];

// --- Etat vide -------------------------------------------------------------
const pointsVide = calculerPointsAED({
  reglages,
  dossiers,
  filtrages: [],
  societes: ["s1"],
  beneficiaires: [{ societe_id: "s1", identite_verifiee: true, rbe_extrait_depose: true }],
  derniereFormation: null,
  dernierControle: null,
  listes: [],
  maintenant,
});

const demoEspace: EspaceProps = {
  sqlManquant: false,
  bilan: bilanAED(pointsVide),
  points: pointsVide,
  organisation: { responsableNom: "Frédéric Mannis", responsableFonction: "gérant", suppleantNom: "Julien Brebion", nominationLe: null, goamlLe: null, suppleantPret: true, questionnaireReluLe: null, noticeRelueLe: null },
  documents: documentsReference(reglages, maintenant),
  chiffres,
  registres: etatsRegistres({ dossiers: 12, beneficiaires: 1, filtrages: 0, vigilance: 0, demandes: 0, formations: 0, controles: 0, incidents: 0, reprise: 12, veille: 3 }, 12),
  echeances: echeances({ derniereFormation: null, dossiers, maintenant }),
  veille,
  listes: [],
  fraicheur: fraicheurListes([], maintenant),
  signatures: {},
  controles: { ppe: 12, presse: 12, beneficiaires: 1 },
  aujourdhui: jourLux(maintenant),
};

// --- Etat tout signe ---------------------------------------------------------
const reglagesSignes: ReglagesConformite = {
  ...reglages,
  nomination_signee_le: "2026-12-11",
  goaml_acces_le: "2026-12-01",
  politique_version: "1.0",
  politique_approuvee_le: "2026-12-11",
  evaluation_risques_le: "2026-12-11",
  questionnaire_societe_relu_le: "2026-12-11",
  notice_relue_le: "2026-12-11",
};
const signes: Signature[] = [
  { id: "00000000-0000-4000-8000-000000000001", document: "nomination", signe_le: "2026-12-11", signataire: "Frédéric Mannis", version: null, depose_le: "2026-12-11T09:00:00Z" },
  { id: "00000000-0000-4000-8000-000000000002", document: "politique", signe_le: "2026-12-11", signataire: "Frédéric Mannis", version: "1.0", depose_le: "2026-12-11T09:05:00Z" },
  { id: "00000000-0000-4000-8000-000000000003", document: "evaluation", signe_le: "2026-12-11", signataire: "Frédéric Mannis", version: null, depose_le: "2026-12-11T09:10:00Z" },
];
const pointsSignes = calculerPointsAED({
  reglages: reglagesSignes,
  dossiers: dossiersComplets,
  filtrages: tousFiltres,
  societes: ["s1"],
  beneficiaires: [{ societe_id: "s1", identite_verifiee: true, rbe_extrait_depose: true }],
  derniereFormation: "2026-11-18",
  dernierControle: "2026-12-02",
  listes,
  maintenant,
});
const demoEspaceSigne: EspaceProps = {
  ...demoEspace,
  bilan: bilanAED(pointsSignes),
  points: pointsSignes,
  organisation: { ...demoEspace.organisation, nominationLe: "2026-12-11", goamlLe: "2026-12-01", questionnaireReluLe: "2026-12-11", noticeRelueLe: "2026-12-11" },
  documents: documentsReference(reglagesSignes, maintenant),
  registres: etatsRegistres({ dossiers: 12, beneficiaires: 1, filtrages: 24, vigilance: 0, demandes: 0, formations: 2, controles: 1, incidents: 0, reprise: 12, veille: 3 }, 0),
  echeances: echeances({ derniereFormation: "2026-11-18", dossiers: dossiersComplets, maintenant }),
  listes,
  fraicheur: fraicheurListes(listes, maintenant),
  signatures: dernieresSignatures(signes),
  controles: { ppe: 0, presse: 0, beneficiaires: 0 },
};

const formations: LigneRegistreEcran[] = [
  { id: "f1", date_formation: "2026-11-18", personne: "Julien Brebion", type_formation: "annuelle", theme: "Nouvelle circulaire AED et identification à distance", duree_heures: 3, formateur: "Organisme de formation agréé" },
  { id: "f2", date_formation: "2025-09-04", personne: "Frédéric Mannis", type_formation: "premier_dossier", theme: "Obligations anti-blanchiment des agents immobiliers", duree_heures: 4, formateur: null },
];

const journal: LigneJournalEcran[] = [
  { id: "1", le: "2026-12-10T08:42:00Z", qui: "j.brebion@mapagroup.org", objet: "dossier", action: "ouverture", reference: "KYC-2026-0041" },
  { id: "2", le: "2026-12-10T08:40:00Z", qui: "j.brebion@mapagroup.org", objet: "registre", action: "creation", reference: null },
  { id: "3", le: "2026-12-09T16:12:00Z", qui: "j.brebion@mapagroup.org", objet: "export_registres", action: "refus", reference: null },
  { id: "4", le: "2026-12-09T15:03:00Z", qui: "j.brebion@mapagroup.org", objet: "envoi_documents", action: "envoi", reference: "A-2026-0007" },
  { id: "5", le: "2026-12-09T14:55:00Z", qui: "j.brebion@mapagroup.org", objet: "contact", action: "ouverture", reference: "C-2026-0142" },
  { id: "6", le: "2026-12-08T10:20:00Z", qui: "j.brebion@mapagroup.org", objet: "piece", action: "telechargement", reference: "KYC-2026-0038" },
];

export const ecrans = [
  { nom: "conformite-espace", rendu: () => <EspaceView {...demoEspace} /> },
  { nom: "conformite-espace-tout-signe", rendu: () => <EspaceView {...demoEspaceSigne} /> },
  { nom: "conformite-registre-formations", rendu: () => <RegistreView slug="formations" lignes={formations} sqlManquant={false} /> },
  { nom: "conformite-reglages", rendu: () => <ReglagesView reglages={reglages} sqlManquant={false} listes={listes} /> },
  { nom: "conformite-journal", rendu: () => <JournalView lignes={journal} objet={null} sqlManquant={false} /> },
];
