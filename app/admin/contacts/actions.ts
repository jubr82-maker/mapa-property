"use server";

// Chantier 2B (dec. 2026) : actions serveur des ecrans de contacts.
// Chaque action verifie l'admin EN PREMIER (liste autorisee + session aal2),
// valide toute entree (references, UUID, codes de liste, longueurs), puis
// appelle lib/crm/contacts.ts. Codes d'erreur fermes, traduits a l'ecran.
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/admin/require-admin";
import {
  ajouterEchange, annulerFusion, CHAMPS_FUSION, choixValide, definirProchaineAction, ecarterDoublon, enregistrerContact,
  executerReprise, fusionner, lireContactOuPanne, marquerFait, proposerBien, type ChampFusion, type SaisieComplete,
} from "@/lib/crm/contacts";
import { depuisSaisieLocale, estRefBien, estRefContact, estUuid } from "@/lib/crm/contacts-outils";
import { apresModification } from "@/lib/crm/controles";
import { estDans, LANGUES, SOURCES_CONTACT, TYPES_CONTACT } from "@/lib/conformite/listes";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { journaliser } from "@/lib/conformite/journal";
import { anonymiserContact } from "@/lib/crm/anonymiser";
import { effacerPersonne, listerPersonne, type ListePersonne } from "@/lib/crm/effacement";
import { marquerClientMapa, marquerConnu } from "@/lib/email/marquages";
import { preparerProposition } from "@/lib/email/proposer-bien";
import { biensCorrespondants, chargerBiens } from "@/lib/crm/contacts";
import { demandesDuContact } from "@/lib/crm/demandes";
import { enregistrerVue, supprimerVue } from "@/lib/crm/vues-contacts";
import { supabaseService } from "@/lib/supabase-service";

export type Echec = { ok: false; erreur: string; doublons?: string[] };
export type Reussite<T extends object = object> = { ok: true } & T;

const qui = (email: string | null | undefined) => email ?? "inconnu";
const chaines = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 40) : []);
const chaine = (v: unknown, max: number): string | null => (typeof v === "string" ? v.slice(0, max) : null);
const entier = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : NaN;
};

/** Saisie du formulaire (objet simple envoye par le navigateur) vers une saisie typee. */
function lireSaisie(v: Record<string, unknown>): SaisieComplete | null {
  if (!estDans(TYPES_CONTACT, v.type_contact)) return null;
  if (v.fiche !== undefined && (v.fiche === null || typeof v.fiche !== "object" || JSON.stringify(v.fiche).length > 20000)) return null;
  if (v.langue !== undefined && !estDans(LANGUES, v.langue)) return null;
  if (v.source !== undefined && v.source !== null && v.source !== "" && !estDans(SOURCES_CONTACT, v.source)) return null;
  const projet = v.projet === "" || v.projet === undefined ? null : v.projet;
  const action = chaine(v.prochaine_action, 400);
  const actionLe = typeof v.prochaine_action_le === "string" && v.prochaine_action_le ? depuisSaisieLocale(v.prochaine_action_le) : null;
  if (typeof v.prochaine_action_le === "string" && v.prochaine_action_le && !actionLe) return null;
  return {
    type_contact: v.type_contact,
    nom: chaine(v.nom, 400),
    prenom: chaine(v.prenom, 400),
    telephone: chaine(v.telephone, 400),
    email: chaine(v.email, 400),
    adresse: chaine(v.adresse, 400),
    langue: (v.langue as SaisieComplete["langue"]) ?? "fr",
    source: (v.source === "" || v.source === undefined ? null : v.source) as SaisieComplete["source"],
    roles: chaines(v.roles),
    projet: typeof projet === "string" ? projet : null,
    types_bien: chaines(v.types_bien),
    communes: chaines(v.communes),
    chambres_min: entier(v.chambres_min),
    budget_min: entier(v.budget_min),
    budget_max: entier(v.budget_max),
    options_bien: chaines(v.options_bien),
    prochaine_action: action,
    prochaine_action_le: actionLe,
    // Absent : inchange. null : a demander (IA29).
    ...(v.consentement_offres === undefined ? {} : { consentement_offres: typeof v.consentement_offres === "boolean" ? v.consentement_offres : null }),
    reference_externe: chaine(v.reference_externe, 80),
    charge_par: chaine(v.charge_par, 100),
    ...lireComplet(v),
  };
}

/** Contact complet : adresse en 4 champs, ce qu'il vend ou loue, fiche complete (absents : inchanges). */
function lireComplet(v: Record<string, unknown>): Pick<SaisieComplete, "adresse4" | "vend_types_bien" | "vend_commune" | "vend_prix" | "fiche"> {
  const out: Pick<SaisieComplete, "adresse4" | "vend_types_bien" | "vend_commune" | "vend_prix" | "fiche"> = {};
  const a = v.adresse4;
  if (a && typeof a === "object" && !Array.isArray(a)) {
    const x = a as Record<string, unknown>;
    out.adresse4 = { rue: chaine(x.rue, 250) || null, code_postal: chaine(x.code_postal, 20) || null, ville: chaine(x.ville, 120) || null, pays: chaine(x.pays, 4) || null };
  }
  if (v.vend_types_bien !== undefined) {
    out.vend_types_bien = chaines(v.vend_types_bien);
    out.vend_commune = chaine(v.vend_commune, 80) || null;
    const p = entier(v.vend_prix);
    out.vend_prix = p === null ? null : p;
  }
  // Validation fine dans lib/crm/fiche.ts (longueur deja bornee par lireSaisie).
  if (v.fiche && typeof v.fiche === "object" && !Array.isArray(v.fiche)) out.fiche = v.fiche as SaisieComplete["fiche"];
  return out;
}

/** Creation : nom, prenom (personne), telephone ou e-mail, et au moins un role. */
function creationIncomplete(s: SaisieComplete): string | null {
  if (!s.nom || !s.nom.trim()) return "nom";
  if (s.type_contact !== "societe" && (!s.prenom || !s.prenom.trim())) return "prenom_obligatoire";
  if (!(s.telephone ?? "").trim() && !(s.email ?? "").trim()) return "contact_obligatoire";
  if (!s.roles?.length) return "role_obligatoire";
  return null;
}

/** Creation (sans reference) ou modification (avec reference) d'un contact. */
export async function enregistrerContactAction(input: { reference?: string | null; forcer?: boolean; accordConfirme?: boolean; saisie: Record<string, unknown> }): Promise<Reussite<{ reference: string }> | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || typeof input !== "object" || !input.saisie || typeof input.saisie !== "object") return { ok: false, erreur: "saisie" };
  if (input.reference !== undefined && input.reference !== null && !estRefContact(input.reference)) return { ok: false, erreur: "reference" };
  const saisie = lireSaisie(input.saisie);
  if (!saisie) return { ok: false, erreur: "saisie" };
  if (!input.reference) {
    const manque = creationIncomplete(saisie);
    if (manque) return { ok: false, erreur: manque };
  }
  const svc = supabaseService();
  // Representants et beneficiaires : modifies depuis la fiche seulement ; les
  // liens deja enregistres sont gardes (un formulaire reste ouvert ne les efface pas).
  if (input.reference && saisie.fiche) {
    const avant = await lireContactOuPanne(svc, input.reference);
    if (!avant.ok) return { ok: false, erreur: avant.erreur };
    // Ancienne fiche illisible : l'enregistrer effacerait ses liens (I177).
    if (avant.valeur.contact.illisibles.length) return { ok: false, erreur: "illisible" };
    saisie.fiche = { ...saisie.fiche, representants: avant.valeur.contact.fiche.representants ?? [], beneficiaires: avant.valeur.contact.fiche.beneficiaires ?? [] };
  }
  const r = await enregistrerContact(svc, qui(admin.user.email), saisie, { reference: input.reference ?? null, forcer: input.forcer === true, accordConfirme: input.accordConfirme === true });
  if (!r.ok) return { ok: false, erreur: r.erreur, doublons: r.doublons };
  // Contact complet : un champ utile change, controles relances et validation retiree.
  if (input.reference) await apresModification(svc, qui(admin.user.email), r.valeur.reference);
  revalidatePath("/admin/contacts");
  return { ok: true, reference: r.valeur.reference };
}

export async function ajouterEchangeAction(input: { reference: string; type: string; texte: string }): Promise<Reussite | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estRefContact(input.reference) || typeof input.type !== "string") return { ok: false, erreur: "saisie" };
  if (typeof input.texte !== "string" || input.texte.length > 2000) return { ok: false, erreur: "texte" };
  const r = await ajouterEchange(supabaseService(), qui(admin.user.email), input.reference, input.type, input.texte);
  if (!r.ok) return { ok: false, erreur: r.erreur };
  revalidatePath(`/admin/contacts/${input.reference}`);
  return { ok: true };
}

export async function definirProchaineActionAction(input: { reference: string; texte: string; le: string }): Promise<Reussite | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estRefContact(input.reference) || typeof input.texte !== "string" || input.texte.length > 300) return { ok: false, erreur: "saisie" };
  const le = typeof input.le === "string" && input.le ? depuisSaisieLocale(input.le) : null;
  if (typeof input.le === "string" && input.le && !le) return { ok: false, erreur: "date" };
  const r = await definirProchaineAction(supabaseService(), qui(admin.user.email), input.reference, input.texte, le);
  if (!r.ok) return { ok: false, erreur: r.erreur };
  revalidatePath(`/admin/contacts/${input.reference}`);
  return { ok: true };
}

export async function marquerFaitAction(input: { reference: string }): Promise<Reussite | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estRefContact(input.reference)) return { ok: false, erreur: "saisie" };
  const r = await marquerFait(supabaseService(), qui(admin.user.email), input.reference);
  if (!r.ok) return { ok: false, erreur: r.erreur };
  revalidatePath(`/admin/contacts/${input.reference}`);
  return { ok: true };
}

/** « Proposer » : refus et accord verifies ici, puis message prepare avec le lien de desinscription, puis historique. */
export async function proposerBienAction(input: { reference: string; bien: string }): Promise<Reussite<{ mailto: string | null }> | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estRefContact(input.reference) || !estRefBien(input.bien)) return { ok: false, erreur: "saisie" };
  const svc = supabaseService();
  const message = await preparerProposition(svc, input.reference, input.bien);
  if (!message.ok) return { ok: false, erreur: message.erreur };
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_contacts" });
  const r = await proposerBien(svc, qui(admin.user.email), input.reference, input.bien, t("historique_bien_propose", { ref: input.bien }));
  if (!r.ok) return { ok: false, erreur: r.erreur };
  revalidatePath(`/admin/contacts/${input.reference}`);
  return { ok: true, mailto: message.mailto };
}

export async function ecarterDoublonAction(input: { a: string; b: string }): Promise<Reussite | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estRefContact(input.a) || !estRefContact(input.b) || input.a === input.b) return { ok: false, erreur: "saisie" };
  const r = await ecarterDoublon(supabaseService(), qui(admin.user.email), input.a, input.b);
  if (!r.ok) return { ok: false, erreur: r.erreur };
  revalidatePath("/admin/contacts");
  return { ok: true };
}

/** Fusion : la fiche A est gardee, la fiche B absorbee ; choix ligne par ligne ("a" ou "b"). */
export async function fusionnerAction(input: { a: string; b: string; choix: Record<string, string> }): Promise<Reussite<{ reference: string }> | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estRefContact(input.a) || !estRefContact(input.b) || input.a === input.b || !choixValide(input.choix)) return { ok: false, erreur: "saisie" };
  const { t, libelles } = await textesFusion();
  const svc = supabaseService();
  const r = await fusionner(svc, qui(admin.user.email), input.a, input.b, input.choix, { ...libelles, titre: t("historique_fusion_titre") });
  if (!r.ok) return { ok: false, erreur: r.erreur };
  // Comme une modification : un champ utile a pu changer, controles relances et validation retiree.
  await apresModification(svc, qui(admin.user.email), r.valeur.garde);
  revalidatePath("/admin/contacts");
  return { ok: true, reference: r.valeur.garde };
}

async function textesFusion() {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_contacts" });
  return { t, libelles: Object.fromEntries(CHAMPS_FUSION.map((c) => [c, t(`fusion_champ.${c}`)])) as Record<ChampFusion, string> };
}

/** confirmee : la fiche gardee a change depuis la fusion, l'administrateur le sait. */
export async function annulerFusionAction(input: { fusionId: string; confirmee?: boolean }): Promise<Reussite<{ reference: string | null }> | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!input || !estUuid(input.fusionId)) return { ok: false, erreur: "saisie" };
  const { t, libelles } = await textesFusion();
  const r = await annulerFusion(supabaseService(), qui(admin.user.email), input.fusionId, { confirmee: input.confirmee === true, titre: t("historique_annulation_titre"), libelles });
  if (!r.ok) return { ok: false, erreur: r.erreur };
  revalidatePath("/admin/contacts");
  return { ok: true, reference: r.valeur.garde };
}

export async function repriseAction(): Promise<Reussite<{ crees: number; rattaches: number; deja: number; echecs: number }> | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const r = await executerReprise(supabaseService(), qui(admin.user.email));
  if (!r.ok) return { ok: false, erreur: r.erreur };
  revalidatePath("/admin/contacts");
  return { ok: true, ...r.valeur };
}

/** E-mails clients (SQL 60) : case « Saluer par le prenom » de la fiche. */
export async function saluerPrenomAction(ref: string, valeur: boolean): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estRefContact(ref) || typeof valeur !== "boolean") return { ok: false, erreur: "saisie" };
  const svc = supabaseService();
  const l = await lireContactOuPanne(svc, ref);
  if (!l.ok) return { ok: false, erreur: l.erreur };
  const lu = l.valeur;
  if (!(await journaliser(svc, { qui: qui(admin.user.email), objet: "contact", action: "modification", cible_id: lu.contact.id, cible_reference: ref, detail: `saluer_prenom:${valeur ? "oui" : "non"}` }))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("crm_contacts").update({ saluer_prenom: valeur && lu.contact.type_contact !== "societe" }).eq("id", lu.contact.id);
  if (error) return { ok: false, erreur: "ecriture" };
  revalidatePath(`/admin/contacts/${ref}`);
  return { ok: true };
}

/**
 * E-mails clients (SQL 61) : « Client : transaction conclue avec MAPA
 * Property » (activer ou retirer). Trace datee au journal avec qui l'a fait.
 */
export async function clientMapaAction(ref: string, valeur: boolean): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estRefContact(ref) || typeof valeur !== "boolean") return { ok: false, erreur: "saisie" };
  const svc = supabaseService();
  const lu = await lireContactOuPanne(svc, ref);
  if (!lu.ok) return { ok: false, erreur: lu.erreur };
  const r = await marquerClientMapa(svc, qui(admin.user.email), { id: lu.valeur.contact.id, reference: ref }, valeur, new Date(), "fiche");
  if (!r.ok) return r;
  revalidatePath(`/admin/contacts/${ref}`);
  return { ok: true };
}

/** E-mails clients (SQL 61) : « Je le connais personnellement » (version Personnel des e-mails). */
export async function connuPersoAction(ref: string, valeur: boolean): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estRefContact(ref) || typeof valeur !== "boolean") return { ok: false, erreur: "saisie" };
  const svc = supabaseService();
  const lu = await lireContactOuPanne(svc, ref);
  if (!lu.ok) return { ok: false, erreur: lu.erreur };
  const r = await marquerConnu(svc, qui(admin.user.email), { id: lu.valeur.contact.id, reference: ref }, valeur);
  if (!r.ok) return r;
  revalidatePath(`/admin/contacts/${ref}`);
  return { ok: true };
}

/**
 * E-mails clients (SQL 60) : anonymiser un contact de la vue « A anonymiser »,
 * sur confirmation. confirmee : reference affichee au moment de la confirmation.
 */
export async function anonymiserAction(ref: string, confirmee: string): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estRefContact(ref)) return { ok: false, erreur: "saisie" };
  const r = await anonymiserContact(supabaseService(), qui(admin.user.email), ref, confirmee);
  if (!r.ok) return r;
  revalidatePath("/admin/contacts");
  return { ok: true };
}

/** Audit A36 : ou sont les donnees d'une personne (lecture seule, sans un nom). */
export async function listerPersonneAction(saisie: string): Promise<{ ok: true; liste: ListePersonne } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const r = await listerPersonne(supabaseService(), qui(admin.user.email), saisie);
  return r.ok ? { ok: true, liste: r.valeur } : r;
}

/** Audit A36 : efface la liste montree (signature), jamais une autre. recentesVues : demandes de moins de 3 ans montrees et confirmees. */
export async function effacerPersonneAction(saisie: string, signature: string, recentesVues: boolean): Promise<{ ok: true; effacees: number; gardees: number } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const r = await effacerPersonne(supabaseService(), qui(admin.user.email), saisie, signature, new Date(), recentesVues);
  if (!r.ok) return r;
  revalidatePath("/admin", "layout");
  return { ok: true, ...r.valeur };
}

// ---------------------------------------------------------------------------
// Liste des contacts enrichie (16 dec. 2026) : apercu lateral, vues enregistrees
// ---------------------------------------------------------------------------

export type Apercu = {
  reference: string;
  nom: string | null;
  prenom: string | null;
  langue: string;
  roles: string[];
  telephone: string | null;
  email: string | null;
  derniere: { le: string | null; origine: string | null; bien: string | null; lien: string | null; message: string | null } | null;
  demandes: { le: string | null; origine: string | null; bien: string | null }[];
  biens: { titre: string | null; reference: string | null; commune: string | null; distance_km: number | null; score: number }[];
};

/** Apercu d'un contact sans ouvrir sa fiche : journalise comme une ouverture (le message est dechiffre). */
export async function apercuContactAction(ref: string): Promise<{ ok: true; apercu: Apercu } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (!estRefContact(ref)) return { ok: false, erreur: "saisie" };
  const svc = supabaseService();
  const r = await lireContactOuPanne(svc, ref);
  if (!r.ok) return { ok: false, erreur: r.erreur };
  const lu = r.valeur;
  if (!(await journaliser(svc, { qui: qui(admin.user.email), objet: "contact", action: "ouverture", cible_id: lu.contact.id, cible_reference: ref, detail: "apercu_liste" }))) return { ok: false, erreur: "journal" };
  const c = lu.contact;
  const [d, biens] = await Promise.all([demandesDuContact(svc, c.id), chargerBiens(svc)]);
  // Panne : jamais un apercu qui dirait « aucune demande » (I163).
  if (d.nonLu) return { ok: false, erreur: "lecture" };
  const prop = biensCorrespondants(c, biens, { memePays: true, max: 5 });
  const d0 = d.demandes[0] ?? null;
  return {
    ok: true,
    apercu: {
      reference: c.reference,
      nom: c.nom,
      prenom: c.prenom,
      langue: c.langue,
      roles: c.roles,
      telephone: c.telephone,
      email: c.email,
      derniere: d0 ? { le: d0.recue_le, origine: d0.origine, bien: d0.bien?.titre ?? d0.produit, lien: d0.bien ? `/admin/properties/${d0.bien.id}` : null, message: d0.message ?? d0.demande } : null,
      demandes: d.demandes.slice(0, 12).map((x) => ({ le: x.recue_le, origine: x.origine, bien: x.bien?.titre ?? x.produit ?? x.ville })),
      biens: prop.biens.map((b) => ({ titre: b.titre, reference: b.reference, commune: b.commune, distance_km: b.distance_km, score: b.score })),
    },
  };
}

export async function enregistrerVueAction(nom: string, query: string): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (typeof nom !== "string" || typeof query !== "string") return { ok: false, erreur: "saisie" };
  const r = await enregistrerVue(supabaseService(), qui(admin.user.email), nom, query);
  if (!r.ok) return r;
  revalidatePath("/admin/contacts");
  return { ok: true };
}

export async function supprimerVueAction(id: string): Promise<{ ok: true } | Echec> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const r = await supprimerVue(supabaseService(), id);
  if (!r.ok) return r;
  revalidatePath("/admin/contacts");
  return { ok: true };
}
