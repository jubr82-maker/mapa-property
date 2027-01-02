// Chantier 2B (dec. 2026) : lecture et ecriture des contacts du CRM, cote
// serveur, avec la cle de service. TOUJOURS appele apres une garde
// administrateur (requireAdminPage / requireAdmin / requireAdminRoute) dans
// la meme fonction que supabaseService().
//   - champs personnels chiffres (preparerContact, sceller), dechiffres en
//     memoire seulement (ouvrir) ;
//   - toute ouverture d'une fiche, creation, modification, fusion, reprise
//     laisse une ligne au journal des acces (journaliser) ; sans journal,
//     pas d'ouverture ;
//   - SQL 50 absent (colonne ou table manquante) : lecture degradee, jamais
//     d'exception.
// Aucun texte d'ecran ici : seulement des codes d'erreur fermes.
import { estFichePiege, REF_PIEGE } from "@/lib/security/piege";
import { ouvrirFormulaires } from "@/lib/security/formulaires-crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleEmpreinte, empreinteEmail, empreinteTelephone, normaliserTelephone, ouvrir, preparerContact, sceller } from "@/lib/conformite/chiffrement";
import { creerContact, validerContact, type SaisieContact } from "@/lib/conformite/donnees";
import { trouverDoublons, type MotifDoublon } from "@/lib/conformite/doublons";
import { journaliser } from "@/lib/conformite/journal";
import {
  estDans, LANGUES, OPTIONS_BIEN, PROJETS, ROLES_CONTACT, SOURCES_CONTACT, TYPES_BIEN_RECHERCHE, TYPES_CONTACT, TYPES_ECHANGE,
  type OrigineReprise, type RoleContact, type SourceContact, type TypeEchange,
} from "@/lib/conformite/listes";
import { LU_COMMUNES } from "@/lib/geo/lu-localities";
import { LEAD_LOCKED, openLeads } from "@/lib/security/lead-crypto";
import { adresseEnLigne, champsDeFiche, cherche, codePostalLu, ficheAbimee, ficheReunie, lireFicheJson, nettoyerFiche, PERSONNES_MAPA, validerFiche, vend, type Adresse, type FicheComplete } from "@/lib/crm/fiche";
import { validerAdresse } from "@/lib/crm/fiche-adresse";
import { demandesDuContact, type DemandesFiche } from "@/lib/crm/demandes";
import { chargerEffaces, NOM_ANONYME } from "@/lib/crm/effacement";
import { toutesPages } from "@/lib/crm/pages";
import { lieuCherche, situerBien, verdictLieu } from "@/lib/crm/biens-proximite";
import { luxembourgIsoDate } from "@/lib/datetime";
import { lirePreference } from "@/lib/email/preferences";
import { nomPays } from "@/lib/geo/pays";
import {
  clePaire, clesRapprochement, estRefBien, estRefContact, estUuid, paireRangee, scoreBien, sqlAbsent,
  type BienCandidat, type Criteres, type PaireDoublon,
} from "@/lib/crm/contacts-outils";

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string; doublons?: string[]; garde?: string };

type Brut = Record<string, unknown>;
type Reponse = { data: unknown; error: { code?: string; message?: string } | null };
type Requete = ReturnType<ReturnType<SupabaseClient["from"]>["select"]>;

const COLS_BASE = "id,reference,type_contact,nom,prenom,telephone,email,adresse,date_naissance,lieu_naissance,nationalite,empreinte_telephone,empreinte_email,langue,source,cree_le,modifie_le";
const COLS_2B =
  "roles,projet,types_bien,communes,chambres_min,budget_min,budget_max,options_bien,prochaine_action,prochaine_action_le," +
  "consentement_offres,consentement_le,reference_externe,charge_par,premiere_ouverture_le,dernier_echange_le,fusionne_dans,fusionne_le,origine_table,origine_id";
// Contact complet (dec. 2026) : SQL 53 (adresse en 4 champs, ce qu'il vend) et SQL 54 (fiche complete, controles, validation).
const COLS_53 = "adresse_rue,adresse_code_postal,adresse_ville,adresse_pays,vend_types_bien,vend_commune,vend_prix";
const COLS_54 =
  "fiche_complete,empreinte_controle,valide_le,valide_par,validation_retiree_le,validation_retiree_motif,rbe_depose_le,rbe_fichier_type,dernier_controle_le,dernier_controle_etat";

/** Colonnes jamais reecrites (reference gardee par la base, dates techniques). */
const COLONNES_FIXES = new Set(["id", "reference", "cree_le", "modifie_le"]);

export type ContactLu = {
  id: string;
  reference: string;
  type_contact: string;
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  /** Anciennes colonnes (ecrans de conformite), reprises dans le formulaire. */
  ancien_date_naissance: string | null;
  ancien_lieu_naissance: string | null;
  ancien_nationalite: string | null;
  empreinte_telephone: string | null;
  empreinte_email: string | null;
  langue: string;
  source: string | null;
  cree_le: string | null;
  modifie_le: string | null;
  roles: string[];
  projet: string | null;
  types_bien: string[];
  communes: string[];
  chambres_min: number | null;
  budget_min: number | null;
  budget_max: number | null;
  options_bien: string[];
  prochaine_action: string | null;
  prochaine_action_le: string | null;
  consentement_offres: boolean | null;
  consentement_le: string | null;
  reference_externe: string | null;
  charge_par: string | null;
  premiere_ouverture_le: string | null;
  dernier_echange_le: string | null;
  fusionne_dans: string | null;
  fusionne_le: string | null;
  origine_table: string | null;
  origine_id: string | null;
  // Contact complet (SQL 53 et 54)
  adresse4: Adresse;
  vend_types_bien: string[];
  vend_commune: string | null;
  vend_prix: number | null;
  fiche: FicheComplete;
  empreinte_controle: string | null;
  valide_le: string | null;
  valide_par: string | null;
  validation_retiree_le: string | null;
  validation_retiree_motif: string | null;
  rbe_depose_le: string | null;
  dernier_controle_le: string | null;
  dernier_controle_etat: string | null;
  illisibles: string[];
};

const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const nb = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const tab = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Ligne brute dechiffree, valeurs par defaut quand le SQL 50 manque. */
export function contactLu(brut: Brut): ContactLu {
  const o = ouvrir("crm_contacts", brut) as Brut & { illisibles?: string[] };
  return {
    id: String(o.id ?? ""),
    reference: String(o.reference ?? ""),
    type_contact: String(o.type_contact ?? "personne_physique"),
    nom: txt(o.nom),
    prenom: txt(o.prenom),
    telephone: txt(o.telephone),
    email: txt(o.email),
    adresse: txt(o.adresse),
    ancien_date_naissance: txt(o.date_naissance),
    ancien_lieu_naissance: txt(o.lieu_naissance),
    ancien_nationalite: txt(o.nationalite),
    empreinte_telephone: txt(o.empreinte_telephone),
    empreinte_email: txt(o.empreinte_email),
    langue: String(o.langue ?? "fr"),
    source: txt(o.source),
    cree_le: txt(o.cree_le),
    modifie_le: txt(o.modifie_le),
    roles: tab(o.roles),
    projet: txt(o.projet),
    types_bien: tab(o.types_bien),
    communes: tab(o.communes),
    chambres_min: nb(o.chambres_min),
    budget_min: nb(o.budget_min),
    budget_max: nb(o.budget_max),
    options_bien: tab(o.options_bien),
    prochaine_action: txt(o.prochaine_action),
    prochaine_action_le: txt(o.prochaine_action_le),
    consentement_offres: typeof o.consentement_offres === "boolean" ? o.consentement_offres : null,
    consentement_le: txt(o.consentement_le),
    reference_externe: txt(o.reference_externe),
    charge_par: txt(o.charge_par),
    premiere_ouverture_le: txt(o.premiere_ouverture_le),
    dernier_echange_le: txt(o.dernier_echange_le),
    fusionne_dans: txt(o.fusionne_dans),
    fusionne_le: txt(o.fusionne_le),
    origine_table: txt(o.origine_table),
    origine_id: txt(o.origine_id),
    adresse4: { rue: txt(o.adresse_rue), code_postal: txt(o.adresse_code_postal), ville: txt(o.adresse_ville), pays: txt(o.adresse_pays) },
    vend_types_bien: tab(o.vend_types_bien),
    vend_commune: txt(o.vend_commune),
    vend_prix: nb(o.vend_prix),
    fiche: lireFicheJson(txt(o.fiche_complete)),
    empreinte_controle: txt(o.empreinte_controle),
    valide_le: txt(o.valide_le),
    valide_par: txt(o.valide_par),
    validation_retiree_le: txt(o.validation_retiree_le),
    validation_retiree_motif: txt(o.validation_retiree_motif),
    rbe_depose_le: txt(o.rbe_depose_le),
    dernier_controle_le: txt(o.dernier_controle_le),
    dernier_controle_etat: txt(o.dernier_controle_etat),
    // Fiche complete abimee : illisible, comme une valeur mal chiffree (I177).
    illisibles: [...(o.illisibles ?? []), ...(ficheAbimee(txt(o.fiche_complete)) ? ["fiche_complete"] : [])],
  };
}

/** La cle de chiffrement est-elle disponible ? (sans jamais l'afficher) */
export function cleDisponible(): boolean {
  try {
    cleEmpreinte();
    return true;
  } catch {
    return false;
  }
}

/** Fiche piege (SQL 56) : cachee de toutes les listes et lectures de l'admin. */
const sansPiege = (q: Requete): Requete => q.neq("reference", REF_PIEGE) as Requete;

/**
 * Lecture des contacts avec les colonnes du SQL 50, sinon sans elles.
 * `filtre` recoit la requete et sait si les colonnes 2B existent.
 */
async function lireContacts(
  svc: SupabaseClient,
  filtre: (q: Requete, sql50: boolean) => PromiseLike<Reponse>,
): Promise<{ sql50: boolean; sql53: boolean; sql54: boolean; lignes: Brut[]; erreur: string | null }> {
  // Contact complet : colonnes des SQL 54 puis 53 d'abord, sinon sans elles (lecture degradee).
  for (const [cols, sql53, sql54] of [[`${COLS_2B},${COLS_53},${COLS_54}`, true, true], [`${COLS_2B},${COLS_53}`, true, false]] as const) {
    const r = await filtre(sansPiege(svc.from("crm_contacts").select(`${COLS_BASE},${cols}`)), true);
    if (!r.error) return { sql50: true, sql53, sql54, lignes: (r.data as Brut[] | null) ?? [], erreur: null };
    if (!sqlAbsent(r.error)) {
      console.error("[crm/contacts] lecture impossible", { code: r.error.code });
      return { sql50: true, sql53, sql54, lignes: [], erreur: r.error.code ?? "lecture" };
    }
  }
  const plein = await filtre(sansPiege(svc.from("crm_contacts").select(`${COLS_BASE},${COLS_2B}`)), true);
  if (!plein.error) return { sql50: true, sql53: false, sql54: false, lignes: (plein.data as Brut[] | null) ?? [], erreur: null };
  if (!sqlAbsent(plein.error)) {
    console.error("[crm/contacts] lecture impossible", { code: plein.error.code });
    return { sql50: true, sql53: false, sql54: false, lignes: [], erreur: plein.error.code ?? "lecture" };
  }
  const base = await filtre(sansPiege(svc.from("crm_contacts").select(COLS_BASE)), false);
  if (base.error) {
    console.error("[crm/contacts] lecture impossible", { code: base.error.code });
    return { sql50: false, sql53: false, sql54: false, lignes: [], erreur: base.error.code ?? "lecture" };
  }
  return { sql50: false, sql53: false, sql54: false, lignes: (base.data as Brut[] | null) ?? [], erreur: null };
}

/** Toutes les fiches non fusionnees, page par page (I155). */
const actifs = (q: Requete, sql50: boolean): PromiseLike<Reponse> => {
  const triee = (sql50 ? q.is("fusionne_dans", null) : q).order("cree_le", { ascending: false }).order("id", { ascending: true });
  return toutesPages((de, a) => triee.range(de, a));
};
/** Fiche videe par l'effacement : elle ne ressemble a personne. */
const videe = (c: ContactLu) => c.nom === NOM_ANONYME && !c.prenom && !c.telephone && !c.email;

/** Contact par sa reference ; une panne n'est jamais dite « introuvable » (I176). */
async function idDeReference(svc: SupabaseClient, ref: string): Promise<{ ok: true; id: string; reference: string } | { ok: false; erreur: "introuvable" | "lecture" }> {
  if (!estRefContact(ref)) return { ok: false, erreur: "introuvable" };
  const { data, error } = await svc.from("crm_contacts").select("id,reference").eq("reference", ref).maybeSingle();
  if (error) {
    console.error("[crm/contacts] reference illisible", { code: error.code });
    return { ok: false, erreur: "lecture" };
  }
  if (!data) return { ok: false, erreur: "introuvable" };
  return { ok: true, id: String((data as Brut).id), reference: String((data as Brut).reference) };
}

/**
 * Contact complet : un contact lu et dechiffre par sa reference, SANS ligne
 * au journal (l'appelant journalise : controles, validation, pack).
 */
export async function lireContactParReference(svc: SupabaseClient, ref: string): Promise<{ contact: ContactLu; sql53: boolean; sql54: boolean } | null> {
  const r = await lireContactOuPanne(svc, ref);
  return r.ok ? r.valeur : null;
}

/** Comme lireContactParReference, mais une panne (« lecture ») n'est pas confondue avec « introuvable ». */
export async function lireContactOuPanne(svc: SupabaseClient, ref: string): Promise<Resultat<{ contact: ContactLu; sql53: boolean; sql54: boolean }>> {
  const cible = await idDeReference(svc, ref);
  if (!cible.ok) return cible;
  const lu = await lireContacts(svc, (q) => q.eq("id", cible.id).limit(1));
  if (!lu.lignes.length) return { ok: false, erreur: lu.erreur ? "lecture" : "introuvable" };
  return { ok: true, valeur: { contact: contactLu(lu.lignes[0]), sql53: lu.sql53, sql54: lu.sql54 } };
}

// ---------------------------------------------------------------------------
// Doublons
// ---------------------------------------------------------------------------

async function paresEcartees(svc: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await toutesPages((de, a) => svc.from("crm_doublons_ecartes").select("contact_a,contact_b").order("contact_a", { ascending: true }).order("contact_b", { ascending: true }).range(de, a));
  if (error) return new Set();
  return new Set(data.map((r) => clePaire(String(r.contact_a), String(r.contact_b))));
}

/**
 * Paires de doublons possibles entre contacts non fusionnes, moins les
 * paires ecartees. Seuls les contacts qui partagent une empreinte ou
 * l'initiale d'un mot du nom sont compares (trouverDoublons).
 */
export function calculerPaires(contacts: readonly ContactLu[], ecartees: ReadonlySet<string>): PaireDoublon[] {
  const index = new Map<string, number[]>();
  contacts.forEach((c, i) => {
    for (const k of clesRapprochement(c)) {
      const l = index.get(k) ?? [];
      l.push(i);
      index.set(k, l);
    }
  });
  const out: PaireDoublon[] = [];
  contacts.forEach((c, i) => {
    const candidats = new Set<number>();
    for (const k of clesRapprochement(c)) for (const j of index.get(k) ?? []) if (j > i) candidats.add(j);
    if (!candidats.size) return;
    const liste = [...candidats].map((j) => contacts[j]).filter((x) => !ecartees.has(clePaire(c.id, x.id)));
    if (!liste.length) return;
    for (const d of trouverDoublons({ telephone: c.telephone, email: c.email, nom: c.nom, prenom: c.prenom }, liste)) {
      out.push({ a: c.reference, b: d.reference, motifs: d.motifs });
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// Liste
// ---------------------------------------------------------------------------

export type ListeContacts = { sql50: boolean; sql54?: boolean; cle: boolean; erreur: string | null; contacts: ContactLu[]; paires: PaireDoublon[] };

export async function chargerListe(svc: SupabaseClient): Promise<ListeContacts> {
  const cle = cleDisponible();
  const lu = await lireContacts(svc, actifs);
  const contacts = lu.lignes.map(contactLu).filter((c) => !c.fusionne_dans);
  const paires = cle && lu.sql50 ? calculerPaires(contacts.filter((c) => !videe(c)), await paresEcartees(svc)) : [];
  return { sql50: lu.sql50, sql54: lu.sql54, cle, erreur: lu.erreur, contacts, paires };
}

// ---------------------------------------------------------------------------
// Fiche
// ---------------------------------------------------------------------------

export type LigneHistorique = { id: string; le: string; type_echange: string; texte: string | null; par: string | null };
export type EtatKyc = "verifie" | "en_cours" | "refuse" | "aucun";
export type BienCorrespondant = { id?: string; reference: string | null; titre: string | null; commune: string | null; prix: number | null; chambres: number | null; score: number; au_dessus_pct: number | null; distance_km: number | null };
/** Biens proposes, case « Ne pas montrer les biens d'un autre pays » cochee (memePays) ou non (tousPays). */
export type BiensProposes = { memePays: ListeBiensProposes; tousPays: ListeBiensProposes };
export type ListeBiensProposes = { biens: BienCorrespondant[]; non_situes: number };

export type FicheContact = {
  sql50: boolean;
  sql53: boolean;
  sql54: boolean;
  cle: boolean;
  contact: ContactLu;
  historique: LigneHistorique[];
  doublons: { reference: string; motifs: MotifDoublon[] }[];
  conformite: {
    kyc: EtatKyc;
    piece_fichiers: number;
    fin_conservation: string | null;
    /** Import Apimo (SQL 57) : consentement a demander, date et numero de l'import. Absent : SQL 57 pas passe. */
    consentement_a_demander?: boolean;
    importe?: { le: string; numero: string | null } | null;
    /** Import Apimo complet (SQL 59) : reference Apimo du contact et numero a verifier. */
    reference_apimo?: string | null;
    telephone_a_verifier?: boolean;
  };
  /** Demandes du contact (SQL 59), de la plus recente a la plus ancienne. */
  demandes: DemandesFiche;
  biens: BiensProposes;
  fusions: { id: string; absorbe_reference: string | null; annulable_jusqu: string }[];
  /** Parties de la fiche qu'une panne a empeche de lire : l'ecran le dit, jamais « vide » (I163). */
  nonLus: PartieNonLue[];
};
export type PartieNonLue = "historique" | "conformite" | "demandes";

/** Historique complet, page par page. null : lecture en panne. */
async function chargerHistorique(svc: SupabaseClient, contactId: string): Promise<LigneHistorique[] | null> {
  const { data, error } = await toutesPages((de, a) => svc.from("crm_historique").select("id,le,type_echange,texte,par").eq("contact_id", contactId).order("le", { ascending: false }).order("id", { ascending: true }).range(de, a));
  if (error) return sqlAbsent(error) ? [] : nonLu("historique", error);
  return data.map((r) => {
    const o = ouvrir("crm_historique", r) as Brut;
    return { id: String(o.id), le: String(o.le ?? ""), type_echange: String(o.type_echange ?? "note"), texte: txt(o.texte), par: txt(o.par) };
  });
}

function nonLu(quoi: string, error: { code?: string }): null {
  console.error("[crm/contacts] partie de la fiche illisible", { quoi, code: error.code });
  return null;
}

async function chargerConformite(svc: SupabaseClient, contactId: string): Promise<FicheContact["conformite"] | null> {
  const vide = { kyc: "aucun" as EtatKyc, piece_fichiers: 0, fin_conservation: null };
  const { data: parts, error } = await svc.from("crm_parties").select("id").eq("contact_id", contactId).limit(500);
  if (error) return sqlAbsent(error) ? vide : nonLu("crm_parties", error);
  if (!parts?.length) return vide;
  const { data: dossiers, error: ed } = await svc.from("kyc_dossiers").select("id,decision,valide_le,fin_conservation").in("partie_id", (parts as Brut[]).map((p) => String(p.id)));
  if (ed && !sqlAbsent(ed)) return nonLu("kyc_dossiers", ed);
  const ds = (dossiers as Brut[] | null) ?? [];
  if (!ds.length) return vide;
  const decisions = ds.map((d) => (d.valide_le ? String(d.decision ?? "") : ""));
  const kyc: EtatKyc = decisions.some((d) => d === "accepter" || d === "sous_conditions") ? "verifie" : decisions.some((d) => d === "refuser") ? "refuse" : "en_cours";
  const fins = ds.map((d) => txt(d.fin_conservation)).filter((x): x is string => !!x).sort();
  const { data: pieces, error: ep } = await svc.from("kyc_pieces").select("id,fichier_chemin").in("dossier_id", ds.map((d) => String(d.id))).eq("type_piece", "piece_identite");
  if (ep && !sqlAbsent(ep)) return nonLu("kyc_pieces", ep);
  const fichiers = ((pieces as Brut[] | null) ?? []).filter((p) => typeof p.fichier_chemin === "string" && p.fichier_chemin).length;
  return { kyc, piece_fichiers: fichiers, fin_conservation: fins.length ? fins[fins.length - 1] : null };
}

/** Biens publies et non archives du site, colonnes utiles au score. */
export async function chargerBiens(svc: SupabaseClient): Promise<BienCandidat[]> {
  // La commune est rangee dans listing_data, pas dans une colonne.
  const essais = [
    { cols: "id,reference,title_fr,city,city_commune:listing_data->facts->>city_commune,country,price,bedrooms,property_type,transaction,archived_at", archive: true },
    { cols: "id,reference,title_fr,city,country,price,bedrooms,property_type,transaction,archived_at", archive: true },
    { cols: "id,reference,title_fr,city,country,price,bedrooms,property_type,transaction", archive: false },
  ];
  for (const e of essais) {
    let q = svc.from("properties").select(e.cols).eq("is_published", true);
    if (e.archive) q = q.is("archived_at", null);
    const { data, error } = await q.limit(3000);
    if (!error) {
      return ((data as unknown as Brut[] | null) ?? []).map((r) => ({
        id: String(r.id),
        reference: txt(r.reference),
        titre: txt(r.title_fr),
        commune: txt(r.city_commune),
        ville: txt(r.city),
        prix: nb(r.price),
        chambres: nb(r.bedrooms),
        type_slug: txt(r.property_type),
        transaction: txt(r.transaction),
        pays: txt(r.country),
      }));
    }
    if (!sqlAbsent(error) && !/column/i.test(error.message ?? "")) {
      nonLu("properties", error);
      break;
    }
  }
  return [];
}

export function criteresDe(c: ContactLu): Criteres {
  return {
    projet: c.projet === "achat" || c.projet === "location" ? c.projet : null,
    types_bien: c.types_bien,
    communes: c.communes,
    chambres_min: c.chambres_min,
    budget_min: c.budget_min,
    budget_max: c.budget_max,
  };
}

/**
 * Biens proposes pour la recherche du contact (13 dec. 2026) : d'abord le
 * lieu (lib/crm/biens-proximite.ts : 8 km au plus d'une commune ou
 * localite cherchee, ou dans la commune cherchee ; bien non situe exclu et
 * compte a part ; autre pays exclu si memePays), puis le score sur 100
 * (type, budget, chambres) : 50 % et plus, 5 au plus, distance affichee.
 */
export function biensCorrespondants(c: ContactLu, biens: readonly BienCandidat[], opts: { memePays: boolean; max?: number }): ListeBiensProposes {
  const crit = criteresDe(c);
  const lieux = crit.communes.map(lieuCherche);
  let nonSitues = 0;
  const retenus: { b: BienCandidat; s: NonNullable<ReturnType<typeof scoreBien>>; km: number | null }[] = [];
  for (const b of biens) {
    const s = scoreBien(crit, b);
    if (!s || s.score < 50) continue;
    const v = verdictLieu(lieux, situerBien(b), { memePays: opts.memePays });
    if (!v.retenu) {
      if (v.motif === "non_situe") nonSitues++;
      continue;
    }
    retenus.push({ b, s, km: v.distance_km });
  }
  return {
    non_situes: nonSitues,
    biens: retenus
      .sort((x, y) => y.s.score - x.s.score || (x.km ?? Infinity) - (y.km ?? Infinity))
      .slice(0, opts.max ?? 5)
      .map(({ b, s, km }) => ({ id: b.id, reference: b.reference, titre: b.titre, commune: b.commune ?? b.ville, prix: b.prix, chambres: b.chambres, score: s.score, au_dessus_pct: s.au_dessus_pct, distance_km: km })),
  };
}

/** Les deux listes de la fiche (case pays cochee par defaut, et decochee). */
export function biensProposes(c: ContactLu, biens: readonly BienCandidat[]): BiensProposes {
  return { memePays: biensCorrespondants(c, biens, { memePays: true }), tousPays: biensCorrespondants(c, biens, { memePays: false }) };
}

async function doublonsDe(svc: SupabaseClient, c: ContactLu): Promise<FicheContact["doublons"]> {
  const lu = await lireContacts(svc, actifs);
  if (!lu.sql50 || videe(c)) return [];
  const autres = lu.lignes.map(contactLu).filter((x) => x.id !== c.id && !x.fusionne_dans && !videe(x));
  const ecartees = await paresEcartees(svc);
  const liste = autres.filter((x) => !ecartees.has(clePaire(c.id, x.id)));
  return trouverDoublons({ telephone: c.telephone, email: c.email, nom: c.nom, prenom: c.prenom }, liste).map((d) => ({ reference: d.reference, motifs: d.motifs }));
}

/**
 * Ouvre une fiche : ligne au journal AVANT tout dechiffrement (sans journal,
 * pas d'ouverture), premiere ouverture notee, historique, doublons,
 * conformite, biens qui correspondent, fusions encore annulables.
 */
export async function ouvrirFiche(svc: SupabaseClient, qui: string, ref: string, opts: { maintenant?: Date } = {}): Promise<Resultat<FicheContact>> {
  if (!estRefContact(ref)) return { ok: false, erreur: "reference" };
  const cible = await idDeReference(svc, ref);
  if (!cible.ok) return cible;
  if (!(await journaliser(svc, { qui, objet: "contact", action: "ouverture", cible_id: cible.id, cible_reference: cible.reference }))) return { ok: false, erreur: "journal" };
  const lu = await lireContacts(svc, (q) => q.eq("id", cible.id).limit(1));
  if (!lu.lignes.length) return { ok: false, erreur: lu.erreur ? "lecture" : "introuvable" };
  const cle = cleDisponible();
  const contact = contactLu(lu.lignes[0]);
  if (contact.fusionne_dans) {
    const { data } = await svc.from("crm_contacts").select("reference").eq("id", contact.fusionne_dans).maybeSingle();
    return { ok: false, erreur: "fusionne", garde: txt((data as Brut | null)?.reference) ?? undefined };
  }
  const maintenant = opts.maintenant ?? new Date();
  if (lu.sql50 && !contact.premiere_ouverture_le) {
    const { error } = await svc.from("crm_contacts").update({ premiere_ouverture_le: maintenant.toISOString() }).eq("id", contact.id).is("premiere_ouverture_le", null);
    if (error) console.error("[crm/contacts] premiere ouverture non notee", { code: error.code });
  }
  const [historique, conformite, biens, doublons, fusions] = await Promise.all([
    lu.sql50 ? chargerHistorique(svc, contact.id) : Promise.resolve([]),
    chargerConformite(svc, contact.id),
    lu.sql50 ? chargerBiens(svc) : Promise.resolve([]),
    cle ? doublonsDe(svc, contact) : Promise.resolve([]),
    lu.sql50 ? fusionsAnnulables(svc, contact.id, maintenant) : Promise.resolve([]),
  ]);
  const [importApimo, demandes] = await Promise.all([chargerImport(svc, contact.id), demandesDuContact(svc, contact.id)]);
  const nonLus: PartieNonLue[] = [];
  if (!historique) nonLus.push("historique");
  if (!conformite) nonLus.push("conformite");
  if (demandes.nonLu) nonLus.push("demandes");
  return {
    ok: true,
    valeur: {
      sql50: lu.sql50, sql53: lu.sql53, sql54: lu.sql54, cle, contact, historique: historique ?? [],
      conformite: { ...(conformite ?? { kyc: "aucun", piece_fichiers: 0, fin_conservation: null }), ...importApimo },
      demandes, biens: biensProposes(contact, biens), doublons, fusions, nonLus,
    },
  };
}

/** Import Apimo (SQL 57 et 59) : consentement a demander, import d'origine, reference Apimo, numero a verifier ; SQL absent : rien. */
async function chargerImport(svc: SupabaseClient, contactId: string): Promise<Pick<FicheContact["conformite"], "consentement_a_demander" | "importe" | "reference_apimo" | "telephone_a_verifier">> {
  let { data, error }: { data: unknown; error: { code?: string } | null } = await svc
    .from("crm_contacts")
    .select("consentement_a_demander,importe_le,import_lot_id,reference_apimo,telephone_a_verifier")
    .eq("id", contactId)
    .maybeSingle();
  // SQL 59 pas encore passe : sans reference Apimo ni numero a verifier.
  if (error && sqlAbsent(error)) ({ data, error } = await svc.from("crm_contacts").select("consentement_a_demander,importe_le,import_lot_id").eq("id", contactId).maybeSingle());
  if (error || !data) return {};
  const r = data as Brut;
  let importe: { le: string; numero: string | null } | null = null;
  if (txt(r.importe_le)) {
    const lot = estUuid(r.import_lot_id) ? await svc.from("crm_imports").select("numero").eq("id", r.import_lot_id).maybeSingle() : null;
    importe = { le: String(r.importe_le), numero: txt((lot?.data as Brut | null)?.numero) };
  }
  return {
    consentement_a_demander: r.consentement_a_demander === true,
    importe,
    ...("reference_apimo" in r ? { reference_apimo: txt(r.reference_apimo), telephone_a_verifier: r.telephone_a_verifier === true } : {}),
  };
}

async function fusionsAnnulables(svc: SupabaseClient, gardeId: string, maintenant: Date): Promise<FicheContact["fusions"]> {
  const { data, error } = await svc.from("crm_fusions").select("id,absorbe_id,annulable_jusqu,annulee_le").eq("garde_id", gardeId).is("annulee_le", null).limit(50);
  if (error || !data) return [];
  const encore = (data as Brut[]).filter((f) => !f.annulee_le && new Date(String(f.annulable_jusqu)).getTime() > maintenant.getTime());
  if (!encore.length) return [];
  const { data: refs } = await svc.from("crm_contacts").select("id,reference").in("id", encore.map((f) => String(f.absorbe_id)));
  const parId = new Map(((refs as Brut[] | null) ?? []).map((r) => [String(r.id), String(r.reference)]));
  return encore.map((f) => ({ id: String(f.id), absorbe_reference: parId.get(String(f.absorbe_id)) ?? null, annulable_jusqu: String(f.annulable_jusqu) }));
}

/** Contact a modifier : journal d'ouverture d'abord, comme la fiche. */
export async function ouvrirPourModifier(svc: SupabaseClient, qui: string, ref: string): Promise<Resultat<{ sql50: boolean; sql53: boolean; sql54: boolean; cle: boolean; contact: ContactLu }>> {
  const cible = await idDeReference(svc, ref);
  if (!cible.ok) return cible;
  if (!(await journaliser(svc, { qui, objet: "contact", action: "ouverture", cible_id: cible.id, cible_reference: cible.reference }))) return { ok: false, erreur: "journal" };
  const lu = await lireContacts(svc, (q) => q.eq("id", cible.id).limit(1));
  if (!lu.lignes.length) return { ok: false, erreur: lu.erreur ? "lecture" : "introuvable" };
  const contact = contactLu(lu.lignes[0]);
  if (contact.fusionne_dans) return { ok: false, erreur: "fusionne" };
  // Une valeur illisible (cle absente ou changee) serait effacee a l'enregistrement : refus.
  if (contact.illisibles.length) return { ok: false, erreur: "illisible" };
  return { ok: true, valeur: { sql50: lu.sql50, sql53: lu.sql53, sql54: lu.sql54, cle: cleDisponible(), contact } };
}

// ---------------------------------------------------------------------------
// Creation et modification
// ---------------------------------------------------------------------------

export type SaisieComplete = SaisieContact & {
  roles?: string[];
  projet?: string | null;
  types_bien?: string[];
  communes?: string[];
  chambres_min?: number | null;
  budget_min?: number | null;
  budget_max?: number | null;
  options_bien?: string[];
  prochaine_action?: string | null;
  prochaine_action_le?: string | null;
  consentement_offres?: boolean | null;
  reference_externe?: string | null;
  charge_par?: string | null;
  // Contact complet (SQL 53 et 54) : absents = inchanges.
  adresse4?: Adresse;
  vend_types_bien?: string[];
  vend_commune?: string | null;
  vend_prix?: number | null;
  fiche?: FicheComplete;
};

const NOMS_COMMUNES = new Set(LU_COMMUNES.map((c) => c.name));
export const estCommune = (v: unknown): v is string => typeof v === "string" && NOMS_COMMUNES.has(v);

const tousDans = <C extends string>(l: readonly { code: C }[], v: unknown): v is C[] => Array.isArray(v) && v.every((x) => l.some((e) => e.code === x));
const montantValide = (v: unknown) => v === null || v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e12);

/** Validation complete (listes fermees, longueurs, bornes). Aucune donnee en sortie d'erreur. */
export function validerSaisie(s: SaisieComplete): Resultat<SaisieComplete> {
  const base = validerContact(s);
  if (!base.ok) return base;
  if (s.roles !== undefined && (!tousDans(ROLES_CONTACT, s.roles) || s.roles.length > ROLES_CONTACT.length)) return { ok: false, erreur: "roles" };
  if (s.projet !== undefined && s.projet !== null && !estDans(PROJETS, s.projet)) return { ok: false, erreur: "projet" };
  if (s.types_bien !== undefined && !tousDans(TYPES_BIEN_RECHERCHE, s.types_bien)) return { ok: false, erreur: "types_bien" };
  if (s.options_bien !== undefined && !tousDans(OPTIONS_BIEN, s.options_bien)) return { ok: false, erreur: "options_bien" };
  if (s.communes !== undefined && (!Array.isArray(s.communes) || s.communes.length > 30 || !s.communes.every(estCommune))) return { ok: false, erreur: "communes" };
  if (s.chambres_min !== undefined && s.chambres_min !== null && (!Number.isInteger(s.chambres_min) || s.chambres_min < 0 || s.chambres_min > 20)) return { ok: false, erreur: "chambres_min" };
  if (!montantValide(s.budget_min) || !montantValide(s.budget_max)) return { ok: false, erreur: "budget" };
  if (typeof s.budget_min === "number" && typeof s.budget_max === "number" && s.budget_min > s.budget_max) return { ok: false, erreur: "budget" };
  if (s.prochaine_action !== undefined && s.prochaine_action !== null && (typeof s.prochaine_action !== "string" || s.prochaine_action.length > 300)) return { ok: false, erreur: "prochaine_action" };
  if (s.prochaine_action_le !== undefined && s.prochaine_action_le !== null && Number.isNaN(new Date(String(s.prochaine_action_le)).getTime())) return { ok: false, erreur: "prochaine_action_le" };
  if (s.reference_externe !== undefined && s.reference_externe !== null && s.reference_externe !== "" && !/^[A-Za-z0-9][A-Za-z0-9_./-]{0,59}$/.test(s.reference_externe)) return { ok: false, erreur: "reference_externe" };
  if (s.charge_par !== undefined && s.charge_par !== null && (typeof s.charge_par !== "string" || s.charge_par.length > 80)) return { ok: false, erreur: "charge_par" };
  if (s.adresse4 !== undefined) {
    const e = validerAdresse(s.adresse4);
    if (e) return { ok: false, erreur: e };
  }
  if (s.vend_types_bien !== undefined && !tousDans(TYPES_BIEN_RECHERCHE, s.vend_types_bien)) return { ok: false, erreur: "types_bien" };
  if (s.vend_commune !== undefined && s.vend_commune !== null && !estCommune(s.vend_commune)) return { ok: false, erreur: "communes" };
  if (!montantValide(s.vend_prix)) return { ok: false, erreur: "budget" };
  if (s.fiche !== undefined) {
    const e = validerFiche(s.fiche);
    if (e) return { ok: false, erreur: e };
  }
  return { ok: true, valeur: s };
}

const vide = (v: string | null | undefined) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** consentement : absent, la colonne n'est pas touchee ; oui ou non, date du jour ; null (a demander), sans date. */
function colonnes2B(s: SaisieComplete, consentement: boolean | null | undefined, aujourdhui: string): Brut {
  // Contact complet : un bloc masque par le role est vide a l'enregistrement
  // (sans role du tout, la recherche saisie est gardee, comme avant).
  const roles = s.roles ?? [];
  const garde = !roles.length || cherche(roles);
  const out: Brut = {
    roles,
    projet: garde ? (s.projet ?? null) : null,
    types_bien: garde ? (s.types_bien ?? []) : [],
    communes: garde ? (s.communes ?? []) : [],
    chambres_min: garde ? (s.chambres_min ?? null) : null,
    budget_min: garde ? (s.budget_min ?? null) : null,
    budget_max: garde ? (s.budget_max ?? null) : null,
    options_bien: garde ? (s.options_bien ?? []) : [],
    prochaine_action: vide(s.prochaine_action),
    prochaine_action_le: vide(s.prochaine_action) ? (s.prochaine_action_le ?? null) : null,
    reference_externe: vide(s.reference_externe),
    charge_par: vide(s.charge_par),
  };
  if (consentement !== undefined) {
    out.consentement_offres = consentement;
    out.consentement_le = consentement === null ? null : aujourdhui;
  }
  return out;
}

const motAccord = (v: boolean | null) => (v === null ? "a_demander" : v ? "oui" : "non");

/** Adresse desinscrite sur le site ? null : reponse impossible a lire. */
async function adresseRefusee(svc: SupabaseClient, email: string): Promise<boolean | null> {
  const p = await lirePreference(svc, email);
  return p === "illisible" ? null : p.desinscrit;
}

/**
 * Cree (sans reference) ou modifie (avec reference) un contact. Creation :
 * creerContact (doublon par telephone ou e-mail refuse sauf `forcer`).
 * Modification : preparerContact (empreintes recalculees). Journal :
 * creation ou modification. Tout part en UNE ecriture (I172) : jamais une
 * fiche a moitie enregistree.
 * Accord (IA29, G5, G3) : absent de la saisie, il ne change pas ; un refus ne
 * devient autre chose que sur confirmation (accordConfirme) ; une adresse
 * desinscrite du site ne recoit jamais un « oui » ; chaque changement est au
 * journal AVANT d'etre ecrit.
 */
export async function enregistrerContact(
  svc: SupabaseClient,
  qui: string,
  saisie: SaisieComplete,
  opts: {
    reference?: string | null;
    forcer?: boolean;
    maintenant?: Date;
    /** L'administrateur confirme qu'une personne qui avait refuse a change d'avis. */
    accordConfirme?: boolean;
    /** Import Apimo : doublons deja cherches, colonnes techniques a la creation, adresses desinscrites deja lues, journal tenu par l'import (une ligne de nombres). */
    import?: { colonnes: Record<string, unknown>; garderTelephone?: boolean; desinscrits?: ((email: string) => boolean) | null };
  } = {},
): Promise<Resultat<{ reference: string; sql50: boolean; sql53?: boolean; sql54?: boolean; id?: string }>> {
  const v = validerSaisie(saisie);
  if (!v.ok) return v;
  const aujourdhui = luxembourgIsoDate(opts.maintenant ?? new Date());
  // Contact complet : telephone au format international (+352...), adresse
  // sur une ligne recomposee depuis les 4 champs, fiche nettoyee (champs
  // masques retires), valeurs reprises dans les anciennes colonnes (documents).
  const tel = vide(saisie.telephone);
  const adresse4 = saisie.adresse4
    ? { rue: vide(saisie.adresse4.rue), code_postal: saisie.adresse4.pays === "LU" ? (codePostalLu(saisie.adresse4.code_postal) ?? vide(saisie.adresse4.code_postal)) : vide(saisie.adresse4.code_postal), ville: vide(saisie.adresse4.ville), pays: vide(saisie.adresse4.pays) }
    : undefined;
  const fiche = saisie.fiche !== undefined ? nettoyerFiche(saisie.fiche, saisie.type_contact, saisie.roles ?? []) : undefined;
  const perso = {
    type_contact: saisie.type_contact,
    nom: vide(saisie.nom),
    prenom: vide(saisie.prenom),
    // Import : numero « a verifier » garde tel quel (jamais transforme sans le dire).
    telephone: tel ? (opts.import?.garderTelephone ? tel : (normaliserTelephone(tel) ?? tel)) : null,
    email: vide(saisie.email),
    // Adresse en 4 champs vide : l'ancienne adresse sur une ligne est gardee.
    adresse: adresse4 && (adresse4.rue || adresse4.code_postal || adresse4.ville) ? adresseEnLigne(adresse4, (c) => nomPays(c, "fr")) : vide(saisie.adresse),
    langue: saisie.langue ?? "fr",
    source: saisie.source ?? null,
    // Anciennes colonnes (ecrans de conformite) : ecrites seulement quand la
    // fiche porte la valeur, jamais effacees par une fiche vide.
    ...(fiche?.date_naissance ? { date_naissance: fiche.date_naissance } : {}),
    ...(fiche?.ville_naissance || fiche?.pays_naissance ? { lieu_naissance: [fiche.ville_naissance, fiche.pays_naissance ? nomPays(fiche.pays_naissance, "fr") : null].filter(Boolean).join(", ") } : {}),
    ...(fiche?.nationalites?.length ? { nationalite: fiche.nationalites.map((n) => nomPays(n, "fr")).join(", ") } : {}),
  };
  // Contact complet (SQL 53 et 54) : absent de la saisie, inchange.
  const roles = saisie.roles ?? [];
  const l53: Brut = {};
  if (adresse4) Object.assign(l53, { adresse_rue: adresse4.rue, adresse_code_postal: adresse4.code_postal, adresse_ville: adresse4.ville, adresse_pays: adresse4.pays });
  if (saisie.vend_types_bien !== undefined) {
    const garde = vend(roles);
    Object.assign(l53, { vend_types_bien: garde ? saisie.vend_types_bien : [], vend_commune: garde ? (saisie.vend_commune ?? null) : null, vend_prix: garde ? (saisie.vend_prix ?? null) : null });
  }
  /** Colonnes par SQL, chiffrees : ecrites ensemble, ou une a une si un SQL n'est pas encore passe. */
  const parties = (consentement: boolean | null | undefined): { p50: Brut; p53: Brut; p54: Brut; p57: Brut } | null => {
    try {
      return {
        p50: sceller("crm_contacts", colonnes2B(saisie, consentement, aujourdhui)),
        p53: sceller("crm_contacts", l53),
        p54: sceller("crm_contacts", fiche ? { fiche_complete: JSON.stringify(fiche) } : ({} as Brut)),
        // Import Apimo (SQL 57) : une reponse notee retire « consentement a demander ».
        p57: typeof consentement === "boolean" ? { consentement_a_demander: false } : {},
      };
    } catch {
      return null;
    }
  };
  /** SQL absent : chaque partie a part, celles que la base ne connait pas sont ignorees. null : echec. */
  const aPart = async (cible: string, p: { p50: Brut; p53: Brut; p54: Brut; p57: Brut }): Promise<{ sql50: boolean; sql53: boolean; sql54: boolean } | null> => {
    const vus: boolean[] = [];
    for (const ligne of [p.p50, p.p53, p.p54, p.p57]) {
      const { error } = Object.keys(ligne).length ? await svc.from("crm_contacts").update(ligne).eq("id", cible) : { error: null };
      if (error && !sqlAbsent(error)) return null;
      vus.push(!error);
    }
    return { sql50: vus[0], sql53: vus[1], sql54: vus[2] };
  };
  let id: string;
  let reference: string;
  let sql = { sql50: true, sql53: true, sql54: true };
  // Charge du contact : liste fermee (Julien Brebion, Frederic Mannis) ;
  // une ancienne valeur libre reste acceptee tant qu'elle ne change pas.
  const charge = vide(saisie.charge_par);
  const chargeLibre = !!charge && !(PERSONNES_MAPA as readonly string[]).includes(charge);
  if (!opts.reference) {
    if (chargeLibre) return { ok: false, erreur: "charge_par" };
    if (!cleDisponible()) return { ok: false, erreur: "cle_absente" };
    // Adresse desinscrite du site : la fiche nait en refus (G3, F7).
    let accord = saisie.consentement_offres;
    if (perso.email) {
      const refus = opts.import ? (opts.import.desinscrits?.(perso.email) ?? false) : await adresseRefusee(svc, perso.email);
      if (refus === null && accord === true) return { ok: false, erreur: "lecture" };
      if (refus) accord = false;
    }
    const p = parties(accord);
    if (!p) return { ok: false, erreur: "cle_absente" };
    const technique = opts.import?.colonnes ?? {};
    const creer = (colonnes: Brut) => creerContact(svc, perso, opts.import ? { forcer: true, dejaVerifie: true, colonnesEnPlus: colonnes } : { forcer: opts.forcer === true, colonnesEnPlus: colonnes });
    let r = await creer({ ...technique, ...p.p50, ...p.p53, ...p.p54, ...p.p57 });
    const incomplete = !r.ok && sqlAbsent({ code: r.erreur });
    if (incomplete) r = await creer(technique);
    if (!r.ok) {
      if (r.erreur.startsWith("doublon:")) return { ok: false, erreur: "doublon", doublons: r.erreur.slice(8).split(",").filter(estRefContact) };
      return { ok: false, erreur: r.erreur === "cle_absente" ? "cle_absente" : r.erreur === "lecture" ? "lecture" : "ecriture" };
    }
    id = r.valeur.id;
    reference = r.valeur.reference;
    if (incomplete) {
      const s = await aPart(id, p);
      if (!s) return { ok: false, erreur: "ecriture" };
      sql = s;
    }
    if (!opts.import && !(await journaliser(svc, { qui, objet: "contact", action: "creation", cible_id: id, cible_reference: reference, detail: typeof accord === "boolean" ? `consentement:a_demander>${motAccord(accord)}` : undefined }))) console.error("[crm/contacts] journal indisponible apres enregistrement");
  } else {
    const cible = await idDeReference(svc, opts.reference);
    if (!cible.ok) return cible;
    id = cible.id;
    reference = cible.reference;
    const { data, error: el } = await svc.from("crm_contacts").select("consentement_offres,charge_par,empreinte_telephone,empreinte_email").eq("id", id).maybeSingle();
    // Ancien accord illisible : rien n'est enregistre (un refus pourrait etre efface).
    if (el && !sqlAbsent(el)) return { ok: false, erreur: "lecture" };
    const avant = (data as Brut | null) ?? {};
    if (chargeLibre && charge !== txt(avant.charge_par)) return { ok: false, erreur: "charge_par" };
    let ligne: Brut;
    try {
      ligne = preparerContact(perso);
    } catch {
      return { ok: false, erreur: "cle_absente" };
    }
    const ancien = typeof avant.consentement_offres === "boolean" ? avant.consentement_offres : null;
    let accord = saisie.consentement_offres === ancien ? undefined : saisie.consentement_offres;
    if (accord !== undefined && ancien === false && !opts.accordConfirme) return { ok: false, erreur: "accord_a_confirmer" };
    if (perso.email && (accord === true || (ligne.empreinte_email ?? null) !== (avant.empreinte_email ?? null))) {
      const refus = await adresseRefusee(svc, perso.email);
      if (refus === null && (accord === undefined ? ancien : accord) === true) return { ok: false, erreur: "lecture" };
      if (refus && accord === true) return { ok: false, erreur: "adresse_desinscrite" };
      if (refus) accord = ancien === false ? undefined : false;
    }
    const p = parties(accord);
    if (!p) return { ok: false, erreur: "cle_absente" };
    if (!(await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: id, cible_reference: reference, detail: accord === undefined ? undefined : `consentement:${motAccord(ancien)}>${motAccord(accord)}` }))) return { ok: false, erreur: "journal" };
    // Import Apimo complet (SQL 59) : une fiche enregistree a la main garde sa langue (plus jamais
    // corrigee par un import) ; un numero change a la main n'est plus « a verifier ».
    const p59: Brut = { langue_a_corriger: false };
    if ((ligne.empreinte_telephone ?? null) !== (avant.empreinte_telephone ?? null)) p59.telephone_a_verifier = false;
    const { error } = await svc.from("crm_contacts").update({ ...ligne, ...p.p50, ...p.p53, ...p.p54, ...p.p57, ...p59 }).eq("id", id);
    if (error && !sqlAbsent(error)) return { ok: false, erreur: "ecriture" };
    if (error) {
      const base = await svc.from("crm_contacts").update(ligne).eq("id", id);
      const s = base.error ? null : await aPart(id, p);
      const marques = await svc.from("crm_contacts").update(p59).eq("id", id);
      if (!s || (marques.error && !sqlAbsent(marques.error))) return { ok: false, erreur: "ecriture" };
      sql = s;
    }
  }
  return { ok: true, valeur: { reference, sql50: sql.sql50, sql53: Object.keys(l53).length ? sql.sql53 : undefined, sql54: fiche ? sql.sql54 : undefined, id } };
}

// ---------------------------------------------------------------------------
// Historique, prochaine action, bien propose
// ---------------------------------------------------------------------------

/** Types d'echange saisis a la main (fusion et reprise : ecrits par le site seulement). */
export const TYPES_ECHANGE_SAISIS = TYPES_ECHANGE.filter((t) => t.code !== "fusion" && t.code !== "reprise");

async function ecrireHistorique(svc: SupabaseClient, ligne: { contact_id: string; type_echange: TypeEchange; texte: string | null; par: string; le?: string }): Promise<{ id: string } | null> {
  const scellee = sceller("crm_historique", { ...ligne, texte: ligne.texte });
  const { data, error } = await svc.from("crm_historique").insert(scellee).select("id").single();
  if (error || !data) {
    console.error("[crm/contacts] historique non ecrit", { code: error?.code });
    return null;
  }
  return { id: String((data as Brut).id) };
}

/** Date du dernier echange ; l'echange est deja ecrit, un echec est journalise. */
async function noterDernierEchange(svc: SupabaseClient, id: string, le: string): Promise<void> {
  const { error } = await svc.from("crm_contacts").update({ dernier_echange_le: le }).eq("id", id);
  if (error) console.error("[crm/contacts] dernier echange non note", { code: error.code });
}

/**
 * Import Apimo (15 dec. 2026) : note d'import dans l'historique (texte
 * chiffre), sans toucher au dernier echange ni au journal (l'import tient
 * une seule ligne de nombres). Renvoie l'identifiant de la ligne.
 */
export async function ajouterNoteImport(svc: SupabaseClient, qui: string, contactId: string, texte: string, le?: string): Promise<string | null> {
  if (!estUuid(contactId) || !texte.trim()) return null;
  const h = await ecrireHistorique(svc, { contact_id: contactId, type_echange: "note", texte: texte.slice(0, 2000), par: qui, le });
  return h?.id ?? null;
}

export async function ajouterEchange(svc: SupabaseClient, qui: string, ref: string, type: string, texte: string | null, opts: { maintenant?: Date } = {}): Promise<Resultat<true>> {
  if (!estDans(TYPES_ECHANGE_SAISIS, type)) return { ok: false, erreur: "type" };
  if (texte !== null && (typeof texte !== "string" || texte.length > 2000)) return { ok: false, erreur: "texte" };
  if (!cleDisponible()) return { ok: false, erreur: "cle_absente" };
  const cible = await idDeReference(svc, ref);
  if (!cible.ok) return cible;
  const le = (opts.maintenant ?? new Date()).toISOString();
  const h = await ecrireHistorique(svc, { contact_id: cible.id, type_echange: type, texte: vide(texte), par: qui, le });
  if (!h) return { ok: false, erreur: "ecriture" };
  await noterDernierEchange(svc, cible.id, le);
  await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: cible.id, cible_reference: cible.reference, detail: `echange:${type}` });
  return { ok: true, valeur: true };
}

export async function definirProchaineAction(svc: SupabaseClient, qui: string, ref: string, texte: string, le: string | null): Promise<Resultat<true>> {
  const propre = vide(texte);
  if (!propre || propre.length > 300) return { ok: false, erreur: "texte" };
  if (le !== null && Number.isNaN(new Date(le).getTime())) return { ok: false, erreur: "date" };
  const cible = await idDeReference(svc, ref);
  if (!cible.ok) return cible;
  let ligne: Brut;
  try {
    ligne = sceller("crm_contacts", { prochaine_action: propre, prochaine_action_le: le });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  const { error } = await svc.from("crm_contacts").update(ligne).eq("id", cible.id);
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql50" : "ecriture" };
  await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: cible.id, cible_reference: cible.reference, detail: "prochaine_action" });
  return { ok: true, valeur: true };
}

/** « Marquer comme fait » : ligne action_faite (texte rechiffre pour l'historique), prochaine action videe. */
export async function marquerFait(svc: SupabaseClient, qui: string, ref: string, opts: { maintenant?: Date } = {}): Promise<Resultat<true>> {
  const cible = await idDeReference(svc, ref);
  if (!cible.ok) return cible;
  const { data, error } = await svc.from("crm_contacts").select("id,prochaine_action").eq("id", cible.id).maybeSingle();
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql50" : "lecture" };
  if (!data) return { ok: false, erreur: "introuvable" };
  if (!cleDisponible()) return { ok: false, erreur: "cle_absente" };
  const texte = txt((ouvrir("crm_contacts", data as Brut) as Brut).prochaine_action);
  const le = (opts.maintenant ?? new Date()).toISOString();
  const h = await ecrireHistorique(svc, { contact_id: cible.id, type_echange: "action_faite", texte, par: qui, le });
  if (!h) return { ok: false, erreur: "ecriture" };
  const { error: e2 } = await svc.from("crm_contacts").update({ prochaine_action: null, prochaine_action_le: null, dernier_echange_le: le }).eq("id", cible.id);
  if (e2) return { ok: false, erreur: "ecriture" };
  await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: cible.id, cible_reference: cible.reference, detail: "action_faite" });
  return { ok: true, valeur: true };
}

/** Bien propose : ligne d'historique (texte fourni par l'appelant, deja traduit). */
export async function proposerBien(svc: SupabaseClient, qui: string, ref: string, bienRef: string, texte: string): Promise<Resultat<true>> {
  if (!estRefBien(bienRef)) return { ok: false, erreur: "bien" };
  if (!cleDisponible()) return { ok: false, erreur: "cle_absente" };
  const cible = await idDeReference(svc, ref);
  if (!cible.ok) return cible;
  const { data: bien, error: eb } = await svc.from("properties").select("id").eq("reference", bienRef).maybeSingle();
  if (eb) return { ok: false, erreur: "lecture" };
  if (!bien) return { ok: false, erreur: "bien" };
  const le = new Date().toISOString();
  const h = await ecrireHistorique(svc, { contact_id: cible.id, type_echange: "note", texte: texte.slice(0, 300), par: qui, le });
  if (!h) return { ok: false, erreur: "ecriture" };
  await noterDernierEchange(svc, cible.id, le);
  await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: cible.id, cible_reference: cible.reference, detail: `bien_propose:${bienRef}` });
  return { ok: true, valeur: true };
}

// ---------------------------------------------------------------------------
// Doublons : comparaison, ecart, fusion, annulation
// ---------------------------------------------------------------------------

export type Comparaison = { sql50: boolean; cle: boolean; a: ContactLu; b: ContactLu; motifs: MotifDoublon[]; ecartee: boolean };

/** Deux fiches cote a cote : une ouverture journalisee par fiche (sans journal, rien). Fiche A : la plus ancienne. */
export async function chargerComparaison(svc: SupabaseClient, qui: string, refA: string, refB: string): Promise<Resultat<Comparaison>> {
  if (!estRefContact(refA) || !estRefContact(refB) || refA === refB) return { ok: false, erreur: "reference" };
  const x = await idDeReference(svc, refA);
  const y = await idDeReference(svc, refB);
  if (!x.ok) return x;
  if (!y.ok) return y;
  for (const c of [x, y]) {
    if (!(await journaliser(svc, { qui, objet: "contact", action: "ouverture", cible_id: c.id, cible_reference: c.reference, detail: "comparaison" }))) return { ok: false, erreur: "journal" };
  }
  const lu = await lireContacts(svc, (q) => q.in("id", [x.id, y.id]).limit(2));
  const parId = new Map(lu.lignes.map((l) => [String(l.id), contactLu(l)]));
  let a = parId.get(x.id);
  let b = parId.get(y.id);
  if (!a || !b) return { ok: false, erreur: lu.erreur ? "lecture" : "introuvable" };
  if (a.fusionne_dans || b.fusionne_dans) return { ok: false, erreur: "deja_fusionne" };
  if (String(b.cree_le ?? "") < String(a.cree_le ?? "")) [a, b] = [b, a];
  const cle = cleDisponible();
  const motifs = cle ? (trouverDoublons({ telephone: a.telephone, email: a.email, nom: a.nom, prenom: a.prenom }, [b])[0]?.motifs ?? []) : [];
  const ecartee = lu.sql50 ? (await paresEcartees(svc)).has(clePaire(a.id, b.id)) : false;
  return { ok: true, valeur: { sql50: lu.sql50, cle, a, b, motifs, ecartee } };
}

export async function ecarterDoublon(svc: SupabaseClient, qui: string, refA: string, refB: string): Promise<Resultat<true>> {
  if (!estRefContact(refA) || !estRefContact(refB) || refA === refB) return { ok: false, erreur: "reference" };
  const x = await idDeReference(svc, refA);
  const y = await idDeReference(svc, refB);
  if (!x.ok) return x;
  if (!y.ok) return y;
  const { error } = await svc.from("crm_doublons_ecartes").insert({ ...paireRangee(x.id, y.id), par: qui });
  if (error && error.code !== "23505") return { ok: false, erreur: sqlAbsent(error) ? "sql50" : "ecriture" };
  await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: x.id, cible_reference: x.reference, detail: `doublon_ecarte:${y.reference}` });
  return { ok: true, valeur: true };
}

/** Tout ce qu'une fiche porte et qu'une fusion pouvait perdre (audit I156). */
export const CHAMPS_FUSION = ["nom", "prenom", "telephone", "email", "adresse", "roles", "recherche", "budget", "vend", "fiche", "action", "charge", "consentement", "langue", "source", "reference_externe"] as const;
export type ChampFusion = (typeof CHAMPS_FUSION)[number];
export const COLONNES_FUSION: Record<ChampFusion, string[]> = {
  nom: ["nom"],
  prenom: ["prenom"],
  telephone: ["telephone", "empreinte_telephone"],
  email: ["email", "empreinte_email"],
  adresse: ["adresse", "adresse_rue", "adresse_code_postal", "adresse_ville", "adresse_pays"],
  roles: ["roles"],
  recherche: ["projet", "types_bien", "communes", "chambres_min", "options_bien"],
  budget: ["budget_min", "budget_max"],
  vend: ["vend_types_bien", "vend_commune", "vend_prix"],
  // Fiche complete : reunie champ par champ (ficheReunie), jamais copiee en bloc.
  fiche: [],
  action: ["prochaine_action", "prochaine_action_le"],
  charge: ["charge_par"],
  consentement: ["consentement_offres", "consentement_le"],
  langue: ["langue"],
  source: ["source"],
  reference_externe: ["reference_externe"],
};
/** Anciennes colonnes de conformite et marque « client » : completees si la fiche gardee ne les a pas. */
const COLONNES_COMPLETEES = ["date_naissance", "lieu_naissance", "nationalite"];
const COLONNES_CLIENT = ["client_mapa", "client_mapa_le", "client_mapa_par"];
export type ChoixFusion = Partial<Record<ChampFusion, "a" | "b">>;

export function choixValide(v: unknown): v is ChoixFusion {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  return Object.entries(v as Brut).every(([k, x]) => (CHAMPS_FUSION as readonly string[]).includes(k) && (x === "a" || x === "b"));
}

/** Valeur lisible d'un champ (pour la ligne d'historique de la fusion, chiffree). */
function valeurLisible(c: ContactLu, champ: ChampFusion): string {
  switch (champ) {
    case "roles": return c.roles.join(", ");
    case "recherche": return [c.projet, ...c.types_bien, ...c.communes, c.chambres_min !== null ? `${c.chambres_min}+` : null, ...c.options_bien].filter(Boolean).join(", ");
    case "budget": return [c.budget_min, c.budget_max].map((x) => (x === null ? "" : String(x))).join(" - ").replace(/^ - $/, "");
    case "consentement": return c.consentement_offres === null ? "" : `${c.consentement_offres ? "oui" : "non"}${c.consentement_le ? ` ${c.consentement_le}` : ""}`;
    case "adresse": return (c.adresse4.rue || c.adresse4.ville ? adresseEnLigne(c.adresse4, (p) => nomPays(p, "fr")) : c.adresse) ?? "";
    case "vend": return [...c.vend_types_bien, c.vend_commune, c.vend_prix].filter((x) => x !== null).join(", ");
    case "action": return [c.prochaine_action, c.prochaine_action ? c.prochaine_action_le : null].filter(Boolean).join(", ");
    case "charge": return c.charge_par ?? "";
    // Comparee champ par champ (ficheReunie).
    case "fiche": return "";
    default: return String((c as unknown as Brut)[champ] ?? "");
  }
}

/** Texte d'historique de 2 000 caracteres au plus : autant de lignes que necessaire, aucune valeur perdue. */
function enLignes(titre: string, valeurs: readonly string[]): string[] {
  const out = [titre.slice(0, 2000)];
  for (const v of valeurs) {
    for (let i = 0; i < v.length; i += 1900) {
      const m = v.slice(i, i + 1900);
      if (out[out.length - 1].length + 1 + m.length > 2000) out.push(m);
      else out[out.length - 1] += `\n${m}`;
    }
  }
  return out;
}

type LigneFusion = { id: string; garde_id: string; absorbe_id: string; avant_garde: Brut; avant_absorbe: Brut; parties_deplacees: string[]; historique_deplace: string[]; annulee_le: string | null; annulable_jusqu: string };

/** Remise en etat des deux fiches, des parties et de l'historique depuis l'instantane. */
async function restaurer(svc: SupabaseClient, f: LigneFusion): Promise<boolean> {
  const sansFixes = (r: Brut) => Object.fromEntries(Object.entries(r).filter(([k]) => !COLONNES_FIXES.has(k) && k !== "illisibles"));
  const r1 = await svc.from("crm_contacts").update(sansFixes(f.avant_absorbe)).eq("id", f.absorbe_id);
  const r2 = await svc.from("crm_contacts").update(sansFixes(f.avant_garde)).eq("id", f.garde_id);
  let ok = !r1.error && !r2.error;
  if (f.parties_deplacees.length) {
    const p1 = await svc.from("crm_parties").update({ contact_id: f.absorbe_id }).in("id", f.parties_deplacees).eq("contact_id", f.garde_id);
    const p2 = await svc.from("crm_parties").update({ societe_representee_id: f.absorbe_id }).in("id", f.parties_deplacees).eq("societe_representee_id", f.garde_id);
    ok = ok && !p1.error && !p2.error;
  }
  for (let i = 0; i < f.historique_deplace.length; i += 100) {
    const h = await svc.from("crm_historique").update({ contact_id: f.absorbe_id }).in("id", f.historique_deplace.slice(i, i + 100));
    ok = ok && !h.error;
  }
  return ok;
}

/**
 * Fusion de la fiche absorbee dans la fiche gardee, valeurs choisies ligne
 * par ligne. Instantane des deux lignes (valeurs chiffrees copiees telles
 * quelles) dans crm_fusions, parties et historique rattaches, fiche absorbee
 * marquee, valeurs non retenues gardees dans l'historique (chiffrees).
 * Un refus des envois gagne toujours, quel que soit le choix.
 * En cas d'echec en cours de route : remise en etat immediate ; si elle
 * echoue aussi, la fusion reste annulable (fusion_partielle).
 */
export async function fusionner(
  svc: SupabaseClient,
  qui: string,
  refGarde: string,
  refAbsorbe: string,
  choix: ChoixFusion,
  libelles: Record<ChampFusion, string> & { titre: string },
  opts: { maintenant?: Date } = {},
): Promise<Resultat<{ fusionId: string; garde: string }>> {
  if (!estRefContact(refGarde) || !estRefContact(refAbsorbe) || refGarde === refAbsorbe) return { ok: false, erreur: "reference" };
  if (!choixValide(choix)) return { ok: false, erreur: "choix" };
  if (!cleDisponible()) return { ok: false, erreur: "cle_absente" };
  const g = await idDeReference(svc, refGarde);
  const a = await idDeReference(svc, refAbsorbe);
  if (!g.ok) return g;
  if (!a.ok) return a;
  const { data: lignes, error } = await svc.from("crm_contacts").select("*").in("id", [g.id, a.id]);
  if (error) return { ok: false, erreur: "lecture" };
  if (!lignes || lignes.length !== 2) return { ok: false, erreur: "introuvable" };
  const brutG = (lignes as Brut[]).find((l) => String(l.id) === g.id)!;
  const brutA = (lignes as Brut[]).find((l) => String(l.id) === a.id)!;
  if (!("fusionne_dans" in brutG)) return { ok: false, erreur: "sql50" };
  // Barriere IA (controle neutre du 15 dec. 2026) : la fiche piege ne se
  // fusionne jamais (ses valeurs chiffrees passeraient sur un vrai contact).
  if (estFichePiege(brutG) || estFichePiege(brutA)) {
    const { signalerPiege } = await import("@/lib/security/alertes-securite");
    await signalerPiege("piege_lu", "fusion_contacts");
    return { ok: false, erreur: "reference" };
  }
  if (brutG.fusionne_dans || brutA.fusionne_dans) return { ok: false, erreur: "deja_fusionne" };
  const cg = contactLu(brutG);
  const ca = contactLu(brutA);
  // Une valeur illisible serait perdue sans trace : pas de fusion.
  if (cg.illisibles.length || ca.illisibles.length) return { ok: false, erreur: "illisible" };

  // Fiche retenue pour chaque ligne. Un refus des envois gagne toujours (G3).
  const cote = (champ: ChampFusion): "a" | "b" => {
    if (champ === "consentement" && cg.consentement_offres !== ca.consentement_offres && (cg.consentement_offres === false || ca.consentement_offres === false)) return cg.consentement_offres === false ? "a" : "b";
    if (champ === "reference_externe" && !cg.reference_externe) return "b";
    return choix[champ] === "b" ? "b" : "a";
  };
  const memeType = cg.type_contact === ca.type_contact;
  const ficheB = memeType && cote("fiche") === "b";
  const reunie = memeType ? ficheReunie(ficheB ? ca.fiche : cg.fiche, ficheB ? cg.fiche : ca.fiche) : { fiche: cg.fiche, perdues: champsDeFiche(ca.fiche) };
  // Pays de l'indicatif : celui du telephone garde.
  const pays = (cote("telephone") === "b" ? ca : cg).fiche.telephone_pays;
  const fiche: FicheComplete = { ...reunie.fiche };
  if (pays) fiche.telephone_pays = pays;
  else delete fiche.telephone_pays;

  // Parties a rattacher ; conflits refuses avant toute ecriture.
  const { data: pc, error: ep } = await svc.from("crm_parties").select("id,affaire_id,role,contact_id,societe_representee_id").in("contact_id", [g.id, a.id]);
  const { data: ps, error: es } = await svc.from("crm_parties").select("id,affaire_id,role,contact_id,societe_representee_id").eq("societe_representee_id", a.id);
  if (ep || es) return { ok: false, erreur: "lecture" };
  const parties = [...((pc as Brut[] | null) ?? []), ...((ps as Brut[] | null) ?? [])];
  const deGarde = parties.filter((p) => p.contact_id === g.id);
  const versContact = parties.filter((p) => p.contact_id === a.id);
  const versSociete = parties.filter((p) => p.societe_representee_id === a.id);
  const conflit =
    versContact.some((p) => p.societe_representee_id === g.id || deGarde.some((x) => x.affaire_id === p.affaire_id && x.role === p.role)) ||
    versSociete.some((p) => p.contact_id === g.id);
  if (conflit) return { ok: false, erreur: "parties_conflit" };
  const partiesIds = [...new Set([...versContact, ...versSociete].map((p) => String(p.id)))];

  const { data: hs, error: eh } = await toutesPages((de, x) => svc.from("crm_historique").select("id").eq("contact_id", a.id).order("id", { ascending: true }).range(de, x));
  if (eh) return { ok: false, erreur: sqlAbsent(eh) ? "sql50" : "lecture" };
  const historiqueIds = hs.map((h) => String(h.id));

  if (!(await journaliser(svc, { qui, objet: "contact", action: "fusion", cible_id: g.id, cible_reference: g.reference, detail: `absorbe:${a.reference}` }))) return { ok: false, erreur: "journal" };

  const { data: fu, error: ef } = await svc
    .from("crm_fusions")
    .insert({ garde_id: g.id, absorbe_id: a.id, avant_garde: brutG, avant_absorbe: brutA, parties_deplacees: partiesIds, historique_deplace: historiqueIds, par: qui })
    .select("id,annulable_jusqu")
    .single();
  if (ef || !fu) return { ok: false, erreur: sqlAbsent(ef) ? "sql50" : "ecriture" };
  const fusion: LigneFusion = { id: String((fu as Brut).id), garde_id: g.id, absorbe_id: a.id, avant_garde: brutG, avant_absorbe: brutA, parties_deplacees: partiesIds, historique_deplace: historiqueIds, annulee_le: null, annulable_jusqu: String((fu as Brut).annulable_jusqu ?? "") };
  const maintenant = (opts.maintenant ?? new Date()).toISOString();

  const etapes = async (): Promise<boolean> => {
    if (versContact.length) {
      const r = await svc.from("crm_parties").update({ contact_id: g.id }).in("id", versContact.map((p) => String(p.id)));
      if (r.error) return false;
    }
    if (versSociete.length) {
      const r = await svc.from("crm_parties").update({ societe_representee_id: g.id }).in("id", versSociete.map((p) => String(p.id)));
      if (r.error) return false;
    }
    if (historiqueIds.length) {
      const r = await svc.from("crm_historique").update({ contact_id: g.id }).eq("contact_id", a.id);
      if (r.error) return false;
    }
    const maj: Brut = {};
    // Une colonne que la base n'a pas encore (SQL absent) n'est jamais ecrite.
    for (const champ of CHAMPS_FUSION) if (cote(champ) === "b") for (const col of COLONNES_FUSION[champ]) if (col in brutG) maj[col] = brutA[col] ?? null;
    if (memeType) for (const col of COLONNES_COMPLETEES) if (col in brutG && !brutG[col] && brutA[col]) maj[col] = brutA[col];
    if (brutG.client_mapa === false && brutA.client_mapa === true) for (const col of COLONNES_CLIENT) if (col in brutG) maj[col] = brutA[col] ?? null;
    if ("fiche_complete" in brutG && JSON.stringify(fiche) !== JSON.stringify(cg.fiche)) maj.fiche_complete = sceller("crm_contacts", { fiche_complete: JSON.stringify(fiche) }).fiche_complete;
    if ("consentement_a_demander" in brutG && (cote("consentement") === "b" ? ca : cg).consentement_offres !== null) maj.consentement_a_demander = false;
    const derniers = [brutG.dernier_echange_le, brutA.dernier_echange_le].filter((x): x is string => typeof x === "string").sort();
    if (derniers.length) maj.dernier_echange_le = derniers[derniers.length - 1];
    if (Object.keys(maj).length) {
      const r = await svc.from("crm_contacts").update(maj).eq("id", g.id);
      if (r.error) return false;
    }
    const r2 = await svc.from("crm_contacts").update({ fusionne_dans: g.id, fusionne_le: maintenant }).eq("id", a.id);
    if (r2.error) return false;
    // Valeurs non retenues : gardees dans l'historique de la fiche gardee (chiffrees).
    const nonRetenues = CHAMPS_FUSION.map((champ) => {
      const perdue = valeurLisible(cote(champ) === "b" ? cg : ca, champ);
      const gardee = valeurLisible(cote(champ) === "b" ? ca : cg, champ);
      return perdue && perdue !== gardee ? `${libelles[champ]} : ${perdue}` : null;
    }).filter((x): x is string => !!x);
    for (const texte of enLignes(`${libelles.titre} ${a.reference}.`, [...nonRetenues, ...reunie.perdues])) {
      if (!(await ecrireHistorique(svc, { contact_id: g.id, type_echange: "fusion", texte, par: qui, le: maintenant }))) return false;
    }
    return true;
  };

  if (!(await etapes())) {
    if (!(await restaurer(svc, fusion))) {
      console.error("[crm/contacts] fusion interrompue, remise en etat incomplete");
      return { ok: false, erreur: "fusion_partielle" };
    }
    const { error: ea } = await svc.from("crm_fusions").update({ annulee_le: new Date().toISOString() }).eq("id", fusion.id);
    if (ea) console.error("[crm/contacts] fusion remise en etat mais non close", { code: ea.code });
    return { ok: false, erreur: "ecriture" };
  }
  return { ok: true, valeur: { fusionId: fusion.id, garde: g.reference } };
}

/** Ecart entre la fusion et ses propres ecritures (controles relances) : ce n'est pas une modification de l'administrateur. */
const MARGE_FUSION_MS = 60_000;

/**
 * Annulation d'une fusion dans les 30 jours : deux fiches, parties et
 * historique remis. Fiche modifiee depuis la fusion : confirmation demandee
 * (fusion_modifiee), et les valeurs remplacees sont notees dans l'historique.
 * Un refus des envois recu depuis la fusion est garde.
 */
export async function annulerFusion(
  svc: SupabaseClient,
  qui: string,
  fusionId: string,
  opts: { maintenant?: Date; confirmee?: boolean; titre?: string; libelles?: Partial<Record<ChampFusion, string>> } = {},
): Promise<Resultat<{ garde: string | null; absorbe: string | null }>> {
  if (!estUuid(fusionId)) return { ok: false, erreur: "saisie" };
  const { data, error } = await svc.from("crm_fusions").select("*").eq("id", fusionId).maybeSingle();
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql50" : "lecture" };
  if (!data) return { ok: false, erreur: "introuvable" };
  const r = data as Brut;
  const f: LigneFusion = {
    id: String(r.id),
    garde_id: String(r.garde_id),
    absorbe_id: String(r.absorbe_id),
    avant_garde: (r.avant_garde as Brut) ?? {},
    avant_absorbe: (r.avant_absorbe as Brut) ?? {},
    parties_deplacees: tab(r.parties_deplacees),
    historique_deplace: tab(r.historique_deplace),
    annulee_le: txt(r.annulee_le),
    annulable_jusqu: String(r.annulable_jusqu ?? ""),
  };
  if (f.annulee_le) return { ok: false, erreur: "deja_annulee" };
  const maintenant = opts.maintenant ?? new Date();
  if (!(new Date(f.annulable_jusqu).getTime() > maintenant.getTime())) return { ok: false, erreur: "delai_depasse" };
  const refG = txt(f.avant_garde.reference);
  const refA = txt(f.avant_absorbe.reference);
  const { data: actuelles, error: ea } = await svc.from("crm_contacts").select("*").in("id", [f.garde_id, f.absorbe_id]);
  const garde = ((actuelles as Brut[] | null) ?? []).find((l) => String(l.id) === f.garde_id);
  const absorbe = ((actuelles as Brut[] | null) ?? []).find((l) => String(l.id) === f.absorbe_id);
  if (ea || !garde || !absorbe) return { ok: false, erreur: "lecture" };
  // La fiche gardee a elle-meme ete fusionnee depuis : defaire d'abord la derniere fusion.
  if (garde.fusionne_dans) return { ok: false, erreur: "deja_fusionne" };
  const fusionLe = new Date(String(absorbe.fusionne_le ?? r.fusionne_le ?? "")).getTime();
  const modifiee = new Date(String(garde.modifie_le ?? "")).getTime() > fusionLe + MARGE_FUSION_MS;
  if (modifiee && !opts.confirmee) return { ok: false, erreur: "fusion_modifiee" };
  if (!(await journaliser(svc, { qui, objet: "contact", action: "fusion", cible_id: f.garde_id, cible_reference: refG, detail: `annulation:${refA ?? ""}` }))) return { ok: false, erreur: "journal" };
  if (modifiee) {
    const la = contactLu(garde);
    const avant = contactLu(f.avant_garde);
    const remplacees = CHAMPS_FUSION.flatMap((champ) => {
      const v = valeurLisible(la, champ);
      return v && v !== valeurLisible(avant, champ) ? [`${opts.libelles?.[champ] ?? champ} : ${v}`] : [];
    });
    for (const texte of enLignes(opts.titre ?? "", [...remplacees, ...champsDeFiche(la.fiche, avant.fiche)])) {
      if (!(await ecrireHistorique(svc, { contact_id: f.garde_id, type_echange: "fusion", texte, par: qui, le: maintenant.toISOString() }))) return { ok: false, erreur: "ecriture" };
    }
  }
  // Refus recu depuis la fusion (et non repris de l'autre fiche par la fusion) : jamais remplace par un ancien oui.
  const avecRefus = (avant: Brut, la: Brut): Brut => {
    const vientDeLaFusion = f.avant_absorbe.consentement_offres === false && f.avant_absorbe.consentement_le === la.consentement_le;
    return la.consentement_offres === false && avant.consentement_offres !== false && !vientDeLaFusion ? { ...avant, consentement_offres: false, consentement_le: la.consentement_le ?? null } : avant;
  };
  if (!(await restaurer(svc, { ...f, avant_garde: avecRefus(f.avant_garde, garde), avant_absorbe: avecRefus(f.avant_absorbe, absorbe) }))) return { ok: false, erreur: "fusion_partielle" };
  const { error: e2 } = await svc.from("crm_fusions").update({ annulee_le: maintenant.toISOString() }).eq("id", f.id);
  if (e2) return { ok: false, erreur: "ecriture" };
  return { ok: true, valeur: { garde: refG, absorbe: refA } };
}

// ---------------------------------------------------------------------------
// Reprise des demandes existantes (leads, estimations, mandats)
// ---------------------------------------------------------------------------

export type Demande = {
  origine_table: OrigineReprise;
  origine_id: string;
  le: string;
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  email: string | null;
  roles: RoleContact[];
  source: SourceContact;
  texte: string | null;
};

/** efface : demande d'une personne effacee depuis, jamais reprise (A8). */
export type EtatDemande = "nouveau" | "rattache" | "deja" | "efface";
export type PlanReprise = { demandes: (Demande & { etat: EtatDemande; contact_id: string | null; cle_nouveau: string | null })[]; comptes: Record<OrigineReprise, Record<EtatDemande, number> & { /** Reprises quand meme : telephone d'une personne effacee, mais un autre e-mail (couple). */ a_verifier?: number }>; sql50: boolean };

const ROLES_LEAD: Record<string, RoleContact[]> = {
  buy: ["acheteur"],
  sell: ["vendeur"],
  search_mandate: ["acheteur"],
  mandate_search: ["acheteur"],
  mandate_exclusive: ["vendeur"],
  mandate_semi: ["vendeur"],
  mandate_simple: ["vendeur"],
  mandate_autonomous: ["vendeur"],
};
const ROLES_MANDAT: Record<string, RoleContact[]> = { vente: ["vendeur"], recherche: ["acheteur"], location: ["bailleur"] };

const telLisible = (v: unknown): string | null => {
  const s = txt(v);
  return !s || s === LEAD_LOCKED || s.startsWith("f1:") ? null : s;
};
const supprime = (r: Brut) => r.status === "deleted";

/** Coupe « Prenom Nom » : dernier mot = nom. */
function couperNom(complet: string | null): { nom: string | null; prenom: string | null } {
  const s = vide(complet);
  if (!s) return { nom: null, prenom: null };
  const mots = s.split(/\s+/);
  return mots.length > 1 ? { prenom: mots.slice(0, -1).join(" "), nom: mots[mots.length - 1] } : { prenom: null, nom: s };
}

/** Demandes des trois tables, dechiffrees en memoire (leads : openLeads). Une table illisible arrete la reprise (une partie des demandes manquerait sans le dire). */
export async function chargerDemandes(svc: SupabaseClient): Promise<Resultat<Demande[]>> {
  const out: Demande[] = [];
  const lire = (table: string, cols: string) => toutesPages((de, a) => svc.from(table).select(cols).order("id", { ascending: true }).range(de, a));
  const leads = await lire("leads", "id,created_at,first_name,last_name,email,phone,type,message,status");
  if (leads.error) return illisible("leads", leads.error);
  for (const l of openLeads(leads.data.filter((r) => !supprime(r)))) {
    out.push({
      origine_table: "leads",
      origine_id: String(l.id),
      le: String(l.created_at ?? ""),
      nom: vide(txt(l.last_name)),
      prenom: vide(txt(l.first_name)),
      telephone: telLisible(l.phone),
      email: vide(txt(l.email)),
      roles: ROLES_LEAD[String(l.type ?? "")] ?? [],
      source: "site_internet",
      texte: (() => {
        const m = txt(l.message);
        return m && m !== LEAD_LOCKED && !m.startsWith("f1:") ? m.slice(0, 2000) : null;
      })(),
    });
  }
  let est = await lire("estimation_requests", "id,created_at,contact_email,contact_phone,contact_name,status");
  if (est.error && sqlAbsent(est.error)) est = await lire("estimation_requests", "id,created_at,contact_email,contact_phone,status");
  if (est.error) return illisible("estimations", est.error);
  for (const e of ouvrirFormulaires("estimation_requests", est.data.filter((r) => !supprime(r)))) {
    out.push({ origine_table: "estimations", origine_id: String(e.id), le: String(e.created_at ?? ""), ...couperNom(txt(e.contact_name)), telephone: telLisible(e.contact_phone), email: vide(txt(e.contact_email)), roles: [], source: "site_internet", texte: null });
  }
  const mandats = await lire("mandats", "id,created_at,client_name,client_email,client_phone,type_transaction,status");
  if (mandats.error) return illisible("mandats", mandats.error);
  // Dechiffres ; une valeur illisible est ignoree (jamais un contact nomme « f1:... »).
  for (const m of ouvrirFormulaires("mandats", mandats.data.filter((r) => !supprime(r)))) {
    out.push({ origine_table: "mandats", origine_id: String(m.id), le: String(m.created_at ?? ""), ...couperNom(telLisible(m.client_name)), telephone: telLisible(m.client_phone), email: vide(telLisible(m.client_email)), roles: ROLES_MANDAT[String(m.type_transaction ?? "")] ?? [], source: "reprise_dossier", texte: null });
  }
  // « Anonyme » : valeur posee par l'effacement (lib/crm/effacement.ts), ce n'est plus une personne.
  const reel = (v: string | null) => (v && v !== NOM_ANONYME ? v : null);
  return {
    ok: true,
    valeur: out
      .map((d) => ({ ...d, nom: reel(d.nom), prenom: reel(d.prenom), telephone: reel(d.telephone), email: reel(d.email) }))
      .filter((d) => d.origine_id && (d.nom || d.prenom || d.telephone || d.email))
      .sort((x, y) => x.le.localeCompare(y.le)),
  };
}

function illisible(origine: string, error: { code?: string }): { ok: false; erreur: string } {
  console.error("[crm/reprise] table illisible", { origine, code: error.code });
  return { ok: false, erreur: "lecture" };
}

const momentDe = (v: unknown) => {
  const t = new Date(String(v ?? "")).getTime();
  return Number.isNaN(t) ? String(v ?? "") : String(t);
};

/**
 * Plan de la reprise, sans rien ecrire : pour chaque demande, deja reprise
 * (meme origine, ou meme contact et meme date deja notes), rattachee a un
 * contact existant (meme empreinte de telephone ou d'e-mail) ou nouveau
 * contact. Deux demandes de la meme personne : un seul nouveau contact.
 */
export async function planifierReprise(svc: SupabaseClient, demandes?: Demande[]): Promise<Resultat<PlanReprise>> {
  if (!cleDisponible()) return { ok: false, erreur: "cle_absente" };
  const effaces = await chargerEffaces(svc);
  if (!effaces.ok) return effaces;
  const { data: contacts, error } = await toutesPages((de, a) => svc.from("crm_contacts").select("id,empreinte_telephone,empreinte_email,origine_table,origine_id,fusionne_dans").order("id", { ascending: true }).range(de, a));
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql50" : "lecture" };
  const { data: hs, error: eh } = await toutesPages((de, a) => svc.from("crm_historique").select("contact_id,le").eq("type_echange", "reprise").order("id", { ascending: true }).range(de, a));
  if (eh) return { ok: false, erreur: sqlAbsent(eh) ? "sql50" : "lecture" };
  let liste = demandes;
  if (!liste) {
    const lues = await chargerDemandes(svc);
    if (!lues.ok) return lues;
    liste = lues.valeur;
  }
  const parOrigine = new Map(contacts.filter((c) => c.origine_id).map((c) => [`${c.origine_table}|${c.origine_id}`, c]));
  const cible = (c: Brut) => String(c.fusionne_dans ?? c.id);
  const parEmpreinte = new Map<string, string>();
  for (const c of contacts) {
    if (c.empreinte_telephone) parEmpreinte.set(`t:${c.empreinte_telephone}`, cible(c));
    if (c.empreinte_email) parEmpreinte.set(`e:${c.empreinte_email}`, cible(c));
  }
  const traces = new Set(hs.map((h) => `${h.contact_id}|${momentDe(h.le)}`));
  const zero = () => ({ nouveau: 0, rattache: 0, deja: 0, efface: 0 });
  const comptes: PlanReprise["comptes"] = { leads: zero(), estimations: zero(), mandats: zero() };
  const plan: PlanReprise["demandes"] = [];
  for (const d of liste) {
    const origine = parOrigine.get(`${d.origine_table}|${d.origine_id}`);
    if (origine) {
      plan.push({ ...d, etat: "deja", contact_id: cible(origine), cle_nouveau: null });
      comptes[d.origine_table].deja++;
      continue;
    }
    const empreintes = [empreinteTelephone(d.telephone), empreinteEmail(d.email)];
    const juge = effaces.valeur.juger({ telephones: [empreintes[0]], email: empreintes[1] }, d.le);
    if (juge === "efface") {
      plan.push({ ...d, etat: "efface", contact_id: null, cle_nouveau: null });
      comptes[d.origine_table].efface++;
      continue;
    }
    if (juge) comptes[d.origine_table].a_verifier = (comptes[d.origine_table].a_verifier ?? 0) + 1;
    const cles = empreintes.map((x, i) => (x ? `${i ? "e" : "t"}:${x}` : null)).filter((x): x is string => !!x);
    const trouve = cles.map((k) => parEmpreinte.get(k)).find(Boolean) ?? null;
    if (trouve) {
      // Contact existant, ou nouveau contact prevu plus haut dans ce meme plan.
      const prevu = trouve.startsWith("nouveau:");
      if (!prevu && traces.has(`${trouve}|${momentDe(d.le)}`)) {
        plan.push({ ...d, etat: "deja", contact_id: trouve, cle_nouveau: null });
        comptes[d.origine_table].deja++;
      } else {
        plan.push({ ...d, etat: "rattache", contact_id: prevu ? null : trouve, cle_nouveau: prevu ? trouve : null });
        comptes[d.origine_table].rattache++;
      }
      for (const k of cles) if (!parEmpreinte.has(k)) parEmpreinte.set(k, trouve);
      continue;
    }
    const cle = `nouveau:${d.origine_table}|${d.origine_id}`;
    for (const k of cles) parEmpreinte.set(k, cle);
    plan.push({ ...d, etat: "nouveau", contact_id: null, cle_nouveau: cle });
    comptes[d.origine_table].nouveau++;
  }
  return { ok: true, valeur: { demandes: plan, comptes, sql50: true } };
}

/**
 * Reprise : contacts crees chiffres (origine notee : l'index unique du SQL 50
 * empeche tout double), demandes rattachees notees dans l'historique avec
 * leur date d'origine, une ligne au journal (comptes seulement). Rejouable :
 * une seconde fois ne cree rien.
 */
export async function executerReprise(svc: SupabaseClient, qui: string, demandes?: Demande[]): Promise<Resultat<{ crees: number; rattaches: number; deja: number; echecs: number }>> {
  const p = await planifierReprise(svc, demandes);
  if (!p.ok) return p;
  const nouveaux = new Map<string, string>();
  let crees = 0;
  let rattaches = 0;
  let deja = 0;
  let echecs = 0;
  for (const d of p.valeur.demandes) {
    if (d.etat === "efface") continue;
    if (d.etat === "deja") {
      deja++;
      continue;
    }
    if (d.etat === "nouveau") {
      let ligne: Brut;
      // Adresse desinscrite du site : la fiche nait en refus (G3). Reponse illisible : accord a demander, relu avant chaque envoi.
      const refus = d.email ? (await adresseRefusee(svc, d.email)) === true : false;
      try {
        ligne = preparerContact({
          type_contact: "personne_physique",
          ...(refus ? { consentement_offres: false, consentement_le: luxembourgIsoDate() } : {}),
          nom: d.nom,
          prenom: d.prenom,
          telephone: d.telephone,
          email: d.email,
          langue: "fr",
          source: d.source,
          roles: d.roles,
          origine_table: d.origine_table,
          origine_id: d.origine_id,
          dernier_echange_le: d.le || null,
        });
      } catch {
        return { ok: false, erreur: "cle_absente" };
      }
      const { data, error } = await svc.from("crm_contacts").insert(ligne).select("id").single();
      if (error || !data) {
        if (error?.code === "23505") deja++;
        else echecs++;
        continue;
      }
      const id = String((data as Brut).id);
      if (d.cle_nouveau) nouveaux.set(d.cle_nouveau, id);
      await ecrireHistorique(svc, { contact_id: id, type_echange: "demande", texte: d.texte, par: qui, le: d.le || undefined });
      crees++;
      continue;
    }
    const contactId = d.contact_id ?? (d.cle_nouveau ? nouveaux.get(d.cle_nouveau) : undefined);
    if (!contactId) {
      echecs++;
      continue;
    }
    const h = await ecrireHistorique(svc, { contact_id: contactId, type_echange: "reprise", texte: d.texte, par: qui, le: d.le || undefined });
    if (h) rattaches++;
    else echecs++;
  }
  await journaliser(svc, { qui, objet: "contact", action: "reprise", detail: `crees:${crees} rattaches:${rattaches} deja:${deja} echecs:${echecs}` });
  return { ok: true, valeur: { crees, rattaches, deja, echecs } };
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

/** Contacts non fusionnes, dechiffres, pour l'export Excel (route protegee). null : lecture impossible, jamais un fichier vide presente comme complet (I66). */
export async function chargerExport(svc: SupabaseClient): Promise<ContactLu[] | null> {
  const lu = await lireContacts(svc, actifs);
  if (lu.erreur) return null;
  return lu.lignes.map(contactLu).filter((c) => !c.fusionne_dans);
}

/** Codes acceptes par les ecrans (reexportes pour les tests). */
export const LISTES_CONTACT = { TYPES_CONTACT, LANGUES, SOURCES_CONTACT, ROLES_CONTACT, PROJETS, TYPES_BIEN_RECHERCHE, OPTIONS_BIEN };
