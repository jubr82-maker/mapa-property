// Chantier 2B (dec. 2026) : calculs des ecrans des affaires, en fonctions
// pures (aucune lecture en base, aucun texte d'ecran : des codes que les
// vues traduisent). Les regles viennent de lib/conformite (blocage, seuil,
// pieces attendues, noms de fichier) : rien n'est recopie ici.
import type { AffaireComplete } from "@/lib/conformite/donnees";
import { nomsFichiers } from "@/lib/conformite/documents/generer";
import { piecesPour, type SituationPieces } from "@/lib/conformite/documents/pieces";
import { PARTIES_DOSSIER, TYPES_PIECE, type Role, type TypeAffaire, type TypePiece } from "@/lib/conformite/listes";
import { filtragesARefaire, rolesSoumis, type PartieEtat, type RaisonBlocage, type Signature } from "@/lib/conformite/regles";

export type Etat = "fait" | "a_faire" | "sans_objet";

/** Signature qui suit l'affaire : compromis pour une vente, bail pour une location. */
export function signaturePour(type: TypeAffaire): Signature {
  return type === "vente" ? "compromis" : "bail";
}

/** Type de bien (code de TYPES_BIEN_RECHERCHE) deduit du type libre du bien. */
export function typeBienDepuis(propertyType: string | null | undefined): "maison" | "appartement" | "terrain" | "bureau" | "commerce" | "immeuble" | null {
  const v = String(propertyType ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!v) return null;
  if (/maison|villa|bungalow|ferme|chalet/.test(v)) return "maison";
  if (/appartement|studio|penthouse|duplex|triplex|loft/.test(v)) return "appartement";
  if (/terrain/.test(v)) return "terrain";
  if (/bureau/.test(v)) return "bureau";
  if (/commerce|commercial|local/.test(v)) return "commerce";
  if (/immeuble/.test(v)) return "immeuble";
  return null;
}

/** La commune commence-t-elle par une voyelle (« d'Esch » et non « de Esch ») ? */
export function communeElidee(commune: string | null | undefined): boolean {
  return /^[aeiouyAEIOUY\u00c0-\u00dd]/.test(String(commune ?? "").trim());
}

/** Etapes A a H du dossier faites (ou sans objet), sur 8. */
export function etapesDossier(dossier: Record<string, unknown> | null): { faites: number; total: number } {
  const total = PARTIES_DOSSIER.length;
  if (!dossier) return { faites: 0, total };
  const faites = PARTIES_DOSSIER.filter((p) => dossier[p.colonne] === "fait" || dossier[p.colonne] === "sans_objet").length;
  return { faites, total };
}

/** Dossier valide : decision d'accepter (ou sous conditions), datee. */
export function dossierValide(dossier: Record<string, unknown> | null): boolean {
  if (!dossier) return false;
  return (dossier.decision === "accepter" || dossier.decision === "sous_conditions") && !!dossier.valide_le;
}

export const estSocietePartie = (p: AffaireComplete["parties"][number]) => p.societe !== null || p.contact.type_contact === "societe";

// ---------------------------------------------------------------------------
// 1. Avant tout engagement
// ---------------------------------------------------------------------------

export type CleControle = "identifies" | "pouvoirs" | "beneficiaires" | "filtrage" | "objet" | "dossiers_valides" | "alerte";
export type Controle = { cle: CleControle; etat: Etat; valeur?: "aucune" | "en_cours" | "voir_responsable" | { n: number; total: number } };

type PieceLue = { type_piece: string; statut: string };
const recue = (pieces: PieceLue[], code: TypePiece) => pieces.some((x) => x.type_piece === code && x.statut === "recue");

/**
 * Les sept controles de la maquette. `alerte` : true ou false pour le
 * responsable et le suppleant, undefined pour tout autre administrateur
 * (la ligne dit alors seulement « voir le responsable »).
 */
export function controlesAvantEngagement(a: AffaireComplete, raisons: RaisonBlocage[], alerte: boolean | undefined): Controle[] {
  const soumis = rolesSoumis(a.affaire.type_affaire, a.affaire.prix);
  const concernees = a.parties.filter((p) => soumis.includes(p.role));
  const parties = a.parties;
  const tous = <T,>(l: T[], f: (x: T) => boolean): Etat => (l.length === 0 ? "a_faire" : l.every(f) ? "fait" : "a_faire");

  const identifies = tous(parties, (p) => p.dossier?.etat_b_identite === "fait");

  const representes = parties.filter((p) => p.role === "mandataire" || p.societe !== null);
  const pouvoirs: Etat = representes.length === 0 ? "sans_objet" : representes.every((p) => (p.role === "mandataire" ? recue(p.pieces, "procuration_mandataire") : recue(p.pieces, "pouvoir_signataire"))) ? "fait" : "a_faire";

  const societes = parties.filter(estSocietePartie);
  const beneficiaires: Etat = societes.length === 0 ? "sans_objet" : societes.every((p) => p.dossier?.etat_c_beneficiaires === "fait") ? "fait" : "a_faire";

  const clesFiltrage = new Set(["filtrage_absent", "filtrage_confirme", "filtrage_a_examiner", "ppe_absent", "dossier_non_ouvert"]);
  const filtrage: Etat = concernees.length === 0 ? (parties.length ? "sans_objet" : "a_faire") : raisons.some((r) => clesFiltrage.has(r.cle)) ? "a_faire" : "fait";

  const objet = tous(parties, (p) => p.dossier?.etat_a_partie_operation === "fait");

  const valides = concernees.filter((p) => dossierValide(p.dossier)).length;
  const dossiers: Controle =
    soumis.length === 0
      ? { cle: "dossiers_valides", etat: "sans_objet" }
      : { cle: "dossiers_valides", etat: concernees.length > 0 && valides === concernees.length ? "fait" : "a_faire", valeur: { n: valides, total: concernees.length } };

  const ctrlAlerte: Controle =
    alerte === undefined ? { cle: "alerte", etat: "sans_objet", valeur: "voir_responsable" } : alerte ? { cle: "alerte", etat: "a_faire", valeur: "en_cours" } : { cle: "alerte", etat: "fait", valeur: "aucune" };

  return [
    { cle: "identifies", etat: identifies },
    { cle: "pouvoirs", etat: pouvoirs },
    { cle: "beneficiaires", etat: beneficiaires },
    { cle: "filtrage", etat: filtrage },
    { cle: "objet", etat: objet },
    dossiers,
    ctrlAlerte,
  ];
}

// ---------------------------------------------------------------------------
// 2. Pieces recues par partie
// ---------------------------------------------------------------------------

export type Cellule = "recue" | "manque" | "selon" | "sans_objet" | "non_concernee";
export type Matrice = { colonnes: string[]; lignes: { piece: TypePiece; cellules: Cellule[] }[] };

export function situationPieces(a: AffaireComplete, p: AffaireComplete["parties"][number]): SituationPieces {
  return {
    langue: "fr",
    role: p.role,
    typeClient: estSocietePartie(p) ? "societe" : "personne_physique",
    avecPret: p.avec_pret,
    mandataire: a.parties.some((x) => x.role === "mandataire"),
    typeAffaire: a.affaire.type_affaire,
    referenceAffaire: a.affaire.reference,
  };
}

/**
 * Matrice piece x partie : pieces attendues selon le role (piecesPour), la
 * notice remise pour chaque partie, et toute piece deja suivie dans le
 * dossier. Statut reel lu dans kyc_pieces.
 */
export function matricePieces(a: AffaireComplete): Matrice {
  const attendues = a.parties.map((p) => {
    const m = new Map<TypePiece, "toujours" | "selon">();
    for (const s of piecesPour(situationPieces(a, p))) for (const l of s.lignes) if (!m.has(l.code) || l.quand === "toujours") m.set(l.code, l.quand);
    if (p.role !== "mandataire") m.set("notice_donnees_remise", "toujours");
    return m;
  });
  const presentes = new Set<string>();
  for (const m of attendues) for (const k of m.keys()) presentes.add(k);
  for (const p of a.parties) for (const pc of p.pieces) presentes.add(pc.type_piece);
  const ordre = TYPES_PIECE.map((x) => x.code).filter((c) => presentes.has(c));
  const lignes = ordre.map((code) => ({
    piece: code,
    cellules: a.parties.map((p, i): Cellule => {
      const suivies = p.pieces.filter((x) => x.type_piece === code);
      if (suivies.some((x) => x.statut === "recue")) return "recue";
      if (suivies.some((x) => x.statut === "manque")) return "manque";
      if (suivies.some((x) => x.statut === "sans_objet")) return "sans_objet";
      const q = attendues[i].get(code);
      if (q === "toujours") return "manque";
      if (q === "selon") return "selon";
      return "non_concernee";
    }),
  }));
  return { colonnes: a.parties.map((p) => p.id), lignes };
}

// ---------------------------------------------------------------------------
// 4. Avant la signature
// ---------------------------------------------------------------------------

/** Nombre de filtrages de plus de 30 jours a refaire (date de l'acte, sinon du compromis, sinon aujourd'hui). */
export function refiltrages(parties: PartieEtat[], dateActe: string | null, dateCompromis: string | null, maintenant: Date = new Date()): number {
  const d = dateActe ?? dateCompromis;
  const quand = d ? new Date(`${d.slice(0, 10)}T12:00:00Z`) : maintenant;
  return filtragesARefaire(parties, quand < maintenant ? maintenant : quand).length;
}

/** Vigilance renforcee : sans objet si aucun dossier a risque eleve ; fait si chaque accord du gerant est donne. */
export function vigilanceRenforcee(a: AffaireComplete): Etat {
  const eleves = a.parties.filter((p) => p.dossier && p.dossier.niveau_risque === "eleve");
  if (!eleves.length) return "sans_objet";
  return eleves.every((p) => p.dossier!.vr_accord_gerant === true) ? "fait" : "a_faire";
}

// ---------------------------------------------------------------------------
// Documents pour le client
// ---------------------------------------------------------------------------

export const DOCS = ["questionnaire", "pieces", "notice"] as const;
export type CodeDoc = (typeof DOCS)[number];
export type Format = "pdf_a_remplir" | "word" | "pdf";
export type DocPrevu = { code: CodeDoc; societe: boolean; fichiers: { nom: string; format: Format }[] };

/**
 * Documents qui partiront pour une partie (memes regles et memes noms que
 * genererDocumentsClient, sans produire les fichiers) : questionnaire (PDF a
 * remplir et Word) sauf pour un mandataire, liste des pieces, notice.
 */
export function documentsPrevus(a: AffaireComplete, partieId: string): DocPrevu[] {
  const p = a.parties.find((x) => x.id === partieId);
  if (!p) return [];
  const noms = nomsFichiers(a.affaire.reference, p.role);
  const societe = estSocietePartie(p);
  const out: DocPrevu[] = [];
  if (p.role !== "mandataire") out.push({ code: "questionnaire", societe, fichiers: [{ nom: noms.questionnairePdf, format: "pdf_a_remplir" }, { nom: noms.questionnaireDocx, format: "word" }] });
  out.push({ code: "pieces", societe, fichiers: [{ nom: noms.pieces, format: "pdf" }] });
  out.push({ code: "notice", societe, fichiers: [{ nom: noms.notice, format: "pdf" }] });
  return out;
}

/** Le fichier appartient-il au document ? (noms imposes par nomsFichiers) */
export function fichierDuDoc(nom: string, doc: CodeDoc, referenceAffaire: string, role: Role): boolean {
  const n = nomsFichiers(referenceAffaire, role);
  if (doc === "questionnaire") return nom === n.questionnairePdf || nom === n.questionnaireDocx;
  if (doc === "pieces") return nom === n.pieces;
  return nom === n.notice;
}

/** Cle d'une combinaison de documents coches (ordre de DOCS). */
export function cleCombinaison(codes: readonly string[]): string {
  return DOCS.filter((d) => codes.includes(d)).join("+");
}

/** Toutes les combinaisons non vides des documents prevus. */
export function combinaisons(prevus: DocPrevu[]): CodeDoc[][] {
  const codes = prevus.map((d) => d.code);
  const out: CodeDoc[][] = [];
  for (let m = 1; m < 1 << codes.length; m++) out.push(codes.filter((_, i) => m & (1 << i)));
  return out;
}

/** "2026-12-09..." -> "09/12/2026" ; vide : null. */
export function jourCourt(v: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

/** Date AAAA-MM-JJ valide ? */
export function dateValide(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
