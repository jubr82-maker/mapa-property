// Chantier 2B (dec. 2026) : ecrans de l'espace conformite pour les captures
// (rendu statique hors de Next, donnees de demonstration fictives).
import { EspaceView, type EspaceProps } from "../../app/admin/conformite/_components/EspaceView";
import { JournalView, type LigneJournalEcran } from "../../app/admin/conformite/_components/JournalView";
import { RegistreView, type LigneRegistreEcran } from "../../app/admin/conformite/_components/RegistreView";
import { ReglagesView } from "../../app/admin/conformite/_components/ReglagesView";
import {
  bilanAED, calculerPointsAED, chiffresAnnee, documentsReference, echeances, etatsRegistres,
  type DossierResume, type EtatListe, type ReglagesConformite,
} from "../../lib/conformite/ecrans/espace";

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

const listes: EtatListe[] = [
  { liste: "ue", version: "2026-12-09", telecharge_le: "2026-12-10T05:00:00Z", nb_entrees: 5832, active: true },
  { liste: "onu", version: "2026-12-08", telecharge_le: "2026-12-10T05:01:00Z", nb_entrees: 1004, active: true },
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

const points = calculerPointsAED({
  reglages,
  dossiers,
  filtrages: dossiers.flatMap((d) => [{ dossier_id: d.id, source: "sanctions_ue" }, { dossier_id: d.id, source: "sanctions_onu" }]),
  societes: ["s1"],
  beneficiaires: [{ societe_id: "s1", identite_verifiee: true, rbe_extrait_depose: true }],
  derniereFormation: null,
  dernierControle: null,
  listes,
  maintenant,
});

const demoEspace: EspaceProps = {
  sqlManquant: false,
  bilan: bilanAED(points),
  points,
  organisation: { responsableNom: "Frédéric Mannis", responsableFonction: "gérant", suppleantNom: "Julien Brebion", nominationLe: null, goamlLe: null },
  documents: documentsReference(reglages, maintenant),
  chiffres: chiffresAnnee({
    annee: 2026,
    affaires: [
      ...Array.from({ length: 14 }, (_, i) => ({ id: `v${i}`, type_affaire: "vente", prix: 650000 + i * 120000, statut: "acte_signe", cree_le: "2026-03-01T10:00:00Z" })),
      ...Array.from({ length: 6 }, (_, i) => ({ id: `l${i}`, type_affaire: "location_inferieure", prix: 2400, statut: "bail_signe", cree_le: "2026-05-01T10:00:00Z" })),
    ],
    parties: Array.from({ length: 28 }, (_, i) => ({ affaire_id: i < 14 ? `v${i}` : `l${i - 14}`, contact_id: `c${i}`, role: i % 2 ? "acquereur" : "vendeur", type_contact: i % 9 === 0 ? "societe" : "personne_physique" })),
    dossiers: [{ contact_id: "c3", affaire_id: "v3", mode_rencontre: "a_distance" }],
    declarationsCrf: 0,
  }),
  registres: etatsRegistres({ dossiers: 41, beneficiaires: 6, filtrages: 58, vigilance: 1, demandes: 0, formations: 0, controles: 0, incidents: 0, reprise: 12, veille: 3 }, 12),
  echeances: echeances({ derniereFormation: null, dossiers, maintenant }),
  veille: [
    { id: "v1", date_veille: "2026-12-10", source: "Journal officiel de l'Union européenne", texte_reference: "Règlement (UE) 2024/1624, applicable le 10 juillet 2027", resume: "Paiement en espèces plafonné à 10 000 €, identification dès 3 000 € payés en espèces.", impact: null, action_prevue: "À intégrer", faite_le: null },
    { id: "v2", date_veille: "2026-12-10", source: "AED", texte_reference: "Circulaire AED 792 quater du 26 janvier 2026", resume: "Identification et vérification, dont l'identification à distance.", impact: null, action_prevue: "À relire", faite_le: null },
    { id: "v3", date_veille: "2026-12-10", source: "GAFI", texte_reference: "Listes du GAFI, octobre 2026", resume: "Pays à haut risque et pays sous surveillance renforcée, mis à jour trois fois par an.", impact: null, action_prevue: "Intégrées", faite_le: null },
  ],
  listes,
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
  { nom: "conformite-registre-formations", rendu: () => <RegistreView slug="formations" lignes={formations} sqlManquant={false} /> },
  { nom: "conformite-reglages", rendu: () => <ReglagesView reglages={reglages} sqlManquant={false} listes={listes} /> },
  { nom: "conformite-journal", rendu: () => <JournalView lignes={journal} objet={null} sqlManquant={false} /> },
];
