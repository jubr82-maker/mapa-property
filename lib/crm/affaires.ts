// Chantier 2B (dec. 2026) : lecture des affaires pour les ecrans du
// back-office (liste, fiche, ajout d'une partie, envoi des documents).
// Cote serveur seulement, avec la cle de service : TOUJOURS appele apres
// une garde administrateur dans la meme fonction (page ou action).
//   - les regles (blocage, seuil, pieces, documents) viennent de
//     lib/conformite : rien n'est recopie ici ;
//   - l'alerte interne n'est connue que du responsable et du suppleant
//     (alerteOuverteSurAffaire renvoie undefined pour tout autre) ;
//   - SQL 50 absent (colonnes charge_par, date_acte...) : valeurs vides et
//     drapeau sql50 = false, jamais d'exception.
import { REF_PIEGE } from "@/lib/security/piege";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chargerAnnuaire, nomAdmin } from "@/lib/admin/nom-admin";
import { chargerReglagesAcces, estResponsableConformite } from "@/lib/conformite/acces";
import { ouvrir, sceller } from "@/lib/conformite/chiffrement";
import { alerteOuverteSurAffaire, blocageAffaireDetail, chargerAffaire, partiesEtat, signatureAVenir, type AffaireComplete } from "@/lib/conformite/donnees";
import type { Role, StatutAffaire, TypeAffaire, TypePiece } from "@/lib/conformite/listes";
import { finConservation, type RaisonBlocage, type Signature } from "@/lib/conformite/regles";
import {
  communeElidee, controlesAvantEngagement, estSocietePartie, etapesDossier, fichierDuDoc, matricePieces, refiltrages,
  typeBienDepuis, vigilanceRenforcee, type CodeDoc, type Controle, type Etat, type Matrice,
} from "@/lib/crm/affaires-calculs";
import { champsManquants, DETAILS_VIDES, adresseRemplie, detailsDepuisLigne, type ChampUtile, type DetailsAffaire } from "@/lib/crm/affaire-details";
import { codesPostauxLu, villesLu } from "@/lib/crm/fiche-adresse";
import { toutesPages } from "@/lib/crm/pages";
import { datesParAffaire } from "@/lib/crm/rendez-vous-donnees";
import { paysTries } from "@/lib/geo/pays";

/** Code d'erreur d'une colonne ou d'une table absente (SQL 50 pas encore execute). */
export function erreurSchema(code: string | null | undefined): boolean {
  return code === "42703" || code === "42P01" || code === "PGRST204" || code === "PGRST205";
}

/** La cle de chiffrement des champs est-elle disponible ? */
export function cleDisponible(): boolean {
  try {
    sceller("crm_affaires", { notaire: "x" });
    return true;
  } catch {
    return false;
  }
}

const REF_AFFAIRE = /^A-\d{4}-\d{4,}$/;
export const estRefAffaire = (v: unknown): v is string => typeof v === "string" && REF_AFFAIRE.test(v);

type Complements = { charge_par: string | null; date_acte: string | null; fin_relation: string | null; prix_conforme_marche: boolean | null; flux_paiement_coherents: boolean | null; cree_le: string | null };

/**
 * Colonnes du SQL 50 (et date de creation) ; absentes : valeurs vides. Panne :
 * null (audit I162 : des dates vides a l'ecran seraient reenregistrees vides).
 */
async function complements(svc: SupabaseClient, ids: string[]): Promise<{ sql50: boolean; parId: Map<string, Complements> } | null> {
  const parId = new Map<string, Complements>();
  if (!ids.length) return { sql50: true, parId };
  const { data, error } = await svc.from("crm_affaires").select("id,cree_le,charge_par,date_acte,fin_relation,prix_conforme_marche,flux_paiement_coherents").in("id", ids);
  if (error && !erreurSchema(error.code)) return null;
  if (error) {
    const { data: d2 } = await svc.from("crm_affaires").select("id,cree_le").in("id", ids);
    for (const r of d2 ?? []) parId.set(String(r.id), { charge_par: null, date_acte: null, fin_relation: null, prix_conforme_marche: null, flux_paiement_coherents: null, cree_le: (r.cree_le as string) ?? null });
    return { sql50: false, parId };
  }
  for (const r of data ?? []) {
    parId.set(String(r.id), {
      charge_par: (r.charge_par as string | null) ?? null,
      date_acte: (r.date_acte as string | null) ?? null,
      fin_relation: (r.fin_relation as string | null) ?? null,
      prix_conforme_marche: (r.prix_conforme_marche as boolean | null) ?? null,
      flux_paiement_coherents: (r.flux_paiement_coherents as boolean | null) ?? null,
      cree_le: (r.cree_le as string | null) ?? null,
    });
  }
  return { sql50: true, parId };
}

async function typesBiens(svc: SupabaseClient, ids: string[]): Promise<Map<string, string | null>> {
  const m = new Map<string, string | null>();
  if (!ids.length) return m;
  const { data } = await svc.from("properties").select("id,property_type").in("id", ids);
  for (const r of data ?? []) m.set(String(r.id), (r.property_type as string | null) ?? null);
  return m;
}

/** Nom affiche d'un contact (prenom nom), dechiffre ; illisible : null. */
export function nomContact(c: { prenom: string | null; nom: string | null } | null | undefined): string | null {
  if (!c) return null;
  const n = [c.prenom, c.nom].filter((x) => x && String(x).trim()).join(" ").trim();
  return n || null;
}

export type TitreAffaire = { type: TypeAffaire; typeBien: ReturnType<typeof typeBienDepuis>; commune: string | null; elide: boolean; bienTitre: string | null };

function titreDe(a: AffaireComplete, propertyType: string | null | undefined): TitreAffaire {
  const commune = a.bien?.commune?.trim() || null;
  return { type: a.affaire.type_affaire, typeBien: typeBienDepuis(propertyType), commune, elide: communeElidee(commune), bienTitre: a.bien?.titre ?? null };
}

/** Titre compose d'une affaire chargee (type du bien lu dans properties). */
export async function titrePour(svc: SupabaseClient, a: AffaireComplete): Promise<TitreAffaire> {
  const types = await typesBiens(svc, a.bien ? [a.bien.id] : []);
  return titreDe(a, a.bien ? types.get(a.bien.id) : null);
}

// ---------------------------------------------------------------------------
// Liste
// ---------------------------------------------------------------------------

export type LigneAffaire = {
  reference: string;
  titre: TitreAffaire;
  bienRef: string | null;
  prix: number | null;
  parties: string[];
  statut: StatutAffaire;
  points: number;
  dateCompromis: string | null;
  /** Compromis ou bail deja signe : « signe le », plus « prevu le » (audit IA7). */
  compromisSigne?: boolean;
};

export type ListeAffaires = { ok: true; lignes: LigneAffaire[] } | { ok: false; erreur: "schema" | "lecture" };

/**
 * Audit C21 : seulement ce que la liste montre et ce que la regle de blocage
 * lit. Ni nom, ni e-mail, ni telephone, ni adresse n'est demande a la base ; la
 * date d'expiration d'une piece est ouverte pour la regle, jamais affichee.
 */
export const COLONNES_LISTE =
  "id,property_id,reference,type_affaire,prix,date_compromis_prevue,statut,cree_le,properties(id,reference,title_fr,city,property_type)," +
  "crm_parties(id,role,avec_pret,contact:crm_contacts!crm_parties_contact_id_fkey(reference)," +
  "kyc_dossiers(reference,decision,valide_le,niveau_risque,vr_accord_gerant,piece_expiration,ppe_controle_fait,kyc_pieces(type_piece,statut,bloquante),kyc_filtrages(source,fait_le,resultat)))";
const SIGNES: readonly StatutAffaire[] = ["compromis_signe", "bail_signe", "acte_signe"];

type Brut = Record<string, unknown>;
const premier = (v: unknown): Brut | null => (Array.isArray(v) ? ((v[0] as Brut | undefined) ?? null) : ((v as Brut | null) ?? null));

/** Affaire d'une ligne de la liste, sous la forme lue par la regle de blocage (contact : reference seule). */
export function affaireDeLaListe(r: Brut): AffaireComplete {
  const b = premier(r.properties);
  const parties = ((r.crm_parties as Brut[] | null) ?? []).map((p) => {
    const d = premier(p.kyc_dossiers);
    return {
      id: String(p.id),
      role: p.role as Role,
      avec_pret: (p.avec_pret as boolean | null) ?? null,
      contact: { reference: String(premier(p.contact)?.reference ?? "") },
      societe: null,
      dossier: d ? ouvrir("kyc_dossiers", d) : null,
      pieces: (d?.kyc_pieces as Brut[] | null) ?? [],
      filtrages: (d?.kyc_filtrages as Brut[] | null) ?? [],
    };
  });
  return {
    details: detailsDepuisLigne(r),
    affaire: {
      id: String(r.id), reference: String(r.reference), type_affaire: r.type_affaire as TypeAffaire, prix: r.prix === null || r.prix === undefined ? null : Number(r.prix),
      date_compromis_prevue: (r.date_compromis_prevue as string | null) ?? null, notaire: null, statut: String(r.statut),
    },
    bien: b ? { id: String(b.id), reference: (b.reference as string | null) ?? null, titre: (b.title_fr as string | null) ?? null, commune: (b.city as string | null) ?? null } : null,
    parties,
  } as unknown as AffaireComplete;
}

/** Affaires qui ont une alerte ouverte ; null si la lecture echoue ; undefined pour qui n'est ni responsable ni suppleant. */
async function alertesOuvertes(svc: SupabaseClient, qui: string): Promise<Set<string> | null | undefined> {
  if (!estResponsableConformite(qui, await chargerReglagesAcces(svc))) return undefined;
  const { data, error } = await toutesPages((de, a) => svc.from("kyc_alertes").select("id,affaire_id").eq("statut", "ouverte").order("id").range(de, a));
  return error ? null : new Set(data.map((x) => String(x.affaire_id)));
}

/**
 * Toutes les affaires, page par page. Une lecture en panne rend une erreur :
 * jamais une affaire en moins sans le dire (audit I162).
 */
export async function chargerListeAffaires(svc: SupabaseClient, qui: string): Promise<ListeAffaires> {
  const lire = (colonnes: string) => toutesPages((de, a) => svc.from("crm_affaires").select(colonnes).order("cree_le", { ascending: false }).order("id").range(de, a));
  let r = await lire(`${COLONNES_LISTE},compromis_etat,date_acte_prevue`);
  // SQL 55 pas encore execute : pas de colonne compromis_etat ni date_acte_prevue.
  if (r.error?.code === "42703") r = await lire(COLONNES_LISTE);
  if (r.error) {
    console.error("[crm/affaires] liste illisible", { code: r.error.code });
    return { ok: false, erreur: erreurSchema(r.error.code) ? "schema" : "lecture" };
  }
  const [alertes, rdv] = await Promise.all([alertesOuvertes(svc, qui), datesParAffaire(svc, new Date())]);
  if (!rdv.ok) return { ok: false, erreur: "lecture" };
  const lignes = r.data.map((x): LigneAffaire => {
    const a = { ...affaireDeLaListe(x), rdv: rdv.parAffaire.get(String(x.id)) };
    // Alertes illisibles : comptees comme ouvertes (audit I165).
    const raisons = blocageAffaireDetail(a, signatureAVenir(a).signature, alertes === undefined ? {} : { alerteOuverte: alertes === null || alertes.has(a.affaire.id) });
    return {
      reference: a.affaire.reference,
      titre: titreDe(a, (premier(x.properties)?.property_type as string | null | undefined) ?? null),
      bienRef: a.bien?.reference ?? null,
      prix: a.affaire.prix,
      parties: a.parties.map((p) => p.contact.reference),
      statut: a.affaire.statut as StatutAffaire,
      points: raisons.length,
      dateCompromis: a.affaire.date_compromis_prevue,
      compromisSigne: x.compromis_etat === "signe" || SIGNES.includes(a.affaire.statut as StatutAffaire),
    };
  });
  return { ok: true, lignes };
}

// ---------------------------------------------------------------------------
// Fiche
// ---------------------------------------------------------------------------

export type PartieFiche = {
  id: string;
  role: Role;
  nom: string | null;
  contactRef: string;
  societe: boolean;
  avecPret: boolean | null;
  risque: string | null;
  dossierRef: string | null;
  etapes: { faites: number; total: number };
};

export type PieceManquante = { id: string; piece: TypePiece; role: Role; partieId: string; demandeeLe: string | null; relanceLe: string | null };

/**
 * Etat d'un document pour le client : envoye (envois_documents_client, seul
 * etat que cette table connait), puis recu signe (questionnaire) ou remis
 * (notice), lus dans les pieces du dossier de la partie (kyc_pieces recue).
 */
export type EtatDoc = { doc: CodeDoc | "questionnaire_societe"; etat: "envoye" | "recu" | "remis" | "pas_envoye" | "sans_objet"; le: string | null };

export type FicheAffaire = {
  id: string;
  reference: string;
  titre: TitreAffaire;
  bienRef: string | null;
  prix: number | null;
  ouverteLe: string | null;
  chargePar: string | null;
  statut: StatutAffaire;
  signature: Signature;
  dateCompromis: string | null;
  raisons: RaisonBlocage[];
  parties: PartieFiche[];
  controles: Controle[];
  matrice: Matrice;
  manquantes: PieceManquante[];
  avantSignature: { refiltrages: number; prixConforme: boolean | null; fluxCoherents: boolean | null; vigilance: Etat };
  cloture: { dateActe: string | null; finRelation: string | null; conservation: string | null };
  docsPartie: string | null;
  documents: EtatDoc[];
  sql50: boolean;
  cle: boolean;
  /** Documents exacts (SQL 55) : section « Le bien » et champs manquants avant un document. */
  bien: {
    sql55: boolean;
    type: TypeAffaire;
    valeurs: { rue: string; code_postal: string; ville: string; pays: string; compromisEtat: "signe" | "prevu" | ""; dateCompromis: string; actePrecision: "le" | "au_plus_tard" | ""; dateActe: string; prix: string; notaire: string; inconnus: ChampUtile[] };
    /** Adresse reprise de la derniere affaire du meme bien (reference), a enregistrer. */
    adresseReprise: string | null;
    manquants: ChampUtile[];
    listes: { pays: { code: string; nom: string }[]; codesPostaux: [number, number, string][]; villesLu: string[] };
  };
};

/** Adresse exacte de la derniere affaire du meme bien (dechiffree), pour preremplir. */
async function adresseDerniereAffaire(svc: SupabaseClient, propertyId: string, sauf: string): Promise<{ reference: string; adresse: DetailsAffaire["adresse"] } | null> {
  let data: Record<string, unknown> | null = null;
  try {
    const r = await svc
      .from("crm_affaires")
      .select("reference,bien_rue,bien_code_postal,bien_localite,bien_pays")
      .eq("property_id", propertyId)
      .neq("id", sauf)
      .not("bien_rue", "is", null)
      .order("cree_le", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (r.error) return null;
    data = r.data as Record<string, unknown> | null;
  } catch {
    return null;
  }
  if (!data) return null;
  const o = ouvrir("crm_affaires", data as Record<string, unknown>) as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === "string" ? v : null);
  return { reference: String(o.reference), adresse: { rue: s(o.bien_rue), code_postal: s(o.bien_code_postal), ville: s(o.bien_localite), pays: s(o.bien_pays) } };
}

/** Identifiant de l'affaire ; null : elle n'existe pas ; undefined : lecture impossible (audit I176, IA8). */
export async function idAffaireParRef(svc: SupabaseClient, ref: string): Promise<string | null | undefined> {
  if (!estRefAffaire(ref)) return null;
  const { data, error } = await svc.from("crm_affaires").select("id").eq("reference", ref).maybeSingle();
  if (error) {
    console.error("[crm/affaires] affaire illisible", { code: error.code });
    return undefined;
  }
  return data ? String(data.id) : null;
}

/**
 * Fiche d'une affaire. `docsPartie` : partie choisie pour la colonne
 * « Documents pour le client » (la premiere sinon).
 */
export async function chargerFicheAffaire(svc: SupabaseClient, qui: string, ref: string, docsPartie?: string | null): Promise<{ ok: true; fiche: FicheAffaire; complete: AffaireComplete } | { ok: false; erreur: "introuvable" | "schema" | "lecture" }> {
  if (!estRefAffaire(ref)) return { ok: false, erreur: "introuvable" };
  const { data: lu, error } = await svc.from("crm_affaires").select("id").eq("reference", ref).maybeSingle();
  // Audit I162 : toute lecture en panne arrete la fiche, jamais « rien ne manque » ni « pas envoye ».
  const illisible = (quoi: string, code?: string) => {
    console.error("[crm/affaires] fiche illisible", { quoi, code });
    return { ok: false, erreur: "lecture" } as const;
  };
  if (error) return erreurSchema(error.code) ? { ok: false, erreur: "schema" } : illisible("affaire", error.code);
  if (!lu) return { ok: false, erreur: "introuvable" };
  const r = await chargerAffaire(svc, String(lu.id));
  if (!r.ok) return r.erreur === "introuvable" ? { ok: false, erreur: "introuvable" } : illisible("parties");
  const a = r.valeur;
  const id = a.affaire.id;
  const [comp, types, alerte, annuaire] = await Promise.all([complements(svc, [id]), typesBiens(svc, a.bien ? [a.bien.id] : []), alerteOuverteSurAffaire(svc, qui, id), chargerAnnuaire(svc)]);
  if (!comp) return illisible("dates");
  const { sql50, parId } = comp;
  const c = parId.get(id);
  // La prochaine signature prevue, comme la carte du Briefing et le dossier.
  const { signature } = signatureAVenir(a);
  // Jamais d'alerteOuverte pour un administrateur qui n'est ni responsable ni suppleant.
  const raisons = blocageAffaireDetail(a, signature, alerte === undefined ? {} : { alerteOuverte: alerte });

  // Pieces bloquantes manquantes, avec les dates de demande et de relance.
  const dossierParPartie = new Map<string, string>();
  for (const p of a.parties) if (p.dossier?.id) dossierParPartie.set(String(p.dossier.id), p.id);
  const manquantes: PieceManquante[] = [];
  if (dossierParPartie.size) {
    const { data: pcs, error: ePcs } = await svc.from("kyc_pieces").select("id,dossier_id,type_piece,demandee_le,relance_le").in("dossier_id", [...dossierParPartie.keys()]).eq("statut", "manque").eq("bloquante", true);
    if (ePcs) return illisible("pieces", ePcs.code);
    for (const pc of pcs ?? []) {
      const partieId = dossierParPartie.get(String(pc.dossier_id))!;
      const partie = a.parties.find((x) => x.id === partieId)!;
      manquantes.push({ id: String(pc.id), piece: pc.type_piece as TypePiece, role: partie.role, partieId, demandeeLe: (pc.demandee_le as string | null) ?? null, relanceLe: (pc.relance_le as string | null) ?? null });
    }
  }

  // Documents envoyes (envois_documents_client) pour la partie choisie.
  const choisie = a.parties.find((p) => p.id === docsPartie) ?? a.parties[0] ?? null;
  const { data: envois, error: eEnvois } = await svc.from("envois_documents_client").select("partie_id,documents,envoye_le,resultat").eq("affaire_id", id).order("envoye_le", { ascending: false });
  if (eEnvois) return illisible("envois", eEnvois.code);
  const envoiDe = (doc: CodeDoc): string | null => {
    if (!choisie) return null;
    const e = (envois ?? []).find((x) => x.partie_id === choisie.id && x.resultat === "envoye" && ((x.documents as string[]) ?? []).some((n) => fichierDuDoc(n, doc, a.affaire.reference, choisie.role)));
    return e ? String(e.envoye_le) : null;
  };
  // Questionnaire recu signe, notice remise : pieces recues du dossier de la partie choisie.
  const recues = new Map<string, string>();
  const dossierChoisi = choisie?.dossier?.id ? String(choisie.dossier.id) : null;
  if (dossierChoisi) {
    const { data: pr, error: ePr } = await svc.from("kyc_pieces").select("type_piece,date_reception").eq("dossier_id", dossierChoisi).eq("statut", "recue").in("type_piece", ["questionnaire_client", "notice_donnees_remise"]);
    if (ePr) return illisible("pieces recues", ePr.code);
    for (const x of (pr ?? []) as { type_piece: string; date_reception: string | null }[]) if (!recues.has(x.type_piece)) recues.set(x.type_piece, x.date_reception ?? "");
  }
  const etat = (doc: CodeDoc, applicable: boolean): EtatDoc => {
    if (!choisie || !applicable) return { doc, etat: "sans_objet", le: null };
    if (doc === "questionnaire" && recues.has("questionnaire_client")) return { doc, etat: "recu", le: recues.get("questionnaire_client") || null };
    if (doc === "notice" && recues.has("notice_donnees_remise")) return { doc, etat: "remis", le: recues.get("notice_donnees_remise") || null };
    const le = envoiDe(doc);
    return { doc, etat: le ? "envoye" : "pas_envoye", le };
  };
  const societe = choisie ? estSocietePartie(choisie) : false;
  const questionnaire = !!choisie && choisie.role !== "mandataire";
  const documents: EtatDoc[] = [
    etat("pieces", true),
    etat("questionnaire", questionnaire && !societe),
    etat("notice", true),
    { ...etat("questionnaire", questionnaire && societe), doc: "questionnaire_societe" },
  ];

  const fiche: FicheAffaire = {
    id,
    reference: a.affaire.reference,
    titre: titreDe(a, a.bien ? types.get(a.bien.id) : null),
    bienRef: a.bien?.reference ?? null,
    prix: a.affaire.prix,
    ouverteLe: c?.cree_le ?? null,
    chargePar: nomAdmin(c?.charge_par ?? null, annuaire) || null,
    statut: a.affaire.statut as StatutAffaire,
    signature,
    dateCompromis: a.affaire.date_compromis_prevue,
    raisons,
    parties: a.parties.map((p) => ({
      id: p.id,
      role: p.role,
      nom: nomContact(p.contact),
      contactRef: p.contact.reference,
      societe: estSocietePartie(p),
      avecPret: p.avec_pret,
      risque: (p.dossier?.niveau_risque as string | null) ?? null,
      dossierRef: p.dossier ? String(p.dossier.reference) : null,
      etapes: etapesDossier(p.dossier),
    })),
    controles: controlesAvantEngagement(a, raisons, alerte),
    matrice: matricePieces(a),
    manquantes,
    avantSignature: {
      refiltrages: refiltrages(partiesEtat(a), c?.date_acte ?? a.details?.acteDate ?? null, a.affaire.date_compromis_prevue),
      prixConforme: c?.prix_conforme_marche ?? null,
      fluxCoherents: c?.flux_paiement_coherents ?? null,
      vigilance: vigilanceRenforcee(a),
    },
    cloture: { dateActe: c?.date_acte ?? null, finRelation: c?.fin_relation ?? null, conservation: finConservation(c?.fin_relation ?? null) },
    docsPartie: choisie?.id ?? null,
    documents,
    sql50,
    cle: cleDisponible(),
    bien: await sectionBien(svc, a),
  };
  return { ok: true, fiche, complete: a };
}

/** Section « Le bien » d'une affaire chargee (fiche et page d'envoi). */
export async function sectionBien(svc: SupabaseClient, a: AffaireComplete): Promise<FicheAffaire["bien"]> {
  const d = a.details ?? DETAILS_VIDES;
  let adresse = d.adresse;
  let adresseReprise: string | null = null;
  if (d.sql55 && !adresseRemplie(adresse) && !adresse.rue && a.bien) {
    const prec = await adresseDerniereAffaire(svc, a.bien.id, a.affaire.id);
    if (prec) {
      adresse = prec.adresse;
      adresseReprise = prec.reference;
    }
  }
  const x = (v: string | null) => v ?? "";
  return {
    sql55: d.sql55,
    type: a.affaire.type_affaire,
    valeurs: {
      rue: x(adresse.rue),
      code_postal: x(adresse.code_postal),
      ville: x(adresse.ville),
      pays: x(adresse.pays) || (adresse.rue ? "" : "LU"),
      compromisEtat: d.compromisEtat ?? "",
      dateCompromis: x(a.affaire.date_compromis_prevue),
      actePrecision: d.actePrecision ?? "",
      dateActe: x(d.acteDate),
      prix: a.affaire.prix === null ? "" : String(a.affaire.prix),
      notaire: x(a.affaire.notaire),
      inconnus: d.inconnus,
    },
    adresseReprise,
    manquants: champsManquants(a.affaire, d),
    listes: { pays: paysTries("fr"), codesPostaux: codesPostauxLu(), villesLu: villesLu() },
  };
}

// ---------------------------------------------------------------------------
// Choix : biens, contacts, societes
// ---------------------------------------------------------------------------

export type BienChoix = { id: string; reference: string; titre: string | null; commune: string | null };

/** Biens du site, tous ; null si la lecture echoue. */
export async function biensAuChoix(svc: SupabaseClient): Promise<BienChoix[] | null> {
  const { data, error } = await toutesPages((de, a) => svc.from("properties").select("id,reference,title_fr,city").not("reference", "is", null).order("reference", { ascending: false }).order("id").range(de, a));
  if (error) {
    console.error("[crm/affaires] biens illisibles", { code: error.code });
    return null;
  }
  return data.map((r) => ({ id: String(r.id), reference: String(r.reference), titre: (r.title_fr as string | null) ?? null, commune: (r.city as string | null) ?? null }));
}

export type ContactChoix = { id: string; reference: string; nom: string | null; societe: boolean };

/** Contacts dechiffres en memoire (serveur), sans les fiches fusionnees ; null si la lecture echoue. */
async function contactsLisibles(svc: SupabaseClient): Promise<ContactChoix[] | null> {
  let r = await toutesPages((de, a) => svc.from("crm_contacts").select("id,reference,type_contact,nom,prenom,fusionne_dans").neq("reference", REF_PIEGE).is("fusionne_dans", null).order("cree_le", { ascending: false }).order("id").range(de, a));
  // SQL 50 absent (pas de colonne fusionne_dans) : tous les contacts.
  if (r.error && erreurSchema(r.error.code)) r = await toutesPages((de, a) => svc.from("crm_contacts").select("id,reference,type_contact,nom,prenom").neq("reference", REF_PIEGE).order("cree_le", { ascending: false }).order("id").range(de, a));
  if (r.error) {
    console.error("[crm/affaires] contacts illisibles", { code: r.error.code });
    return null;
  }
  return r.data.map((r) => {
    const o = ouvrir("crm_contacts", r as Record<string, unknown>) as Record<string, unknown>;
    return { id: String(o.id), reference: String(o.reference), nom: nomContact(o as { prenom: string | null; nom: string | null }), societe: o.type_contact === "societe" };
  });
}

const sansAccent = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Recherche par nom (dechiffre cote serveur) ou par reference C-. 20 resultats au plus ; null si la lecture echoue. */
export async function chercherContacts(svc: SupabaseClient, q: string): Promise<{ resultats: ContactChoix[]; societes: ContactChoix[] } | null> {
  const tous = await contactsLisibles(svc);
  if (!tous) return null;
  const societes = tous.filter((c) => c.societe);
  const v = sansAccent(String(q ?? "").trim()).slice(0, 80);
  if (v.length < 2) return { resultats: [], societes };
  const mots = v.split(/\s+/).filter(Boolean);
  const resultats = tous.filter((c) => c.reference.toLowerCase().includes(v) || (c.nom && mots.every((m) => sansAccent(c.nom!).includes(m)))).slice(0, 20);
  return { resultats, societes };
}
