// Nom d'un document a demander a un client, dans la langue de son e-mail
// (janv. 2027, modele « piece-manquante »). Francais, anglais, allemand : les
// libelles de l'admin (admin_listes.types_piece). Luxembourgeois : ici, car
// l'admin n'existe pas dans cette langue. Serveur seulement.
import { getTranslations } from "next-intl/server";
import { TYPES_PIECE, type TypePiece } from "@/lib/conformite/listes";
import type { LangueEmail } from "@/lib/email/modeles-clients";

/** Papiers remis par MAPA Property au client : il n'y a rien a lui reclamer. */
const REMIS_PAR_NOUS: readonly TypePiece[] = ["notice_donnees_remise"];
export const DOCUMENTS_CLIENT: readonly TypePiece[] = TYPES_PIECE.map((p) => p.code).filter((c) => !REMIS_PAR_NOUS.includes(c));
export const estDocumentClient = (v: unknown): v is TypePiece => typeof v === "string" && (DOCUMENTS_CLIENT as readonly string[]).includes(v);

/** Luxembourgeois, a relire par Julien (docs/nuit-2027-01-02/relecture-luxembourgeois.md). */
export const DOCUMENTS_LB: Readonly<Partial<Record<TypePiece, string>>> = {
  piece_identite: "Gültegt Identitéitsdokument",
  justificatif_domicile: "Beweis vun der Adress",
  titre_sejour: "Openthaltstitel",
  procuration_mandataire: "Vollmacht an Identitéitsdokument vum Mandataire",
  extrait_rcs: "Auszuch aus dem Handelsregëster (RCS)",
  extrait_rbe: "Auszuch aus dem Regëster vun de wiertschaftlech Berechtegten (RBE)",
  statuts_coordonnes: "Aktuell koordinéiert Statuten",
  pouvoir_signataire: "Vollmacht vun der Persoun, déi ënnerschreift",
  identite_beneficiaire: "Identitéitsdokument vun all wiertschaftlech Berechtegtem",
  organigramme: "Ënnerschriwwenen an datéierten Organigramm",
  comptes_annuels: "Lescht Joreskonten",
  titre_propriete: "Eegentumstitel",
  certificat_energetique: "Energiepass",
  extrait_cadastral: "Katasterauszuch a Katasterplang",
  compte_reception_prix: "Donnéeë vum Konto, op deen de Präis bezuelt gëtt",
  documents_copropriete: "Dokumenter vun der Copropriétéit",
  autorisation_batir: "Baugeneemegung a Pläng",
  pret_hypothecaire: "Lafenden Hypothéikeprêt",
  acte_succession_donation: "Ierfschafts- oder Schenkungsakt",
  accord_conjoint: "Averständnes vum Konjoint oder Partner",
  questionnaire_client: "Clientsquestionnaire iwwer d'Finanzéierung",
  preuve_fonds_propres: "Beweis vum Eegekapital",
  accord_pret: "Prinzipiellen Accord oder Kreditoffer vun der Bank",
  origine_apport: "Beweis, wou den Apport hierkënnt",
  identite_payeur_tiers: "Identitéit vun der Persoun, déi fir Iech bezilt",
  compte_reception_loyers: "Donnéeë vum Konto, op deen d'Loyere bezuelt ginn",
  reglement_copropriete: "Reglement vun der Copropriétéit",
  justificatifs_revenus: "Akommesnoweiser",
  attestation_employeur: "Attestatioun vum Employeur",
  garant: "Identitéit an Akommes vum Garant",
};

/** « pièce d'identité... » au milieu d'une phrase : petite lettre en francais et en anglais ; les noms gardent leur majuscule en allemand et en luxembourgeois. */
export async function nomDocument(piece: string | null | undefined, l: LangueEmail): Promise<string | null> {
  if (!estDocumentClient(piece)) return null;
  if (l === "lb") return DOCUMENTS_LB[piece] ?? null;
  const nom = (await getTranslations({ locale: l, namespace: "admin_listes" }))(`types_piece.${piece}`);
  return l === "de" ? nom : nom.charAt(0).toLowerCase() + nom.slice(1);
}
