// Chantier 2B (dec. 2026) : ecrans des affaires pour les captures
// (maquettes 5 et 8), avec des donnees de demonstration FICTIVES (noms
// inventes, references au bon format). Rendu par construire.tsx.
import type { Ecran } from "./construire";
import { ListeView } from "@/app/admin/affaires/_components/ListeView";
import { NouvelleView } from "@/app/admin/affaires/_components/NouvelleView";
import { FicheView } from "@/app/admin/affaires/_components/FicheView";
import { PartieView } from "@/app/admin/affaires/_components/PartieView";
import { EnvoiView } from "@/app/admin/affaires/_components/EnvoiView";
import { corpsMail, DESTINATAIRE_DOCUMENTS, sujetMail } from "@/lib/conformite/mail";
import { nomsFichiers } from "@/lib/conformite/documents/generer";
import { cleCombinaison, type CodeDoc, type DocPrevu } from "@/lib/crm/affaires-calculs";
import type { FicheAffaire, LigneAffaire, TitreAffaire } from "@/lib/crm/affaires";

const HAGEN: TitreAffaire = { type: "vente", typeBien: "maison", commune: "Hagen", elide: false, bienTitre: "Maison familiale avec jardin" };

const lignes: LigneAffaire[] = [
  { reference: "A-2026-0017", titre: HAGEN, bienRef: "B-2026-0031", prix: 1_490_000, parties: ["C-2026-0098", "C-2026-0142"], statut: "en_cours", points: 2, dateCompromis: "2026-12-16" },
  { reference: "A-2026-0016", titre: { type: "location_10000_plus", typeBien: "maison", commune: "Esch-sur-Alzette", elide: true, bienTitre: null }, bienRef: "B-2026-0027", prix: 12_500, parties: ["C-2026-0120", "C-2026-0131"], statut: "en_cours", points: 0, dateCompromis: "2027-01-05" },
  { reference: "A-2026-0014", titre: { type: "vente", typeBien: "appartement", commune: "Dudelange", elide: false, bienTitre: null }, bienRef: "B-2026-0019", prix: 685_000, parties: ["C-2026-0077", "C-2026-0089"], statut: "compromis_signe", points: 0, dateCompromis: "2026-11-20" },
  { reference: "A-2026-0011", titre: { type: "location_inferieure", typeBien: "appartement", commune: "Bettembourg", elide: false, bienTitre: null }, bienRef: "B-2026-0012", prix: 1_850, parties: ["C-2026-0061"], statut: "en_cours", points: 0, dateCompromis: null },
  { reference: "A-2026-0008", titre: { type: "vente", typeBien: "terrain", commune: "Mondercange", elide: false, bienTitre: null }, bienRef: "B-2026-0007", prix: 420_000, parties: ["C-2026-0040"], statut: "abandonnee", points: 1, dateCompromis: null },
];

const ID = "6f1c2a7e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const P1 = "11111111-2222-4333-8444-555555555555";
const P2 = "66666666-7777-4888-8999-000000000000";

const fiche: FicheAffaire = {
  id: ID,
  reference: "A-2026-0017",
  titre: HAGEN,
  bienRef: "B-2026-0031",
  prix: 1_490_000,
  ouverteLe: "2026-12-08T09:12:00Z",
  chargePar: "Julien",
  statut: "en_cours",
  signature: "compromis",
  dateCompromis: "2026-12-16",
  raisons: [
    { cle: "dossier_non_valide", dossier: "KYC-2026-0031", contact: "C-2026-0142", role: "acquereur" },
    { cle: "piece_manquante", contact: "C-2026-0142", role: "acquereur", piece: "accord_pret" },
  ],
  parties: [
    { id: P1, role: "vendeur", nom: "Client Exemple 15 et Client Exemple 16", contactRef: "C-2026-0098", societe: false, avecPret: null, risque: "faible", dossierRef: "KYC-2026-0029", etapes: { faites: 8, total: 8 } },
    { id: P2, role: "acquereur", nom: "Client Exemple 8", contactRef: "C-2026-0142", societe: false, avecPret: true, risque: null, dossierRef: "KYC-2026-0031", etapes: { faites: 6, total: 8 } },
  ],
  controles: [
    { cle: "identifies", etat: "fait" },
    { cle: "pouvoirs", etat: "sans_objet" },
    { cle: "beneficiaires", etat: "sans_objet" },
    { cle: "filtrage", etat: "fait" },
    { cle: "objet", etat: "fait" },
    { cle: "dossiers_valides", etat: "a_faire", valeur: { n: 1, total: 2 } },
    { cle: "alerte", etat: "fait", valeur: "aucune" },
  ],
  matrice: {
    colonnes: [P1, P2],
    lignes: [
      { piece: "piece_identite", cellules: ["recue", "recue"] },
      { piece: "justificatif_domicile", cellules: ["recue", "recue"] },
      { piece: "titre_sejour", cellules: ["selon", "selon"] },
      { piece: "titre_propriete", cellules: ["recue", "non_concernee"] },
      { piece: "certificat_energetique", cellules: ["recue", "non_concernee"] },
      { piece: "extrait_cadastral", cellules: ["recue", "non_concernee"] },
      { piece: "compte_reception_prix", cellules: ["recue", "non_concernee"] },
      { piece: "documents_copropriete", cellules: ["sans_objet", "non_concernee"] },
      { piece: "questionnaire_client", cellules: ["non_concernee", "recue"] },
      { piece: "preuve_fonds_propres", cellules: ["non_concernee", "recue"] },
      { piece: "accord_pret", cellules: ["non_concernee", "manque"] },
      { piece: "origine_apport", cellules: ["non_concernee", "recue"] },
      { piece: "notice_donnees_remise", cellules: ["recue", "recue"] },
    ],
  },
  manquantes: [{ id: "99999999-8888-4777-8666-555555555555", piece: "accord_pret", role: "acquereur", partieId: P2, demandeeLe: "2026-12-08", relanceLe: "2026-12-09" }],
  avantSignature: { refiltrages: 0, prixConforme: true, fluxCoherents: true, vigilance: "sans_objet" },
  cloture: { dateActe: null, finRelation: null, conservation: null },
  docsPartie: P2,
  documents: [
    { doc: "pieces", etat: "envoye", le: "2026-12-08T10:00:00Z" },
    { doc: "questionnaire", etat: "recu", le: "2026-12-09" },
    { doc: "notice", etat: "remis", le: "2026-12-08" },
    { doc: "questionnaire_societe", etat: "sans_objet", le: null },
  ],
  sql50: true,
  cle: true,
  bien: {
    sql55: true,
    type: "vente",
    valeurs: { rue: "12 rue de l'Exemple", code_postal: "L-8211", ville: "Mamer", pays: "LU", compromisEtat: "prevu", dateCompromis: "2026-12-16", actePrecision: "au_plus_tard", dateActe: "2027-01-29", prix: "1490000", notaire: "", inconnus: [] },
    adresseReprise: null,
    manquants: ["notaire"],
    listes: { pays: [{ code: "LU", nom: "Luxembourg" }], codesPostaux: [[8211, 8211, "Mamer"]], villesLu: ["Mamer"] },
  },
};

const ficheOk: FicheAffaire = {
  ...fiche,
  raisons: [],
  parties: fiche.parties.map((p) => ({ ...p, risque: "faible", etapes: { faites: 8, total: 8 } })),
  controles: fiche.controles.map((c) => (c.cle === "dossiers_valides" ? { ...c, etat: "fait", valeur: { n: 2, total: 2 } } : c)),
  manquantes: [],
  matrice: { ...fiche.matrice, lignes: fiche.matrice.lignes.map((l) => ({ ...l, cellules: l.cellules.map((c) => (c === "manque" ? "recue" : c)) })) },
};

const noms = nomsFichiers("A-2026-0017", "acquereur");
const docs: DocPrevu[] = [
  { code: "questionnaire", societe: false, fichiers: [{ nom: noms.questionnairePdf, format: "pdf_a_remplir" }, { nom: noms.questionnaireDocx, format: "word" }] },
  { code: "pieces", societe: false, fichiers: [{ nom: noms.pieces, format: "pdf" }] },
  { code: "notice", societe: false, fichiers: [{ nom: noms.notice, format: "pdf" }] },
];
const corps: Record<string, string> = {};
for (let m = 1; m < 8; m++) {
  const c = docs.map((d) => d.code).filter((_, i) => m & (1 << i)) as CodeDoc[];
  corps[cleCombinaison(c)] = corpsMail({ typeAffaire: "vente", role: "acquereur", dateSignature: "2026-12-16", fichiers: docs.filter((d) => c.includes(d.code)).flatMap((d) => d.fichiers.map((f) => f.nom)) });
}

export const ecrans: Ecran[] = [
  { nom: "affaires-liste", chemin: "/admin/affaires", rendu: () => <ListeView lignes={lignes} filtre="toutes" /> },
  { nom: "affaires-nouvelle", chemin: "/admin/affaires/nouvelle", rendu: () => <NouvelleView biens={[{ id: ID, reference: "B-2026-0031", titre: "Maison familiale avec jardin", commune: "Hagen" }]} cle /> },
  { nom: "affaires-fiche", chemin: "/admin/affaires/A-2026-0017", rendu: () => <FicheView fiche={fiche} /> },
  { nom: "affaires-fiche-ok", chemin: "/admin/affaires/A-2026-0017", rendu: () => <FicheView fiche={ficheOk} /> },
  {
    nom: "affaires-fiche-non-responsable",
    chemin: "/admin/affaires/A-2026-0017",
    responsable: false,
    rendu: () => <FicheView fiche={{ ...fiche, controles: fiche.controles.map((c) => (c.cle === "alerte" ? { cle: "alerte", etat: "sans_objet", valeur: "voir_responsable" } : c)) }} />,
  },
  {
    nom: "affaires-partie",
    chemin: "/admin/affaires/A-2026-0017/partie",
    rendu: () => (
      <PartieView
        affaireId={ID}
        reference="A-2026-0017"
        titre={HAGEN}
        q="weil"
        resultats={[
          { id: P2, reference: "C-2026-0142", nom: "Client Exemple 8", societe: false },
          { id: "22222222-3333-4444-8555-666666666666", reference: "C-2026-0150", nom: "Client Exemple 9", societe: false },
        ]}
        societes={[{ id: "33333333-4444-4555-8666-777777777777", reference: "C-2026-0105", nom: "Client Exemple 10", societe: true }]}
        cle
      />
    ),
  },
  {
    nom: "affaires-envoi",
    chemin: "/admin/affaires/A-2026-0017/envoi",
    rendu: () => (
      <EnvoiView
        reference="A-2026-0017"
        titre={HAGEN}
        bienRef="B-2026-0031"
        dateCompromis="2026-12-16"
        parties={fiche.parties.map((p) => ({ id: p.id, role: p.role, nom: p.nom, contactRef: p.contactRef }))}
        partie={{ role: "acquereur", nom: "Client Exemple 8", contactRef: "C-2026-0142", societe: false }}
        form={{
          affaireId: ID,
          partieId: P2,
          docs,
          langues: [
            { code: "fr", autorisee: true },
            { code: "en", autorisee: false },
            { code: "de", autorisee: false },
          ],
          langueDefaut: "fr",
          destinataire: DESTINATAIRE_DOCUMENTS,
          sujet: sujetMail("vente", "acquereur", "Hagen"),
          corps,
          emailClient: "exemple8@domaine-test.lu",
        }}
      />
    ),
  },
];
