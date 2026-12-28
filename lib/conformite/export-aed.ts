// Chantier 2A (dec. 2026) : export des registres pour un controle de l'AED.
// Dix onglets, dans l'ordre et avec les noms du fichier 09 de Julien.
// Les colonnes sont deduites des modeles 04 a 07 : le fichier 09 lui-meme
// est absent du projet, colonnes a comparer. Le registre des alertes n'est
// PAS exporte (acces reserve aux deux responsables, hors fichier 09).
// Jamais de nom de client : uniquement les references C-, A-, KYC-, AL-.
// Identifiant unique invisible dans les proprietes du fichier (mots-cles),
// aucune marque visible. Ecriture seulement (exceljs n'ouvre jamais ici un
// fichier fourni par un tiers).
import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BORDER, CREAM, CREAM_VERY_LIGHT, DARK, toArgb } from "@/lib/admin/exports/theme";
import {
  AUTORITES, DECISIONS, ETATS_REPRISE, GRAVITES_INCIDENT, libelle, NIVEAUX_RISQUE, RESULTATS_CONTROLE,
  RESULTATS_FILTRAGE, ROLES, SOURCES_FILTRAGE, TYPES_CONTROLE, TYPES_FORMATION, VALIDATEURS,
} from "@/lib/conformite/listes";
import { estTableChiffree, ouvrir } from "@/lib/conformite/chiffrement";
import { luxembourgIsoDate } from "@/lib/datetime";

type Ligne = Record<string, unknown>;
type TypeCol = "texte" | "long" | "date" | "dateheure" | "nombre" | "oui_non";
export type ColonneExport = { entete: string; valeur: (l: Ligne) => unknown; type: TypeCol; largeur?: number };
export type FeuilleExport = { cle: string; nom: string; colonnes: ColonneExport[] };

const v = (k: string) => (l: Ligne) => l[k];
const lib = (liste: Parameters<typeof libelle>[0], k: string) => (l: Ligne) => (l[k] ? libelle(liste, String(l[k])) : null);
const ref = (chemin: string) => (l: Ligne) => {
  let o: unknown = l;
  for (const p of chemin.split(".")) {
    if (Array.isArray(o)) o = o[0];
    o = o && typeof o === "object" ? (o as Ligne)[p] : null;
  }
  return o ?? null;
};

export const FEUILLES: FeuilleExport[] = [
  {
    cle: "dossiers",
    nom: "Dossiers",
    colonnes: [
      { entete: "Dossier", valeur: v("reference"), type: "texte" },
      { entete: "Affaire", valeur: ref("crm_parties.crm_affaires.reference"), type: "texte" },
      { entete: "Client", valeur: ref("crm_parties.crm_contacts.reference"), type: "texte" },
      { entete: "Rôle", valeur: (l) => (ref("crm_parties.role")(l) ? libelle(ROLES, String(ref("crm_parties.role")(l))) : null), type: "texte" },
      { entete: "Ouvert le", valeur: v("cree_le"), type: "date" },
      { entete: "Niveau de risque", valeur: lib(NIVEAUX_RISQUE, "niveau_risque"), type: "texte" },
      { entete: "Pourquoi ce niveau", valeur: v("justification_risque"), type: "long" },
      { entete: "Décision", valeur: lib(DECISIONS, "decision"), type: "texte" },
      { entete: "Validé par", valeur: lib(VALIDATEURS, "valide_par"), type: "texte" },
      { entete: "Validé le", valeur: v("valide_le"), type: "date" },
      { entete: "Prochaine revue", valeur: v("prochaine_revue"), type: "date" },
      { entete: "Filtrage refait avant l'acte le", valeur: v("refiltrage_avant_acte_le"), type: "date" },
      { entete: "Fin de la relation", valeur: v("fin_relation"), type: "date" },
      { entete: "Fin de conservation (fin de relation + 5 ans)", valeur: v("fin_conservation"), type: "date" },
    ],
  },
  {
    cle: "beneficiaires",
    nom: "Bénéficiaires effectifs",
    colonnes: [
      { entete: "Société", valeur: ref("societe.reference"), type: "texte" },
      { entete: "Bénéficiaire", valeur: ref("personne.reference"), type: "texte" },
      { entete: "Pourcentage", valeur: v("pourcentage"), type: "nombre" },
      { entete: "Type de contrôle", valeur: lib(TYPES_CONTROLE, "type_controle"), type: "texte" },
      { entete: "Identité vérifiée", valeur: v("identite_verifiee"), type: "oui_non" },
      { entete: "Conforme au RBE", valeur: v("conforme_rbe"), type: "oui_non" },
      { entete: "Extrait RBE déposé", valeur: v("rbe_extrait_depose"), type: "oui_non" },
      { entete: "Date de l'extrait RBE", valeur: v("rbe_date"), type: "date" },
    ],
  },
  {
    cle: "filtrages",
    nom: "Filtrage",
    colonnes: [
      { entete: "Date", valeur: v("fait_le"), type: "dateheure" },
      { entete: "Dossier", valeur: ref("kyc_dossiers.reference"), type: "texte" },
      { entete: "Personne filtrée", valeur: ref("crm_contacts.reference"), type: "texte" },
      { entete: "Source", valeur: lib(SOURCES_FILTRAGE, "source"), type: "texte" },
      { entete: "Version de la liste", valeur: v("version_liste"), type: "texte" },
      { entete: "Résultat", valeur: lib(RESULTATS_FILTRAGE, "resultat"), type: "texte" },
      { entete: "Meilleur score", valeur: v("meilleur_score"), type: "nombre" },
      { entete: "Preuve enregistrée", valeur: (l) => Boolean(l.preuve_chemin), type: "oui_non" },
    ],
  },
  {
    cle: "vigilance",
    nom: "Vigilance renforcée",
    colonnes: [
      { entete: "Dossier", valeur: v("reference"), type: "texte" },
      { entete: "Affaire", valeur: ref("crm_parties.crm_affaires.reference"), type: "texte" },
      { entete: "Niveau de risque", valeur: lib(NIVEAUX_RISQUE, "niveau_risque"), type: "texte" },
      { entete: "Origine du patrimoine établie", valeur: v("vr_origine_patrimoine"), type: "oui_non" },
      { entete: "Justificatifs supplémentaires vérifiés", valeur: v("vr_justificatifs_supplementaires"), type: "oui_non" },
      { entete: "Raison économique documentée", valeur: v("vr_raison_economique"), type: "oui_non" },
      { entete: "Accord écrit du gérant", valeur: v("vr_accord_gerant"), type: "oui_non" },
      { entete: "Accord du gérant le", valeur: v("vr_accord_gerant_le"), type: "date" },
      { entete: "Suivi renforcé jusqu'à l'acte ou au bail", valeur: v("vr_suivi_renforce"), type: "oui_non" },
    ],
  },
  {
    cle: "demandes",
    nom: "Demandes des autorités",
    colonnes: [
      { entete: "Reçue le", valeur: v("recue_le"), type: "date" },
      { entete: "Autorité", valeur: lib(AUTORITES, "autorite"), type: "texte" },
      { entete: "Référence de l'autorité", valeur: v("reference_autorite"), type: "texte" },
      { entete: "Objet", valeur: v("objet"), type: "long" },
      { entete: "Dossiers concernés", valeur: (l) => (Array.isArray(l.references_concernees) ? l.references_concernees.join(", ") : null), type: "texte" },
      { entete: "Échéance", valeur: v("echeance"), type: "date" },
      { entete: "Répondue le", valeur: v("repondue_le"), type: "date" },
    ],
  },
  {
    cle: "formations",
    nom: "Formations",
    colonnes: [
      { entete: "Date", valeur: v("date_formation"), type: "date" },
      { entete: "Personne", valeur: v("personne"), type: "texte" },
      { entete: "Type", valeur: lib(TYPES_FORMATION, "type_formation"), type: "texte" },
      { entete: "Thème", valeur: v("theme"), type: "long" },
      { entete: "Durée (heures)", valeur: v("duree_heures"), type: "nombre" },
      { entete: "Formateur", valeur: v("formateur"), type: "texte" },
      { entete: "Attestation", valeur: (l) => Boolean(l.attestation_chemin), type: "oui_non" },
    ],
  },
  {
    cle: "controles",
    nom: "Contrôles internes",
    colonnes: [
      { entete: "Date", valeur: v("date_controle"), type: "date" },
      { entete: "Contrôlé par", valeur: v("controle_par"), type: "texte" },
      { entete: "Périmètre", valeur: v("perimetre"), type: "long" },
      { entete: "Dossiers examinés", valeur: v("nb_dossiers_examines"), type: "nombre" },
      { entete: "Constats", valeur: v("constats"), type: "long" },
      { entete: "Résultat", valeur: lib(RESULTATS_CONTROLE, "resultat"), type: "texte" },
      { entete: "Corrections", valeur: v("corrections"), type: "long" },
      { entete: "Corrigé le", valeur: v("corrige_le"), type: "date" },
    ],
  },
  {
    cle: "incidents",
    nom: "Incidents données",
    colonnes: [
      { entete: "Survenu le", valeur: v("survenu_le"), type: "date" },
      { entete: "Découvert le", valeur: v("decouvert_le"), type: "date" },
      { entete: "Description", valeur: v("description"), type: "long" },
      { entete: "Données concernées", valeur: v("donnees_concernees"), type: "long" },
      { entete: "Nombre de personnes", valeur: v("personnes_nombre"), type: "nombre" },
      { entete: "Gravité", valeur: lib(GRAVITES_INCIDENT, "gravite"), type: "texte" },
      { entete: "Notifié à la CNPD", valeur: v("notifie_cnpd"), type: "oui_non" },
      { entete: "Notifié le", valeur: v("notifie_cnpd_le"), type: "date" },
      { entete: "Personnes informées", valeur: v("personnes_informees"), type: "oui_non" },
      { entete: "Mesures", valeur: v("mesures"), type: "long" },
    ],
  },
  {
    cle: "reprise",
    nom: "Reprise depuis 2024",
    colonnes: [
      { entete: "Affaire", valeur: ref("crm_affaires.reference"), type: "texte" },
      { entete: "Ancienne référence", valeur: v("ancienne_reference"), type: "texte" },
      { entete: "Année", valeur: v("annee"), type: "nombre" },
      { entete: "Date de l'opération", valeur: v("date_operation"), type: "date" },
      { entete: "État", valeur: lib(ETATS_REPRISE, "etat"), type: "texte" },
      { entete: "Pièces manquantes", valeur: v("pieces_manquantes"), type: "long" },
      { entete: "Repris le", valeur: v("repris_le"), type: "date" },
      { entete: "Motif si impossible", valeur: v("motif_impossible"), type: "long" },
    ],
  },
  {
    cle: "veille",
    nom: "Veille réglementaire",
    colonnes: [
      { entete: "Date", valeur: v("date_veille"), type: "date" },
      { entete: "Source", valeur: v("source"), type: "texte" },
      { entete: "Texte de référence", valeur: v("texte_reference"), type: "long" },
      { entete: "Résumé", valeur: v("resume"), type: "long" },
      { entete: "Impact", valeur: v("impact"), type: "long" },
      { entete: "Action prévue", valeur: v("action_prevue"), type: "long" },
      { entete: "Faite le", valeur: v("faite_le"), type: "date" },
    ],
  },
];

const FORMATS: Partial<Record<TypeCol, string>> = { date: "dd/mm/yyyy", dateheure: "dd/mm/yyyy hh:mm", nombre: "#,##0.###" };
const LARGEURS: Record<TypeCol, number> = { texte: 20, long: 44, date: 13, dateheure: 17, nombre: 12, oui_non: 10 };

function cellule(valeur: unknown, type: TypeCol): string | number | Date | null {
  if (valeur === null || valeur === undefined || valeur === "") return null;
  if (type === "oui_non") return valeur === true ? "Oui" : "Non";
  if (type === "date" || type === "dateheure") {
    const s = String(valeur);
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : new Date(s);
    return Number.isNaN(d.getTime()) ? s : d;
  }
  if (type === "nombre") {
    const n = Number(valeur);
    return Number.isFinite(n) ? n : null;
  }
  // Jamais de valeur chiffree ni d'empreinte dans l'export.
  const s = String(valeur);
  return /^(f1|h1):/.test(s) ? null : s;
}

/** Construit le classeur (fonction pure, testee sans base). */
export async function construireClasseur(o: { donnees: Record<string, Ligne[]>; exportId: string; date: Date }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MAPA Property";
  wb.lastModifiedBy = "MAPA Property";
  wb.created = o.date;
  wb.modified = o.date;
  wb.title = "Registres anti-blanchiment";
  // Identifiant unique de cet export : dans les proprietes, jamais affiche.
  wb.keywords = `export-${o.exportId}`;
  wb.description = `Export ${o.exportId}`;
  const bord = { bottom: { style: "thin" as const, color: { argb: toArgb(BORDER) } } };
  for (const f of FEUILLES) {
    const ws = wb.addWorksheet(f.nom.slice(0, 31), { views: [{ state: "frozen", xSplit: 0, ySplit: 1 }] });
    ws.columns = f.colonnes.map((c, i) => ({ header: c.entete, key: `c${i}`, width: c.largeur ?? LARGEURS[c.type] }));
    ws.getRow(1).height = 24;
    ws.getRow(1).eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { bold: true, color: { argb: toArgb(CREAM) } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: toArgb(DARK) } };
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.border = bord;
    });
    const lignes = o.donnees[f.cle] ?? [];
    lignes.forEach((l, n) => {
      const valeurs: Record<string, unknown> = {};
      f.colonnes.forEach((c, i) => (valeurs[`c${i}`] = cellule(c.valeur(l), c.type)));
      const row = ws.addRow(valeurs);
      f.colonnes.forEach((c, i) => {
        const cell = row.getCell(i + 1);
        const fmt = FORMATS[c.type];
        if (fmt) cell.numFmt = fmt;
        cell.border = bord;
        cell.alignment = { vertical: "top", wrapText: c.type === "long" };
        if (n % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: toArgb(CREAM_VERY_LIGHT) } };
      });
    });
    if (lignes.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: lignes.length + 1, column: f.colonnes.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const SELECTIONS: Record<string, { table: string; select: string; ordre: string; seulement?: [string, string] }> = {
  dossiers: { table: "kyc_dossiers", select: "reference,cree_le,niveau_risque,justification_risque,decision,valide_par,valide_le,prochaine_revue,refiltrage_avant_acte_le,fin_relation,fin_conservation,crm_parties(role,crm_affaires(reference),crm_contacts!crm_parties_contact_id_fkey(reference))", ordre: "reference" },
  filtrages: { table: "kyc_filtrages", select: "fait_le,source,version_liste,resultat,meilleur_score,preuve_chemin,kyc_dossiers(reference),crm_contacts(reference)", ordre: "fait_le" },
  beneficiaires: { table: "kyc_beneficiaires", select: "pourcentage,type_controle,identite_verifiee,conforme_rbe,rbe_extrait_depose,rbe_date,societe:crm_contacts!kyc_beneficiaires_societe_id_fkey(reference),personne:crm_contacts!kyc_beneficiaires_personne_id_fkey(reference)", ordre: "cree_le" },
  vigilance: { table: "kyc_dossiers", select: "reference,niveau_risque,vr_origine_patrimoine,vr_justificatifs_supplementaires,vr_raison_economique,vr_accord_gerant,vr_accord_gerant_le,vr_suivi_renforce,crm_parties(crm_affaires(reference))", ordre: "reference", seulement: ["niveau_risque", "eleve"] },
  formations: { table: "registre_formations", select: "*", ordre: "date_formation" },
  controles: { table: "registre_controles_internes", select: "*", ordre: "date_controle" },
  demandes: { table: "registre_demandes_autorites", select: "*", ordre: "recue_le" },
  incidents: { table: "registre_incidents_donnees", select: "*", ordre: "decouvert_le" },
  veille: { table: "registre_veille", select: "*", ordre: "date_veille" },
  reprise: { table: "registre_reprise_dossiers", select: "*,crm_affaires(reference)", ordre: "annee" },
};

const PAGE = 1000;

/**
 * Lit les registres (cle service, apres la triple verification). Vigilance :
 * dossiers a risque eleve. Audit I166 : toutes les lignes, par pages de 1 000
 * (limite de la base, ordre fixe grace a l'identifiant) ; une seule lecture en
 * panne rend null, jamais un onglet vide dans un fichier remis a l'AED.
 */
export async function chargerDonneesExport(svc: SupabaseClient): Promise<Record<string, Ligne[]> | null> {
  const out: Record<string, Ligne[]> = {};
  for (const f of FEUILLES) {
    const s = SELECTIONS[f.cle];
    const lignes: Ligne[] = [];
    for (let de = 0; ; de += PAGE) {
      let q = svc.from(s.table).select(s.select);
      if (s.seulement) q = q.eq(s.seulement[0], s.seulement[1]);
      const { data, error } = await q.order(s.ordre, { ascending: true }).order("id").range(de, de + PAGE - 1);
      if (error || !data) {
        console.error("[conformite/export] lecture impossible", { code: error?.code });
        return null;
      }
      // Textes chiffres (A16) : une valeur illisible refuse l'export, jamais une case vide.
      for (const brute of data as unknown as Ligne[]) {
        const l = estTableChiffree(s.table) ? ouvrir(s.table, brute) : brute;
        if (l.illisibles) {
          console.error("[conformite/export] texte illisible", { code: "illisible" });
          return null;
        }
        lignes.push(l);
      }
      if (data.length < PAGE) break;
    }
    out[f.cle] = lignes;
  }
  return out;
}

/** Jour de Luxembourg (audit I191). */
export function nomFichierExport(date: Date): string {
  return `MAPA-Registres-AED-${luxembourgIsoDate(date)}.xlsx`;
}
