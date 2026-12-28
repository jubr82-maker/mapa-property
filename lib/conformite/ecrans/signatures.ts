// Espace conformite (dec. 2026) : documents a faire signer ou approuver par
// le gerant (nomination, politique, evaluation des risques) et chaque ligne
// de l'espace transformee en action (qui fait quoi, ou cliquer).
// Fichier PUR : aucun acces a la base, aucun import serveur (utilisable par
// les ecrans, les actions, les routes et les tests).
//
// Depot d'une version signee : fichier PDF, JPEG ou PNG (lu dans son
// contenu), chiffre comme les autres pieces de conformite, date de signature
// (jamais dans le futur) et nom du signataire. La date est aussi reportee
// dans conformite_reglages : le compteur « Pret pour un controle de l'AED »
// se met a jour.
import { dateValide, jourLux, type ChampReglage, type CleAED, type PointAED, type SlugRegistre } from "@/lib/conformite/ecrans/espace";

export const DOCUMENTS_SIGNES = ["nomination", "politique", "evaluation"] as const;
export type CleDocumentSigne = (typeof DOCUMENTS_SIGNES)[number];

/** Date reportee dans conformite_reglages a chaque depot. */
export const COLONNE_DATE: Record<CleDocumentSigne, ChampReglage> = {
  nomination: "nomination_signee_le",
  politique: "politique_approuvee_le",
  evaluation: "evaluation_risques_le",
};

/** Modele d'origine (docs/conformite/modeles). */
export const MODELE_DOCUMENT: Record<CleDocumentSigne, "07" | "08"> = { nomination: "07", politique: "07", evaluation: "08" };

/** Modeles telechargeables depuis l'espace (route /api/admin/conformite/modeles/[cle]). */
export const MODELES_TELECHARGEABLES = ["nomination", "politique", "evaluation", "questionnaire_personne", "questionnaire_societe", "notice"] as const;
export type CleModele = (typeof MODELES_TELECHARGEABLES)[number];
export const FORMATS_MODELE = ["pdf", "docx"] as const;
export type FormatModele = (typeof FORMATS_MODELE)[number];

export function lienModele(cle: CleModele, format: FormatModele): string {
  return `/api/admin/conformite/modeles/${cle}?format=${format}`;
}

export function lienDocumentSigne(id: string): string {
  return `/api/admin/conformite/documents-signes/${id}`;
}

export type Signature = { id: string; document: CleDocumentSigne; signe_le: string; signataire: string; version: string | null; depose_le: string };

/**
 * Derniere signature de chaque document : le DEPOT le plus recent (un depot
 * corrige le precedent, qui reste dans l'historique : la table refuse toute
 * modification et toute suppression).
 */
export function dernieresSignatures(lignes: readonly Signature[]): Partial<Record<CleDocumentSigne, Signature>> {
  const out: Partial<Record<CleDocumentSigne, Signature>> = {};
  for (const l of lignes) {
    const a = out[l.document];
    if (!a || l.depose_le > a.depose_le) out[l.document] = l;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Validation d'un depot
// ---------------------------------------------------------------------------

/** 4 Mo : Vercel refuse le corps d'une requete de plus de 4,5 Mo (fichier et champs du formulaire). */
export const TAILLE_MAX_SIGNE = 4 * 1024 * 1024;
/** Fichier choisi trop gros : a dire AVANT l'envoi, l'hebergeur coupe la requete sans message clair (audit IA21). */
export function fichierTropGros(f: unknown): boolean {
  return f instanceof Blob && f.size > TAILLE_MAX_SIGNE;
}
export const SIGNATAIRE_MAX = 120;
export const VERSION_MAX = 40;

export type ErreurDepot = "document" | "date" | "date_future" | "signataire" | "version" | "fichier" | "fichier_trop_gros";
export type DepotValide = { document: CleDocumentSigne; signe_le: string; signataire: string; version: string | null };

export function validerDepot(input: { document?: unknown; signe_le?: unknown; signataire?: unknown; version?: unknown }, maintenant: Date = new Date()): { ok: true; valeur: DepotValide } | { ok: false; erreur: ErreurDepot } {
  const document = input.document;
  if (typeof document !== "string" || !(DOCUMENTS_SIGNES as readonly string[]).includes(document)) return { ok: false, erreur: "document" };
  if (!dateValide(input.signe_le)) return { ok: false, erreur: "date" };
  if (input.signe_le > jourLux(maintenant)) return { ok: false, erreur: "date_future" };
  const signataire = typeof input.signataire === "string" ? input.signataire.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim() : "";
  if (signataire.length < 2 || signataire.length > SIGNATAIRE_MAX || (signataire.match(/\p{L}/gu) ?? []).length < 2 || /[<>{}]/.test(signataire)) return { ok: false, erreur: "signataire" };
  let version: string | null = null;
  if (document === "politique" && typeof input.version === "string" && input.version.trim() !== "") {
    const v = input.version.trim();
    if (v.length > VERSION_MAX || /[<>{}]/.test(v)) return { ok: false, erreur: "version" };
    version = v;
  }
  return { ok: true, valeur: { document: document as CleDocumentSigne, signe_le: input.signe_le, signataire, version } };
}

/** Mise a jour des reglages qui suit un depot (date, et version de la politique). */
export function majReglagesDepot(d: DepotValide): Record<string, string> {
  const maj: Record<string, string> = { [COLONNE_DATE[d.document]]: d.signe_le };
  if (d.document === "politique" && d.version) maj.politique_version = d.version;
  return maj;
}

// ---------------------------------------------------------------------------
// Chaque ligne devient une action : qui fait quoi, et ou cliquer
// ---------------------------------------------------------------------------

/** Qui agit : le gerant (signature, approbation), toi, ou chaque dossier KYC. */
export type Acteur = "gerant" | "toi" | "dossiers";

export type ActionLigne =
  | { type: "signer"; document: CleDocumentSigne }
  | { type: "lien"; href: string }
  | { type: "date"; champ: ChampReglage }
  | { type: "ajouter"; slug: SlugRegistre }
  | { type: "listes" };

/**
 * Action d'un point « Pret pour un controle de l'AED » qui n'est pas pret.
 * `libelle` : cle de traduction admin_conformite.actions.points.<libelle>.
 */
export function actionDuPoint(p: PointAED): { acteur: Acteur; libelle: string; action: ActionLigne } | null {
  // Lecture impossible (IA18) : on ne sait pas quoi faire, aucune action proposee.
  if (p.etat === "pret" || p.statut === "illisible") return null;
  const parPoint: Record<CleAED, () => { acteur: Acteur; libelle: string; action: ActionLigne }> = {
    nomination: () => ({ acteur: "gerant", libelle: "nomination", action: { type: "signer", document: "nomination" } }),
    politique: () => ({ acteur: "gerant", libelle: "politique", action: { type: "signer", document: "politique" } }),
    evaluation: () => ({ acteur: "toi", libelle: p.statut === "a_revoir" ? "evaluation_a_revoir" : "evaluation", action: { type: "signer", document: "evaluation" } }),
    dossiers: () => ({ acteur: "toi", libelle: "dossiers", action: { type: "lien", href: "/admin/conformite/dossiers?filtre=incomplets" } }),
    societes: () => ({ acteur: "dossiers", libelle: "societes", action: { type: "lien", href: "/admin/conformite/dossiers?filtre=sans_beneficiaires" } }),
    filtrage: () => ({ acteur: "dossiers", libelle: "filtrage", action: { type: "lien", href: "/admin/conformite/dossiers?filtre=sans_filtrage" } }),
    goaml: () => ({ acteur: "toi", libelle: "goaml", action: { type: "date", champ: "goaml_acces_le" } }),
    registres: () =>
      p.statut === "controles_vides"
        ? { acteur: "toi", libelle: "controles", action: { type: "ajouter", slug: "controles-internes" } }
        : { acteur: "toi", libelle: p.statut === "formation_ancienne" ? "formation_ancienne" : "formations", action: { type: "ajouter", slug: "formations" } },
    listes: () => ({ acteur: "toi", libelle: p.statut === "listes_absentes" ? "listes_absentes" : "listes_anciennes", action: { type: "listes" } }),
  };
  return parPoint[p.cle]();
}

/** Lien vers la liste des dossiers ou un controle a cocher manque. */
export const LIEN_CONTROLE_MANQUANT = {
  ppe: "/admin/conformite/dossiers?filtre=sans_ppe",
  presse: "/admin/conformite/dossiers?filtre=sans_presse",
  beneficiaires: "/admin/conformite/dossiers?filtre=sans_beneficiaires",
} as const;
export type ControleACocher = keyof typeof LIEN_CONTROLE_MANQUANT;

/** Lien « Ajouter » d'un registre manuel (formulaire en bas de sa page). */
export function lienAjouter(slug: SlugRegistre): string {
  return `/admin/conformite/registres/${slug}#ajouter`;
}
