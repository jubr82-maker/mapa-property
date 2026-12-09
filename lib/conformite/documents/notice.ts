// Chantier 2A (dec. 2026) : notice donnees personnelles (modele 03), avec le
// nom du client et la date de remise. La phrase sur l'hebergement reste un
// texte a valider apres le choix de l'hebergeur. PDF seulement.
import type { Bloc, Document } from "@/lib/conformite/documents/modele";
import type { Textes } from "@/lib/conformite/documents/textes-fr";

export function noticeDonnees(t: Textes, o: { langue: "fr" | "en" | "de"; nomClient: string | null; dateRemise: string }): Document {
  const n = t.notice;
  const blocs: Bloc[] = [
    { t: "titre", texte: n.titre },
    { t: "sous_titre", texte: n.sousTitre },
    { t: "paragraphe", texte: n.intro },
    { t: "section", texte: n.s1 },
    { t: "tableau", id: "responsable", colonnes: [{ libelle: "", largeur: 30, type: "fixe" }, { libelle: "", largeur: 70, type: "fixe" }], lignes: n.responsable.map(([a, b]) => [a, b]) },
    { t: "section", texte: n.s2 },
    { t: "tableau", id: "finalites", colonnes: [{ libelle: n.finalitesEntete[0], largeur: 55, type: "fixe" }, { libelle: n.finalitesEntete[1], largeur: 45, type: "fixe" }], lignes: n.finalites.map(([a, b]) => [a, b]) },
    { t: "section", texte: n.s3 },
    { t: "paragraphe", texte: n.s3Texte },
    { t: "section", texte: n.s4 },
    { t: "paragraphe", texte: n.s4Texte },
    { t: "paragraphe", texte: n.hebergement, gras: true },
    { t: "paragraphe", texte: n.s4Suite },
    { t: "section", texte: n.s5 },
    { t: "paragraphe", texte: n.s5Texte },
    { t: "section", texte: n.s6 },
    { t: "paragraphe", texte: n.s6Texte },
    { t: "section", texte: n.s7 },
    { t: "paragraphe", texte: n.s7Texte },
    { t: "section", texte: n.s8 },
    {
      t: "champs",
      champs: [
        { id: "nom_client", libelle: n.nomPrenom, valeur: o.nomClient },
        { id: "date_remise", libelle: n.remiseLe, valeur: o.dateRemise },
        { id: "lieu_date", libelle: t.commun.lieuDate },
        { id: "signature", libelle: t.commun.signature, lignes: 2 },
      ],
    },
    { t: "paragraphe", texte: n.accuseNote, petit: true },
    { t: "choix", id: "offres", question: n.offres, options: [{ code: "accepte", libelle: n.accepte }, { code: "refuse", libelle: n.refuse }] },
    { t: "paragraphe", texte: n.offresNote, petit: true },
  ];
  return { titre: n.titre, langue: o.langue, blocs };
}
