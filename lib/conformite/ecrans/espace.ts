// Chantier 2B (dec. 2026) : calculs de l'espace conformite (maquette 7),
// des registres manuels et des reglages. Fichier PUR : aucun acces a la
// base, aucun import serveur (utilisable par les ecrans, les actions et les
// tests). Les lectures sont faites par les pages, apres la garde admin.
//
// - preparation a un controle de l'AED : 9 points calcules ;
// - chiffres de l'annee (evaluation des risques) ;
// - compteurs et etats des registres, echeances, veille ;
// - validation des lignes de registre (listes fermees, dates, references
//   A- et KYC- seulement) et des reglages (jamais les adresses e-mail).
import {
  AUTORITES, codes, estDans, ETATS_REPRISE, GRAVITES_INCIDENT, RESULTATS_CONTROLE, TYPES_FORMATION,
  type EtatPartie, type ListeSanctions, type Liste,
} from "@/lib/conformite/listes";
import { listesPaysARelire } from "@/lib/conformite/pays-risque";
import { luxembourgIsoDate } from "@/lib/datetime";

// ---------------------------------------------------------------------------
// Dates (jour de Luxembourg, format AAAA-MM-JJ)
// ---------------------------------------------------------------------------

const JOUR = /^\d{4}-\d{2}-\d{2}$/;

/** Jour civil a Luxembourg : AAAA-MM-JJ. */
export function jourLux(d: Date): string {
  return luxembourgIsoDate(d);
}

/** Date AAAA-MM-JJ valide (le 31/02 est refuse). */
export function dateValide(s: unknown): s is string {
  if (typeof s !== "string" || !JOUR.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function ajouterJours(jour: string, n: number): string {
  const d = new Date(`${jour.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function finDuMois(jour: string): string {
  const d = new Date(`${jour.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

/** La date (AAAA-MM-JJ...) a-t-elle moins d'un an au jour donne ? */
export function moinsDUnAn(date: string | null | undefined, aujourdhui: string): boolean {
  if (!date) return false;
  return date.slice(0, 10) > ajouterJours(aujourdhui, -365);
}

// ---------------------------------------------------------------------------
// Donnees lues par la page (formes simples)
// ---------------------------------------------------------------------------

export type ReglagesConformite = {
  responsable_nom: string | null;
  responsable_fonction: string | null;
  responsable_email: string | null;
  suppleant_nom: string | null;
  suppleant_email: string | null;
  nomination_signee_le: string | null;
  goaml_acces_le: string | null;
  politique_version: string | null;
  politique_approuvee_le: string | null;
  evaluation_risques_le: string | null;
  traduction_en_validee: boolean;
  traduction_de_validee: boolean;
  seuil_ressemblance: number;
  /** Espace conformite (dec. 2026, SQL 52) : relecture des modeles 02 et 03. */
  questionnaire_societe_relu_le?: string | null;
  notice_relue_le?: string | null;
};

export type EtatListe = {
  liste: ListeSanctions;
  version: string | null;
  telecharge_le: string | null;
  nb_entrees: number;
  active: boolean;
};

export type DossierResume = {
  id: string;
  contact_id: string | null;
  affaire_id: string | null;
  affaire_statut: string | null;
  etats: EtatPartie[];
  mode_rencontre: string | null;
  prochaine_revue: string | null;
  fin_relation: string | null;
  fin_conservation: string | null;
  /** Expiration de la piece d'identite, dechiffree sur le serveur (jamais envoyee a l'ecran). */
  expiration: string | null;
};

// ---------------------------------------------------------------------------
// Pret pour un controle de l'AED : 9 points
// ---------------------------------------------------------------------------

export const POINTS_AED = ["nomination", "politique", "evaluation", "dossiers", "societes", "filtrage", "goaml", "registres", "listes"] as const;
export type CleAED = (typeof POINTS_AED)[number];
export type EtatPoint = "pret" | "a_faire" | "a_verifier";
/** Code du libelle affiche dans la pastille (traduit : admin_conformite.statuts). */
export type StatutPoint =
  | "pret" | "a_signer" | "a_approuver" | "a_completer" | "a_revoir" | "incomplets" | "societes_incompletes"
  | "sans_filtrage" | "manque" | "formations_vides" | "formation_ancienne" | "controles_vides" | "listes_absentes" | "listes_anciennes" | "illisible";
export type PointAED = { cle: CleAED; etat: EtatPoint; statut: StatutPoint; n?: number };

export type EntreePoints = {
  reglages: ReglagesConformite | null;
  dossiers: Pick<DossierResume, "id" | "affaire_statut" | "etats">[];
  filtrages: { dossier_id: string; source: string }[];
  /** Societes parties (ou representees) d'une affaire non abandonnee. */
  societes: string[];
  beneficiaires: { societe_id: string; identite_verifiee: boolean; rbe_extrait_depose: boolean }[];
  derniereFormation: string | null;
  dernierControle: string | null;
  listes: EtatListe[];
  maintenant: Date;
  /** Points dont une lecture a echoue (IA18) : « lecture impossible », jamais prets. */
  illisibles?: ReadonlySet<CleAED>;
};

export const DELAI_LISTES_HEURES = 48;

/** Version lue dans un fichier de liste (horodatage ISO) en jour AAAA-MM-JJ, sinon null. */
export function jourDeVersion(version: string | null | undefined): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(version ?? ""));
  return m ? m[1] : null;
}

/**
 * Espace conformite (dec. 2026) : listes jamais telechargees et listes de
 * plus de 48 heures (alerte vive sur l'espace et le tableau de bord).
 */
export function fraicheurListes(listes: readonly EtatListe[], maintenant: Date): { jamais: ListeSanctions[]; anciennes: ListeSanctions[] } {
  const limite = maintenant.getTime() - DELAI_LISTES_HEURES * 3600_000;
  const jamais: ListeSanctions[] = [];
  const anciennes: ListeSanctions[] = [];
  for (const l of ["ue", "onu"] as const) {
    const active = listes.find((x) => x.liste === l && x.active);
    if (!active) jamais.push(l);
    else if (!active.telecharge_le || new Date(active.telecharge_le).getTime() < limite) anciennes.push(l);
  }
  return { jamais, anciennes };
}

export function dossierActif(d: { affaire_statut: string | null }): boolean {
  return d.affaire_statut !== "abandonnee";
}

/** Une partie A a H encore « a faire » : dossier incomplet. */
export function dossierIncomplet(d: { etats: EtatPartie[] }): boolean {
  return d.etats.length === 0 || d.etats.some((e) => e === "a_faire");
}

export function calculerPointsAED(e: EntreePoints): PointAED[] {
  const aujourdhui = jourLux(e.maintenant);
  const r = e.reglages;
  const actifs = e.dossiers.filter(dossierActif);
  const points: PointAED[] = [];

  points.push(r?.nomination_signee_le ? { cle: "nomination", etat: "pret", statut: "pret" } : { cle: "nomination", etat: "a_faire", statut: "a_signer" });
  points.push(r?.politique_approuvee_le ? { cle: "politique", etat: "pret", statut: "pret" } : { cle: "politique", etat: "a_faire", statut: "a_approuver" });
  if (!r?.evaluation_risques_le) points.push({ cle: "evaluation", etat: "a_faire", statut: "a_completer" });
  else if (!moinsDUnAn(r.evaluation_risques_le, aujourdhui)) points.push({ cle: "evaluation", etat: "a_verifier", statut: "a_revoir" });
  else points.push({ cle: "evaluation", etat: "pret", statut: "pret" });

  const incomplets = actifs.filter(dossierIncomplet).length;
  points.push(incomplets ? { cle: "dossiers", etat: "a_verifier", statut: "incomplets", n: incomplets } : { cle: "dossiers", etat: "pret", statut: "pret" });

  const benefParSociete = new Map<string, EntreePoints["beneficiaires"]>();
  for (const b of e.beneficiaires) benefParSociete.set(b.societe_id, [...(benefParSociete.get(b.societe_id) ?? []), b]);
  const societesIncompletes = [...new Set(e.societes)].filter((id) => {
    const bs = benefParSociete.get(id) ?? [];
    return !bs.length || bs.some((b) => !b.identite_verifiee || !b.rbe_extrait_depose);
  }).length;
  points.push(societesIncompletes ? { cle: "societes", etat: "a_verifier", statut: "societes_incompletes", n: societesIncompletes } : { cle: "societes", etat: "pret", statut: "pret" });

  const sources = new Map<string, Set<string>>();
  for (const f of e.filtrages) sources.set(f.dossier_id, (sources.get(f.dossier_id) ?? new Set()).add(f.source));
  const sansFiltrage = actifs.filter((d) => {
    const s = sources.get(d.id);
    return !s || !s.has("sanctions_ue") || !s.has("sanctions_onu");
  }).length;
  points.push(sansFiltrage ? { cle: "filtrage", etat: "a_verifier", statut: "sans_filtrage", n: sansFiltrage } : { cle: "filtrage", etat: "pret", statut: "pret" });

  points.push(r?.goaml_acces_le && r.suppleant_email ? { cle: "goaml", etat: "pret", statut: "pret" } : { cle: "goaml", etat: "a_faire", statut: "manque" });

  if (!e.derniereFormation) points.push({ cle: "registres", etat: "a_verifier", statut: "formations_vides" });
  else if (!moinsDUnAn(e.derniereFormation, aujourdhui)) points.push({ cle: "registres", etat: "a_verifier", statut: "formation_ancienne" });
  else if (!e.dernierControle) points.push({ cle: "registres", etat: "a_verifier", statut: "controles_vides" });
  else points.push({ cle: "registres", etat: "pret", statut: "pret" });

  const limite = e.maintenant.getTime() - DELAI_LISTES_HEURES * 3600_000;
  const actives = (["ue", "onu"] as const).map((l) => e.listes.find((x) => x.liste === l && x.active));
  if (actives.some((x) => !x)) points.push({ cle: "listes", etat: "a_faire", statut: "listes_absentes" });
  else if (actives.some((x) => !x!.telecharge_le || new Date(x!.telecharge_le).getTime() < limite)) points.push({ cle: "listes", etat: "a_faire", statut: "listes_anciennes" });
  else points.push({ cle: "listes", etat: "pret", statut: "pret" });

  return points.map((p) => (e.illisibles?.has(p.cle) ? { cle: p.cle, etat: "a_verifier", statut: "illisible" } : p));
}

/** Nombre de points prets et premier point manquant (le plus urgent). Un point illisible n'est ni pret ni une tache. */
export function bilanAED(points: PointAED[]): { prets: number; total: number; urgent: CleAED | null } {
  return { prets: points.filter((p) => p.etat === "pret").length, total: points.length, urgent: points.find((p) => p.etat !== "pret" && p.statut !== "illisible")?.cle ?? null };
}

// ---------------------------------------------------------------------------
// Documents de reference
// ---------------------------------------------------------------------------

export const DOCUMENTS_REFERENCE = ["d07", "d08", "d01", "d02", "dliste", "d03", "d04"] as const;
export type CleDocument = (typeof DOCUMENTS_REFERENCE)[number];
export type EtatPastille = "ok" | "todo" | "warn" | "na";
export type DocumentReference = { cle: CleDocument; etat: EtatPastille; statut: string; date?: string | null; version?: string | null };

export function documentsReference(r: ReglagesConformite | null, maintenant: Date, illisible = false): DocumentReference[] {
  const aujourdhui = jourLux(maintenant);
  // Reglages illisibles (IA18) : l'etat des documents dates est inconnu.
  if (illisible) return DOCUMENTS_REFERENCE.map((cle) => (["d01", "dliste", "d04"].includes(cle) ? { cle, etat: "ok", statut: "en_service" } : { cle, etat: "warn", statut: "illisible" }));
  const d07: DocumentReference = r?.politique_approuvee_le
    ? { cle: "d07", etat: "ok", statut: r.politique_version ? "approuvee_version" : "approuvee", date: r.politique_approuvee_le, version: r.politique_version }
    : { cle: "d07", etat: "todo", statut: "non_approuvee" };
  const d08: DocumentReference = !r?.evaluation_risques_le
    ? { cle: "d08", etat: "todo", statut: "a_completer" }
    : moinsDUnAn(r.evaluation_risques_le, aujourdhui)
      ? { cle: "d08", etat: "ok", statut: "approuvee", date: r.evaluation_risques_le }
      : { cle: "d08", etat: "warn", statut: "a_revoir", date: r.evaluation_risques_le };
  // Espace conformite (dec. 2026) : les modeles 02 et 03 passent au vert
  // une fois relus (date saisie dans la ligne, SQL 52).
  const relu = (cle: CleDocument, date: string | null | undefined): DocumentReference =>
    date ? { cle, etat: "ok", statut: "relu", date } : { cle, etat: "warn", statut: "a_corriger" };
  return [
    d07,
    d08,
    { cle: "d01", etat: "ok", statut: "en_service" },
    relu("d02", r?.questionnaire_societe_relu_le),
    { cle: "dliste", etat: "ok", statut: "en_service" },
    relu("d03", r?.notice_relue_le),
    { cle: "d04", etat: "ok", statut: "en_service" },
  ];
}

// ---------------------------------------------------------------------------
// Chiffres de l'annee (evaluation des risques)
// ---------------------------------------------------------------------------

export type AffaireResume = { id: string; type_affaire: string; prix: number | null; statut: string; cree_le: string };
export type PartieResume = { affaire_id: string; contact_id: string; role: string; type_contact: string | null };

export type ChiffresAnnee = {
  annee: number;
  ventes: number;
  locations: number;
  locations10000: number;
  pctSocietes: number | null;
  /** Nationalite et adresse chiffrees : non calcule (null). */
  pctNonResidents: number | null;
  pctDistance: number | null;
  /** Pays des biens et des clients : non calcule (null). */
  pays: number | null;
  prixMax: number | null;
  declarationsCrf: number;
};

export function chiffresAnnee(e: {
  annee: number;
  affaires: AffaireResume[];
  parties: PartieResume[];
  dossiers: Pick<DossierResume, "contact_id" | "affaire_id" | "mode_rencontre">[];
  declarationsCrf: number;
}): ChiffresAnnee {
  const del = String(e.annee);
  const affaires = e.affaires.filter((a) => a.statut !== "abandonnee" && a.cree_le.slice(0, 4) === del);
  const ids = new Set(affaires.map((a) => a.id));
  const ventes = affaires.filter((a) => a.type_affaire === "vente");
  const locations = affaires.filter((a) => a.type_affaire !== "vente");
  const clients = new Map<string, string | null>();
  for (const p of e.parties) if (ids.has(p.affaire_id) && p.role !== "mandataire") clients.set(p.contact_id, p.type_contact);
  const nClients = clients.size;
  const societes = [...clients.values()].filter((t) => t === "societe").length;
  const distance = new Set(e.dossiers.filter((d) => d.affaire_id && ids.has(d.affaire_id) && d.contact_id && clients.has(d.contact_id) && d.mode_rencontre === "a_distance").map((d) => d.contact_id));
  const prix = ventes.map((a) => a.prix).filter((p): p is number => typeof p === "number" && Number.isFinite(p));
  const pct = (n: number) => (nClients ? Math.round((n / nClients) * 100) : null);
  return {
    annee: e.annee,
    ventes: ventes.length,
    locations: locations.length,
    locations10000: locations.filter((a) => a.type_affaire === "location_10000_plus").length,
    pctSocietes: pct(societes),
    pctNonResidents: null,
    pctDistance: pct(distance.size),
    pays: null,
    prixMax: prix.length ? Math.max(...prix) : null,
    declarationsCrf: e.declarationsCrf,
  };
}

// ---------------------------------------------------------------------------
// Registres (memes onglets que FEUILLES de lib/conformite/export-aed.ts)
// ---------------------------------------------------------------------------

export const ONGLETS_REGISTRES = ["dossiers", "beneficiaires", "filtrages", "vigilance", "demandes", "formations", "controles", "incidents", "reprise", "veille"] as const;
export type CleOnglet = (typeof ONGLETS_REGISTRES)[number];

export const SLUGS_REGISTRES = ["formations", "controles-internes", "demandes-autorites", "incidents-donnees", "veille", "reprise-dossiers"] as const;
export type SlugRegistre = (typeof SLUGS_REGISTRES)[number];

/** Onglet de l'export -> page de saisie du registre manuel. */
export const SLUG_DE_ONGLET: Partial<Record<CleOnglet, SlugRegistre>> = {
  demandes: "demandes-autorites",
  formations: "formations",
  controles: "controles-internes",
  incidents: "incidents-donnees",
  reprise: "reprise-dossiers",
  veille: "veille",
};

export type CompteRegistre = { cle: CleOnglet; slug: SlugRegistre | null; n: number; aRegulariser?: number; etat: EtatPastille; statut: "lignes" | "vide" | "aucune" | "aucun" | "a_regulariser" | "illisible" };

/** Compte null : lecture impossible (IA18), jamais « vide » ni « aucun ». Compte absent : 0. */
export function etatsRegistres(n: Partial<Record<CleOnglet, number | null>>, aRegulariser: number | null = 0): CompteRegistre[] {
  return ONGLETS_REGISTRES.map((cle) => {
    const slug = SLUG_DE_ONGLET[cle] ?? null;
    if (n[cle] === null || (cle === "reprise" && aRegulariser === null)) return { cle, slug, n: 0, etat: "warn", statut: "illisible" };
    const total = n[cle] ?? 0;
    if (cle === "reprise" && aRegulariser !== null && aRegulariser > 0) return { cle, slug, n: total, aRegulariser, etat: "todo", statut: "a_regulariser" };
    if (total > 0) return { cle, slug, n: total, etat: "ok", statut: "lignes" };
    if (cle === "formations") return { cle, slug, n: 0, etat: "todo", statut: "vide" };
    if (cle === "controles") return { cle, slug, n: 0, etat: "warn", statut: "vide" };
    if (cle === "demandes" || cle === "reprise") return { cle, slug, n: 0, etat: "na", statut: "aucune" };
    if (cle === "incidents") return { cle, slug, n: 0, etat: "na", statut: "aucun" };
    return { cle, slug, n: 0, etat: "na", statut: "vide" };
  });
}

// ---------------------------------------------------------------------------
// Echeances
// ---------------------------------------------------------------------------

export type CleEcheance = "formation" | "revues" | "pieces" | "conservation" | "pays";
export type Echeance = { cle: CleEcheance; etat: EtatPastille; statut: string; n?: number; date?: string | null };

export const DELAI_PIECES_JOURS = 60;

export function echeances(e: { derniereFormation: string | null; dossiers: DossierResume[]; maintenant: Date; cleAbsente?: boolean; illisibles?: { formation?: boolean; dossiers?: boolean } }): Echeance[] {
  const aujourdhui = jourLux(e.maintenant);
  const out: Echeance[] = [];
  const illisible = (cle: CleEcheance): Echeance => ({ cle, etat: "warn", statut: "illisible" });
  if (e.illisibles?.formation) out.push(illisible("formation"));
  else if (!moinsDUnAn(e.derniereFormation, aujourdhui)) out.push({ cle: "formation", etat: "todo", statut: "a_planifier" });
  else out.push({ cle: "formation", etat: "ok", statut: "avant_le", date: ajouterJours(e.derniereFormation!.slice(0, 10), 365) });
  // Listes de pays a risque tenues a la main : rappel quand elles vieillissent (audit I171).
  const pays: Echeance = listesPaysARelire(aujourdhui).length ? { cle: "pays", etat: "todo", statut: "a_relire" } : { cle: "pays", etat: "na", statut: "aucune" };
  if (e.illisibles?.dossiers) return [...out, illisible("revues"), illisible("pieces"), illisible("conservation"), pays];

  const enCours = e.dossiers.filter((d) => dossierActif(d) && !d.fin_relation);
  const fin = finDuMois(aujourdhui);
  const revues = enCours.filter((d) => d.prochaine_revue && d.prochaine_revue.slice(0, 10) <= fin);
  out.push(revues.length ? { cle: "revues", etat: revues.some((d) => d.prochaine_revue!.slice(0, 10) < aujourdhui) ? "todo" : "warn", statut: "avant_le", n: revues.length, date: fin } : { cle: "revues", etat: "na", statut: "aucune", n: 0 });

  if (e.cleAbsente) out.push({ cle: "pieces", etat: "warn", statut: "cle_absente" });
  else {
    const limite = ajouterJours(aujourdhui, DELAI_PIECES_JOURS);
    const dates = enCours.map((d) => d.expiration).filter((x): x is string => !!x && dateValide(x.slice(0, 10)) && x.slice(0, 10) <= limite).map((x) => x.slice(0, 10)).sort();
    out.push(dates.length ? { cle: "pieces", etat: dates[0] < aujourdhui ? "todo" : "warn", statut: "le", n: dates.length, date: dates[0] } : { cle: "pieces", etat: "na", statut: "aucune", n: 0 });
  }

  const termes = e.dossiers.filter((d) => d.fin_conservation && d.fin_conservation.slice(0, 10) < aujourdhui).length;
  out.push(termes ? { cle: "conservation", etat: "todo", statut: "dossiers", n: termes } : { cle: "conservation", etat: "na", statut: "aucun", n: 0 });
  out.push(pays);
  return out;
}

// ---------------------------------------------------------------------------
// Veille reglementaire
// ---------------------------------------------------------------------------

export type LigneVeille = { id: string; date_veille: string; source: string; texte_reference: string; resume: string | null; impact: string | null; action_prevue: string | null; faite_le: string | null };
export type EtatVeille = { etat: EtatPastille; statut: "integrees" | "a_integrer" | "a_relire" };

const sansAccent = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function etatVeille(l: Pick<LigneVeille, "faite_le" | "action_prevue">): EtatVeille {
  if (l.faite_le) return { etat: "ok", statut: "integrees" };
  const a = sansAccent(l.action_prevue ?? "");
  // « Intégrée », « Intégrés »... seul (IA22) : « Intégrer la règle » reste à faire.
  if (/^integree?s?\.?$/.test(a)) return { etat: "ok", statut: "integrees" };
  if (/relire/.test(a)) return { etat: "warn", statut: "a_relire" };
  return { etat: "warn", statut: "a_integrer" };
}

// ---------------------------------------------------------------------------
// Liens officiels (repris tels quels de la maquette validee)
// ---------------------------------------------------------------------------

export const LIENS_OFFICIELS = [
  { cle: "aed_guide", url: "https://pfi.public.lu/content/dam/pfi/pdf/blanchiment/guide/guide-version-2022-agents-immobiliers-et-promoteurs.pdf" },
  { cle: "goaml", url: "https://goaml.b2g.etat.lu/" },
  { cle: "crf", url: "https://crf.public.lu/en/comment/soumettre.html" },
  { cle: "carte_ue", url: "https://sanctionsmap.eu/#/main" },
  { cle: "liste_ue", url: "https://webgate.ec.europa.eu/fsd/fsf#!/files" },
  { cle: "liste_onu", url: "https://scsanctions.un.org/search" },
  // Documents exacts (11/12/2026) : page de l'AED sur les sanctions financieres
  // internationales (l'ancienne adresse du ministere des Finances menait a une 404).
  { cle: "mfin", url: "https://pfi.public.lu/fr/blanchiment/sanctions-financieres-internationale.html" },
  { cle: "gafi_haut_risque", url: "https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html" },
  { cle: "gafi_surveillance", url: "https://www.fatf-gafi.org/en/publications/High-risk-and-other-monitored-jurisdictions/increased-monitoring-october-2026.html" },
  { cle: "ce_pays_tiers", url: "https://finance.ec.europa.eu/financial-crime/anti-money-laundering-and-countering-financing-terrorism-international-level_en" },
  { cle: "lbr", url: "https://www.lbr.lu" },
] as const;

// ---------------------------------------------------------------------------
// Verifier un nom
// ---------------------------------------------------------------------------

export const NOM_MAX = 200;

/** Nom a verifier : espaces resserres, au moins deux lettres, borne. Sinon null. */
export function nomAVerifier(brut: unknown): string | null {
  if (typeof brut !== "string") return null;
  const s = brut.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim();
  if (s.length < 2 || s.length > NOM_MAX) return null;
  if ((s.match(/\p{L}/gu) ?? []).length < 2) return null;
  return s;
}

// ---------------------------------------------------------------------------
// Reglages : validation (jamais les adresses e-mail)
// ---------------------------------------------------------------------------

export const SEUIL_MIN = 0.5;
export const SEUIL_MAX = 1;
const CHAMPS_DATE_REGLAGES = ["nomination_signee_le", "goaml_acces_le", "politique_approuvee_le", "evaluation_risques_le", "questionnaire_societe_relu_le", "notice_relue_le"] as const;
const CHAMPS_BOOL_REGLAGES = ["traduction_en_validee", "traduction_de_validee"] as const;
export const CHAMPS_REGLAGES = [...CHAMPS_DATE_REGLAGES, ...CHAMPS_BOOL_REGLAGES, "seuil_ressemblance", "politique_version"] as const;
export type ChampReglage = (typeof CHAMPS_REGLAGES)[number];
export type ErreurReglages = "adresses_sql" | "champ_inconnu" | "date" | "date_future" | "seuil" | "version" | "vide";

/**
 * Valide une mise a jour des reglages. Seuls les champs connus passent ;
 * toute tentative de changer une adresse e-mail est refusee (elles se
 * changent par SQL seulement, la base le refuse aussi).
 */
export function validerReglages(input: unknown, maintenant: Date = new Date()): { ok: true; maj: Partial<Record<ChampReglage, string | number | boolean | null>> } | { ok: false; erreur: ErreurReglages; champ?: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, erreur: "vide" };
  const o = input as Record<string, unknown>;
  const aujourdhui = jourLux(maintenant);
  const maj: Partial<Record<ChampReglage, string | number | boolean | null>> = {};
  for (const [k, v] of Object.entries(o)) {
    if (/email/i.test(k)) return { ok: false, erreur: "adresses_sql", champ: k };
    if (!(CHAMPS_REGLAGES as readonly string[]).includes(k)) return { ok: false, erreur: "champ_inconnu", champ: k };
    const champ = k as ChampReglage;
    if ((CHAMPS_DATE_REGLAGES as readonly string[]).includes(champ)) {
      if (v === null || v === "") maj[champ] = null;
      else if (!dateValide(v)) return { ok: false, erreur: "date", champ };
      else if (v > aujourdhui) return { ok: false, erreur: "date_future", champ };
      else maj[champ] = v;
    } else if ((CHAMPS_BOOL_REGLAGES as readonly string[]).includes(champ)) {
      if (typeof v !== "boolean") return { ok: false, erreur: "champ_inconnu", champ };
      maj[champ] = v;
    } else if (champ === "seuil_ressemblance") {
      const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(",", ".")) : NaN;
      if (!Number.isFinite(n) || n < SEUIL_MIN || n > SEUIL_MAX) return { ok: false, erreur: "seuil", champ };
      maj[champ] = Math.round(n * 1000) / 1000;
    } else if (champ === "politique_version") {
      if (v === null || v === "") maj[champ] = null;
      else if (typeof v !== "string" || v.trim().length > 40 || /[<>{}]/.test(v)) return { ok: false, erreur: "version", champ };
      else maj[champ] = v.trim();
    }
  }
  if (!Object.keys(maj).length) return { ok: false, erreur: "vide" };
  return { ok: true, maj };
}

// ---------------------------------------------------------------------------
// Registres manuels : champs et validation
// ---------------------------------------------------------------------------

export type TypeChamp = "date" | "texte" | "long" | "nombre" | "entier" | "liste" | "booleen" | "references" | "affaire";
export type ChampRegistre = {
  nom: string;
  type: TypeChamp;
  requis?: boolean;
  max?: number;
  /** Liste fermee (codes) et nom de sa cle dans admin_listes. */
  liste?: Liste<string>;
  cleListe?: string;
  min?: number;
};

export type DefinitionRegistre = {
  table: string;
  ordre: string;
  champs: ChampRegistre[];
  /** Affichage de la liste : date, titre, sous-titre, pastille. */
  affichage: { date: string; titre: string; sous?: string; pastille?: string };
};

export const REGISTRES: Record<SlugRegistre, DefinitionRegistre> = {
  formations: {
    table: "registre_formations",
    ordre: "date_formation",
    champs: [
      { nom: "date_formation", type: "date", requis: true },
      { nom: "personne", type: "texte", requis: true, max: 200 },
      { nom: "type_formation", type: "liste", requis: true, liste: TYPES_FORMATION, cleListe: "types_formation" },
      { nom: "theme", type: "texte", requis: true, max: 300 },
      { nom: "duree_heures", type: "nombre", min: 0.25, max: 999 },
      { nom: "formateur", type: "texte", max: 200 },
    ],
    affichage: { date: "date_formation", titre: "theme", sous: "personne", pastille: "type_formation" },
  },
  "controles-internes": {
    table: "registre_controles_internes",
    ordre: "date_controle",
    champs: [
      { nom: "date_controle", type: "date", requis: true },
      { nom: "controle_par", type: "texte", requis: true, max: 200 },
      { nom: "perimetre", type: "long", requis: true, max: 2000 },
      { nom: "nb_dossiers_examines", type: "entier", min: 0, max: 100000 },
      { nom: "constats", type: "long", max: 4000 },
      { nom: "resultat", type: "liste", requis: true, liste: RESULTATS_CONTROLE, cleListe: "resultats_controle" },
      { nom: "corrections", type: "long", max: 4000 },
      { nom: "corrige_le", type: "date" },
    ],
    affichage: { date: "date_controle", titre: "perimetre", sous: "controle_par", pastille: "resultat" },
  },
  "demandes-autorites": {
    table: "registre_demandes_autorites",
    ordre: "recue_le",
    champs: [
      { nom: "recue_le", type: "date", requis: true },
      { nom: "autorite", type: "liste", requis: true, liste: AUTORITES, cleListe: "autorites" },
      { nom: "reference_autorite", type: "texte", max: 100 },
      { nom: "objet", type: "long", requis: true, max: 2000 },
      { nom: "references_concernees", type: "references" },
      { nom: "echeance", type: "date" },
      { nom: "repondue_le", type: "date" },
    ],
    affichage: { date: "recue_le", titre: "objet", sous: "references_concernees", pastille: "autorite" },
  },
  "incidents-donnees": {
    table: "registre_incidents_donnees",
    ordre: "decouvert_le",
    champs: [
      { nom: "survenu_le", type: "date" },
      { nom: "decouvert_le", type: "date", requis: true },
      { nom: "description", type: "long", requis: true, max: 4000 },
      { nom: "donnees_concernees", type: "long", max: 2000 },
      { nom: "personnes_nombre", type: "entier", min: 0, max: 10000000 },
      { nom: "gravite", type: "liste", requis: true, liste: GRAVITES_INCIDENT, cleListe: "gravites_incident" },
      { nom: "notifie_cnpd", type: "booleen" },
      { nom: "notifie_cnpd_le", type: "date" },
      { nom: "personnes_informees", type: "booleen" },
      { nom: "mesures", type: "long", max: 4000 },
    ],
    affichage: { date: "decouvert_le", titre: "description", sous: "mesures", pastille: "gravite" },
  },
  veille: {
    table: "registre_veille",
    ordre: "date_veille",
    champs: [
      { nom: "date_veille", type: "date", requis: true },
      { nom: "source", type: "texte", requis: true, max: 200 },
      { nom: "texte_reference", type: "texte", requis: true, max: 300 },
      { nom: "resume", type: "long", max: 2000 },
      { nom: "impact", type: "long", max: 2000 },
      { nom: "action_prevue", type: "texte", max: 300 },
      { nom: "faite_le", type: "date" },
    ],
    affichage: { date: "date_veille", titre: "texte_reference", sous: "resume" },
  },
  "reprise-dossiers": {
    table: "registre_reprise_dossiers",
    ordre: "annee",
    champs: [
      { nom: "affaire_reference", type: "affaire" },
      { nom: "ancienne_reference", type: "texte", max: 60 },
      { nom: "annee", type: "entier", requis: true, min: 2024, max: 2100 },
      { nom: "date_operation", type: "date" },
      { nom: "etat", type: "liste", requis: true, liste: ETATS_REPRISE, cleListe: "etats_reprise" },
      { nom: "pieces_manquantes", type: "long", max: 2000 },
      { nom: "repris_le", type: "date" },
      { nom: "motif_impossible", type: "long", max: 2000 },
    ],
    affichage: { date: "date_operation", titre: "ancienne_reference", sous: "pieces_manquantes", pastille: "etat" },
  },
};

export function estSlugRegistre(s: unknown): s is SlugRegistre {
  return typeof s === "string" && (SLUGS_REGISTRES as readonly string[]).includes(s);
}

/** Cle de traduction d'un registre (sans trait d'union). */
export const cleRegistre = (slug: SlugRegistre): string => slug.replace(/-/g, "_");

/** Date qui termine une ligne (audit IA23). Formations et incidents : rien a terminer. */
export const COLONNE_FIN: Partial<Record<SlugRegistre, string>> = {
  "controles-internes": "corrige_le",
  "demandes-autorites": "repondue_le",
  veille: "faite_le",
  "reprise-dossiers": "repris_le",
};

/** La ligne attend-elle encore sa date de fin ? Controle conforme ou reprise impossible : non. */
export function aTerminer(slug: SlugRegistre, ligne: Record<string, unknown>): boolean {
  const fin = COLONNE_FIN[slug];
  return !!fin && !ligne[fin] && ligne.resultat !== "conforme" && ligne.etat !== "impossible";
}

export const REF_DOSSIER = /^(A|KYC)-\d{4}-\d{4,}$/;
export const REF_AFFAIRE = /^A-\d{4}-\d{4,}$/;

export type ErreurRegistre = "registre" | "requis" | "liste" | "date" | "nombre" | "longueur" | "reference" | "cnpd_date" | "motif_requis" | "champ_inconnu";
export type LigneValidee = { ligne: Record<string, string | number | boolean | string[] | null>; affaireReference: string | null };

/**
 * Valide une ligne de registre saisie a l'ecran. Listes fermees verifiees
 * code par code, dates AAAA-MM-JJ, references A- ou KYC- seulement (jamais
 * un nom de client dans les demandes des autorites). Memes regles que les
 * contraintes du SQL 49 (CNPD notifiee : date ; reprise impossible : motif).
 */
export function validerLigneRegistre(slug: unknown, valeurs: unknown): { ok: true; valeur: LigneValidee } | { ok: false; erreur: ErreurRegistre; champ?: string } {
  if (!estSlugRegistre(slug)) return { ok: false, erreur: "registre" };
  if (!valeurs || typeof valeurs !== "object" || Array.isArray(valeurs)) return { ok: false, erreur: "requis" };
  const v = valeurs as Record<string, unknown>;
  const def = REGISTRES[slug];
  const noms = new Set(def.champs.map((c) => c.nom));
  for (const k of Object.keys(v)) if (!noms.has(k)) return { ok: false, erreur: "champ_inconnu", champ: k };
  const ligne: LigneValidee["ligne"] = {};
  let affaireReference: string | null = null;
  for (const c of def.champs) {
    const brut = v[c.nom];
    const vide = brut === undefined || brut === null || (typeof brut === "string" && brut.trim() === "");
    if (c.type === "booleen") {
      if (brut !== undefined && brut !== null && typeof brut !== "boolean") return { ok: false, erreur: "requis", champ: c.nom };
      ligne[c.nom] = brut === true;
      continue;
    }
    if (vide) {
      if (c.requis) return { ok: false, erreur: "requis", champ: c.nom };
      if (c.type === "references") ligne[c.nom] = [];
      else if (c.type !== "affaire") ligne[c.nom] = null;
      continue;
    }
    switch (c.type) {
      case "date":
        if (!dateValide(brut)) return { ok: false, erreur: "date", champ: c.nom };
        ligne[c.nom] = brut;
        break;
      case "texte":
      case "long": {
        if (typeof brut !== "string") return { ok: false, erreur: "requis", champ: c.nom };
        const s = c.type === "texte" ? brut.replace(/\s+/g, " ").trim() : brut.replace(/\r\n/g, "\n").trim();
        if (s.length > (c.max ?? 300)) return { ok: false, erreur: "longueur", champ: c.nom };
        ligne[c.nom] = s;
        break;
      }
      case "nombre":
      case "entier": {
        const n = typeof brut === "number" ? brut : Number(String(brut).replace(",", "."));
        if (!Number.isFinite(n) || (c.type === "entier" && !Number.isInteger(n)) || (c.min !== undefined && n < c.min) || (c.max !== undefined && n > c.max)) return { ok: false, erreur: "nombre", champ: c.nom };
        ligne[c.nom] = n;
        break;
      }
      case "liste":
        if (!c.liste || !estDans(c.liste, brut)) return { ok: false, erreur: "liste", champ: c.nom };
        ligne[c.nom] = brut;
        break;
      case "references": {
        const refs = (Array.isArray(brut) ? brut.map(String) : String(brut).split(/[\s,;]+/)).map((x) => x.trim().toUpperCase()).filter(Boolean);
        if (refs.length > 50 || refs.some((x) => !REF_DOSSIER.test(x))) return { ok: false, erreur: "reference", champ: c.nom };
        ligne[c.nom] = [...new Set(refs)];
        break;
      }
      case "affaire": {
        const r = String(brut).trim().toUpperCase();
        if (!REF_AFFAIRE.test(r)) return { ok: false, erreur: "reference", champ: c.nom };
        affaireReference = r;
        break;
      }
    }
  }
  if (slug === "incidents-donnees" && ligne.notifie_cnpd === true && !ligne.notifie_cnpd_le) return { ok: false, erreur: "cnpd_date", champ: "notifie_cnpd_le" };
  if (slug === "reprise-dossiers" && ligne.etat === "impossible" && !ligne.motif_impossible) return { ok: false, erreur: "motif_requis", champ: "motif_impossible" };
  return { ok: true, valeur: { ligne, affaireReference } };
}

/** Codes des listes fermees des registres (pour les tests et l'ecran). */
export const LISTES_REGISTRES = {
  types_formation: codes(TYPES_FORMATION),
  resultats_controle: codes(RESULTATS_CONTROLE),
  autorites: codes(AUTORITES),
  gravites_incident: codes(GRAVITES_INCIDENT),
  etats_reprise: codes(ETATS_REPRISE),
};

// ---------------------------------------------------------------------------
// Degradation gracieuse : SQL 49 ou 50 pas encore execute
// ---------------------------------------------------------------------------

export function erreurSchema(code: string | null | undefined): boolean {
  return !!code && ["42703", "42P01", "PGRST204", "PGRST205", "PGRST200"].includes(code);
}
