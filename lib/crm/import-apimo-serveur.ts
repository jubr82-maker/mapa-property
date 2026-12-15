// Import Apimo (15 dec. 2026) : apercu, import par lots, annulation d'un
// import, liste des imports passes. Serveur seulement, TOUJOURS appele
// apres une garde administrateur (requireAdmin) dans la meme action.
//   - chaque contact cree passe par enregistrerContact (lib/crm/contacts.ts) :
//     memes controles, meme chiffrement « f1: », memes empreintes « h1: »,
//     meme reference automatique (declencheur mapa_attribuer_reference) ;
//   - doublons : meme e-mail, meme telephone (empreintes), ou memes nom,
//     prenom et date de naissance (empreinte d'identite), dans la base et
//     dans le fichier ; « Completer » ne remplit que les champs vides ;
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
import { estUuid, sqlAbsent } from "@/lib/crm/contacts-outils";
import { adresseEnLigne, lireFicheJson, type FicheComplete } from "@/lib/crm/fiche";
import { nomPays } from "@/lib/geo/pays";
import { preparerLigne, type LignePreparee, type OptionsLigne, type ProblemeLigne } from "@/lib/crm/import-apimo-lignes";
import type { ChoixDoublon, LigneBrute, TypeFichier } from "@/lib/crm/import-apimo";
import { REF_PIEGE } from "@/lib/security/piege";

type Brut = Record<string, unknown>;
export type Res<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const nb = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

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

/** Cles d'une ligne preparee : origine (o:), e-mail (e:), telephone (t:), identite (i:). */
export function clesLigne(p: LignePreparee): string[] {
  const s = p.saisie;
  if (!s) return [];
  const out: string[] = [`o:${origineLigne(p)}`];
  const e = empreinteEmail(s.email);
  const t = empreinteTelephone(s.telephone);
  const i = s.type_contact === "personne_physique" ? empreinteIdentite(s.nom, s.prenom, s.fiche.date_naissance) : null;
  if (e) out.push(`e:${e}`);
  if (t) out.push(`t:${t}`);
  if (i) out.push(`i:${i}`);
  return out;
}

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

/** Index des contacts actifs : une cle, un contact (fiche fusionnee : celle qui l'a absorbee). */
export async function chargerIndex(svc: SupabaseClient): Promise<Res<IndexContacts>> {
  const r = await svc
    .from("crm_contacts")
    .select("id,reference,nom,prenom,date_naissance,fiche_complete,empreinte_telephone,empreinte_email,origine_table,origine_id,fusionne_dans")
    .neq("reference", REF_PIEGE)
    .limit(50000);
  if (r.error) return { ok: false, erreur: sqlAbsent(r.error) ? "sql" : "lecture" };
  const lignes = (r.data as Brut[] | null) ?? [];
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
    pose(o.empreinte_email ? `e:${o.empreinte_email}` : null);
    pose(o.empreinte_telephone ? `t:${o.empreinte_telephone}` : null);
    const fiche = lireFicheJson(txt(o.fiche_complete));
    const date = fiche.date_naissance ?? txt(o.date_naissance);
    const i = empreinteIdentite(txt(o.nom), txt(o.prenom) ?? fiche.prenoms?.join(" ") ?? null, date);
    pose(i ? `i:${i}` : null);
  }
  // Lignes deja importees en completant une fiche existante (lots non annules) : reconnues aussi.
  const lots = await svc.from("crm_imports").select("details,statut").neq("statut", "annule").limit(1000);
  for (const l of (lots.data as Brut[] | null) ?? []) {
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

export type EtatApercu = "nouveau" | "doublon" | "deja" | "vide" | "erreur";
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
};

export async function analyserLignes(svc: SupabaseClient, brutes: readonly LigneBrute[], opts: OptionsLigne): Promise<Res<ResultatApercu[]>> {
  const idx = await chargerIndex(svc);
  if (!idx.ok) return idx;
  return {
    ok: true,
    valeur: brutes.map((b) => {
      const p = preparerLigne(b, opts);
      if (p.etat !== "ok") return { n: p.n, etat: p.etat, ref: null, cles: [], erreurs: p.erreurs, avertissements: p.avertissements, a_qualifier: p.a_qualifier };
      const cles = clesLigne(p);
      const deja = idx.valeur.get(cles[0]);
      const trouve = deja ?? cles.slice(1).map((k) => idx.valeur.get(k)).find(Boolean) ?? null;
      return { n: p.n, etat: deja ? "deja" : trouve ? "doublon" : "nouveau", ref: trouve?.reference ?? null, cles, erreurs: [], avertissements: p.avertissements, a_qualifier: p.a_qualifier };
    }),
  };
}

// ---------------------------------------------------------------------------
// Lots
// ---------------------------------------------------------------------------

/** Detail d'un lot : identifiants et empreintes seulement (jamais une valeur). */
export type DetailsLot = {
  crees: { id: string; m: string }[];
  /** Fiche completee : identifiant, origine de la ligne (rejouabilite), empreintes des valeurs ajoutees. */
  completes: { id: string; o?: string; champs: Record<string, string>; fiche: Record<string, string> }[];
  notes: string[];
};
const DETAILS_VIDES: DetailsLot = { crees: [], completes: [], notes: [] };

function detailsDe(v: unknown): DetailsLot {
  if (!v || typeof v !== "object") return { ...DETAILS_VIDES, crees: [], completes: [], notes: [] };
  const o = v as Partial<DetailsLot>;
  return { crees: Array.isArray(o.crees) ? o.crees : [], completes: Array.isArray(o.completes) ? o.completes : [], notes: Array.isArray(o.notes) ? o.notes : [] };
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
};

const COLS_LOT = "id,numero,cree_le,par,fichier_nom,fichier_type,lignes_total,crees,completes,ignores,erreurs,vides,statut,annule_le,supprimes,gardes";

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
  };
}

/** Imports passes, du plus recent au plus ancien : date, fichier, nombres (aucune donnee de contact). */
export async function listerLots(svc: SupabaseClient): Promise<Lot[]> {
  const { data, error } = await svc.from("crm_imports").select(COLS_LOT).order("cree_le", { ascending: false }).limit(200);
  if (error || !data) return [];
  return (data as unknown as Brut[]).map(lotDe);
}

/** Nouveau lot d'import : numero attribue par la base, nom du fichier chiffre. */
export async function creerLot(svc: SupabaseClient, qui: string, f: { fichier_nom: string; fichier_type: TypeFichier; lignes_total: number }): Promise<Res<{ id: string; numero: string }>> {
  const nom = String(f.fichier_nom ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200) || "fichier";
  if (f.fichier_type !== "csv" && f.fichier_type !== "xlsx") return { ok: false, erreur: "fichier" };
  if (!Number.isInteger(f.lignes_total) || f.lignes_total < 0 || f.lignes_total > 20000) return { ok: false, erreur: "fichier" };
  let ligne: Brut;
  try {
    ligne = sceller("crm_imports", { fichier_nom: nom, fichier_type: f.fichier_type, lignes_total: f.lignes_total, par: qui, statut: "en_cours", details: DETAILS_VIDES });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  const { data, error } = await svc.from("crm_imports").insert(ligne).select("id,numero").single();
  if (error || !data) return { ok: false, erreur: sqlAbsent(error) ? "sql57" : "ecriture" };
  return { ok: true, valeur: { id: String((data as Brut).id), numero: String((data as Brut).numero ?? "") } };
}

async function lireLot(svc: SupabaseClient, id: string): Promise<(Lot & { details: DetailsLot }) | null> {
  if (!estUuid(id)) return null;
  const { data, error } = await svc.from("crm_imports").select(`${COLS_LOT},details`).eq("id", id).maybeSingle();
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

async function completer(svc: SupabaseClient, ref: Connu, s: SaisieComplete): Promise<Res<DetailsLot["completes"][number] | null>> {
  const { data, error } = await svc.from("crm_contacts").select("*").eq("id", ref.id).maybeSingle();
  if (error || !data) return { ok: false, erreur: "lecture" };
  const c = contactLu(data as Brut);
  if (c.illisibles.length) return { ok: false, erreur: "illisible" };
  const { colonnes, fiche } = ajoutsPourCompleter(c, s);
  if (!Object.keys(colonnes).length && !Object.keys(fiche).length) return { ok: true, valeur: null };
  // Meme format que le formulaire contact (enregistrerContact) : +352...
  if (typeof colonnes.telephone === "string") colonnes.telephone = normaliserTelephone(colonnes.telephone) ?? colonnes.telephone;
  const ecrire: Brut = { ...colonnes };
  if (Object.keys(fiche).length) ecrire.fiche_complete = JSON.stringify({ ...c.fiche, ...fiche });
  let scellee: Brut;
  try {
    scellee = preparerContact(ecrire);
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  const { error: e2 } = await svc.from("crm_contacts").update(scellee).eq("id", ref.id);
  if (e2) return { ok: false, erreur: "ecriture" };
  return {
    ok: true,
    valeur: {
      id: ref.id,
      champs: Object.fromEntries(Object.entries(colonnes).map(([k, v]) => [k, empreinteValeur(v)])),
      fiche: Object.fromEntries(Object.entries(fiche).map(([k, v]) => [k, empreinteValeur(v)])),
    },
  };
}

// ---------------------------------------------------------------------------
// Import d'un lot de lignes
// ---------------------------------------------------------------------------

export type BilanLot = { crees: number; completes: number; ignores: number; vides: number; erreurs: { n: number; champ: string; code: string }[] };

/**
 * Importe des lignes dans le lot (appele lot apres lot par l'ecran). Les
 * doublons sont recherches de nouveau ici (base + contacts crees par ce
 * lot) : une ligne en double dans le fichier complete la premiere.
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
  const idx = await chargerIndex(svc);
  if (!idx.ok) return idx;
  const index = idx.valeur;
  const bilan: BilanLot = { crees: 0, completes: 0, ignores: 0, vides: 0, erreurs: [] };
  const details = lot.details;
  const importeLe = (opts.maintenant ?? new Date()).toISOString();

  for (const b of brutes) {
    const p = preparerLigne(b, opts);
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
    const deja = index.get(cles[0]);
    if (deja) {
      bilan.ignores++;
      continue;
    }
    const existant = cles.slice(1).map((k) => index.get(k)).find(Boolean);
    if (existant) {
      if (opts.doublons === "ignorer") {
        bilan.ignores++;
        continue;
      }
      const r = await completer(svc, existant, saisie);
      if (!r.ok) {
        bilan.erreurs.push({ n: p.n, champ: "nom", code: r.erreur });
        continue;
      }
      // Note d'import (notes, origine, surface...) ajoutee a la fiche existante : rien n'est perdu.
      const h = p.note ? await ajouterNoteImport(svc, qui, existant.id, p.note, importeLe) : null;
      if (h) details.notes.push(h);
      if (r.valeur || h) {
        details.completes.push({ ...(r.valeur ?? { id: existant.id, champs: {}, fiche: {} }), o: cles[0].slice(2) });
        bilan.completes++;
      } else bilan.ignores++;
      for (const k of cles) if (!index.has(k)) index.set(k, existant);
      continue;
    }
    const origine = cles[0].slice(2);
    const r = await enregistrerContact(svc, qui, saisie, {
      maintenant: opts.maintenant,
      import: { colonnes: { origine_table: ORIGINE_IMPORT, origine_id: origine, import_lot_id: lotId, importe_le: importeLe, consentement_a_demander: true } },
    });
    if (!r.ok) {
      bilan.erreurs.push({ n: p.n, champ: "nom", code: r.erreur === "cle_absente" ? "cle_absente" : "ecriture" });
      if (r.erreur === "cle_absente") break;
      continue;
    }
    const id = r.valeur.id ?? "";
    const connu = { id, reference: r.valeur.reference };
    for (const k of cles) if (!index.has(k)) index.set(k, connu);
    if (p.note && id) {
      const h = await ajouterNoteImport(svc, qui, id, p.note, importeLe);
      if (h) details.notes.push(h);
    }
    const { data: apres } = await svc.from("crm_contacts").select("modifie_le").eq("id", id).maybeSingle();
    details.crees.push({ id, m: String((apres as Brut | null)?.modifie_le ?? "") });
    bilan.crees++;
  }

  const maj = {
    crees: lot.crees + bilan.crees,
    completes: lot.completes + bilan.completes,
    ignores: lot.ignores + bilan.ignores,
    vides: lot.vides + bilan.vides,
    erreurs: lot.erreurs + bilan.erreurs.length,
    details,
  };
  const { error } = await svc.from("crm_imports").update(maj).eq("id", lotId);
  if (error) return { ok: false, erreur: "ecriture" };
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
      detail: `${lot.numero} lignes:${lot.lignes_total} crees:${lot.crees} completes:${lot.completes} ignores:${lot.ignores} vides:${lot.vides} erreurs:${lot.erreurs}`,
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

/**
 * « Annuler cet import » : contacts crees par le lot et pas modifies depuis
 * supprimes (avec leur note d'import), champs ajoutes aux fiches completees
 * retires s'ils n'ont pas change. Un contact modifie depuis, ou relie a une
 * affaire, est garde. Trace : lot marque annule (date, par qui, nombres) et
 * une ligne au journal.
 */
export async function annulerLot(svc: SupabaseClient, qui: string, lotId: string, opts: { maintenant?: Date } = {}): Promise<Res<{ supprimes: number; gardes: number; retires: number }>> {
  const lot = await lireLot(svc, lotId);
  if (!lot) return { ok: false, erreur: "lot" };
  if (lot.statut === "annule") return { ok: false, erreur: "deja_annule" };
  const d = lot.details;
  const notes = new Set(d.notes);
  let supprimes = 0;
  let gardes = 0;
  let retires = 0;

  for (const c of d.crees) {
    if (!estUuid(c.id)) continue;
    const { data } = await svc.from("crm_contacts").select("id,modifie_le,import_lot_id,fusionne_dans").eq("id", c.id).maybeSingle();
    const r = data as Brut | null;
    if (!r) continue;
    if (String(r.import_lot_id ?? "") !== lotId || !memeMoment(r.modifie_le, c.m)) {
      gardes++;
      continue;
    }
    // Historique : seule la note d'import est attendue ; tout autre echange = fiche utilisee, gardee.
    const { data: hs } = await svc.from("crm_historique").select("id").eq("contact_id", c.id).limit(50);
    const ids = ((hs as Brut[] | null) ?? []).map((h) => String(h.id));
    if (ids.some((h) => !notes.has(h))) {
      gardes++;
      continue;
    }
    if (ids.length) {
      const del = await svc.from("crm_historique").delete().in("id", ids);
      if (del.error) {
        gardes++;
        continue;
      }
    }
    const del = await svc.from("crm_contacts").delete().eq("id", c.id).eq("import_lot_id", lotId);
    if (del.error) gardes++;
    else supprimes++;
  }

  for (const c of d.completes) {
    if (!estUuid(c.id)) continue;
    const { data } = await svc.from("crm_contacts").select("*").eq("id", c.id).maybeSingle();
    if (!data) continue;
    const lu = contactLu(data as Brut);
    const actuel: Brut = {
      prenom: lu.prenom, telephone: lu.telephone, email: lu.email, adresse: lu.adresse,
      adresse_rue: lu.adresse4.rue, adresse_code_postal: lu.adresse4.code_postal, adresse_ville: lu.adresse4.ville, adresse_pays: lu.adresse4.pays,
      roles: lu.roles, projet: lu.projet, types_bien: lu.types_bien, communes: lu.communes, chambres_min: lu.chambres_min, budget_min: lu.budget_min, budget_max: lu.budget_max,
    };
    const remise: Brut = {};
    for (const [col, h] of Object.entries(c.champs ?? {})) {
      if (!(col in actuel) || empreinteValeur(actuel[col]) !== h) continue;
      remise[col] = Array.isArray(actuel[col]) ? [] : null;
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
    await svc.from("crm_contacts").update(scellee).eq("id", c.id);
  }
  // Notes d'import restees sur des fiches completees : retirees.
  const restantes = d.notes.filter(Boolean);
  if (restantes.length) await svc.from("crm_historique").delete().in("id", restantes).eq("type_echange", "note");

  const maintenant = (opts.maintenant ?? new Date()).toISOString();
  const { error } = await svc.from("crm_imports").update({ statut: "annule", annule_le: maintenant, annule_par: qui, supprimes, gardes }).eq("id", lotId);
  if (error) return { ok: false, erreur: "ecriture" };
  await journaliser(svc, { qui, objet: "contact", action: "annulation_import", cible_id: lotId, detail: `${lot.numero} supprimes:${supprimes} gardes:${gardes} champs_retires:${retires}` });
  return { ok: true, valeur: { supprimes, gardes, retires } };
}

/** Lignes preparees (tests et ecran) : reexport pratique. */
export { preparerLigne };
