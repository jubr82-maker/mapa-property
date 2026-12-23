// Refonte KYC, etapes 2 et 3 (23 dec. 2026) : ecrans du parcours en
// questions pour les captures (rendu statique, donnees FICTIVES : « Client
// Exemple 1 », aucune vraie personne, aucune base). Lu par
// scripts/captures-2b/construire.tsx ; essai : scripts/captures-2b/essai-kyc-parcours.mjs.
import type { ReactElement } from "react";
import { QuestionView } from "../../app/admin/conformite/parcours/_components/QuestionView";
import { RecapView } from "../../app/admin/conformite/parcours/_components/RecapView";
import { SIGNAUX, type ColonneSignal } from "../../lib/conformite/listes";
import { avancementParties, etats, manquesAvantDecision, reprise, vrRequis, type CodeQuestion, type Instantane } from "../../lib/conformite/parcours/questions";
import type { VueParcours } from "../../lib/conformite/parcours/serveur";

type Ecran = { nom: string; chemin?: string; rendu: () => ReactElement };

const AUJOURDHUI = "2026-12-23";
const REF = "KYC-2026-0001";
const CHEMIN = `/admin/conformite/dossiers/${REF}/parcours`;
const tousNon = () => Object.fromEntries(SIGNAUX.map((s) => [s.colonne, false])) as Record<ColonneSignal, boolean | null>;
const vides = () => Object.fromEntries(SIGNAUX.map((s) => [s.colonne, null])) as Record<ColonneSignal, boolean | null>;

/** Acquereur, personne, vente : tout est repondu jusqu'a la presse. */
function instantBase(): Instantane {
  return {
    role: "acquereur",
    societe: false,
    typeAffaire: "vente",
    prix: 650000,
    dossier: {
      mode_rencontre: "en_personne", pour_autrui: false, piece_vue_original_le: "2026-12-20", financement: "pret_bancaire", e_compte_payeur_au_nom: true, compte_recoit_au_nom: null,
      signaux: tousNon(), niveau_risque: "faible", niveau_risque_mode: "auto", vr: { origine: false, pret: false, comptes_societe: false, accord: false }, decision: null, ppe_controle_fait: true,
    },
    fiche: { identiteManquante: [], piece_type: "passeport", piece_numero: true, piece_pays: "LU", piece_expiration: "2031-05-14", secteur: "salarie_prive" },
    pieces: { justificatif_domicile: { statut: "recue", a_fichier: true }, accord_pret: { statut: "recue", a_fichier: true } },
    rbe_fiche: false,
    beneficiaires: [],
    sanctions: { ue: true, onu: true, a_examiner: 0 },
    presse: "aucune_correspondance",
    attentes: {},
  };
}

function vue(i: Instantane, attentesDepuis: VueParcours["attentesDepuis"] = {}, ficheKyc: VueParcours["ficheKyc"] = null): VueParcours {
  return {
    reference: REF,
    dossierId: "0b8f3c1e-5d2a-4f6b-9c7e-1a2b3c4d5e6f",
    aujourdhui: AUJOURDHUI,
    contact: { id: "c0000000-0000-4000-8000-000000000001", reference: "C-2026-0001", nom: "Client Exemple 1" },
    societe: null,
    affaire: { id: "a0000000-0000-4000-8000-000000000001", reference: "A-2026-001", type: "vente" },
    instant: i,
    etats: etats(i),
    parties: avancementParties(i),
    reprise: reprise(i),
    manquesDecision: manquesAvantDecision(i),
    attentesDepuis,
    ficheKyc,
    details: {
      prix: i.prix,
      identite: { nom: "Client Exemple 1", naissance: "14/05/1980, Luxembourg", nationalites: "Luxembourg", adresse: "1 rue Exemple, L-0001 Luxembourg", manquants: [] },
      piece: { type: "passeport", numero: "EX000001", expiration: "2031-05-14", expiration_courte: "14/05/2031", etat: "valide" },
      secteur: "salarie_prive",
      pieces: {
        justificatif_domicile: { id: "p1", statut: "recue", date_reception: "2026-12-20", a_fichier: true, date_courte: "20/12/2026" },
        accord_pret: { id: "p2", statut: "recue", date_reception: "2026-12-21", a_fichier: true, date_courte: "21/12/2026" },
      },
      rbe_fiche_le: "",
      beneficiaires: [],
      filtrages: [
        { id: "f1", source: "sanctions_ue", contact_reference: "C-2026-0001", fait_le: "20/12/2026 10:12", version: "20/12/2026", resultat: "aucune_correspondance", revu: false },
        { id: "f2", source: "sanctions_onu", contact_reference: "C-2026-0001", fait_le: "20/12/2026 10:12", version: "19/12/2026", resultat: "aucune_correspondance", revu: false },
      ],
      ppe: { reponse: "non", controle_fait: i.dossier.ppe_controle_fait },
      risque: { niveau: i.dossier.niveau_risque, mode: i.dossier.niveau_risque_mode, justification: "Calcul automatique du parcours : 8 signaux à non", prochaine_revue: "23/12/2029" },
      compte: { titulaire: null, raison: null },
      vr: { ...i.dossier.vr, accord_le: "" },
      vrRequis: vrRequis(i),
      decision: { conditions: null, valide_par: null, valide_le: "", motif_refus: null, decision_brute: null },
      validateurs: { responsable: "Agent Exemple 1", suppleant: "Agent Exemple 2" },
      autres: {
        objet: "residence",
        e_coherence: true,
        vr_justificatifs: false,
        vr_raison: false,
        vr_suivi: false,
        refiltrage_avant_acte_le: "",
        fin_relation: "",
        etats: { A: "fait", B: "fait", C: "sans_objet", D: "fait", E: "a_faire", F: "a_faire", G: "sans_objet", H: "a_faire" },
        avec_pret: true,
        fiche: { origine_fonds: "epargne", mode_paiement: "virement_compte_client", banque: "Banque Exemple", ppe_reponse: "non", profession: "Employé exemple" },
        autresPieces: [],
      },
    },
  };
}

/** Debut de parcours : la rencontre n'est pas encore renseignee. */
function questionChoix(): VueParcours {
  const i = instantBase();
  i.dossier.mode_rencontre = null;
  i.dossier.piece_vue_original_le = null;
  return vue(i);
}

/** Signaux : un Oui (paiement par un tiers), risque Eleve calcule. */
function signauxEleve(): VueParcours {
  const i = instantBase();
  i.dossier.signaux = { ...vides(), ...Object.fromEntries(SIGNAUX.map((s) => [s.colonne, s.colonne === "signal_paiement_tiers"])) } as Record<ColonneSignal, boolean | null>;
  i.dossier.niveau_risque = "eleve";
  i.dossier.niveau_risque_mode = "auto";
  const v = vue(i);
  v.details.risque.justification = "Calcul automatique du parcours : 1 signal à oui (signal_paiement_tiers)";
  return v;
}

/** Financement en attente (« Je n'ai pas encore l'info »). */
function enAttente(): VueParcours {
  const i = instantBase();
  i.dossier.financement = null;
  i.pieces = { justificatif_domicile: i.pieces.justificatif_domicile };
  i.attentes = { financement: true };
  return vue(i, { financement: "22/12/2026" });
}

/** Decision bloquee : financement en attente, presse a faire. */
function decisionBloquee(): VueParcours {
  const v = enAttente();
  v.instant.presse = null;
  return vue(v.instant, v.attentesDepuis);
}

/** Pays de la piece pas encore choisi : liste fermee, sans « pas encore ». */
function paysPiece(): VueParcours {
  const i = instantBase();
  i.fiche = { ...i.fiche, piece_pays: null };
  return vue(i);
}

/** Toutes les questions faites, mais la fiche KYC n'est pas au vert : 2 points, seul le refus reste. */
function decisionFicheRouge(): VueParcours {
  const i = instantBase();
  return vue(i, {}, {
    verte: false,
    erreur: null,
    lien: "/admin/contacts/C-2026-0001/kyc/decision",
    manques: [
      { etape: "client", cle: "piece", ref: null, question: "piece", href: null },
      { etape: "documents", cle: "questionnaire", ref: null, question: null, href: "/admin/contacts/C-2026-0001/kyc/documents" },
    ],
  });
}

const ecran = (nom: string, code: CodeQuestion, f: () => VueParcours): Ecran => ({ nom, chemin: `${CHEMIN}/${code}`, rendu: () => <QuestionView vue={f()} code={code} /> });

export const ecrans: Ecran[] = [
  ecran("parcours-question-choix", "rencontre", questionChoix),
  ecran("parcours-signaux-eleve", "signaux", signauxEleve),
  ecran("parcours-attente", "financement", enAttente),
  ecran("parcours-decision-bloquee", "decision", decisionBloquee),
  { nom: "parcours-recap", chemin: `${CHEMIN}/recap`, rendu: () => <RecapView vue={decisionBloquee()} /> },
  ecran("parcours-pays-piece", "pays_piece", paysPiece),
  ecran("parcours-decision-fiche-rouge", "decision", decisionFicheRouge),
  { nom: "parcours-recap-fiche-rouge", chemin: `${CHEMIN}/recap`, rendu: () => <RecapView vue={decisionFicheRouge()} /> },
];
