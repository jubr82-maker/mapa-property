// Chantier 2A (dec. 2026) : liste des pieces a fournir (modele 02), calculee
// selon le role, le type de client, le financement par pret et la presence
// d'un mandataire. PDF seulement.
import type { Bloc, Document } from "@/lib/conformite/documents/modele";
import type { Textes } from "@/lib/conformite/documents/textes-fr";
import type { TypeAffaire, TypePiece } from "@/lib/conformite/listes";

export type SituationPieces = {
  langue: "fr" | "en" | "de";
  role: "vendeur" | "acquereur" | "bailleur" | "locataire" | "mandataire";
  typeClient: "personne_physique" | "societe";
  /** true : pret certain ; false : aucun pret ; null : inconnu. */
  avecPret: boolean | null;
  mandataire: boolean;
  typeAffaire: TypeAffaire;
  referenceAffaire?: string | null;
};

type Quand = "toujours" | "selon";
type CleItem = keyof Textes["pieces"]["items"];
/** code : liste fermee TYPES_PIECE (identique a la base) ; texte : variante de libelle (location). */
export type LignePiece = { code: TypePiece & CleItem; quand: Quand; texte?: CleItem };
export type SectionPieces = { cle: "s1" | "s2" | "s3" | "s4" | "s5" | "s6"; intro?: "s1Intro" | "s2Intro"; note?: "s6Note"; lignes: LignePiece[] };

/** Les sections et pieces qui s'appliquent a cette situation. */
export function piecesPour(s: SituationPieces): SectionPieces[] {
  const out: SectionPieces[] = [];
  const s1: LignePiece[] = [
    { code: "piece_identite", quand: "toujours" },
    { code: "justificatif_domicile", quand: "toujours" },
    { code: "titre_sejour", quand: "selon" },
  ];
  if (s.mandataire) s1.push({ code: "procuration_mandataire", quand: "toujours" });
  out.push({ cle: "s1", intro: "s1Intro", lignes: s1 });
  if (s.role === "mandataire") return out;

  if (s.typeClient === "societe") {
    const s2: LignePiece[] = [
      { code: "extrait_rcs", quand: "toujours" },
      { code: "extrait_rbe", quand: "toujours" },
      { code: "statuts_coordonnes", quand: "toujours" },
      { code: "pouvoir_signataire", quand: "toujours" },
      { code: "identite_beneficiaire", quand: "toujours" },
      { code: "organigramme", quand: "selon" },
    ];
    if (s.role === "acquereur") s2.push({ code: "comptes_annuels", quand: "selon" });
    out.push({ cle: "s2", intro: "s2Intro", lignes: s2 });
  }
  if (s.role === "vendeur") {
    out.push({
      cle: "s3",
      lignes: [
        { code: "titre_propriete", quand: "toujours" },
        { code: "certificat_energetique", quand: "toujours" },
        { code: "extrait_cadastral", quand: "toujours" },
        { code: "compte_reception_prix", quand: "toujours" },
        { code: "documents_copropriete", quand: "selon" },
        { code: "autorisation_batir", quand: "selon" },
        { code: "pret_hypothecaire", quand: "selon" },
        { code: "acte_succession_donation", quand: "selon" },
        ...(s.typeClient === "personne_physique" ? [{ code: "accord_conjoint" as const, quand: "selon" as const }] : []),
      ],
    });
  }
  if (s.role === "acquereur") {
    const s4: LignePiece[] = [
      { code: "questionnaire_client", quand: "toujours" },
      { code: "preuve_fonds_propres", quand: "toujours" },
    ];
    if (s.avecPret === true) s4.push({ code: "accord_pret", quand: "toujours" });
    else if (s.avecPret === null) s4.push({ code: "accord_pret", quand: "selon" });
    s4.push({ code: "origine_apport", quand: "selon" }, { code: "identite_payeur_tiers", quand: "selon" });
    out.push({ cle: "s4", lignes: s4 });
  }
  if (s.role === "bailleur") {
    out.push({
      cle: "s5",
      lignes: [
        { code: "titre_propriete", texte: "titre_propriete_location", quand: "toujours" },
        { code: "certificat_energetique", texte: "certificat_energetique_location", quand: "toujours" },
        { code: "compte_reception_loyers", quand: "toujours" },
        { code: "reglement_copropriete", quand: "selon" },
      ],
    });
  }
  if (s.role === "locataire") {
    const s6: LignePiece[] = [
      { code: "justificatifs_revenus", quand: "toujours" },
      { code: "attestation_employeur", quand: "selon" },
      { code: "garant", quand: "selon" },
    ];
    if (s.typeAffaire === "location_10000_plus") s6.push({ code: "questionnaire_client", texte: "questionnaire_location", quand: "toujours" });
    out.push({ cle: "s6", note: "s6Note", lignes: s6 });
  }
  return out;
}

export function listePieces(t: Textes, s: SituationPieces): Document {
  const p = t.pieces;
  const roleLibelle = s.role === "mandataire" ? MANDATAIRE[s.langue] : t.commun.roles[s.role];
  const blocs: Bloc[] = [
    { t: "titre", texte: p.titre },
    { t: "sous_titre", texte: p.sousTitre },
  ];
  if (s.referenceAffaire) blocs.push({ t: "paragraphe", texte: `${t.commun.reference} : ${s.referenceAffaire}`, petit: true });
  blocs.push({ t: "encadre", texte: p.pourquoi }, { t: "paragraphe", texte: `${p.votreRole} ${roleLibelle}`, gras: true });
  // Numeros donnes ici (audit I200) : les parties sans objet ne laissent aucun
  // trou, et le renvoi « voir partie » designe la bonne partie.
  const parties = piecesPour(s);
  let n = 0;
  const numero = (titre: string) => `${++n}. ${titre}`;
  const certification = String(parties.length + 1);
  for (const sec of parties) {
    blocs.push({ t: "section", texte: numero(p[sec.cle]) });
    if (sec.intro) blocs.push({ t: "paragraphe", texte: p[sec.intro], petit: true });
    blocs.push({
      t: "tableau",
      id: `pieces_${sec.cle}`,
      colonnes: [
        { libelle: "", largeur: 6, type: "case" },
        { libelle: t.commun.document, largeur: 30, type: "fixe" },
        { libelle: t.commun.precisions, largeur: 44, type: "fixe" },
        { libelle: t.commun.quand, largeur: 20, type: "fixe" },
      ],
      lignes: sec.lignes.map((l) => {
        const [titre, detail] = p.items[l.texte ?? l.code];
        return [null, titre, detail.replace("{certification}", certification), l.quand === "toujours" ? t.commun.toujours : t.commun.selonSituation];
      }),
    });
    if (sec.note) blocs.push({ t: "paragraphe", texte: p[sec.note], petit: true });
  }
  blocs.push({ t: "section", texte: numero(p.s7) });
  for (const para of p.s7Texte) blocs.push({ t: "paragraphe", texte: para });
  blocs.push({ t: "section", texte: numero(p.s8) }, { t: "paragraphe", texte: p.s8Texte });
  return { titre: p.titre, langue: s.langue, blocs };
}

const MANDATAIRE = { fr: "Mandataire", en: "Representative", de: "Bevollmächtigter" } as const;
