// Documents exacts (11 dec. 2026) : rendus fictifs pour Julien (donnees
// inventees seulement, aucun acces a la base) : questionnaire vendeur FR
// (PDF a remplir et Word) et questionnaire acquereur FR (PDF et Word).
// Lancement : node --import tsx scripts/rendus-documents-20261211.mts
import { mkdirSync, writeFileSync } from "node:fs";
import type { AffaireComplete } from "../lib/conformite/donnees";
import { genererDocumentsClient, nomsFichiers } from "../lib/conformite/documents/generer";

const contact = (id: string, reference: string, prenom: string, nom: string) => ({
  id, reference, type_contact: "personne_physique" as const, nom, prenom, telephone: "+352 600 000 000", email: `${prenom.toLowerCase()}@example.test`,
  adresse: "3 rue Imaginaire, L-0000 Exempleville, Luxembourg", date_naissance: "1979-03-14", lieu_naissance: "Exempleville", nationalite: "Luxembourgeoise", langue: "fr" as const,
});

const affaire: AffaireComplete = {
  affaire: { id: "a1", reference: "A-2026-0001", type_affaire: "vente", prix: 1250000, date_compromis_prevue: "2026-12-09", notaire: "Maître Exemple", statut: "compromis_signe" },
  details: {
    sql55: true,
    adresse: { rue: "12 rue de l'Exemple", code_postal: "L-1234", ville: "Mamer", pays: "LU" },
    compromisEtat: "signe",
    acteDate: "2027-01-29",
    actePrecision: "au_plus_tard",
    inconnus: [],
  },
  bien: { id: "b1", reference: "B-2026-0001", titre: "Maison fictive", commune: "Mamer" },
  parties: [
    { id: "p1", role: "vendeur", avec_pret: null, contact: contact("c1", "C-2026-0001", "Claire", "Fictive"), societe: null, dossier: null, pieces: [], filtrages: [] },
    { id: "p2", role: "acquereur", avec_pret: true, contact: contact("c2", "C-2026-0002", "Paul", "Imaginaire"), societe: null, dossier: null, pieces: [], filtrages: [] },
  ],
};

const dossier = "docs/documents-20261211";
mkdirSync(dossier, { recursive: true });
const maintenant = new Date("2026-12-11T10:00:00Z");
for (const [partie, nom] of [["p1", "vendeur"], ["p2", "acquereur"]] as const) {
  // Seulement les questionnaires : la notice est refusee tant qu'elle contient un texte a valider (A44).
  const n = nomsFichiers(affaire.affaire.reference, nom);
  const r = await genererDocumentsClient(affaire, partie, { reglages: null, maintenant, seulement: [n.questionnairePdf, n.questionnaireDocx] });
  if (!r.ok) throw new Error(r.erreur);
  for (const f of r.fichiers) {
    const ext = f.nom.endsWith(".pdf") ? "pdf" : "docx";
    const chemin = `${dossier}/questionnaire-${nom}-fr.${ext}`;
    writeFileSync(chemin, f.contenu);
    console.log(chemin);
  }
}
