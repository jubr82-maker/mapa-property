// Chantier 2B (dec. 2026) : ecrans des contacts pour les captures
// (maquettes 1, 2 et 3, plus creation et reprise), avec des donnees de
// demonstration FICTIVES (noms inventes, references au bon format).
// Rendu par construire.tsx.
import type { Ecran } from "./construire";
import { ListeContactsView, type LigneVue } from "@/app/admin/contacts/_components/ListeContactsView";
import { FILTRES_DEFAUT, type VueListe } from "@/lib/crm/liste-filtres";
import { FicheView, type FicheProps } from "@/app/admin/contacts/_components/FicheView";
import { DoublonsView, type FicheComparee } from "@/app/admin/contacts/_components/DoublonsView";
import { FormView } from "@/app/admin/contacts/_components/FormView";
import { RepriseView } from "@/app/admin/contacts/_components/RepriseView";
import { ADRESSE_FORMULAIRE, COMMUNES, LISTES_FORMULAIRE, VALEURS_VIDES } from "@/app/admin/contacts/_components/valeurs";

// Mercredi 9 decembre 2026, 18 h 30 (Luxembourg).
const MAINTENANT = "2026-12-09T17:30:00.000Z";

// Liste reellement affichee par /admin/contacts (IA104, 28 dec. 2026) : avant,
// la capture montrait une ancienne liste qui n'est plus a l'ecran.
const ligne = (o: Pick<LigneVue, "reference" | "nom"> & Partial<LigneVue>): LigneVue => ({
  prenom: "Client",
  type_contact: "personne_physique",
  langue: "fr",
  roles: [],
  projet: null,
  projet_deduit: false,
  recherche: { types: [], communes: [], chambres_min: null, budget_min: null, budget_max: null },
  vend: { types: [], commune: null, prix: null },
  demande: null,
  etape: "nouveau",
  accord: "a_demander",
  kyc: "pas_commence",
  compatibles: 0,
  prochaine_action: null,
  prochaine_action_le: null,
  retard: false,
  a_anonymiser: false,
  anonymise: false,
  telephone: null,
  email: null,
  ...o,
});
const lignes: LigneVue[] = [
  ligne({ reference: "C-2026-0142", nom: "Exemple 1", telephone: "+352 000 000 001", email: "exemple1@domaine-test.lu", roles: ["acheteur", "vendeur"], projet: "achat", recherche: { types: ["maison"], communes: ["Steinfort", "Mamer", "Bertrange"], chambres_min: 4, budget_min: 1200000, budget_max: 1600000 }, demande: { le: "2026-12-08T15:10:00.000Z", origine: "Site internet", bien: "Maison 4 chambres, Hagen" }, etape: "visite", accord: "oui", kyc: "verifie", compatibles: 3, prochaine_action: "Rappeler pour la visite de Hagen", prochaine_action_le: "2026-12-10T09:00:00.000Z" }),
  ligne({ reference: "C-2026-0187", nom: "Exemple 2", telephone: "+352 000 000 001", roles: ["acheteur"], projet: "achat", projet_deduit: true }),
  ligne({ reference: "C-2026-0139", nom: "Exemple 3", telephone: "+352 000 000 003", email: "exemple3@domaine-test.lu", langue: "de", roles: ["vendeur"], projet: "vente", vend: { types: ["appartement"], commune: "Esch-sur-Alzette", prix: 689000 }, demande: { le: "2026-12-02T08:45:00.000Z", origine: "Estimation en ligne", bien: null }, etape: "en_cours", kyc: "en_cours", prochaine_action: "Envoyer l'estimation signée", prochaine_action_le: "2026-12-07T10:00:00.000Z", retard: true }),
  ligne({ reference: "C-2026-0131", nom: "Exemple 4", telephone: "+352 000 000 004", email: "exemple4@domaine-test.lu", langue: "en", roles: ["locataire"], projet: "location", recherche: { types: ["appartement"], communes: ["Luxembourg"], chambres_min: 2, budget_min: null, budget_max: 2400 }, demande: { le: "2026-11-28T16:20:00.000Z", origine: "Portail immobilier", bien: "Studio meublé, Bettembourg" }, etape: "en_cours", accord: "non", kyc: "sans_objet", compatibles: 1, prochaine_action: "Proposer deux visites", prochaine_action_le: "2026-12-11T14:00:00.000Z" }),
  ligne({ reference: "C-2026-0118", nom: "Exemple 5", telephone: "+352 000 000 005", email: "exemple5@domaine-test.lu", roles: ["bailleur", "investisseur"], projet: "achat", etape: "offre", kyc: "refuse" }),
  ligne({ reference: "C-2023-0102", nom: "Client Exemple 6", prenom: null, telephone: "+352 000 000 006", email: "exemple6@domaine-test.lu", roles: ["vendeur"], projet: "vente", vend: { types: ["bureau"], commune: "Bertrange", prix: null }, etape: "cloture", a_anonymiser: true }),
];
const compteurs: Record<VueListe, number> = { tous: 128, acquereurs: 74, location: 15, vendeurs: 31, a_relancer: 40, accord_a_demander: 22, a_anonymiser: 1 };

const fiche: FicheProps = {
  contact: {
    reference: "C-2026-0142",
    nom: "Exemple 1",
    prenom: "Client",
    type_contact: "personne_physique",
    langue: "fr",
    roles: ["acheteur", "vendeur"],
    telephone: "+352 000 000 001",
    email: "exemple1@domaine-test.lu",
    adresse: "1, rue de l'Exemple, L-0000 Ville-Test",
    projet: "achat",
    types_bien: ["maison"],
    communes: ["Steinfort", "Mamer", "Bertrange"],
    chambres_min: 4,
    budget_min: 1200000,
    budget_max: 1600000,
    options_bien: ["jardin"],
    prochaine_action: "Rappeler pour la visite de Hagen",
    prochaine_action_le: "2026-12-10T09:00:00.000Z",
    consentement_offres: true,
    consentement_le: "2026-03-12",
    source: "portail_immobilier",
    reference_externe: "AP-58213",
    origine_table: null,
    charge_par: "Julien",
  },
  historique: [
    { id: "h1", le: "2026-12-08T15:10:00.000Z", type_echange: "appel", texte: "Intéressée par Hagen, veut visiter samedi." },
    { id: "h2", le: "2026-12-02T10:00:00.000Z", type_echange: "email_envoye", texte: "Sélection de 3 maisons, ouvert 2 fois." },
    { id: "h3", le: "2026-11-21T14:00:00.000Z", type_echange: "visite", texte: "Maison à Mamer : trop de travaux à son goût." },
    { id: "h4", le: "2026-11-14T09:00:00.000Z", type_echange: "demande", texte: "Formulaire du site, page Steinfort." },
  ],
  biens: (() => {
    const liste = {
      non_situes: 1,
      biens: [
        { reference: "B-2026-0031", titre: "Maison 4 chambres, Hagen", commune: "Steinfort", prix: 1490000, chambres: 4, score: 94, au_dessus_pct: null, distance_km: 2.6 },
        { reference: "B-2026-0027", titre: "Maison jumelée, Steinfort", commune: "Steinfort", prix: 1395000, chambres: 5, score: 81, au_dessus_pct: null, distance_km: 0 },
        { reference: "B-2026-0019", titre: "Maison 4 chambres, Mamer", commune: "Mamer", prix: 1650000, chambres: 4, score: 72, au_dessus_pct: 3, distance_km: 0 },
      ],
    };
    return { memePays: liste, tousPays: liste };
  })(),
  doublons: [{ reference: "C-2026-0187", motifs: ["meme_telephone", "nom_proche"] }],
  conformite: { kyc: "verifie", piece_fichiers: 1, fin_conservation: "2029-12-09" },
  fusions: [],
  typesEchange: ["appel", "email_envoye", "email_recu", "visite", "rendez_vous", "demande", "note", "action_faite", "documents_envoyes"],
  maintenantIso: MAINTENANT,
  sql50: true,
  cle: true,
  illisible: false,
};

const ficheA: FicheComparee = {
  reference: "C-2026-0142",
  nom: "Exemple 1",
  prenom: "Client",
  telephone: "+352 000 000 001",
  email: "exemple1@domaine-test.lu",
  adresse: "1, rue de l'Exemple, L-0000 Ville-Test",
  roles: ["acheteur", "vendeur"],
  projet: "achat",
  types_bien: ["maison"],
  communes: ["Steinfort", "Mamer"],
  chambres_min: 4,
  budget_min: 1200000,
  budget_max: 1600000,
  options_bien: ["jardin"],
  consentement_offres: true,
  consentement_le: "2026-03-12",
  langue: "fr",
  source: "site_internet",
  origine_table: null,
  vend_types_bien: ["maison"],
  vend_commune: "Mamer",
  vend_prix: 900000,
  prochaine_action: null,
  prochaine_action_le: null,
  charge_par: "Julien Brebion",
  reference_externe: null,
  fiche: { profession: "Profession exemple" },
};
const ficheB: FicheComparee = {
  ...ficheA,
  reference: "C-2026-0187",
  nom: "Exemple 2",
  email: "exemple2@domaine-test.lu",
  adresse: null,
  roles: ["acheteur"],
  communes: ["Steinfort"],
  budget_min: null,
  budget_max: 1500000,
  consentement_offres: null,
  consentement_le: null,
  langue: "de",
  source: "portail_immobilier",
};

export const ecrans: Ecran[] = [
  {
    nom: "contacts-liste",
    chemin: "/admin/contacts",
    rendu: () => (
      <ListeContactsView
        lignes={lignes}
        total={128}
        n={100}
        filtres={FILTRES_DEFAUT}
        query=""
        compteurs={compteurs}
        vues={[{ id: "50000000-0000-4000-8000-000000000001", nom: "Maisons à Steinfort", query: "commune=Steinfort", n: 9 }]}
        communes={["Bertrange", "Esch-sur-Alzette", "Luxembourg", "Mamer", "Steinfort"]}
        origines={["Estimation en ligne", "Portail immobilier", "Site internet"]}
        maintenantIso={MAINTENANT}
        etat={{ sql50: true, sql59: true, sql60: true, cle: true, erreur: false }}
        doublons={1}
        modeles={[{ id: "suivi", nom: "Suivi de la demande", groupe: "Suivi" }]}
      />
    ),
  },
  { nom: "contacts-fiche", chemin: "/admin/contacts/C-2026-0142", rendu: () => <FicheView {...fiche} /> },
  {
    nom: "contacts-fiche-sans-action",
    chemin: "/admin/contacts/C-2026-0131",
    rendu: () => (
      <FicheView
        {...fiche}
        contact={{ ...fiche.contact, reference: "C-2026-0131", nom: "Exemple 4", prenom: "Client", prochaine_action: null, prochaine_action_le: null, roles: ["locataire"], projet: "location", types_bien: ["appartement"], communes: ["Luxembourg"], chambres_min: 2, budget_min: null, budget_max: 2400, options_bien: ["balcon"], consentement_offres: null, consentement_le: null, origine_table: "leads", source: "site_internet", reference_externe: null }}
        biens={{ memePays: { biens: [], non_situes: 0 }, tousPays: { biens: [], non_situes: 0 } }}
        doublons={[]}
        conformite={{ kyc: "aucun", piece_fichiers: 0, fin_conservation: null }}
        fusions={[{ id: "8f0f4a52-6f1b-4f3e-9d7a-2c1b0e3d4a51", absorbe_reference: "C-2026-0128", annulable_jusqu: "2026-12-30T10:00:00.000Z" }]}
      />
    ),
  },
  { nom: "contacts-doublons", chemin: "/admin/contacts/doublons", rendu: () => <DoublonsView mode="comparaison" a={ficheA} b={ficheB} motifs={["meme_telephone", "nom_proche"]} ecartee={false} sql50 cle /> },
  {
    nom: "contacts-doublons-liste",
    chemin: "/admin/contacts/doublons",
    rendu: () => <DoublonsView mode="liste" paires={[{ a: "C-2026-0142", b: "C-2026-0187", nomA: "Client Exemple 1", nomB: "Client Exemple 2", motifs: ["meme_telephone", "nom_proche"] }]} sql50 cle />,
  },
  {
    nom: "contacts-nouveau",
    chemin: "/admin/contacts/nouveau",
    rendu: () => (
      <FormView
        reference={null}
        initial={{ ...VALEURS_VIDES, nom: "Exemple 7", prenom: "Client", telephone: "+352 000 000 007", roles: ["acheteur"], projet: "achat", types_bien: ["maison", "appartement"], communes: ["Bertrange", "Strassen"], chambres_min: "3", budget_max: "950000", options_bien: ["jardin", "garage"], source: "recommandation" }}
        listes={LISTES_FORMULAIRE}
        communes={COMMUNES}
        {...ADRESSE_FORMULAIRE()}
        retour={null}
        sql50
        cle
      />
    ),
  },
  {
    nom: "contacts-reprise",
    chemin: "/admin/contacts/reprise",
    rendu: () => (
      <RepriseView
        comptes={{ leads: { nouveau: 46, rattache: 12, deja: 0 }, estimations: { nouveau: 18, rattache: 7, deja: 0 }, mandats: { nouveau: 9, rattache: 3, deja: 0 } }}
        erreurCode={null}
      />
    ),
  },
];
