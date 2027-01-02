// Chantier 2A (dec. 2026) : acces aux donnees du CRM et de la conformite,
// cote serveur, avec la cle de service. TOUJOURS appele apres une garde
// administrateur (requireAdmin / requireAdminRoute) dans la meme action.
//   - ecriture : listes fermees verifiees, champs personnels chiffres,
//     empreintes calculees, doublons signales ;
//   - lecture d'un dossier, d'une piece ou d'une alerte : ligne au journal
//     AVANT l'ouverture (sans journal, pas d'ouverture) ;
//   - alertes : responsable ou suppleant seulement.
// Aucun texte d'ecran ici (pas d'interface dans ce chantier).
import { REF_PIEGE } from "@/lib/security/piege";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ouvrir, preparerContact, sceller } from "@/lib/conformite/chiffrement";
import { trouverDoublons, type Doublon } from "@/lib/conformite/doublons";
import { journaliser } from "@/lib/conformite/journal";
import { chargerReglagesAcces, estResponsableConformite, lireReglagesAcces } from "@/lib/conformite/acces";
import {
  estDans, LANGUES, ROLES, SOURCES_CONTACT, TYPES_AFFAIRE, TYPES_CONTACT,
  type Langue, type Role, type SourceContact, type TypeAffaire, type TypeContact,
} from "@/lib/conformite/listes";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { DETAILS_VIDES, detailsDepuisLigne, type DetailsAffaire } from "@/lib/crm/affaire-details";
import { joursAvant, prochaineSignature } from "@/lib/crm/prochaine-signature";
import type { DatesRdv } from "@/lib/crm/rendez-vous";
import { datesParAffaire } from "@/lib/crm/rendez-vous-donnees";
import { raisonsBlocageDetail, texteRaison, type PartieEtat, type RaisonBlocage, type Signature } from "@/lib/conformite/regles";

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------

export type SaisieContact = {
  type_contact: TypeContact;
  nom?: string | null;
  prenom?: string | null;
  telephone?: string | null;
  email?: string | null;
  adresse?: string | null;
  date_naissance?: string | null;
  lieu_naissance?: string | null;
  nationalite?: string | null;
  langue?: Langue;
  source?: SourceContact | null;
};

const LONGUEUR_MAX = 300;

/** Saisie validee : listes fermees, longueurs ; aucune donnee en sortie d'erreur. */
export function validerContact(s: SaisieContact): Resultat<SaisieContact> {
  if (!estDans(TYPES_CONTACT, s.type_contact)) return { ok: false, erreur: "type_contact" };
  if (s.langue !== undefined && !estDans(LANGUES, s.langue)) return { ok: false, erreur: "langue" };
  if (s.source !== undefined && s.source !== null && !estDans(SOURCES_CONTACT, s.source)) return { ok: false, erreur: "source" };
  for (const k of ["nom", "prenom", "telephone", "email", "adresse", "date_naissance", "lieu_naissance", "nationalite"] as const) {
    const v = s[k];
    if (v !== undefined && v !== null && (typeof v !== "string" || v.length > LONGUEUR_MAX)) return { ok: false, erreur: k };
  }
  if (!s.nom || !String(s.nom).trim()) return { ok: false, erreur: "nom" };
  if (s.date_naissance && !/^\d{4}-\d{2}-\d{2}$/.test(s.date_naissance)) return { ok: false, erreur: "date_naissance" };
  return { ok: true, valeur: s };
}

/**
 * Contacts connus, noms dechiffres en memoire (serveur), pour les doublons.
 * Lus par pages de 1 000 (audit I155 : une seule lecture s'arretait a la
 * limite de la base) ; null si la lecture echoue (audit I164).
 */
async function contactsConnus(svc: SupabaseClient) {
  const lignes: Record<string, unknown>[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await svc.from("crm_contacts").select("reference,empreinte_telephone,empreinte_email,nom,prenom").neq("reference", REF_PIEGE).order("reference").range(de, de + 999);
    if (error || !data) return null;
    lignes.push(...(data as Record<string, unknown>[]));
    if (data.length < 1000) break;
  }
  return lignes.map((r) => ouvrir("crm_contacts", r)) as { reference: string; empreinte_telephone: string | null; empreinte_email: string | null; nom: string | null; prenom: string | null }[];
}

/**
 * Cree un contact. Les doublons trouves sont renvoyes avec la reference
 * creee : c'est a l'administrateur de decider (jamais de fusion automatique).
 * `forcer` : creer meme si un doublon par telephone ou e-mail existe.
 */
export async function creerContact(
  svc: SupabaseClient,
  saisie: SaisieContact,
  opts: { forcer?: boolean; dejaVerifie?: boolean; colonnesEnPlus?: Record<string, unknown> } = {},
): Promise<Resultat<{ reference: string; id: string; doublons: Doublon[] }>> {
  const v = validerContact(saisie);
  if (!v.ok) return v;
  // Import Apimo (15 dec. 2026) : doublons deja cherches par l'import (forcer
  // et dejaVerifie) : pas de nouvelle lecture de tous les contacts par ligne.
  const connus = opts.forcer && opts.dejaVerifie ? [] : await contactsConnus(svc);
  // Doublons non verifies (panne) : pas de creation, sauf si l'administrateur l'a deja decidee.
  if (!connus && !opts.forcer) return { ok: false, erreur: "lecture" };
  const doublons = trouverDoublons(saisie, connus ?? []);
  if (!opts.forcer && doublons.some((d) => d.motifs.includes("meme_telephone") || d.motifs.includes("meme_email"))) {
    return { ok: false, erreur: `doublon:${doublons.map((d) => d.reference).join(",")}` };
  }
  let ligne: Record<string, unknown>;
  try {
    ligne = preparerContact({
      type_contact: saisie.type_contact,
      nom: saisie.nom ?? null,
      prenom: saisie.prenom ?? null,
      telephone: saisie.telephone ?? null,
      email: saisie.email ?? null,
      adresse: saisie.adresse ?? null,
      date_naissance: saisie.date_naissance ?? null,
      lieu_naissance: saisie.lieu_naissance ?? null,
      nationalite: saisie.nationalite ?? null,
      langue: saisie.langue ?? "fr",
      source: saisie.source ?? null,
    });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  // Colonnes techniques en plus (import : origine, lot, date) : jamais un champ chiffre.
  for (const [k, x] of Object.entries(opts.colonnesEnPlus ?? {})) if (!(k in ligne)) ligne[k] = x;
  const { data, error } = await svc.from("crm_contacts").insert(ligne).select("id,reference").single();
  if (error || !data) return { ok: false, erreur: error?.code ?? "ecriture" };
  return { ok: true, valeur: { reference: data.reference as string, id: data.id as string, doublons } };
}

// ---------------------------------------------------------------------------
// Affaires et parties
// ---------------------------------------------------------------------------

export async function creerAffaire(svc: SupabaseClient, saisie: { property_id: string | null; type_affaire: TypeAffaire; prix: number | null; date_compromis_prevue?: string | null; notaire?: string | null; charge_par?: string }): Promise<Resultat<{ id: string; reference: string }>> {
  if (!estDans(TYPES_AFFAIRE, saisie.type_affaire)) return { ok: false, erreur: "type_affaire" };
  if (saisie.prix !== null && (!Number.isFinite(saisie.prix) || saisie.prix < 0)) return { ok: false, erreur: "prix" };
  let ligne: Record<string, unknown>;
  try {
    ligne = sceller("crm_affaires", { property_id: saisie.property_id, type_affaire: saisie.type_affaire, prix: saisie.prix, date_compromis_prevue: saisie.date_compromis_prevue ?? null, notaire: saisie.notaire ?? null });
    // Chantier 2B (SQL 50) : charge de l'affaire, seulement s'il est fourni.
    if (saisie.charge_par !== undefined) ligne.charge_par = saisie.charge_par;
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  const { data, error } = await svc.from("crm_affaires").insert(ligne).select("id,reference").single();
  if (error || !data) return { ok: false, erreur: error?.code ?? "ecriture" };
  return { ok: true, valeur: { id: data.id as string, reference: data.reference as string } };
}

export async function ajouterPartie(svc: SupabaseClient, saisie: { affaire_id: string; contact_id: string; role: Role; societe_representee_id?: string | null; avec_pret?: boolean | null }): Promise<Resultat<{ id: string }>> {
  if (!estDans(ROLES, saisie.role)) return { ok: false, erreur: "role" };
  const { data, error } = await svc.from("crm_parties").insert({ affaire_id: saisie.affaire_id, contact_id: saisie.contact_id, role: saisie.role, societe_representee_id: saisie.societe_representee_id ?? null, avec_pret: saisie.avec_pret ?? null }).select("id").single();
  if (error || !data) return { ok: false, erreur: error?.code ?? "ecriture" };
  return { ok: true, valeur: { id: data.id as string } };
}

// ---------------------------------------------------------------------------
// Lecture journalisee : dossier, piece, alerte
// ---------------------------------------------------------------------------

export async function ouvrirDossier(svc: SupabaseClient, qui: string, dossierId: string): Promise<Resultat<Record<string, unknown>>> {
  const { data: ref, error: eRef } = await svc.from("kyc_dossiers").select("reference").eq("id", dossierId).maybeSingle();
  if (eRef) return { ok: false, erreur: "lecture" };
  if (!ref) return { ok: false, erreur: "introuvable" };
  if (!(await journaliser(svc, { qui, objet: "dossier", action: "ouverture", cible_id: dossierId, cible_reference: ref.reference as string }))) return { ok: false, erreur: "journal" };
  const { data, error } = await svc.from("kyc_dossiers").select("*").eq("id", dossierId).maybeSingle();
  if (error || !data) return { ok: false, erreur: "lecture" };
  return { ok: true, valeur: ouvrir("kyc_dossiers", data as Record<string, unknown>) };
}

export async function ouvrirPiece(svc: SupabaseClient, qui: string, pieceId: string): Promise<Resultat<Record<string, unknown>>> {
  const { data, error } = await svc.from("kyc_pieces").select("*, kyc_dossiers(reference)").eq("id", pieceId).maybeSingle();
  if (error) return { ok: false, erreur: "lecture" };
  if (!data) return { ok: false, erreur: "introuvable" };
  const dossierRef = (data as { kyc_dossiers?: { reference?: string } | null }).kyc_dossiers?.reference ?? null;
  if (!(await journaliser(svc, { qui, objet: "piece", action: "ouverture", cible_id: pieceId, cible_reference: dossierRef, detail: String((data as { type_piece?: string }).type_piece ?? "") }))) return { ok: false, erreur: "journal" };
  return { ok: true, valeur: data as Record<string, unknown> };
}

/**
 * Alerte interne : refusee (et le refus journalise) a toute personne autre
 * que le responsable ou le suppleant.
 */
export async function ouvrirAlerte(svc: SupabaseClient, qui: string, alerteId: string): Promise<Resultat<Record<string, unknown>>> {
  const { reglages, illisible } = await lireReglagesAcces(svc);
  // Panne : rien ne s'ouvre, et aucun refus n'est note au nom de la personne.
  if (illisible) return { ok: false, erreur: "lecture" };
  if (!estResponsableConformite(qui, reglages)) {
    await journaliser(svc, { qui, objet: "alerte", action: "refus", cible_id: alerteId });
    return { ok: false, erreur: "reserve_responsables" };
  }
  const { data: ref, error: eRef } = await svc.from("kyc_alertes").select("reference").eq("id", alerteId).maybeSingle();
  if (eRef) return { ok: false, erreur: "lecture" };
  if (!ref) return { ok: false, erreur: "introuvable" };
  if (!(await journaliser(svc, { qui, objet: "alerte", action: "ouverture", cible_id: alerteId, cible_reference: ref.reference as string }))) return { ok: false, erreur: "journal" };
  const { data, error } = await svc.from("kyc_alertes").select("*").eq("id", alerteId).maybeSingle();
  if (error || !data) return { ok: false, erreur: "lecture" };
  return { ok: true, valeur: ouvrir("kyc_alertes", data as Record<string, unknown>) };
}

/** Une alerte ouverte existe-t-elle sur l'affaire ? (responsables seulement) */
export async function alerteOuverteSurAffaire(svc: SupabaseClient, qui: string, affaireId: string): Promise<boolean | undefined> {
  const reglages = await chargerReglagesAcces(svc);
  if (!estResponsableConformite(qui, reglages)) return undefined;
  // Lecture impossible : comptee comme une alerte ouverte (audit I165), jamais comme « rien ».
  return (await alerteOuverte(svc, affaireId)) ?? true;
}

/** Alerte ouverte sur l'affaire ? null si la lecture echoue : l'appelant refuse alors de signer. */
export async function alerteOuverte(svc: SupabaseClient, affaireId: string): Promise<boolean | null> {
  const { count, error } = await svc.from("kyc_alertes").select("id", { count: "exact", head: true }).eq("affaire_id", affaireId).eq("statut", "ouverte");
  if (error || count === null) {
    console.error("[conformite/donnees] alertes illisibles", { code: error?.code });
    return null;
  }
  return count > 0;
}

// ---------------------------------------------------------------------------
// Affaire complete (documents, mail, blocage)
// ---------------------------------------------------------------------------

export type ContactOuvert = {
  id: string;
  reference: string;
  type_contact: TypeContact;
  nom: string | null;
  prenom: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  date_naissance: string | null;
  lieu_naissance: string | null;
  nationalite: string | null;
  langue: Langue;
};

export type AffaireComplete = {
  affaire: { id: string; reference: string; type_affaire: TypeAffaire; prix: number | null; date_compromis_prevue: string | null; notaire: string | null; statut: string };
  /** Documents exacts (SQL 55) : adresse exacte, compromis, acte, champs inconnus. Absent : rien de connu. */
  details?: DetailsAffaire;
  /** Agenda (SQL 94) : jour du rendez-vous de signature relie a l'affaire. Il passe avant la date prevue notee sur l'affaire. */
  rdv?: DatesRdv;
  bien: { id: string; reference: string | null; titre: string | null; commune: string | null } | null;
  parties: {
    id: string;
    role: Role;
    avec_pret: boolean | null;
    contact: ContactOuvert;
    societe: ContactOuvert | null;
    dossier: Record<string, unknown> | null;
    pieces: { type_piece: string; statut: string; bloquante: boolean }[];
    filtrages: { source: string; fait_le: string; resultat: string }[];
  }[];
};

export async function chargerAffaire(svc: SupabaseClient, affaireId: string): Promise<Resultat<AffaireComplete>> {
  const { data: a, error } = await svc
    .from("crm_affaires")
    .select("id,reference,type_affaire,prix,date_compromis_prevue,notaire,statut,property_id,properties(id,reference,title_fr,city)")
    .eq("id", affaireId)
    .maybeSingle();
  if (error) return { ok: false, erreur: "lecture" };
  if (!a) return { ok: false, erreur: "introuvable" };
  const ao = ouvrir("crm_affaires", a as Record<string, unknown>) as Record<string, unknown>;
  type BienLu = { id: string; reference: string | null; title_fr: string | null; city: string | null };
  const lu = (a as unknown as { properties?: BienLu | BienLu[] | null }).properties ?? null;
  const p = Array.isArray(lu) ? (lu[0] ?? null) : lu;
  const { data: parts, error: eParties } = await svc
    .from("crm_parties")
    .select("id,role,avec_pret,contact:crm_contacts!crm_parties_contact_id_fkey(*),societe:crm_contacts!crm_parties_societe_representee_id_fkey(*),kyc_dossiers(*, kyc_pieces(type_piece,statut,bloquante), kyc_filtrages(source,fait_le,resultat))")
    .eq("affaire_id", affaireId);
  // Audit I167 : une affaire sans ses parties n'est jamais rendue comme complete.
  if (eParties || !parts) return { ok: false, erreur: "lecture" };
  const parties = parts.map((row) => {
    const r = row as Record<string, unknown>;
    const dossiers = (r.kyc_dossiers as Record<string, unknown>[] | Record<string, unknown> | null) ?? null;
    const dossier = Array.isArray(dossiers) ? (dossiers[0] ?? null) : dossiers;
    return {
      id: r.id as string,
      role: r.role as Role,
      avec_pret: (r.avec_pret as boolean | null) ?? null,
      contact: ouvrir("crm_contacts", r.contact as Record<string, unknown>) as unknown as ContactOuvert,
      societe: r.societe ? (ouvrir("crm_contacts", r.societe as Record<string, unknown>) as unknown as ContactOuvert) : null,
      dossier: dossier ? ouvrir("kyc_dossiers", dossier) : null,
      pieces: ((dossier?.kyc_pieces as { type_piece: string; statut: string; bloquante: boolean }[]) ?? []),
      filtrages: ((dossier?.kyc_filtrages as { source: string; fait_le: string; resultat: string }[]) ?? []),
    };
  });
  const details = await lireDetails(svc, affaireId);
  // Panne : les documents ne partent pas avec une adresse ou une date qui manque.
  if (!details) return { ok: false, erreur: "lecture" };
  // Agenda : sans lui, une piece qui expire avant la signature pourrait passer. Pas encore cree (SQL 94) : aucune date.
  const rdv = await datesParAffaire(svc, new Date(), affaireId);
  if (!rdv.ok) return { ok: false, erreur: "lecture" };
  return {
    ok: true,
    valeur: {
      details,
      rdv: rdv.parAffaire.get(affaireId),
      affaire: {
        id: ao.id as string,
        reference: ao.reference as string,
        type_affaire: ao.type_affaire as TypeAffaire,
        prix: ao.prix === null || ao.prix === undefined ? null : Number(ao.prix),
        date_compromis_prevue: (ao.date_compromis_prevue as string | null) ?? null,
        notaire: (ao.notaire as string | null) ?? null,
        statut: ao.statut as string,
      },
      bien: p ? { id: p.id, reference: p.reference, titre: p.title_fr, commune: p.city } : null,
      parties,
    },
  };
}

/** Colonnes de crm_affaires lues pour les documents exacts (SQL 55). */
export const COLONNES_DETAILS = "bien_rue,bien_code_postal,bien_localite,bien_pays,compromis_etat,date_acte_prevue,acte_precision,champs_inconnus";

/** Details d'une affaire (SQL 55) ; SQL absent ou panne : details vides, jamais d'erreur. */
export async function chargerDetailsAffaire(svc: SupabaseClient, affaireId: string): Promise<DetailsAffaire> {
  return (await lireDetails(svc, affaireId)) ?? { ...DETAILS_VIDES, sql55: false };
}

/** null : lecture en panne (SQL 55 absent : details vides). */
async function lireDetails(svc: SupabaseClient, affaireId: string): Promise<DetailsAffaire | null> {
  const { data, error } = await svc.from("crm_affaires").select(COLONNES_DETAILS).eq("id", affaireId).maybeSingle();
  if (error && !sqlAbsent(error)) {
    console.error("[conformite/donnees] details de l'affaire illisibles", { code: error.code });
    return null;
  }
  if (error || !data) return { ...DETAILS_VIDES, sql55: !error };
  try {
    return detailsDepuisLigne(ouvrir("crm_affaires", data as unknown as Record<string, unknown>) as Record<string, unknown>);
  } catch {
    return { ...DETAILS_VIDES, sql55: true };
  }
}

/** Etat des parties d'une affaire chargee, pour les regles de regles.ts (chantier 2B : exporte). */
export function partiesEtat(a: AffaireComplete): PartieEtat[] {
  return a.parties.map((p) => ({
    role: p.role,
    contact_reference: p.contact.reference,
    dossier: p.dossier
      ? {
          reference: String(p.dossier.reference),
          decision: (p.dossier.decision as never) ?? null,
          valide_le: (p.dossier.valide_le as string | null) ?? null,
          niveau_risque: (p.dossier.niveau_risque as never) ?? null,
          vr_accord_gerant: p.dossier.vr_accord_gerant === true,
          piece_expiration: (p.dossier.piece_expiration as string | null) ?? null,
          ppe_controle_fait: p.dossier.ppe_controle_fait === true,
        }
      : null,
    pieces: p.pieces as PartieEtat["pieces"],
    filtrages: p.filtrages as PartieEtat["filtrages"],
  }));
}

/** Midi UTC du jour prevu ; date absente ou passee : undefined (la regle compte alors a aujourd'hui). */
const jourPrevu = (date: string | null | undefined, maintenant: Date): Date | undefined => (date && joursAvant(date, maintenant) >= 0 ? new Date(`${date.slice(0, 10)}T12:00:00Z`) : undefined);

/** Dates de signature d'une affaire : le rendez-vous de l'agenda, sinon la date prevue notee sur l'affaire. */
export const datesPrevues = (a: Pick<AffaireComplete, "affaire" | "details" | "rdv">) => ({
  compromisPrevu: a.rdv?.compromis ?? a.affaire.date_compromis_prevue,
  actePrevu: a.rdv?.acte ?? a.details?.acteDate ?? null,
});

/**
 * Raisons de blocage structurees d'une affaire chargee (chantier 2B : les
 * ecrans les traduisent), a la date prevue de cette signature : compromis,
 * bail ou acte. `alerteOuverte` : responsable ou suppleant seulement.
 */
export function blocageAffaireDetail(a: AffaireComplete, signature: Signature, opts: { maintenant?: Date; alerteOuverte?: boolean } = {}): RaisonBlocage[] {
  const maintenant = opts.maintenant ?? new Date();
  const { compromisPrevu, actePrevu } = datesPrevues(a);
  const dateSignature = jourPrevu(signature === "acte" ? actePrevu : compromisPrevu, maintenant);
  return raisonsBlocageDetail({ affaire: a.affaire, parties: partiesEtat(a), signature, maintenant, dateSignature, alerteOuverte: opts.alerteOuverte });
}

/**
 * Signature que les ecrans regardent : la prochaine prevue (meme regle que la
 * carte du Briefing), sinon celle qui suit le type de l'affaire, a aujourd'hui.
 */
export function signatureAVenir(a: AffaireComplete, maintenant: Date = new Date()): { signature: Signature; date: Date | undefined } {
  const signature = a.affaire.type_affaire === "vente" ? ("compromis" as const) : ("bail" as const);
  const p = prochaineSignature({ signature, compromisFait: a.affaire.statut !== "en_cours" || a.details?.compromisEtat === "signe", ...datesPrevues(a) }, maintenant);
  return p ? { signature: p.signature, date: jourPrevu(p.date, maintenant) } : { signature, date: undefined };
}

/** Raisons de blocage d'une affaire chargee (references seulement). */
export function blocageAffaire(a: AffaireComplete, signature: Signature, opts: { maintenant?: Date; alerteOuverte?: boolean } = {}): string[] {
  return [...new Set(blocageAffaireDetail(a, signature, opts).map(texteRaison))];
}
