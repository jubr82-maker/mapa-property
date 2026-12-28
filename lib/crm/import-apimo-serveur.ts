// Import Apimo (15 dec. 2026) : apercu, import par lots, annulation d'un
// import, liste des imports passes. Serveur seulement, TOUJOURS appele
// apres une garde administrateur (requireAdmin) dans la meme action.
//   - chaque contact cree passe par enregistrerContact (lib/crm/contacts.ts) :
//     memes controles, meme chiffrement « f1: », memes empreintes « h1: »,
//     meme reference automatique (declencheur mapa_attribuer_reference) ;
//   - doublons, dans cet ordre : reference Apimo du contact, e-mail,
//     telephone ou mobile (forme internationale), puis nom, prenom et date
//     de naissance (empreintes), dans la base et dans le fichier ;
//     « Completer » ne remplit que les champs vides (et corrige la langue
//     mise par erreur par l'import du 15/12/2026, jamais une langue saisie) ;
//   - export des demandes (SQL 59) : chaque ligne cree ou retrouve le
//     contact ET cree une demande reliee (crm_demandes), une seule fois par
//     reference Apimo de la demande ; message et demande chiffres « f1: » ;
//   - rejouable : une ligne deja importee (meme origine) ne cree rien ;
//   - aucune valeur dans un journal, une erreur ou le lot : des codes, des
//     numeros de ligne, des identifiants et des empreintes ;
//   - consentement : jamais suppose (consentement_offres vide,
//     consentement_a_demander vrai).
// Aucune donnee ne part vers une IA : ce fichier n'importe ni
// lib/claude/client.ts ni lib/conformite/versia.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { empreinteEmail, empreinteIdentite, empreinteImport, empreinteTelephone, normaliserTelephone, ouvrir, preparerContact, sceller } from "@/lib/conformite/chiffrement";
import { journaliser } from "@/lib/conformite/journal";
import { ORIGINE_IMPORT } from "@/lib/conformite/listes";
import { ajouterNoteImport, contactLu, enregistrerContact, validerSaisie, type ContactLu, type SaisieComplete } from "@/lib/crm/contacts";
import { estUuid, sqlAbsent, typeBienDeSlug } from "@/lib/crm/contacts-outils";
import { lieuCherche } from "@/lib/crm/biens-proximite";
import { chargerEffaces, empreinteRefApimo } from "@/lib/crm/effacement";
import { toutesPages } from "@/lib/crm/pages";
import { rechercheDeDemande } from "@/lib/crm/liste-filtres";
import { adresseEnLigne, lireFicheJson, type FicheComplete } from "@/lib/crm/fiche";
import { luxembourgIsoDate } from "@/lib/datetime";
import { lireDesinscrits, lirePreference } from "@/lib/email/preferences";
import { nomPays } from "@/lib/geo/pays";
import { preparerLigne, type DemandePreparee, type EtatTelephone, type LignePreparee, type OptionsLigne, type ProblemeLigne } from "@/lib/crm/import-apimo-lignes";
import { cleValeur, LISTES_DEMANDE, type ChoixDoublon, type GenreFichier, type LigneBrute, type ListeDemande, type TypeFichier } from "@/lib/crm/import-apimo";
import { REF_PIEGE } from "@/lib/security/piege";

type Brut = Record<string, unknown>;
export type Res<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const nb = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * Le SQL 59 est-il passe ? (demandes, valeurs des listes, reference Apimo du
 * contact, colonnes du lot). Sans lui, l'ecran affiche « Mise a jour de la
 * base a faire » et n'importe rien.
 */
export async function sql59Present(svc: SupabaseClient): Promise<boolean> {
  const a = await svc.from("crm_demandes").select("id").limit(1);
  if (a.error) return false;
  const b = await svc.from("crm_demandes_valeurs").select("id").limit(1);
  if (b.error) return false;
  const c = await svc.from("crm_contacts").select("reference_apimo,telephone_a_verifier,langue_a_corriger").limit(1);
  if (c.error) return false;
  const d = await svc.from("crm_imports").select("genre,demandes_creees,langue_lue").limit(1);
  return !d.error;
}

/** Valeurs des listes fermees des demandes deja dans le CRM (SQL 59). */
export async function valeursListes(svc: SupabaseClient): Promise<Record<ListeDemande, string[]>> {
  const out = Object.fromEntries(LISTES_DEMANDE.map((l) => [l, [] as string[]])) as Record<ListeDemande, string[]>;
  const { data, error } = await toutesPages((de, a) => svc.from("crm_demandes_valeurs").select("liste,valeur").order("valeur", { ascending: true }).order("id", { ascending: true }).range(de, a));
  if (error) {
    console.error("[crm/import] listes fermees illisibles", { code: error.code });
    return out;
  }
  for (const r of data) {
    const l = String(r.liste) as ListeDemande;
    if (out[l] && typeof r.valeur === "string") out[l].push(r.valeur);
  }
  return out;
}

/** Le SQL 57 est-il passe ? (table des imports et colonnes du contact) */
export async function sql57Present(svc: SupabaseClient): Promise<boolean> {
  const a = await svc.from("crm_imports").select("id").limit(1);
  if (a.error) return false;
  const b = await svc.from("crm_contacts").select("import_lot_id,importe_le,consentement_a_demander").limit(1);
  return !b.error;
}

// ---------------------------------------------------------------------------
// Index des contacts existants (empreintes seulement, en memoire)
// ---------------------------------------------------------------------------

type Connu = { id: string; reference: string };
export type IndexContacts = Map<string, Connu>;

// Empreinte de la reference Apimo d'un contact (cle « a: » de l'index) : la meme que dans la table des effacements.
export { empreinteRefApimo };

/**
 * Cles d'une ligne preparee, dans l'ordre de recherche des doublons :
 * origine (o:, deja importee), reference Apimo du contact (a:), e-mail (e:),
 * telephone et mobile en forme internationale (t:), identite (i:).
 */
export function clesLigne(p: LignePreparee): string[] {
  const s = p.saisie;
  if (!s) return [];
  const out: string[] = [`o:${origineLigne(p)}`];
  if (p.identifiant) out.push(`a:${empreinteRefApimo(p.identifiant)}`);
  const e = empreinteEmail(s.email);
  if (e) out.push(`e:${e}`);
  for (const n of p.internationaux) {
    const t = empreinteTelephone(n);
    if (t && !out.includes(`t:${t}`)) out.push(`t:${t}`);
  }
  const i = s.type_contact === "personne_physique" ? empreinteIdentite(s.nom, s.prenom, s.fiche.date_naissance) : null;
  if (i) out.push(`i:${i}`);
  return out;
}

/** Empreintes d'une ligne a comparer aux personnes effacees : reference Apimo, e-mail, telephones. */
const empreintesLigne = (cles: readonly string[]) => {
  const de = (p: string) => cles.filter((k) => k.startsWith(p)).map((k) => k.slice(2));
  return { apimo: de("a:")[0] ?? null, email: de("e:")[0] ?? null, telephones: de("t:") };
};
/** Date de la demande de la ligne ; inconnue : la personne effacee le reste. */
const dateLigne = (p: LignePreparee) => p.demande?.recue_le ?? p.demande?.creee_le ?? null;

/**
 * Origine d'une ligne (rejouabilite) : identifiant Apimo s'il existe, sinon
 * le contenu qui identifie la personne. Empreinte : ne permet pas de
 * retrouver les valeurs. Tient dans la contrainte du SQL 50 (64 caracteres).
 */
export function origineLigne(p: LignePreparee): string {
  if (p.identifiant) return empreinteImport(`id:${p.identifiant.trim().toLowerCase()}`);
  const s = p.saisie;
  return empreinteImport(JSON.stringify([s?.type_contact, s?.nom?.toLowerCase(), s?.prenom?.toLowerCase(), s?.email, s?.telephone, s?.fiche.date_naissance ?? null]));
}

/** Index des contacts actifs : une cle, un contact (fiche fusionnee : celle qui l'a absorbee). Une fiche anonymisee n'est jamais une cible (A8). */
export async function chargerIndex(svc: SupabaseClient): Promise<Res<IndexContacts>> {
  const cols = "id,reference,nom,prenom,date_naissance,fiche_complete,empreinte_telephone,empreinte_email,origine_table,origine_id,fusionne_dans";
  const lire = (c: string) => toutesPages((de, a) => svc.from("crm_contacts").select(c).neq("reference", REF_PIEGE).order("id", { ascending: true }).range(de, a));
  let r = await lire(`${cols},reference_apimo,anonymise_le`);
  // SQL 60 puis 59 absents : sans ces colonnes (l'ecran est alors bloque, l'apercu reste possible en test).
  if (r.error && sqlAbsent(r.error)) r = await lire(`${cols},reference_apimo`);
  if (r.error && sqlAbsent(r.error)) r = await lire(cols);
  if (r.error) return { ok: false, erreur: sqlAbsent(r.error) ? "sql" : "lecture" };
  const lignes = r.data.filter((l) => !l.anonymise_le);
  const parId = new Map(lignes.map((l) => [String(l.id), { id: String(l.id), reference: String(l.reference) }]));
  const index: IndexContacts = new Map();
  for (const brut of lignes) {
    const cible = parId.get(String(brut.fusionne_dans ?? brut.id));
    if (!cible) continue;
    const o = ouvrir("crm_contacts", brut) as Brut;
    const pose = (k: string | null) => {
      if (k && !index.has(k)) index.set(k, cible);
    };
    if (o.origine_table === ORIGINE_IMPORT) pose(`o:${o.origine_id}`);
    pose(typeof o.reference_apimo === "string" && o.reference_apimo ? `a:${empreinteRefApimo(o.reference_apimo)}` : null);
    pose(o.empreinte_email ? `e:${o.empreinte_email}` : null);
    pose(o.empreinte_telephone ? `t:${o.empreinte_telephone}` : null);
    const fiche = lireFicheJson(txt(o.fiche_complete));
    const date = fiche.date_naissance ?? txt(o.date_naissance);
    const i = empreinteIdentite(txt(o.nom), txt(o.prenom) ?? fiche.prenoms?.join(" ") ?? null, date);
    pose(i ? `i:${i}` : null);
  }
  // Lignes deja importees en completant une fiche existante (lots non annules) : reconnues aussi.
  const lots = await toutesPages((de, a) => svc.from("crm_imports").select("details,statut").neq("statut", "annule").order("id", { ascending: true }).range(de, a));
  if (lots.error && !sqlAbsent(lots.error)) return { ok: false, erreur: "lecture" };
  for (const l of lots.data) {
    for (const c of detailsDe(l.details).completes) {
      const cible = c.o ? parId.get(String(c.id)) : undefined;
      if (cible && !index.has(`o:${c.o}`)) index.set(`o:${c.o}`, cible);
    }
  }
  return { ok: true, valeur: index };
}

// ---------------------------------------------------------------------------
// Apercu (nombres, aucune valeur)
// ---------------------------------------------------------------------------

/** efface : personne effacee a sa demande ou apres 3 ans, jamais recreee ni completee par un import (A8). */
export type EtatApercu = "nouveau" | "doublon" | "deja" | "vide" | "erreur" | "efface";
export type ResultatApercu = {
  n: number;
  etat: EtatApercu;
  /** Reference du contact existant (doublon ou deja importe). */
  ref: string | null;
  /** Empreintes de la ligne : servent aux doublons a l'interieur du fichier (ecran). */
  cles: string[];
  erreurs: ProblemeLigne[];
  avertissements: ProblemeLigne[];
  a_qualifier: boolean;
  /** Lecture des numeros (codes : l'ecran montre le numero depuis le fichier qu'il a en memoire). */
  telephones: EtatTelephone[];
  /** Demande de la ligne : nouvelle, deja importee, ou aucune (export de contacts). */
  demande: "nouvelle" | "deja" | null;
};

/** Reference de la demande : celle d'Apimo, sinon une empreinte de la ligne (rejouable). */
export function referenceDemande(p: LignePreparee): string | null {
  const d = p.demande;
  if (!d) return null;
  if (d.reference) return d.reference;
  return empreinteImport(JSON.stringify(["demande", p.identifiant ?? p.saisie?.email ?? p.saisie?.nom ?? null, d.recue_le, d.creee_le, d.produit_id, d.message ? empreinteImport(d.message) : null]));
}

/** References de demandes deja dans le CRM (source Apimo), parmi celles donnees. null : lecture en panne. */
async function demandesConnues(svc: SupabaseClient, refs: readonly string[]): Promise<Set<string> | null> {
  const out = new Set<string>();
  const uniques = [...new Set(refs)];
  for (let i = 0; i < uniques.length; i += 200) {
    const { data, error } = await svc.from("crm_demandes").select("reference_source").eq("source", "apimo").in("reference_source", uniques.slice(i, i + 200));
    if (error && !sqlAbsent(error)) return null;
    for (const r of (data as Brut[] | null) ?? []) out.add(String(r.reference_source));
  }
  return out;
}

export async function analyserLignes(svc: SupabaseClient, brutes: readonly LigneBrute[], opts: OptionsLigne): Promise<Res<ResultatApercu[]>> {
  const effaces = await chargerEffaces(svc);
  if (!effaces.ok) return effaces;
  const idx = await chargerIndex(svc);
  if (!idx.ok) return idx;
  const preparees = brutes.map((b) => preparerLigne(b, opts));
  const refs = preparees.map(referenceDemande).filter((r): r is string => !!r);
  const connues = opts.genre === "demandes" && refs.length ? await demandesConnues(svc, refs) : new Set<string>();
  if (!connues) return { ok: false, erreur: "lecture" };
  return {
    ok: true,
    valeur: preparees.map((p) => {
      const refD = referenceDemande(p);
      const demande = refD ? (connues.has(refD) ? "deja" : "nouvelle") : null;
      const commun = { erreurs: p.erreurs, avertissements: p.avertissements, a_qualifier: p.a_qualifier, telephones: p.telephones, demande } as const;
      if (p.etat !== "ok") return { n: p.n, etat: p.etat, ref: null, cles: [], ...commun, demande: p.etat === "vide" ? null : demande };
      const cles = clesLigne(p);
      const juge = effaces.valeur.juger(empreintesLigne(cles), dateLigne(p));
      if (juge === "efface") return { n: p.n, etat: "efface", ref: null, cles: [], ...commun, erreurs: [], demande: null };
      const avertissements: ProblemeLigne[] = juge === "a_verifier" ? [...p.avertissements, { champ: "telephone", code: "telephone_efface" }] : p.avertissements;
      const deja = idx.valeur.get(cles[0]);
      const trouve = deja ?? cles.slice(1).map((k) => idx.valeur.get(k)).find(Boolean) ?? null;
      return { n: p.n, etat: deja ? "deja" : trouve ? "doublon" : "nouveau", ref: trouve?.reference ?? null, cles, ...commun, avertissements, erreurs: [] };
    }),
  };
}

// ---------------------------------------------------------------------------
// Lots
// ---------------------------------------------------------------------------

/** Detail d'un lot : identifiants et empreintes seulement (jamais une valeur). */
export type DetailsLot = {
  crees: { id: string; m: string }[];
  /**
   * Fiche completee : identifiant, origine de la ligne (rejouabilite),
   * empreintes des valeurs ajoutees, langue d'avant et langue posee quand
   * l'import a corrige une langue mise par erreur (codes fr, en, de).
   */
  completes: { id: string; o?: string; champs: Record<string, string>; fiche: Record<string, string>; langue?: { avant: string; apres: string } }[];
  notes: string[];
  /** Valeurs de listes ajoutees par ce lot (identifiants). */
  valeurs?: string[];
};
const DETAILS_VIDES: DetailsLot = { crees: [], completes: [], notes: [], valeurs: [] };

function detailsDe(v: unknown): DetailsLot {
  if (!v || typeof v !== "object") return { crees: [], completes: [], notes: [], valeurs: [] };
  const o = v as Partial<DetailsLot>;
  return {
    crees: Array.isArray(o.crees) ? o.crees : [],
    completes: Array.isArray(o.completes) ? o.completes : [],
    notes: Array.isArray(o.notes) ? o.notes : [],
    valeurs: Array.isArray(o.valeurs) ? o.valeurs.filter(estUuid) : [],
  };
}

export type Lot = {
  id: string;
  numero: string;
  cree_le: string;
  par: string;
  fichier_nom: string | null;
  fichier_type: string;
  lignes_total: number;
  crees: number;
  completes: number;
  ignores: number;
  erreurs: number;
  vides: number;
  statut: "en_cours" | "termine" | "annule";
  annule_le: string | null;
  supprimes: number;
  gardes: number;
  /** SQL 59 : genre du fichier et demandes creees (null : import d'avant la correction). */
  genre: GenreFichier | null;
  demandes_creees: number;
};

const COLS_LOT_57 = "id,numero,cree_le,par,fichier_nom,fichier_type,lignes_total,crees,completes,ignores,erreurs,vides,statut,annule_le,supprimes,gardes";
const COLS_LOT = `${COLS_LOT_57},genre,demandes_creees`;

function lotDe(r: Brut): Lot {
  const o = ouvrir("crm_imports", r) as Brut;
  const statut = o.statut === "termine" || o.statut === "annule" ? o.statut : "en_cours";
  return {
    id: String(o.id),
    numero: String(o.numero ?? ""),
    cree_le: String(o.cree_le ?? ""),
    par: String(o.par ?? ""),
    fichier_nom: txt(o.fichier_nom),
    fichier_type: String(o.fichier_type ?? ""),
    lignes_total: nb(o.lignes_total),
    crees: nb(o.crees),
    completes: nb(o.completes),
    ignores: nb(o.ignores),
    erreurs: nb(o.erreurs),
    vides: nb(o.vides),
    statut,
    annule_le: txt(o.annule_le),
    supprimes: nb(o.supprimes),
    gardes: nb(o.gardes),
    genre: o.genre === "demandes" || o.genre === "contacts" ? o.genre : null,
    demandes_creees: nb(o.demandes_creees),
  };
}

/** Imports passes, du plus recent au plus ancien : date, fichier, nombres (aucune donnee de contact). */
export async function listerLots(svc: SupabaseClient): Promise<Lot[]> {
  let { data, error }: { data: unknown; error: { code?: string } | null } = await svc.from("crm_imports").select(COLS_LOT).order("cree_le", { ascending: false }).limit(200);
  // SQL 59 pas encore passe : la liste reste visible (sans genre ni demandes).
  if (error && sqlAbsent(error)) ({ data, error } = await svc.from("crm_imports").select(COLS_LOT_57).order("cree_le", { ascending: false }).limit(200));
  if (error || !data) return [];
  return (data as unknown as Brut[]).map(lotDe);
}

/** Nouveau lot d'import : numero attribue par la base, nom du fichier chiffre. */
export async function creerLot(svc: SupabaseClient, qui: string, f: { fichier_nom: string; fichier_type: TypeFichier; lignes_total: number; genre?: GenreFichier }): Promise<Res<{ id: string; numero: string }>> {
  const nom = String(f.fichier_nom ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200) || "fichier";
  if (f.fichier_type !== "csv" && f.fichier_type !== "xlsx") return { ok: false, erreur: "fichier" };
  if (!Number.isInteger(f.lignes_total) || f.lignes_total < 0 || f.lignes_total > 20000) return { ok: false, erreur: "fichier" };
  let ligne: Brut;
  try {
    // SQL 59 : genre du fichier ; langue_lue : la langue vient du fichier (jamais imposee).
    ligne = sceller("crm_imports", { fichier_nom: nom, fichier_type: f.fichier_type, lignes_total: f.lignes_total, par: qui, statut: "en_cours", details: DETAILS_VIDES, genre: f.genre ?? "contacts", langue_lue: true });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  const { data, error } = await svc.from("crm_imports").insert(ligne).select("id,numero").single();
  if (error || !data) return { ok: false, erreur: sqlAbsent(error) ? "sql57" : "ecriture" };
  return { ok: true, valeur: { id: String((data as Brut).id), numero: String((data as Brut).numero ?? "") } };
}

async function lireLot(svc: SupabaseClient, id: string): Promise<(Lot & { details: DetailsLot }) | null> {
  if (!estUuid(id)) return null;
  let { data, error }: { data: unknown; error: { code?: string } | null } = await svc.from("crm_imports").select(`${COLS_LOT},details`).eq("id", id).maybeSingle();
  if (error && sqlAbsent(error)) ({ data, error } = await svc.from("crm_imports").select(`${COLS_LOT_57},details`).eq("id", id).maybeSingle());
  if (error || !data) return null;
  return { ...lotDe(data as Brut), details: detailsDe((data as Brut).details) };
}

// ---------------------------------------------------------------------------
// Completer une fiche existante (champs vides seulement)
// ---------------------------------------------------------------------------

/** Empreinte d'une valeur ajoutee (pour la retirer a l'annulation si elle n'a pas change). */
const empreinteValeur = (v: unknown) => empreinteImport(`v:${JSON.stringify(v ?? null)}`);
const videV = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);

/** Champs de la fiche que l'import peut remplir. */
const CLES_FICHE: (keyof FicheComplete)[] = ["telephone_pays", "civilite", "nom_naissance", "date_naissance", "nationalites"];

/**
 * Colonnes et cles de fiche vides du contact existant que la ligne peut
 * remplir (rien n'est ecrase). Valeurs en clair, a sceller avant ecriture.
 */
export function ajoutsPourCompleter(c: ContactLu, s: SaisieComplete): { colonnes: Brut; fiche: Partial<FicheComplete> } {
  const colonnes: Brut = {};
  const pose = (col: string, actuel: unknown, nouveau: unknown) => {
    if (videV(actuel) && !videV(nouveau)) colonnes[col] = nouveau;
  };
  pose("prenom", c.prenom, s.prenom);
  pose("telephone", c.telephone, s.telephone);
  pose("email", c.email, s.email);
  const a = c.adresse4;
  if (!a.rue && !a.code_postal && !a.ville && !a.pays && s.adresse4 && !c.adresse) {
    pose("adresse_rue", null, s.adresse4.rue);
    pose("adresse_code_postal", null, s.adresse4.code_postal);
    pose("adresse_ville", null, s.adresse4.ville);
    pose("adresse_pays", null, s.adresse4.pays);
  }
  const ajout4 = ["adresse_rue", "adresse_code_postal", "adresse_ville", "adresse_pays"].some((k) => k in colonnes);
  pose("adresse", c.adresse, ajout4 && s.adresse4 ? adresseEnLigne(s.adresse4, (x) => nomPays(x, "fr")) : s.adresse);
  pose("roles", c.roles, s.roles);
  pose("projet", c.projet, s.projet);
  pose("types_bien", c.types_bien, s.types_bien);
  pose("communes", c.communes, s.communes);
  pose("chambres_min", c.chambres_min, s.chambres_min);
  pose("budget_min", c.budget_min, s.budget_min);
  pose("budget_max", c.budget_max, s.budget_max);
  const fiche: Partial<FicheComplete> = {};
  for (const k of CLES_FICHE) {
    const nouveau = s.fiche?.[k];
    if (videV(c.fiche[k]) && !videV(nouveau)) (fiche as Record<string, unknown>)[k] = nouveau;
  }
  return { colonnes, fiche };
}

/** Colonnes du SQL 59 lues sur un contact (absentes : valeurs neutres). */
type Extra59 = { reference_apimo: string | null; telephone_a_verifier: boolean; langue_a_corriger: boolean };
const extra59 = (r: Brut): Extra59 => ({
  reference_apimo: txt(r.reference_apimo),
  telephone_a_verifier: r.telephone_a_verifier === true,
  langue_a_corriger: r.langue_a_corriger === true,
});

async function completer(svc: SupabaseClient, ref: Connu, s: SaisieComplete, p: LignePreparee): Promise<Res<DetailsLot["completes"][number] | null>> {
  const { data, error } = await svc.from("crm_contacts").select("*").eq("id", ref.id).maybeSingle();
  if (error || !data) return { ok: false, erreur: "lecture" };
  const c = contactLu(data as Brut);
  const x = extra59(data as Brut);
  if (c.illisibles.length) return { ok: false, erreur: "illisible" };
  const { colonnes, fiche } = ajoutsPourCompleter(c, s);
  // Reference Apimo du contact : posee si la fiche n'en a pas.
  if (!x.reference_apimo && p.identifiant) colonnes.reference_apimo = p.identifiant;
  // Numero a verifier : signale seulement si c'est le numero ajoute par la ligne.
  if (typeof colonnes.telephone === "string" && p.telephone_a_verifier) colonnes.telephone_a_verifier = true;
  // Langue : corrigee seulement si elle a ete mise par erreur par l'import du 15/12/2026
  // (langue_a_corriger) et que la ligne en donne une (colonne Langue ou choix de Julien).
  let langue: { avant: string; apres: string } | undefined;
  if (x.langue_a_corriger && p.langue_de !== "defaut" && s.langue && s.langue !== c.langue) {
    langue = { avant: c.langue, apres: s.langue };
    colonnes.langue = s.langue;
  }
  if (x.langue_a_corriger && p.langue_de !== "defaut") colonnes.langue_a_corriger = false;
  if (!Object.keys(colonnes).length && !Object.keys(fiche).length) return { ok: true, valeur: null };
  // Meme format que le formulaire contact (enregistrerContact) : +352... ; numero a verifier : tel quel.
  if (typeof colonnes.telephone === "string" && !p.telephone_a_verifier) colonnes.telephone = normaliserTelephone(colonnes.telephone) ?? colonnes.telephone;
  const ecrire: Brut = { ...colonnes };
  if (Object.keys(fiche).length) ecrire.fiche_complete = JSON.stringify({ ...c.fiche, ...fiche });
  let scellee: Brut;
  try {
    scellee = preparerContact(ecrire);
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  // Adresse ajoutee deja desinscrite du site : la fiche passe en refus (G3). Reponse illisible : la ligne n'est pas importee.
  if (typeof colonnes.email === "string" && c.consentement_offres !== false) {
    const p = await lirePreference(svc, colonnes.email);
    if (p === "illisible") return { ok: false, erreur: "lecture" };
    if (p.desinscrit) Object.assign(scellee, { consentement_offres: false, consentement_le: luxembourgIsoDate(), consentement_a_demander: false });
  }
  const { error: e2 } = await svc.from("crm_contacts").update(scellee).eq("id", ref.id);
  if (e2) return { ok: false, erreur: e2.code === "23505" ? "reference_apimo_prise" : "ecriture" };
  const suivis = Object.entries(colonnes).filter(([k]) => k !== "langue" && k !== "langue_a_corriger");
  return {
    ok: true,
    valeur: {
      id: ref.id,
      champs: Object.fromEntries(suivis.map(([k, v]) => [k, empreinteValeur(v)])),
      fiche: Object.fromEntries(Object.entries(fiche).map(([k, v]) => [k, empreinteValeur(v)])),
      ...(langue ? { langue } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Demandes (SQL 59)
// ---------------------------------------------------------------------------

/**
 * Recherche vide du contact remplie par sa demande (liste-filtres.ts,
 * rechercheDeDemande) : projet, type de bien (bien relie, sinon libelle),
 * commune officielle de la ville. Rien si la recherche a deja une valeur.
 */
async function rechercheDepuisDemande(svc: SupabaseClient, contactId: string, d: DemandePreparee, bienId: string | null): Promise<{ champs: Brut; modifie_le: string } | null> {
  const { data } = await svc.from("crm_contacts").select("projet,types_bien,communes").eq("id", contactId).maybeSingle();
  const r = data as Brut | null;
  if (!r) return null;
  let typeBien: string | null = null;
  if (bienId) {
    const { data: b } = await svc.from("properties").select("property_type").eq("id", bienId).maybeSingle();
    typeBien = typeBienDeSlug(txt((b as Brut | null)?.property_type));
  }
  const tab = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const champs = rechercheDeDemande(
    { projet: txt(r.projet), types_bien: tab(r.types_bien), communes: tab(r.communes) },
    { type: d.type, categorie: d.categorie, produit: d.produit, ville: d.ville },
    { typeBien, commune: (v) => lieuCherche(v).commune },
  );
  if (!Object.keys(champs).length) return null;
  const { data: maj, error } = await svc.from("crm_contacts").update(champs).eq("id", contactId).select("modifie_le").maybeSingle();
  if (error) return null;
  return { champs, modifie_le: String((maj as Brut | null)?.modifie_le ?? "") };
}

/** Bien du site relie : identifiant Apimo du produit egal a properties.apimo_id. */
async function biensParProduit(svc: SupabaseClient, ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const uniques = [...new Set(ids.filter((x) => /^[A-Za-z0-9_-]{1,60}$/.test(x)))];
  if (!uniques.length) return out;
  const { data, error } = await svc.from("properties").select("id,apimo_id").in("apimo_id", uniques);
  if (error || !data) return out;
  for (const r of data as Brut[]) if (r.apimo_id !== null && r.apimo_id !== undefined) out.set(String(r.apimo_id), String(r.id));
  return out;
}

/**
 * Valeurs nouvelles des listes fermees : ajoutees une fois (la liste ne fait
 * que s'elargir). Renvoie les identifiants ajoutes par cet appel.
 */
async function ajouterValeurs(svc: SupabaseClient, lotId: string, valeurs: readonly { liste: ListeDemande; valeur: string }[]): Promise<Res<string[]>> {
  const ajoutes: string[] = [];
  const vues = new Set<string>();
  for (const v of valeurs) {
    const k = `${v.liste}|${v.valeur}`;
    if (vues.has(k)) continue;
    vues.add(k);
    const { data: deja } = await svc.from("crm_demandes_valeurs").select("id").eq("liste", v.liste).eq("valeur", v.valeur).limit(1);
    if ((deja as Brut[] | null)?.length) continue;
    const { data, error } = await svc.from("crm_demandes_valeurs").insert({ liste: v.liste, valeur: v.valeur, import_lot_id: lotId }).select("id").single();
    if (error && error.code !== "23505") return { ok: false, erreur: sqlAbsent(error) ? "sql59" : "ecriture" };
    if (data) ajoutes.push(String((data as Brut).id));
  }
  return { ok: true, valeur: ajoutes };
}

/** Ligne de crm_demandes prete a ecrire (message et demande chiffres). */
function ligneDemande(d: DemandePreparee, ref: string, contactId: string, lotId: string, bienId: string | null): Brut {
  return sceller("crm_demandes", {
    contact_id: contactId,
    source: "apimo",
    reference_source: ref,
    agence: d.agence,
    utilisateur: d.utilisateur,
    type: d.type,
    categorie: d.categorie,
    etape: d.etape,
    origine: d.origine,
    origine_precise: d.origine_precise,
    produit: d.produit,
    produit_id: d.produit_id,
    bien_id: bienId,
    ville: d.ville,
    demande: d.demande,
    langue_origine: d.langue_origine,
    message: d.message,
    recue_le: d.recue_le,
    ouverte_le: d.ouverte_le,
    assignee_le: d.assignee_le,
    cloturee_le: d.cloturee_le,
    creee_le: d.creee_le,
    maj_le: d.maj_le,
    import_lot_id: lotId,
  });
}

// ---------------------------------------------------------------------------
// Import d'un lot de lignes
// ---------------------------------------------------------------------------

export type BilanLot = {
  crees: number;
  completes: number;
  ignores: number;
  vides: number;
  /** Lignes d'une personne effacee : ignorees. */
  effaces: number;
  erreurs: { n: number; champ: string; code: string }[];
  /** Demandes creees et deja presentes (export des demandes). */
  demandes: number;
  demandes_deja: number;
  /** Numeros lus, corriges (Excel), a verifier. */
  telephones: { lus: number; corriges: number; a_verifier: number };
};

/**
 * Importe des lignes dans le lot (appele lot apres lot par l'ecran). Les
 * doublons sont recherches de nouveau ici (base + contacts crees par ce
 * lot) : une ligne en double dans le fichier complete la premiere. Le detail
 * du lot est enregistre apres CHAQUE ligne ecrite : un import interrompu
 * s'annule en entier.
 */
export async function importerLignes(
  svc: SupabaseClient,
  qui: string,
  lotId: string,
  brutes: readonly LigneBrute[],
  opts: OptionsLigne & { doublons: ChoixDoublon; maintenant?: Date },
): Promise<Res<BilanLot>> {
  const lot = await lireLot(svc, lotId);
  if (!lot) return { ok: false, erreur: "lot" };
  if (lot.statut !== "en_cours") return { ok: false, erreur: "lot_ferme" };
  const effaces = await chargerEffaces(svc);
  if (!effaces.ok) return effaces;
  const idx = await chargerIndex(svc);
  if (!idx.ok) return idx;
  const index = idx.valeur;
  const bilan: BilanLot = { crees: 0, completes: 0, ignores: 0, vides: 0, effaces: 0, erreurs: [], demandes: 0, demandes_deja: 0, telephones: { lus: 0, corriges: 0, a_verifier: 0 } };
  const details = lot.details;
  details.valeurs ??= [];
  const importeLe = (opts.maintenant ?? new Date()).toISOString();
  const demandes = opts.genre === "demandes";
  const preparees = brutes.map((b) => preparerLigne(b, opts));
  // Valeur nouvelle ecrite de plusieurs facons dans le meme envoi (« Site web », « site web ») :
  // une seule valeur ajoutee a la liste fermee, la premiere vue (les envois suivants la trouvent dans le CRM).
  const canon = new Map<string, string>();
  for (const p of preparees) {
    const d = p.demande;
    if (!d) continue;
    d.nouvelles = d.nouvelles.map(({ liste, valeur }) => {
      const k = `${liste}|${cleValeur(valeur)}`;
      const v = canon.get(k) ?? valeur;
      canon.set(k, v);
      (d as Record<ListeDemande, string | null>)[liste] = v;
      return { liste, valeur: v };
    });
  }
  const biens = demandes ? await biensParProduit(svc, preparees.map((p) => p.demande?.produit_id ?? "").filter(Boolean)) : new Map<string, string>();
  const connues = demandes ? await demandesConnues(svc, preparees.map(referenceDemande).filter((r): r is string => !!r)) : new Set<string>();
  if (!connues) return { ok: false, erreur: "lecture" };
  // Adresses desinscrites du site, lues une fois : une fiche importee avec l'une d'elles nait en refus (G3).
  const desinscrits = await lireDesinscrits(svc);

  // Detail et nombres du lot, enregistres apres chaque ligne ecrite.
  const sauver = async (): Promise<boolean> => {
    const maj = {
      crees: lot.crees + bilan.crees,
      completes: lot.completes + bilan.completes,
      // Personnes effacees : comptees avec les lignes ignorees (aucune colonne a part).
      ignores: lot.ignores + bilan.ignores + bilan.effaces,
      vides: lot.vides + bilan.vides,
      erreurs: lot.erreurs + bilan.erreurs.length,
      demandes_creees: lot.demandes_creees + bilan.demandes,
      details,
    };
    const { error } = await svc.from("crm_imports").update(maj).eq("id", lotId);
    return !error;
  };

  for (const p of preparees) {
    for (const t of p.telephones) {
      if (t.etat === "lu") bilan.telephones.lus++;
      else if (t.etat === "corrige") bilan.telephones.corriges++;
      else bilan.telephones.a_verifier++;
    }
    if (p.etat === "vide") {
      bilan.vides++;
      continue;
    }
    if (p.etat === "erreur" || !p.saisie) {
      for (const e of p.erreurs) bilan.erreurs.push({ n: p.n, champ: e.champ, code: e.code });
      continue;
    }
    const saisie = p.saisie as unknown as SaisieComplete;
    const v = validerSaisie(saisie);
    if (!v.ok) {
      bilan.erreurs.push({ n: p.n, champ: "nom", code: `controle_${v.erreur}`.slice(0, 60) });
      continue;
    }
    const cles = clesLigne(p);
    if (effaces.valeur.juger(empreintesLigne(cles), dateLigne(p)) === "efface") {
      bilan.effaces++;
      continue;
    }
    let contact: Connu | null = null;
    const deja = index.get(cles[0]);
    const existant = deja ?? cles.slice(1).map((k) => index.get(k)).find(Boolean) ?? null;
    if (existant) {
      contact = existant;
      if (opts.doublons === "ignorer") bilan.ignores++;
      else {
        const r = await completer(svc, existant, saisie, p);
        if (!r.ok) {
          bilan.erreurs.push({ n: p.n, champ: r.erreur === "reference_apimo_prise" ? "identifiant" : "nom", code: r.erreur });
          if (r.erreur === "cle_absente") break;
          continue;
        }
        // Note d'import (notes, origine, surface...) ajoutee a la fiche existante : rien n'est perdu.
        // Ligne deja importee (meme origine) : sa note est deja sur la fiche.
        const h = p.note && !deja ? await ajouterNoteImport(svc, qui, existant.id, p.note, importeLe) : null;
        if (h) details.notes.push(h);
        if (r.valeur || h) {
          details.completes.push({ ...(r.valeur ?? { id: existant.id, champs: {}, fiche: {} }), o: cles[0].slice(2) });
          bilan.completes++;
          if (!(await sauver())) return { ok: false, erreur: "ecriture" };
        } else bilan.ignores++;
      }
      for (const k of cles) if (!index.has(k)) index.set(k, existant);
    } else {
      const origine = cles[0].slice(2);
      const colonnes: Record<string, unknown> = { origine_table: ORIGINE_IMPORT, origine_id: origine, import_lot_id: lotId, importe_le: importeLe, consentement_a_demander: true };
      // SQL 59 : reference Apimo du contact, numero a verifier, langue lue dans le fichier.
      if (p.identifiant) colonnes.reference_apimo = p.identifiant;
      if (p.telephone_a_verifier) colonnes.telephone_a_verifier = true;
      const r = await enregistrerContact(svc, qui, saisie, { maintenant: opts.maintenant, import: { colonnes, garderTelephone: p.telephone_a_verifier, desinscrits } });
      if (!r.ok) {
        bilan.erreurs.push({ n: p.n, champ: "nom", code: r.erreur === "cle_absente" ? "cle_absente" : "ecriture" });
        if (r.erreur === "cle_absente") break;
        continue;
      }
      const id = r.valeur.id ?? "";
      contact = { id, reference: r.valeur.reference };
      for (const k of cles) if (!index.has(k)) index.set(k, contact);
      if (p.note && id) {
        const h = await ajouterNoteImport(svc, qui, id, p.note, importeLe);
        if (h) details.notes.push(h);
      }
      const { data: apres } = await svc.from("crm_contacts").select("modifie_le").eq("id", id).maybeSingle();
      details.crees.push({ id, m: String((apres as Brut | null)?.modifie_le ?? "") });
      bilan.crees++;
      if (!(await sauver())) return { ok: false, erreur: "ecriture" };
    }

    // Demande de la ligne, reliee au contact (une seule fois par reference).
    const refD = referenceDemande(p);
    if (!demandes || !p.demande || !refD || !contact?.id) continue;
    if (connues.has(refD)) {
      bilan.demandes_deja++;
      continue;
    }
    const valeurs = await ajouterValeurs(svc, lotId, p.demande.nouvelles);
    if (!valeurs.ok) return valeurs;
    details.valeurs.push(...valeurs.valeur);
    let ligne: Brut;
    try {
      ligne = ligneDemande(p.demande, refD, contact.id, lotId, p.demande.produit_id ? (biens.get(p.demande.produit_id) ?? null) : null);
    } catch {
      bilan.erreurs.push({ n: p.n, champ: "message", code: "cle_absente" });
      break;
    }
    const { error } = await svc.from("crm_demandes").insert(ligne);
    connues.add(refD);
    if (error) {
      if (error.code === "23505") bilan.demandes_deja++;
      else bilan.erreurs.push({ n: p.n, champ: "demande_reference", code: sqlAbsent(error) ? "sql59" : "ecriture" });
      continue;
    }
    bilan.demandes++;
    // Croisements (16 dec. 2026) : la demande remplit une recherche VIDE (projet,
    // type de bien, ville), jamais une recherche saisie a la main. Annulable
    // avec l'import (champs notes comme les autres ajouts).
    const rech = await rechercheDepuisDemande(svc, contact.id, p.demande, p.demande.produit_id ? (biens.get(p.demande.produit_id) ?? null) : null);
    if (rech) {
      const cree = details.crees.find((x) => x.id === contact!.id);
      if (cree) cree.m = rech.modifie_le;
      else {
        const champs = Object.fromEntries(Object.entries(rech.champs).map(([k, v]) => [k, empreinteValeur(v)]));
        const deja = details.completes.find((x) => x.id === contact!.id);
        if (deja) deja.champs = { ...deja.champs, ...champs };
        else details.completes.push({ id: contact.id, o: cles[0].slice(2), champs, fiche: {} });
      }
    }
    if (!(await sauver())) return { ok: false, erreur: "ecriture" };
  }

  if (!(await sauver())) return { ok: false, erreur: "ecriture" };
  return { ok: true, valeur: bilan };
}

/** Fin d'un import : lot ferme, une ligne au journal avec les nombres seulement. */
export async function terminerLot(svc: SupabaseClient, qui: string, lotId: string): Promise<Res<Lot>> {
  const lot = await lireLot(svc, lotId);
  if (!lot) return { ok: false, erreur: "lot" };
  if (lot.statut === "en_cours") {
    const { error } = await svc.from("crm_imports").update({ statut: "termine", termine_le: new Date().toISOString() }).eq("id", lotId);
    if (error) return { ok: false, erreur: "ecriture" };
    await journaliser(svc, {
      qui,
      objet: "contact",
      action: "import",
      cible_id: lotId,
      detail: `${lot.numero} lignes:${lot.lignes_total} crees:${lot.crees} completes:${lot.completes} ignores:${lot.ignores} vides:${lot.vides} erreurs:${lot.erreurs}${lot.genre === "demandes" ? ` demandes:${lot.demandes_creees}` : ""}`,
    });
  }
  const apres = await lireLot(svc, lotId);
  return apres ? { ok: true, valeur: apres } : { ok: false, erreur: "lot" };
}

// ---------------------------------------------------------------------------
// Annulation d'un import
// ---------------------------------------------------------------------------

const memeMoment = (a: unknown, b: unknown) => {
  const x = new Date(String(a ?? "")).getTime();
  const y = new Date(String(b ?? "")).getTime();
  return Number.isFinite(x) && x === y;
};

/** Contact cree par un lot interrompu (absent du detail) : pas modifie depuis s'il l'a ete au plus 10 minutes apres l'import. */
const DELAI_IMPORT_MS = 10 * 60_000;
const presDeLImport = (modifie: unknown, importe: unknown) => {
  const x = new Date(String(modifie ?? "")).getTime();
  const y = new Date(String(importe ?? "")).getTime();
  return Number.isFinite(x) && Number.isFinite(y) && x - y <= DELAI_IMPORT_MS;
};

/**
 * « Annuler cet import », meme interrompu au milieu d'un lot : demandes
 * creees par le lot supprimees ; contacts crees par le lot (detail du lot,
 * et tout contact marque de ce lot) et pas modifies depuis supprimes (avec
 * leur note d'import) ; champs ajoutes aux fiches completees retires s'ils
 * n'ont pas change ; langue corrigee remise ; valeurs de listes ajoutees par
 * le lot retirees si plus rien ne les utilise. Un contact modifie depuis, ou
 * qui a d'autres echanges ou d'autres demandes, est garde. Trace : lot
 * marque annule (date, par qui, nombres) et une ligne au journal.
 */
export async function annulerLot(svc: SupabaseClient, qui: string, lotId: string, opts: { maintenant?: Date } = {}): Promise<Res<{ supprimes: number; gardes: number; retires: number; demandes: number }>> {
  const lot = await lireLot(svc, lotId);
  if (!lot) return { ok: false, erreur: "lot" };
  if (lot.statut === "annule") return { ok: false, erreur: "deja_annule" };
  const d = lot.details;
  const notes = new Set(d.notes);
  let supprimes = 0;
  let gardes = 0;
  let retires = 0;

  // Une lecture en panne arrete l'annulation (« lecture ») : le lot reste a
  // annuler et l'annulation se relance, jamais une fiche utilisee supprimee dans le doute (I178).
  const PANNE = { ok: false, erreur: "lecture" } as const;
  const marques = await toutesPages((de, a) => svc.from("crm_contacts").select("id").eq("import_lot_id", lotId).order("id", { ascending: true }).range(de, a));
  if (marques.error) return PANNE;

  // 1. Demandes du lot (toutes, meme celles d'un lot interrompu).
  let demandes = 0;
  const dem = await svc.from("crm_demandes").delete().eq("import_lot_id", lotId).select("id");
  if (dem.error && !sqlAbsent(dem.error)) return { ok: false, erreur: "ecriture" };
  demandes = ((dem.data as Brut[] | null) ?? []).length;

  // 2. Contacts crees : detail du lot, puis contacts marques du lot absents du detail (import interrompu).
  const suivis = new Map(d.crees.filter((c) => estUuid(c.id)).map((c) => [c.id, c.m]));
  const ids = [...new Set([...suivis.keys(), ...marques.data.map((r) => String(r.id)).filter(estUuid)])];
  for (const id of ids) {
    const { data, error: eC } = await svc.from("crm_contacts").select("id,modifie_le,importe_le,import_lot_id,fusionne_dans").eq("id", id).maybeSingle();
    if (eC) return PANNE;
    const r = data as Brut | null;
    if (!r) continue;
    const m = suivis.get(id);
    const intact = m !== undefined ? memeMoment(r.modifie_le, m) : presDeLImport(r.modifie_le, r.importe_le);
    if (String(r.import_lot_id ?? "") !== lotId || !intact) {
      gardes++;
      continue;
    }
    // Historique : seule la note d'import est attendue (meme moment que l'import) ; tout autre echange = fiche utilisee, gardee.
    const { data: hs, error: eH } = await svc.from("crm_historique").select("id,le,type_echange").eq("contact_id", id).limit(50);
    if (eH) return PANNE;
    const lignes = (hs as Brut[] | null) ?? [];
    const noteImport = (h: Brut) => notes.has(String(h.id)) || (h.type_echange === "note" && memeMoment(h.le, r.importe_le));
    if (lignes.some((h) => !noteImport(h))) {
      gardes++;
      continue;
    }
    // Autres demandes (autre import, site) : fiche gardee, ses demandes aussi.
    const autres = await svc.from("crm_demandes").select("id").eq("contact_id", id).limit(1);
    if (autres.error && !sqlAbsent(autres.error)) return PANNE;
    if (!autres.error && ((autres.data as Brut[] | null) ?? []).length) {
      gardes++;
      continue;
    }
    if (lignes.length) {
      const del = await svc.from("crm_historique").delete().in("id", lignes.map((h) => String(h.id)));
      if (del.error) {
        gardes++;
        continue;
      }
    }
    const del = await svc.from("crm_contacts").delete().eq("id", id).eq("import_lot_id", lotId);
    if (del.error) gardes++;
    else supprimes++;
  }

  // 3. Fiches completees : champs ajoutes retires s'ils n'ont pas change, langue corrigee remise.
  for (const c of d.completes) {
    if (!estUuid(c.id)) continue;
    const { data, error: eC } = await svc.from("crm_contacts").select("*").eq("id", c.id).maybeSingle();
    if (eC) return PANNE;
    if (!data) continue;
    const lu = contactLu(data as Brut);
    const x = extra59(data as Brut);
    const actuel: Brut = {
      prenom: lu.prenom, telephone: lu.telephone, email: lu.email, adresse: lu.adresse,
      adresse_rue: lu.adresse4.rue, adresse_code_postal: lu.adresse4.code_postal, adresse_ville: lu.adresse4.ville, adresse_pays: lu.adresse4.pays,
      roles: lu.roles, projet: lu.projet, types_bien: lu.types_bien, communes: lu.communes, chambres_min: lu.chambres_min, budget_min: lu.budget_min, budget_max: lu.budget_max,
      reference_apimo: x.reference_apimo, telephone_a_verifier: x.telephone_a_verifier,
    };
    const remise: Brut = {};
    for (const [col, h] of Object.entries(c.champs ?? {})) {
      if (!(col in actuel) || empreinteValeur(actuel[col]) !== h) continue;
      remise[col] = col === "telephone_a_verifier" ? false : Array.isArray(actuel[col]) ? [] : null;
      retires++;
    }
    if (c.langue && lu.langue === c.langue.apres) {
      remise.langue = c.langue.avant;
      remise.langue_a_corriger = true;
      retires++;
    }
    const fiche = { ...lu.fiche } as Record<string, unknown>;
    let ficheChange = false;
    for (const [k, h] of Object.entries(c.fiche ?? {})) {
      if (empreinteValeur(fiche[k]) !== h) continue;
      delete fiche[k];
      ficheChange = true;
      retires++;
    }
    if (ficheChange) remise.fiche_complete = Object.keys(fiche).length ? JSON.stringify(fiche) : null;
    if (!Object.keys(remise).length) continue;
    let scellee: Brut;
    try {
      scellee = preparerContact(remise);
    } catch {
      return { ok: false, erreur: "cle_absente" };
    }
    const { error: eMaj } = await svc.from("crm_contacts").update(scellee).eq("id", c.id);
    if (eMaj) return { ok: false, erreur: "ecriture" };
  }
  // Notes d'import restees sur des fiches completees : retirees (par paquets : l'adresse reste courte).
  const restantes = d.notes.filter(Boolean);
  for (let i = 0; i < restantes.length; i += 200) {
    const { error: eN } = await svc.from("crm_historique").delete().in("id", restantes.slice(i, i + 200)).eq("type_echange", "note");
    if (eN) return { ok: false, erreur: "ecriture" };
  }

  // 4. Valeurs de listes ajoutees par ce lot (detail, puis marque du lot si l'import a ete interrompu) et plus utilisees : retirees.
  const marquees = await toutesPages((de, a) => svc.from("crm_demandes_valeurs").select("id").eq("import_lot_id", lotId).order("id", { ascending: true }).range(de, a));
  if (marquees.error && !sqlAbsent(marquees.error)) return PANNE;
  const valeursLot = [...new Set([...(d.valeurs ?? []), ...marquees.data.map((r) => String(r.id))])].filter(estUuid);
  for (const id of valeursLot) {
    const { data: v, error: eV } = await svc.from("crm_demandes_valeurs").select("id,liste,valeur").eq("id", id).maybeSingle();
    if (eV) return PANNE;
    const val = v as Brut | null;
    if (!val) continue;
    const liste = String(val.liste);
    if (!(LISTES_DEMANDE as readonly string[]).includes(liste)) continue;
    const { data: utilise, error: eU } = await svc.from("crm_demandes").select("id").eq(liste, String(val.valeur)).limit(1);
    if (eU) return PANNE;
    if (!((utilise as Brut[] | null) ?? []).length) await svc.from("crm_demandes_valeurs").delete().eq("id", id);
  }

  const maintenant = (opts.maintenant ?? new Date()).toISOString();
  const { error } = await svc.from("crm_imports").update({ statut: "annule", annule_le: maintenant, annule_par: qui, supprimes, gardes }).eq("id", lotId);
  if (error) return { ok: false, erreur: "ecriture" };
  await journaliser(svc, { qui, objet: "contact", action: "annulation_import", cible_id: lotId, detail: `${lot.numero} supprimes:${supprimes} gardes:${gardes} champs_retires:${retires} demandes:${demandes}` });
  return { ok: true, valeur: { supprimes, gardes, retires, demandes } };
}

/** Lignes preparees (tests et ecran) : reexport pratique. */
export { preparerLigne };
