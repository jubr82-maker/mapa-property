// Contact complet (dec. 2026) : choix AUTOMATIQUE du contenu du pack de
// documents d'un contact, selon ses roles et son type (personne physique ou
// societe). Regle pure, sans acces a la base :
//   - toujours : notice donnees personnelles (modele 03) et liste des
//     pieces a fournir adaptee (une par role du dossier) ;
//   - personne physique : questionnaire 01 prerempli (PDF a remplir + Word) ;
//   - societe : questionnaire 02 prerempli, demande d'extrait RBE et de
//     statuts (dans la liste des pieces des societes) ;
//   - acquereur et investisseur : justificatif d'origine des fonds ;
//     vendeur et bailleur : titre de propriete ; locataire : justificatifs
//     de revenus (dans la liste des pieces du role).
import { piecesPour, type SituationPieces } from "@/lib/conformite/documents/pieces";
import type { TypeAffaire } from "@/lib/conformite/listes";

export type RolePack = "acquereur" | "vendeur" | "bailleur" | "locataire";
/** Roles du CRM -> role des documents (l'investisseur achete). */
export const ROLE_DOCUMENT: Record<string, RolePack> = {
  acheteur: "acquereur",
  investisseur: "acquereur",
  vendeur: "vendeur",
  bailleur: "bailleur",
  locataire: "locataire",
};

export type ContenuPack = {
  questionnaire: "01_personne" | "02_societe";
  roles: RolePack[];
  /** Situation de chaque liste de pieces (une par role). */
  situations: Omit<SituationPieces, "langue">[];
  /** Pieces demandees, tous roles confondus (codes de la liste fermee TYPES_PIECE). */
  pieces: string[];
  notice: true;
};

const TYPE_AFFAIRE: Record<RolePack, TypeAffaire> = { acquereur: "vente", vendeur: "vente", bailleur: "location_inferieure", locataire: "location_inferieure" };

/** Contenu du pack ; aucun role connu : null (le pack demande au moins un role). */
export function choisirPack(o: { type_contact: string; roles: readonly string[]; avecPret?: boolean | null }): ContenuPack | null {
  const roles = [...new Set(o.roles.map((r) => ROLE_DOCUMENT[r]).filter((r): r is RolePack => !!r))];
  if (!roles.length) return null;
  const societe = o.type_contact === "societe";
  const situations = roles.map((role) => ({
    role,
    typeClient: societe ? ("societe" as const) : ("personne_physique" as const),
    avecPret: role === "acquereur" ? (o.avecPret ?? null) : null,
    mandataire: false,
    typeAffaire: TYPE_AFFAIRE[role],
    referenceAffaire: null,
  }));
  const pieces = [...new Set(situations.flatMap((s) => piecesPour({ ...s, langue: "fr" }).flatMap((sec) => sec.lignes.map((l) => l.code))))];
  return { questionnaire: societe ? "02_societe" : "01_personne", roles, situations, pieces, notice: true };
}
