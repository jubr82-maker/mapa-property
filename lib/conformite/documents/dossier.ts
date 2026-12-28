// Chantier 2A (dec. 2026) : dossier de conformite interne (modele 04), en
// francais seulement, jamais remis au client. Ajout demande : numero de la
// piece d'identite et date d'expiration (partie B). Remplis d'apres le dossier
// enregistre : A, piece d'identite, filtrages (D), signaux et risque (F), G et
// H. Laisses vides, a remplir a la main (audit I201) : les controles de la
// partie B, les beneficiaires (C) et l'origine des fonds (E). Aucun ecran ne
// produit ce PDF aujourd'hui. Aucune mention d'une alerte interne : les
// alertes restent separees des dossiers (acces reserve aux deux responsables).
import type { Bloc, Document } from "@/lib/conformite/documents/modele";
import { DECISIONS, MODES_RENCONTRE, NIVEAUX_RISQUE, OBJETS_OPERATION, RESULTATS_FILTRAGE, ROLES, SIGNAUX, SOURCES_FILTRAGE, TYPES_CONTACT, TYPES_PIECE_IDENTITE, VALIDATEURS, libelle } from "@/lib/conformite/listes";

export type EntreeDossier = {
  dossier: Record<string, unknown>;
  referenceAffaire: string;
  role: "vendeur" | "acquereur" | "bailleur" | "locataire" | "mandataire";
  typeClient: "personne_physique" | "societe";
  nomOuDenomination: string | null;
  bien: string | null;
  prix: string | null;
  chargeDuDossier?: string | null;
  filtrages: { source: string; fait_le: string; resultat: string }[];
};

const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const dateFr = (v: unknown) => {
  const s = txt(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : s;
};
const coche = (v: unknown) => (v === true ? "x" : null);
const ouiNon = (v: unknown): string[] => (v === true ? ["oui"] : v === false ? ["non"] : []);


export function dossierConformite(e: EntreeDossier): Document {
  const d = e.dossier;
  const dernier = (source: string) =>
    e.filtrages.filter((f) => f.source === source).sort((a, b) => (a.fait_le < b.fait_le ? 1 : -1))[0];
  const blocs: Bloc[] = [
    { t: "titre", texte: "Dossier de conformité" },
    { t: "sous_titre", texte: "Contrôles et décision pour une partie à l'opération. Un dossier par vendeur, acquéreur, bailleur ou locataire." },
    { t: "encadre", texte: "DOCUMENT INTERNE CONFIDENTIEL. Ne jamais remettre ni montrer au client." },
    { t: "section", texte: "A. La partie et l'opération" },
    {
      t: "champs",
      champs: [
        { id: "reference", libelle: "Référence", valeur: `${txt(d.reference)} (${e.referenceAffaire})` },
        { id: "ouverture", libelle: "Date d'ouverture", valeur: dateFr(d.cree_le) },
        { id: "nom", libelle: "Nom ou dénomination", valeur: e.nomOuDenomination },
        { id: "charge", libelle: "Chargé du dossier", valeur: e.chargeDuDossier ?? null },
        { id: "bien", libelle: "Bien", valeur: e.bien },
        { id: "prix", libelle: "Prix ou loyer (€)", valeur: e.prix },
      ],
    },
    {
      t: "choix",
      id: "role",
      question: "Rôle :",
      options: [...ROLES],
      coches: [e.role],
    },
    { t: "choix", id: "type", question: "Type :", options: [...TYPES_CONTACT], coches: [e.typeClient] },
    { t: "choix", id: "rencontre", question: "Rencontre :", options: [...MODES_RENCONTRE], coches: d.mode_rencontre ? [txt(d.mode_rencontre)] : [] },
    { t: "choix", id: "objet", question: "Objet :", options: [...OBJETS_OPERATION], coches: d.objet ? [txt(d.objet)] : [] },
    { t: "section", texte: "B. Identité vérifiée" },
    { t: "paragraphe", texte: "Avant toute entrée en relation. Pour une société, vérifier aussi chaque signataire.", petit: true },
    { t: "choix", id: "piece_type", question: "Pièce d'identité :", options: [...TYPES_PIECE_IDENTITE], coches: d.piece_type ? [txt(d.piece_type)] : [] },
    {
      t: "champs",
      champs: [
        { id: "piece_numero", libelle: "Numéro de la pièce", valeur: txt(d.piece_numero) },
        { id: "piece_expiration", libelle: "Date d'expiration", valeur: dateFr(d.piece_expiration) },
      ],
    },
    {
      t: "tableau",
      id: "controles_b",
      colonnes: [
        { libelle: "Contrôle", largeur: 50, type: "fixe" },
        { libelle: "Fait", largeur: 8, type: "case" },
        { libelle: "Date", largeur: 14, type: "texte" },
        { libelle: "Remarque ou référence", largeur: 28, type: "texte" },
      ],
      lignes: [
        ["Pièce d'identité vue en original et copie certifiée conforme (date, nom, signature)", null, null, null],
        ["Pièce en cours de validité et cohérente (photo, dates, signature)", null, null, null],
        ["Justificatif de domicile de moins de trois mois", null, null, null],
        ["Titre de séjour (ressortissant hors Union européenne), ou sans objet", null, null, null],
        ["Mandataire : procuration et pièce d'identité vérifiées, ou sans objet", null, null, null],
        ["Société : extrait RCS récent, statuts à jour, pouvoir du signataire, ou sans objet", null, null, null],
      ],
    },
    { t: "section", texte: "C. Bénéficiaires effectifs" },
    { t: "paragraphe", texte: "Société uniquement. Remonter la chaîne jusqu'aux personnes physiques.", petit: true },
    {
      t: "tableau",
      id: "beneficiaires",
      colonnes: [
        { libelle: "Référence ou nom", largeur: 34, type: "texte" },
        { libelle: "% capital ou votes, ou contrôle", largeur: 26, type: "texte" },
        { libelle: "Identité vérifiée", largeur: 20, type: "case" },
        { libelle: "Conforme au RBE", largeur: 20, type: "case" },
      ],
      lignes: Array.from({ length: 4 }, () => [null, null, null, null]),
    },
    { t: "section", texte: "D. Filtrage sanctions et personnes politiquement exposées" },
    { t: "paragraphe", texte: "Chaque personne : la partie, ses signataires, ses bénéficiaires effectifs. Toutes les orthographes connues.", petit: true },
    {
      t: "tableau",
      id: "filtrages",
      colonnes: [
        { libelle: "Source consultée", largeur: 44, type: "fixe" },
        { libelle: "Date", largeur: 16, type: "fixe" },
        { libelle: "Résultat", largeur: 40, type: "fixe" },
      ],
      lignes: SOURCES_FILTRAGE.map((s) => {
        const f = dernier(s.code);
        return [s.libelle, f ? dateFr(f.fait_le) : "", f ? libelle(RESULTATS_FILTRAGE, f.resultat) : "Non fait"];
      }),
    },
    { t: "choix", id: "ppe_controle", question: "Contrôle personne politiquement exposée fait (preuve PDF enregistrée) :", options: [{ code: "oui", libelle: "Oui" }, { code: "non", libelle: "Non" }], coches: ouiNon(d.ppe_controle_fait) },
    { t: "paragraphe", texte: "Correspondance avec une liste de sanctions : ne rien exécuter, bloquer l'opération, déclarer au ministère des Finances, geler les fonds concernés et déclarer à la CRF. Prévenir immédiatement le responsable anti-blanchiment.", gras: true },
    { t: "section", texte: "E. Origine des fonds ou du bien" },
    {
      t: "tableau",
      id: "origine",
      colonnes: [
        { libelle: "Contrôle", largeur: 52, type: "fixe" },
        { libelle: "Oui", largeur: 8, type: "case" },
        { libelle: "Non", largeur: 8, type: "case" },
        { libelle: "Remarque", largeur: 32, type: "texte" },
      ],
      lignes: [
        ["Questionnaire client reçu et signé", null, null, null],
        ["Acquéreur : justificatif reçu pour chaque source déclarée", null, null, null],
        ["Acquéreur : le compte payeur appartient au client", null, null, null],
        ["Vendeur : titre de propriété reçu et mode d'acquisition cohérent", null, null, null],
        ["Vendeur : le compte qui reçoit le prix est au nom du vendeur", null, null, null],
        ["Montants, prix et profil du client cohérents", null, null, null],
      ],
    },
    { t: "section", texte: "F. Niveau de risque" },
    { t: "paragraphe", texte: "Un seul « Oui » suffit pour appliquer la vigilance renforcée (partie G).", petit: true },
    {
      t: "tableau",
      id: "signaux",
      colonnes: [
        { libelle: "Signal d'alerte", largeur: 70, type: "fixe" },
        { libelle: "Oui", largeur: 15, type: "case" },
        { libelle: "Non", largeur: 15, type: "case" },
      ],
      lignes: SIGNAUX.map((s) => [s.libelle, d[s.colonne] === true ? "x" : null, d[s.colonne] === false ? "x" : null]),
    },
    { t: "choix", id: "risque", question: "Risque retenu :", options: [...NIVEAUX_RISQUE], coches: d.niveau_risque ? [txt(d.niveau_risque)] : [] },
    { t: "champs", colonnes: 1, champs: [{ id: "justification", libelle: "Pourquoi ce niveau", valeur: txt(d.justification_risque), lignes: 3 }] },
    { t: "section", texte: "G. Vigilance renforcée" },
    { t: "paragraphe", texte: "Seulement si le risque est élevé.", petit: true },
    {
      t: "tableau",
      id: "vigilance",
      colonnes: [
        { libelle: "Mesure", largeur: 64, type: "fixe" },
        { libelle: "Fait", largeur: 10, type: "case" },
        { libelle: "Remarque", largeur: 26, type: "texte" },
      ],
      lignes: [
        ["Origine du patrimoine établie et justifiée", coche(d.vr_origine_patrimoine), null],
        ["Justificatifs supplémentaires obtenus et vérifiés par une autre source", coche(d.vr_justificatifs_supplementaires), null],
        ["Raison économique de l'opération comprise et documentée", coche(d.vr_raison_economique), null],
        ["Accord écrit du gérant avant de poursuivre (obligatoire pour une personne politiquement exposée)", coche(d.vr_accord_gerant), d.vr_accord_gerant_le ? dateFr(d.vr_accord_gerant_le) : null],
        ["Suivi renforcé jusqu'à l'acte ou au bail", coche(d.vr_suivi_renforce), null],
      ],
    },
    { t: "section", texte: "H. Décision" },
    { t: "choix", id: "decision", question: "Décision :", options: [...DECISIONS], coches: d.decision ? [txt(d.decision)] : [] },
    { t: "champs", colonnes: 1, champs: [{ id: "conditions", libelle: "Conditions ou motifs", valeur: txt(d.conditions_decision), lignes: 2 }] },
    {
      t: "champs",
      champs: [
        { id: "refiltrage", libelle: "Filtrage refait avant l'acte le", valeur: dateFr(d.refiltrage_avant_acte_le) },
        { id: "revue", libelle: "Prochaine revue", valeur: dateFr(d.prochaine_revue) },
        { id: "valide_par", libelle: "Validé par", valeur: d.valide_par ? libelle(VALIDATEURS, txt(d.valide_par)) : "" },
        { id: "valide_le", libelle: "Date", valeur: dateFr(d.valide_le) },
        { id: "conservation", libelle: "Fin de conservation", valeur: dateFr(d.fin_conservation) },
        { id: "signature", libelle: "Signature" },
      ],
    },
    { t: "paragraphe", texte: "Dossier à conserver cinq ans après la fin de la relation ou de l'opération.", petit: true },
  ];
  return { titre: "Dossier de conformité", langue: "fr", blocs, interne: true };
}

