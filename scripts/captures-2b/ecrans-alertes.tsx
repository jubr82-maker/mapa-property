// Chantier 2B : ecrans des alertes internes (maquette 6) pour les captures.
// Donnees de demonstration fictives (aucune vraie personne).
import { AlerteView } from "@/app/admin/conformite/alertes/_components/AlerteView";
import { RefusView } from "@/app/admin/conformite/alertes/_components/MessageView";
import { NouvelleView } from "@/app/admin/conformite/alertes/_components/NouvelleView";
import { RegistreView } from "@/app/admin/conformite/alertes/_components/RegistreView";
import type { FicheAlerte, LigneRegistre, Responsables } from "@/app/admin/conformite/alertes/_components/regles";

const responsables: Responsables = { responsable_nom: "Frédéric Mannis", suppleant_nom: "Julien Brebion", goaml_acces_le: null };

const registre: LigneRegistre[] = [
  { reference: "AL-2026-003", signale_le: "2026-12-09T14:20:00Z", affaire_reference: "A-2026-0012", dossier_reference: "KYC-2026-0021", decision: "en_analyse", declaration_goaml_le: null, reference_goaml: null, statut: "ouverte", cloture_le: null },
  { reference: "AL-2026-002", signale_le: "2026-10-14T08:05:00Z", affaire_reference: "A-2026-0007", dossier_reference: "KYC-2026-0011", decision: "declaration_crf", declaration_goaml_le: "2026-10-16", reference_goaml: "LU-2026-48211", statut: "close", cloture_le: "2026-11-02" },
  { reference: "AL-2026-001", signale_le: "2026-06-03T12:40:00Z", affaire_reference: "A-2026-0003", dossier_reference: null, decision: "pas_de_declaration", declaration_goaml_le: null, reference_goaml: null, statut: "close", cloture_le: "2026-06-10" },
];

const fiche: FicheAlerte = {
  reference: "AL-2026-003",
  signale_le: "2026-12-09T14:20:00Z",
  signale_par: "exemple20@domaine-test.lu",
  faits: "L'acompte doit être versé par une société étrangère sans lien expliqué avec l'acquéreur. Le client refuse de transmettre le questionnaire.",
  operation_montant: "Achat d'un appartement · 640 000 €",
  operation_suspendue: true,
  echeance_operation: "2026-12-16",
  analyse: null,
  decision: "en_analyse",
  motifs: null,
  declaration_goaml_le: null,
  reference_goaml: null,
  instructions_crf: null,
  suite: null,
  statut: "ouverte",
  cloture_le: null,
  illisible: false,
  affaire_reference: "A-2026-0012",
  dossier_reference: "KYC-2026-0021",
  partie_dossier: { reference: "C-2026-0171", role: "acquereur" },
  personnes: [{ reference: "C-2026-0171", role: "acquereur" }],
};

export const ecrans = [
  { nom: "alerte-fiche", chemin: "/admin/conformite/alertes/AL-2026-003", rendu: () => <AlerteView fiche={fiche} registre={registre} responsables={responsables} /> },
  { nom: "alertes-registre", chemin: "/admin/conformite/alertes", rendu: () => <RegistreView lignes={registre} responsables={{ ...responsables, goaml_acces_le: "2026-11-20" }} /> },
  {
    nom: "alerte-nouvelle",
    chemin: "/admin/conformite/alertes/nouvelle",
    responsable: false,
    rendu: () => (
      <NouvelleView
        contexte={{
          dossier_reference: "KYC-2026-0021",
          affaire_reference: "A-2026-0012",
          parties: [
            { contact_reference: "C-2026-0171", role: "acquereur" },
            { contact_reference: "C-2026-0158", role: "vendeur" },
          ],
          partie_dossier_reference: "C-2026-0171",
          echeance: "2026-12-16",
          prix: 640000,
        }}
        estResponsable={false}
      />
    ),
  },
  { nom: "alerte-refus", chemin: "/admin/conformite/alertes", responsable: false, rendu: () => <RefusView /> },
];
