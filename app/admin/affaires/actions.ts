"use server";

// Chantier 2B (dec. 2026) : actions serveur des ecrans des affaires.
// Admin seulement (liste autorisee + session aal2), verifie en PREMIER dans
// chaque action, avant toute lecture ou ecriture. Entrees validees (UUID,
// listes fermees, dates, longueurs), codes de refus fermes traduits a
// l'ecran (namespace admin_affaires). Chaque creation, modification ou
// envoi laisse une ligne au journal des acces.
// Le statut d'une affaire ne change JAMAIS ici : seulement par
// changerStatutAffaireAction (app/admin/conformite/actions.ts), qui applique
// la regle de blocage.
import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/admin/require-admin";
import { ouvrir, sceller } from "@/lib/conformite/chiffrement";
import { ajouterPartie, chargerAffaire, creerAffaire } from "@/lib/conformite/donnees";
import { chargerReglagesTraduction, estLangueDoc, genererDocumentsClient, langueAutorisee, langueDoc, type LangueDoc } from "@/lib/conformite/documents/generer";
import { journaliser } from "@/lib/conformite/journal";
import { estDans, FINANCEMENTS, ROLES, TYPES_AFFAIRE, type Role, type TypeAffaire } from "@/lib/conformite/listes";
import { envoyerDocumentsAJulien } from "@/lib/conformite/mail";
import { typeLocationPour } from "@/lib/conformite/regles";
import { dateValide, DOCS, documentsPrevus, type CodeDoc } from "@/lib/crm/affaires-calculs";
import { erreurSchema } from "@/lib/crm/affaires";
import { CHAMPS_UTILES, ETATS_COMPROMIS, PRECISIONS_ACTE } from "@/lib/crm/affaire-details";
import { codePostalLu } from "@/lib/crm/fiche";
import { validerAdresse } from "@/lib/crm/fiche-adresse";
import { luxembourgIsoDate } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { emailClient } from "@/lib/email/layout";
import type { RaisonRefusEnvoi, ResultatEnvoiDocuments } from "@/app/admin/conformite/actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIX_MAX = 1_000_000_000;
const NOTAIRE_MAX = 200;

/**
 * Contact qui peut entrer dans une affaire : null s'il n'existe pas ou si sa
 * fiche a ete fusionnee dans une autre (audit C15) ; "panne" si la lecture echoue.
 */
async function contactOuvert(svc: ReturnType<typeof supabaseService>, colonne: "id" | "reference", valeur: string): Promise<{ id: string; reference: string; type_contact: string } | null | "panne"> {
  const { data, error } = await svc.from("crm_contacts").select("id,reference,type_contact,fusionne_dans").eq(colonne, valeur).maybeSingle();
  if (error) return "panne";
  const c = data as { id: string; reference: string; type_contact: string; fusionne_dans: string | null } | null;
  return c && !c.fusionne_dans ? c : null;
}

/** Montant saisi : "1 490 000", "1490000,50" ; vide : null ; invalide : NaN. */
function lireMontant(v: unknown): number | null {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(String(v).replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= PRIX_MAX ? n : NaN;
}

// ---------------------------------------------------------------------------
// Nouvelle affaire
// ---------------------------------------------------------------------------

export type RefusAffaire = "interdit" | "saisie" | "type" | "prix" | "bien" | "date" | "notaire" | "contact" | "role" | "cle_absente" | "journal" | "echec";

/**
 * Cree une affaire. Location : le type est deduit du loyer mensuel (regle du
 * seuil, la meme que la contrainte de la base). Charge : l'administrateur.
 * Journal ecrit AVANT toute ecriture (audit A33). Une fois l'affaire creee,
 * jamais « echec » : sa reference et ce qui manque (audit IA5), sinon un
 * second essai la creerait en double.
 */
export async function creerAffaireAction(input: { type: string; propertyId?: string | null; prix?: string | number | null; dateCompromis?: string | null; notaire?: string | null; contact?: string | null; role?: string | null }): Promise<{ ok: true; reference: string; avertissement?: "partie" | "adresse" } | { ok: false; raison: RefusAffaire }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || typeof input !== "object") return { ok: false, raison: "saisie" };
  // « Creer l'affaire » depuis un contact : reference du contact et role de partie (liste fermee).
  const contactRef = input.contact ? String(input.contact) : null;
  if (contactRef && !/^C-\d{4}-\d{4,}$/.test(contactRef)) return { ok: false, raison: "contact" };
  if (contactRef && !estDans(ROLES, input.role)) return { ok: false, raison: "role" };
  if (!estDans(TYPES_AFFAIRE, input.type)) return { ok: false, raison: "type" };
  const prix = lireMontant(input.prix);
  if (Number.isNaN(prix)) return { ok: false, raison: "prix" };
  const propertyId = input.propertyId ? String(input.propertyId) : null;
  if (propertyId && !UUID.test(propertyId)) return { ok: false, raison: "bien" };
  const date = input.dateCompromis ? String(input.dateCompromis) : null;
  if (date && !dateValide(date)) return { ok: false, raison: "date" };
  const notaire = input.notaire ? String(input.notaire).trim() : null;
  if (notaire && notaire.length > NOTAIRE_MAX) return { ok: false, raison: "notaire" };
  const type: TypeAffaire = input.type !== "vente" && prix !== null ? typeLocationPour(prix) : input.type;
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  if (propertyId) {
    const { data: bien, error } = await svc.from("properties").select("id").eq("id", propertyId).maybeSingle();
    if (error) return { ok: false, raison: "echec" };
    if (!bien) return { ok: false, raison: "bien" };
  }
  let contactId: string | null = null;
  if (contactRef) {
    const c = await contactOuvert(svc, "reference", contactRef);
    if (c === "panne") return { ok: false, raison: "echec" };
    if (!c) return { ok: false, raison: "contact" };
    contactId = c.id;
  }
  if (!(await journaliser(svc, { qui, objet: "affaire", action: "creation", detail: type }))) return { ok: false, raison: "journal" };
  const saisie = { property_id: propertyId, type_affaire: type, prix, date_compromis_prevue: date, notaire };
  let r = await creerAffaire(svc, { ...saisie, charge_par: qui.toLowerCase() });
  // SQL 50 pas encore execute : colonne charge_par absente, creation sans elle.
  if (!r.ok && erreurSchema(r.erreur)) r = await creerAffaire(svc, saisie);
  if (!r.ok) return { ok: false, raison: r.erreur === "cle_absente" ? "cle_absente" : "echec" };
  // Documents exacts : adresse exacte reprise de la derniere affaire du meme bien
  // (valeurs chiffrees copiees telles quelles, meme champ, jamais dechiffrees ici).
  let avertissement: "partie" | "adresse" | undefined;
  if (propertyId) {
    const { data: prec, error: ePrec } = await svc
      .from("crm_affaires")
      .select("bien_rue,bien_code_postal,bien_localite,bien_pays")
      .eq("property_id", propertyId)
      .neq("id", r.valeur.id)
      .not("bien_rue", "is", null)
      .order("cree_le", { ascending: false })
      .limit(1)
      .maybeSingle();
    const eCopie = prec ? (await svc.from("crm_affaires").update(prec).eq("id", r.valeur.id)).error : ePrec;
    if (eCopie && !erreurSchema(eCopie.code)) avertissement = "adresse";
  }
  // Seconde ligne, avec la reference que la base vient de donner.
  await journaliser(svc, { qui, objet: "affaire", action: "creation", cible_id: r.valeur.id, cible_reference: r.valeur.reference, detail: type });
  if (contactId && contactRef) {
    const role = input.role as Role;
    const trace = await journaliser(svc, { qui, objet: "affaire", action: "modification", cible_id: r.valeur.id, cible_reference: r.valeur.reference, detail: `partie ajoutee : ${role} ${contactRef}` });
    if (!trace || !(await ajouterPartie(svc, { affaire_id: r.valeur.id, contact_id: contactId, role })).ok) avertissement = "partie";
  }
  return { ok: true, reference: r.valeur.reference, ...(avertissement ? { avertissement } : {}) };
}

// ---------------------------------------------------------------------------
// Parties
// ---------------------------------------------------------------------------

export type RefusPartie = "interdit" | "saisie" | "role" | "financement" | "introuvable" | "societe" | "deja_partie" | "journal" | "echec";

export async function ajouterPartieAction(input: { affaireId: string; contactId: string; role: string; societeId?: string | null; financement?: string | null }): Promise<{ ok: true } | { ok: false; raison: RefusPartie }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || !UUID.test(String(input.affaireId)) || !UUID.test(String(input.contactId))) return { ok: false, raison: "saisie" };
  if (!estDans(ROLES, input.role)) return { ok: false, raison: "role" };
  const societeId = input.societeId ? String(input.societeId) : null;
  if (societeId && (!UUID.test(societeId) || societeId === input.contactId)) return { ok: false, raison: "societe" };
  const financement = input.financement ?? null;
  if (financement !== null && !estDans(FINANCEMENTS, financement)) return { ok: false, raison: "financement" };
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  const { data: affaire, error } = await svc.from("crm_affaires").select("id,reference").eq("id", input.affaireId).maybeSingle();
  const contact = await contactOuvert(svc, "id", input.contactId);
  if (error || contact === "panne") return { ok: false, raison: "echec" };
  if (!affaire || !contact) return { ok: false, raison: "introuvable" };
  if (societeId) {
    const soc = await contactOuvert(svc, "id", societeId);
    if (soc === "panne") return { ok: false, raison: "echec" };
    if (!soc || soc.type_contact !== "societe") return { ok: false, raison: "societe" };
  }
  // Audit A33 : journal AVANT l'ecriture, comme partout ailleurs.
  if (!(await journaliser(svc, { qui, objet: "affaire", action: "modification", cible_id: input.affaireId, cible_reference: String(affaire.reference), detail: `partie ajoutee : ${input.role} ${contact.reference}` }))) return { ok: false, raison: "journal" };
  const r = await ajouterPartie(svc, { affaire_id: input.affaireId, contact_id: input.contactId, role: input.role, societe_representee_id: societeId, avec_pret: financement === null ? null : financement === "pret" });
  return r.ok ? { ok: true } : { ok: false, raison: r.erreur === "23505" ? "deja_partie" : "echec" };
}

/** Ouvre le dossier de conformite d'une partie (ligne kyc_dossiers), puis le journal. */
export async function ouvrirDossierPartieAction(input: { partieId: string }): Promise<{ ok: true; reference: string } | { ok: false; raison: "interdit" | "saisie" | "introuvable" | "journal" | "echec" }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || !UUID.test(String(input.partieId))) return { ok: false, raison: "saisie" };
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  const { data: partie, error: ePartie } = await svc.from("crm_parties").select("id").eq("id", input.partieId).maybeSingle();
  if (ePartie) return { ok: false, raison: "echec" };
  if (!partie) return { ok: false, raison: "introuvable" };
  const { data: existant, error: eDossier } = await svc.from("kyc_dossiers").select("id,reference").eq("partie_id", input.partieId).maybeSingle();
  // Audit I176 : dossier illisible n'est pas dossier absent (un second serait cree).
  if (eDossier) return { ok: false, raison: "echec" };
  let dossier = existant;
  if (!dossier) {
    // Audit A33 : journal AVANT la creation, puis la ligne avec la reference donnee par la base.
    if (!(await journaliser(svc, { qui, objet: "dossier", action: "creation", detail: `partie ${input.partieId}` }))) return { ok: false, raison: "journal" };
    const { data, error } = await svc.from("kyc_dossiers").insert({ partie_id: input.partieId }).select("id,reference").single();
    if (error || !data) return { ok: false, raison: "echec" };
    dossier = data;
    await journaliser(svc, { qui, objet: "dossier", action: "creation", cible_id: String(data.id), cible_reference: String(data.reference) });
  }
  return { ok: true, reference: String(dossier.reference) };
}

// ---------------------------------------------------------------------------
// Relance d'une piece manquante
// ---------------------------------------------------------------------------

/**
 * Note la relance (relance_le = aujourd'hui) et prepare l'e-mail au client
 * (lien mailto) : Julien le relit dans sa messagerie avant l'envoi. Rien ne
 * part d'ici.
 */
export async function relancerPieceAction(input: { pieceId: string }): Promise<{ ok: true; mailto: string; relanceLe: string } | { ok: false; raison: "interdit" | "saisie" | "introuvable" | "journal" | "echec" }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || !UUID.test(String(input.pieceId))) return { ok: false, raison: "saisie" };
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  const { data: piece, error: ePiece } = await svc
    .from("kyc_pieces")
    .select("id,type_piece,statut,dossier:kyc_dossiers(reference,partie:crm_parties(contact:crm_contacts!crm_parties_contact_id_fkey(email,prenom,nom,langue),affaire:crm_affaires(reference)))")
    .eq("id", input.pieceId)
    .maybeSingle();
  if (ePiece) return { ok: false, raison: "echec" };
  if (!piece || piece.statut !== "manque") return { ok: false, raison: "introuvable" };
  const un = (v: unknown): Record<string, unknown> | null => {
    const x = Array.isArray(v) ? v[0] : v;
    return x && typeof x === "object" ? (x as Record<string, unknown>) : null;
  };
  const dossier = un(piece.dossier);
  const partie = un(dossier?.partie);
  const contactLu = un(partie?.contact);
  const affaire = un(partie?.affaire);
  const contact = contactLu ? (ouvrir("crm_contacts", contactLu) as Record<string, unknown>) : null;

  // Audit A33 : journal AVANT l'ecriture ; IA6 : jour de Luxembourg.
  const trace = await journaliser(svc, { qui, objet: "piece", action: "modification", cible_id: input.pieceId, cible_reference: dossier ? String(dossier.reference) : null, detail: `relance : ${String(piece.type_piece)}` });
  if (!trace) return { ok: false, raison: "journal" };
  const le = luxembourgIsoDate();
  const { error } = await svc.from("kyc_pieces").update({ relance_le: le }).eq("id", input.pieceId);
  if (error) return { ok: false, raison: "echec" };

  // Langue du client si sa traduction est validee, sinon le francais.
  const langueClient: LangueDoc = langueDoc(contact?.langue);
  const langue: LangueDoc = langueAutorisee(langueClient, await chargerReglagesTraduction(svc)) ? langueClient : "fr";
  const t = await getTranslations({ locale: langue, namespace: "admin_affaires" });
  const tl = await getTranslations({ locale: langue, namespace: "admin_listes" });
  const nomPiece = tl(`types_piece.${String(piece.type_piece)}`);
  const sujet = t("relance_mail.sujet", { affaire: affaire ? String(affaire.reference) : "" });
  // Etape 11 : corps par le modele unique des e-mails clients (version texte,
  // un lien mailto ne porte pas de HTML).
  const corps = emailClient({ lang: langue, corps: t("relance_mail.corps", { piece: nomPiece }) }).text;
  const email = typeof contact?.email === "string" ? contact.email : "";
  const mailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
  return { ok: true, mailto, relanceLe: le };
}

// ---------------------------------------------------------------------------
// Avant la signature et cloture (colonnes du SQL 50)
// ---------------------------------------------------------------------------

export type RefusModif = "interdit" | "saisie" | "introuvable" | "sql50" | "journal" | "echec";

const CONTROLES = ["prix_conforme_marche", "flux_paiement_coherents"] as const;

async function majAffaire(svc: ReturnType<typeof supabaseService>, qui: string, affaireId: string, champs: Record<string, unknown>, detail: string): Promise<{ ok: true } | { ok: false; raison: RefusModif }> {
  const { data: a, error: eLecture } = await svc.from("crm_affaires").select("id,reference").eq("id", affaireId).maybeSingle();
  if (eLecture) return { ok: false, raison: "echec" };
  if (!a) return { ok: false, raison: "introuvable" };
  // Liste fermee de colonnes : jamais le statut (voir changerStatutAffaireAction).
  const permis = ["prix_conforme_marche", "flux_paiement_coherents", "date_acte", "fin_relation"];
  if (!Object.keys(champs).length || Object.keys(champs).some((k) => !permis.includes(k))) return { ok: false, raison: "saisie" };
  if (!(await journaliser(svc, { qui, objet: "affaire", action: "modification", cible_id: affaireId, cible_reference: String(a.reference), detail }))) return { ok: false, raison: "journal" };
  const { error } = await svc.from("crm_affaires").update(champs).eq("id", affaireId);
  return error ? { ok: false, raison: erreurSchema(error.code) ? "sql50" : "echec" } : { ok: true };
}

/** Prix compare au marche, flux de paiement coherents : oui, non ou vide. */
export async function enregistrerControleAction(input: { affaireId: string; champ: string; valeur: boolean | null }): Promise<{ ok: true } | { ok: false; raison: RefusModif }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || !UUID.test(String(input.affaireId)) || !(CONTROLES as readonly string[]).includes(input.champ)) return { ok: false, raison: "saisie" };
  if (input.valeur !== null && typeof input.valeur !== "boolean") return { ok: false, raison: "saisie" };
  const svc = supabaseService();
  return majAffaire(svc, admin.user.email ?? "inconnu", input.affaireId, { [input.champ]: input.valeur }, `${input.champ} : ${input.valeur === null ? "vide" : input.valeur ? "oui" : "non"}`);
}

/**
 * Reporte la fin de relation saisie sur les dossiers de l'affaire (audit A9,
 * E9) : la base en deduit elle-meme la fin de conservation. Un dossier qui
 * porte deja une autre date la garde. Journal avant chaque ecriture.
 */
async function reporterFinRelation(svc: ReturnType<typeof supabaseService>, qui: string, affaireId: string, fin: string | null): Promise<RefusModif | null> {
  const { data: a, error: eA } = await svc.from("crm_affaires").select("fin_relation").eq("id", affaireId).maybeSingle();
  if (eA) return erreurSchema(eA.code) ? "sql50" : "echec";
  if (!a) return "introuvable";
  const { data: parties, error: eP } = await svc.from("crm_parties").select("id").eq("affaire_id", affaireId);
  if (eP) return "echec";
  if (!parties?.length) return null;
  const { data: dossiers, error: eD } = await svc.from("kyc_dossiers").select("id,reference,fin_relation").in("partie_id", parties.map((p) => String(p.id)));
  if (eD) return "echec";
  for (const d of dossiers ?? []) {
    const actuelle = d.fin_relation ?? null;
    if (actuelle === fin || (actuelle !== null && actuelle !== a.fin_relation)) continue;
    if (!(await journaliser(svc, { qui, objet: "dossier", action: "modification", cible_id: String(d.id), cible_reference: String(d.reference), detail: `fin de relation : ${fin ?? "vide"}` }))) return "journal";
    if ((await svc.from("kyc_dossiers").update({ fin_relation: fin }).eq("id", d.id)).error) return "echec";
  }
  return null;
}

/**
 * Date de l'acte et fin de la relation (la conservation se calcule seule).
 * Dossiers d'abord, affaire ensuite : apres un echec, un second essai termine.
 */
export async function enregistrerClotureAction(input: { affaireId: string; dateActe: string | null; finRelation: string | null }): Promise<{ ok: true } | { ok: false; raison: RefusModif }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || !UUID.test(String(input.affaireId))) return { ok: false, raison: "saisie" };
  const dateActe = input.dateActe ? String(input.dateActe) : null;
  const finRelation = input.finRelation ? String(input.finRelation) : null;
  if ((dateActe && !dateValide(dateActe)) || (finRelation && !dateValide(finRelation))) return { ok: false, raison: "saisie" };
  const svc = supabaseService();
  const refus = await reporterFinRelation(svc, admin.user.email ?? "inconnu", input.affaireId, finRelation);
  if (refus) return { ok: false, raison: refus };
  return majAffaire(svc, admin.user.email ?? "inconnu", input.affaireId, { date_acte: dateActe, fin_relation: finRelation }, `cloture : acte ${dateActe ?? "vide"}, fin ${finRelation ?? "vide"}`);
}

// ---------------------------------------------------------------------------
// Documents exacts (SQL 55) : le bien, le compromis, l'acte, champs inconnus
// ---------------------------------------------------------------------------

export type RefusDetails = "interdit" | "saisie" | "introuvable" | "adresse_rue" | "adresse_code_postal" | "adresse_ville" | "adresse_pays" | "date" | "prix" | "notaire" | "sql55" | "cle_absente" | "journal" | "echec";

export type SaisieDetails = {
  affaireId: string;
  adresse?: { rue: string | null; code_postal: string | null; ville: string | null; pays: string | null };
  compromisEtat?: string | null;
  dateCompromis?: string | null;
  actePrecision?: string | null;
  dateActe?: string | null;
  prix?: string | number | null;
  notaire?: string | null;
  inconnus?: string[];
};

/**
 * Enregistre les details d'une affaire (seulement les cles fournies) :
 * adresse exacte en 4 champs chiffres (code postal et localite verifies au
 * Luxembourg), compromis ou bail (signe, prevu), acte ou entree (le, au plus
 * tard le), prix ou loyer, notaire (chiffre), champs « inconnu pour
 * l'instant ». Le journal ne garde que le nom des champs, jamais leur valeur.
 */
export async function enregistrerDetailsAffaireAction(input: SaisieDetails): Promise<{ ok: true } | { ok: false; raison: RefusDetails }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || typeof input !== "object" || !UUID.test(String(input.affaireId))) return { ok: false, raison: "saisie" };
  const champs: Record<string, unknown> = {};
  if (input.adresse !== undefined) {
    const a = input.adresse;
    if (!a || typeof a !== "object") return { ok: false, raison: "saisie" };
    const propre = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
    const adresse = { rue: propre(a.rue), code_postal: propre(a.code_postal), ville: propre(a.ville), pays: propre(a.pays) };
    if (adresse.pays === "LU" && adresse.code_postal) adresse.code_postal = codePostalLu(adresse.code_postal) ?? adresse.code_postal;
    const e = validerAdresse(adresse);
    if (e) return { ok: false, raison: e as RefusDetails };
    Object.assign(champs, { bien_rue: adresse.rue, bien_code_postal: adresse.code_postal, bien_localite: adresse.ville, bien_pays: adresse.pays });
  }
  if (input.compromisEtat !== undefined) {
    if (input.compromisEtat !== null && !(ETATS_COMPROMIS as readonly string[]).includes(input.compromisEtat)) return { ok: false, raison: "saisie" };
    champs.compromis_etat = input.compromisEtat;
  }
  if (input.dateCompromis !== undefined) {
    if (input.dateCompromis !== null && !dateValide(input.dateCompromis)) return { ok: false, raison: "date" };
    champs.date_compromis_prevue = input.dateCompromis;
  }
  if (input.actePrecision !== undefined) {
    if (input.actePrecision !== null && !(PRECISIONS_ACTE as readonly string[]).includes(input.actePrecision)) return { ok: false, raison: "saisie" };
    champs.acte_precision = input.actePrecision;
  }
  if (input.dateActe !== undefined) {
    if (input.dateActe !== null && !dateValide(input.dateActe)) return { ok: false, raison: "date" };
    champs.date_acte_prevue = input.dateActe;
  }
  let prix: number | null | undefined;
  if (input.prix !== undefined) {
    prix = lireMontant(input.prix);
    if (Number.isNaN(prix)) return { ok: false, raison: "prix" };
    champs.prix = prix;
  }
  if (input.notaire !== undefined) {
    const n = input.notaire === null ? null : String(input.notaire).trim() || null;
    if (n && n.length > NOTAIRE_MAX) return { ok: false, raison: "notaire" };
    champs.notaire = n;
  }
  if (input.inconnus !== undefined) {
    if (!Array.isArray(input.inconnus) || input.inconnus.some((x) => !(CHAMPS_UTILES as readonly string[]).includes(x))) return { ok: false, raison: "saisie" };
    champs.champs_inconnus = [...new Set(input.inconnus)];
  }
  if (!Object.keys(champs).length) return { ok: false, raison: "saisie" };
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  const { data: a, error: eLecture } = await svc.from("crm_affaires").select("id,reference,type_affaire").eq("id", input.affaireId).maybeSingle();
  if (eLecture) return { ok: false, raison: "echec" };
  if (!a) return { ok: false, raison: "introuvable" };
  // Location : le type suit le loyer mensuel (regle du seuil, contrainte de la base).
  if (prix !== undefined && prix !== null && a.type_affaire !== "vente") champs.type_affaire = typeLocationPour(prix);
  let ligne: Record<string, unknown>;
  try {
    ligne = sceller("crm_affaires", champs);
  } catch {
    return { ok: false, raison: "cle_absente" };
  }
  const noms = Object.keys(champs).filter((k) => k !== "type_affaire");
  if (!(await journaliser(svc, { qui, objet: "affaire", action: "modification", cible_id: input.affaireId, cible_reference: String(a.reference), detail: `details : ${noms.join(", ")}` }))) return { ok: false, raison: "journal" };
  const { error } = await svc.from("crm_affaires").update(ligne).eq("id", input.affaireId);
  return error ? { ok: false, raison: erreurSchema(error.code) ? "sql55" : "echec" } : { ok: true };
}

// ---------------------------------------------------------------------------
// Envoi d'une partie des documents
// ---------------------------------------------------------------------------

/**
 * Meme chemin que envoyerDocumentsClientAction (garde, journal AVANT,
 * production des documents, envoi a Julien seulement), avec seulement les
 * documents coches. Le destinataire est fixe dans lib/conformite/mail.ts :
 * jamais le client.
 */
export async function envoyerDocumentsChoisisAction(input: { affaireId: string; partieId: string; langue: string; documents: string[] }): Promise<ResultatEnvoiDocuments | { ok: false; raison: "echec"; texte?: string }> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  if (!input || !UUID.test(String(input.affaireId)) || !UUID.test(String(input.partieId))) return { ok: false, raison: "saisie" };
  if (!estLangueDoc(input.langue)) return { ok: false, raison: "saisie" };
  const docs = Array.isArray(input.documents) ? input.documents : [];
  if (!docs.length || docs.length > DOCS.length || docs.some((d) => !(DOCS as readonly string[]).includes(d)) || new Set(docs).size !== docs.length) return { ok: false, raison: "saisie" };
  const langue: LangueDoc = input.langue;
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  const a = await chargerAffaire(svc, input.affaireId);
  if (!a.ok) return { ok: false, raison: a.erreur === "introuvable" ? "introuvable" : "echec" };
  const prevus = documentsPrevus(a.valeur, input.partieId);
  if (!prevus.length) return { ok: false, raison: "partie_introuvable" };
  const choisis = prevus.filter((d) => docs.includes(d.code));
  if (!choisis.length) return { ok: false, raison: "saisie" };
  const noms = new Set(choisis.flatMap((d) => d.fichiers.map((f) => f.nom)));
  const g= await genererDocumentsClient(a.valeur, input.partieId, { langue, reglages: await chargerReglagesTraduction(svc), seulement: [...noms] });
  if (!g.ok) return g.erreur === "texte_provisoire" ? { ok: false, raison: g.erreur, texte: g.texte } : { ok: false, raison: g.erreur };
  const fichiers = g.fichiers.filter((f) => noms.has(f.nom));
  if (!fichiers.length) return { ok: false, raison: "saisie" };

  // Journal juste avant l'envoi : un document refuse plus haut n'est jamais note comme envoye. Sans journal, rien ne part.
  const tracee = await journaliser(svc, { qui, objet: "envoi_documents", action: "envoi", cible_reference: a.valeur.affaire.reference, cible_id: input.partieId, detail: `documents : ${choisis.map((d) => d.code as CodeDoc).join(", ")}` });
  if (!tracee) return { ok: false, raison: "journal" };

  const r = await envoyerDocumentsAJulien(svc, { affaire: a.valeur, partieId: input.partieId, langue: g.langue, fichiers, envoyePar: qui });
  if (!r.ok) {
    const raison: RaisonRefusEnvoi = r.erreur === "destinataire_refuse" || r.erreur === "partie_introuvable" ? r.erreur : "envoi_echoue";
    return { ok: false, raison };
  }
  return { ok: true, documents: fichiers.map((f) => f.nom) };
}
