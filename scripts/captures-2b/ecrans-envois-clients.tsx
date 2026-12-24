// E-mails clients utilisables (24 dec. 2026) : ecrans d'essai avec des
// donnees FICTIVES (« Client Exemple 1 », « exemple1@domaine-test.lu ») :
// liste d'envoi de Joyeux Noel (vrais composants) et edition du modele avec
// ses deux versions. Aucune base, aucun reseau.
import { apercuFictif } from "@/lib/email/apercu-fictif";
import type { LigneDestinataire } from "@/lib/email/destinataires-vue";
import { texteValide } from "@/lib/email/modeles-clients";
import { EnvoiPilote } from "@/app/admin/emails/_components/EnvoiPilote";
import { ListeDestinataires } from "@/app/admin/emails/_components/ListeDestinataires";
import { EditeurModele } from "@/app/admin/emails/_components/EditeurModele";
import type { Ecran } from "./construire";

const ENVOI = "e0000000-0000-4000-8000-000000000001";

const ligne = (i: number, x: Partial<LigneDestinataire>): LigneDestinataire => ({
  id: `d0000000-0000-4000-8000-00000000000${i}`,
  contact_id: `c0000000-0000-4000-8000-00000000000${i}`,
  reference: `C-2026-000${i}`,
  nom: `Client Exemple ${i}`,
  email: `exemple${i}@domaine-test.lu`,
  langue: "fr",
  etat: "ecarte",
  raison: "sans_accord",
  envoye_le: null,
  choix: null,
  marquable: true,
  refus: false,
  client: false,
  connu: false,
  version_choisie: null,
  version: "general",
  repli: false,
  source: "import_apimo",
  origine: "athome.lu",
  bien: "Maison exemple à Steinfort",
  recherche: { types: ["maison"], communes: ["Steinfort"] },
  premier_contact_le: "2024-03-01T10:00:00Z",
  ...x,
});

export const LIGNES: LigneDestinataire[] = [
  ligne(1, { etat: "a_envoyer", raison: null, marquable: false, client: true, connu: true, version: "personnel", source: "recommandation", origine: null, bien: "Appartement exemple à Luxembourg-Ville" }),
  ligne(2, {}),
  ligne(3, { nom: "Client Exemple 3 avec un nom de famille composé très long", email: "exemple3@domaine-test-avec-une-adresse-tres-longue-pour-essai.lu" }),
  ligne(4, { raison: "refus", marquable: false, refus: true }),
  ligne(5, { etat: "a_envoyer", raison: null, marquable: false }),
  ligne(6, { langue: "lb", connu: true, version: "general", repli: true, etat: "a_envoyer", raison: null, marquable: false, client: true }),
  ligne(7, { raison: "sans_email", marquable: false, email: null }),
  ligne(8, { source: null, origine: null, bien: null, recherche: { types: [], communes: [] }, premier_contact_le: null }),
];

const DATES: Record<string, string> = { "2024-03-01T10:00:00Z": "01/03/2024" };

function Entete({ titre, sous }: { titre: string; sous: string }) {
  return (
    <header className="k-head">
      <div>
        <p className="k-lbl" style={{ marginBottom: 10 }}>Fête</p>
        <h1 className="k-h1">{titre}</h1>
        <p className="k-sub">{sous}</p>
      </div>
    </header>
  );
}

export function ListeEnvoi() {
  return (
    <div className="k-page">
      <Entete titre="Joyeux Noël" sous="Brouillon · créé le 15/12/2026" />
      <section className="k-section">
        <div className="ke-chiffres">
          <span className="ke-pastille ke-oui">3 à envoyer</span>
          <span className="ke-pastille">0 envoyé</span>
          <span className="ke-pastille ke-orange">5 écartés</span>
        </div>
      </section>
      <EnvoiPilote id={ENVOI} statut="brouillon" aEnvoyer={3} envoyes={0} echecs={0} testFait={false} cadence={20} />
      <ListeDestinataires envoiId={ENVOI} lignes={LIGNES} modifiable sql61 dates={DATES} />
    </div>
  );
}

export function EditionModele() {
  const general = texteValide("fin-annee", "fr")!;
  const personnel = texteValide("fin-annee", "fr", "personnel")!;
  const apercu = (t: typeof general) => {
    const a = apercuFictif("fin-annee", "fr", t);
    return a.ok ? { objet: a.email.objet, html: a.email.html } : null;
  };
  return (
    <div className="k-page">
      <Entete titre="Joyeux Noël" sous="Mi-décembre · Clients et contacts ayant accepté" />
      <nav className="ke-langues" aria-label="Langues">
        {["Français", "Anglais", "Allemand", "Luxembourgeois"].map((l, i) => (
          <a key={l} href="#" className={`ke-langue ${i === 0 ? "k-chip-on" : ""}`} aria-current={i === 0 ? "page" : undefined}>{l}</a>
        ))}
      </nav>
      <div className="ke-versions">
        <EditeurModele id="fin-annee" langue="fr" version="personnel" initial={personnel} general={general} modifie={false} valideExiste desactive={false} apercu={apercu(personnel)} />
        <EditeurModele id="fin-annee" langue="fr" version="general" initial={general} general={general} modifie valideExiste desactive={false} apercu={apercu(general)} />
      </div>
    </div>
  );
}

export const ecrans: Ecran[] = [
  { nom: "envois-clients-liste", chemin: `/admin/emails/envoi/${ENVOI}`, rendu: () => <ListeEnvoi /> },
  { nom: "envois-clients-modele", chemin: "/admin/emails/modeles/fin-annee/fr", rendu: () => <EditionModele /> },
];
