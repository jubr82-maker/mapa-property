// Chantier 2A (dec. 2026) : versIA(), seule porte de sortie vers une IA
// (Claude, Elena, recherche, traduction...). Regle : aucune donnee client
// (nom, prenom, telephone, e-mail, adresse, date ou lieu de naissance,
// nationalite, numero de piece) ne part vers une IA. Seules les references
// C-, B-, A-, KYC- et des informations non personnelles sortent.
//
// Deux usages :
//   - versIA(objet) : objet contact, bien, affaire, partie ou dossier ->
//     copie construite par LISTE BLANCHE (un champ inconnu ne sort jamais) ;
//   - texteVersIA(texte) : texte libre d'un visiteur ou de l'admin ->
//     donnees personnelles masquees (lib/security/mask-pii.ts), valeurs
//     chiffrees (« f1: ») et empreintes (« h1: ») retirees, valeurs connues
//     du CRM remplacees par leur reference.
// Fonctions pures, sans import serveur : testees dans
// scripts/test-chantier2a-versia.mts.
import { maskPii } from "@/lib/security/mask-pii";
import { contientPiege } from "@/lib/security/piege";

/** Champs non personnels autorises, par type d'objet. */
export const CHAMPS_AUTORISES = {
  contact: ["reference", "type_contact", "langue", "source"],
  bien: [
    "reference", "id", "title", "type", "property_type", "transaction", "place", "city", "country", "price",
    "surface", "living_surface", "bedrooms", "rooms", "href", "status", "energy_class",
  ],
  affaire: ["reference", "type_affaire", "statut", "prix", "date_compromis_prevue", "bien_reference"],
  partie: ["role", "contact_reference", "affaire_reference", "societe_reference", "avec_pret"],
  dossier: [
    "reference", "partie_reference", "etat_a_partie_operation", "etat_b_identite", "etat_c_beneficiaires", "etat_d_filtrage",
    "etat_e_origine_fonds", "etat_f_risque", "etat_g_vigilance_renforcee", "etat_h_decision", "mode_rencontre", "objet",
    "niveau_risque", "decision", "prochaine_revue", "signaux_oui",
  ],
} as const;

export type TypeObjetIA = keyof typeof CHAMPS_AUTORISES;

/** Noms de champs toujours refuses, meme si une liste les autorisait par erreur. */
const CHAMP_INTERDIT = /(^|_)(nom|prenom|name|first|last|full|phone|telephone|tel|mobile|email|mail|adresse|address|street|rue|naissance|birth|nationalite|nationality|piece|passport|passeport|identity|iban|compte|account|notaire|owner|proprietaire|client|contact_(?!reference)|city_real|current_address|bien_adresse|justification|motifs|faits|analyse)(_|$)/i;

const REF_RE = /^(C|B|A|KYC|AL)-\d{4}-\d{3,}$/;

/**
 * Une valeur sure : nombre, booleen, code court, date ou reference. Texte :
 * masque, sauf pour un bien publie (texte public, envoye tel quel pour ne
 * rien changer aux reponses d'Elena). Valeur chiffree ou empreinte : retiree.
 */
function valeurSure(v: unknown, masquer: boolean): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") {
    if (v.startsWith("f1:") || v.startsWith("h1:")) return null;
    return masquer ? maskPii(v) : v;
  }
  if (Array.isArray(v)) return v.map((x) => valeurSure(x, masquer));
  return null;
}

/**
 * Version sans donnee personnelle d'un objet, construite par liste blanche.
 * Dossier : les signaux sont resumes en nombre de « oui » (signaux_oui).
 */
export function versIA(type: TypeObjetIA, objet: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!objet || typeof objet !== "object") return out;
  const source: Record<string, unknown> = { ...objet };
  if (type === "dossier") {
    source.signaux_oui = Object.entries(objet).filter(([k, v]) => k.startsWith("signal_") && v === true).length;
  }
  for (const champ of CHAMPS_AUTORISES[type] as readonly string[]) {
    if (!(champ in source) || CHAMP_INTERDIT.test(champ)) continue;
    if (champ === "reference" || champ.endsWith("_reference")) {
      const r = source[champ];
      out[champ] = typeof r === "string" && REF_RE.test(r) ? r : null;
      continue;
    }
    out[champ] = valeurSure(source[champ], type !== "bien");
  }
  return out;
}

/** Liste d'objets du meme type. */
export function listeVersIA(type: TypeObjetIA, objets: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  return objets.map((o) => versIA(type, o));
}

/** Valeur connue du CRM a remplacer par sa reference dans un texte. */
export type ValeurConnue = { valeur: string; reference: string };

function echapper(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Texte libre pret pour une IA : valeurs connues du CRM -> reference,
 * valeurs chiffrees et empreintes retirees, puis masquage des donnees
 * personnelles. Sans valeur connue, le resultat est exactement celui de
 * maskPii (comportement d'Elena et de la recherche inchange).
 */
export function texteVersIA(texte: string, connues: readonly ValeurConnue[] = []): string {
  let s = String(texte ?? "");
  const tri = [...connues].filter((c) => c.valeur && c.valeur.trim().length >= 2).sort((a, b) => b.valeur.length - a.valeur.length);
  for (const c of tri) {
    const ref = REF_RE.test(c.reference) ? c.reference : "[client]";
    s = s.replace(new RegExp(`(?<![\\p{L}\\d])${echapper(c.valeur.trim())}(?![\\p{L}\\d])`, "giu"), ref);
  }
  s = s.replace(/\b[fh]1:[A-Za-z0-9_-]{8,}/g, "[chiffré]");
  // Les references (C-2026-0001...) ressemblent a des numeros : mises a
  // l'abri pendant le masquage, puis remises.
  const refs: string[] = [];
  s = s.replace(/\b(?:C|B|A|KYC|AL)-\d{4}-\d{3,}\b/g, (m) => `§REF${refs.push(m) - 1}§`);
  s = maskPii(s);
  return s.replace(/§REF(\d+)§/g, (_m, i: string) => refs[Number(i)] ?? "");
}

/**
 * Derniere barriere, appliquee a TOUT appel a Claude (lib/claude/client.ts) :
 * retire les valeurs chiffrees (« f1: ») et les empreintes (« h1: »). Ne
 * change rien d'autre : un texte qui n'en contient pas sort a l'identique.
 */
export function retirerValeursChiffrees(texte: string): string {
  const s = String(texte ?? "");
  return /[fh]1:/.test(s) ? s.replace(/\b[fh]1:[A-Za-z0-9_-]{8,}/g, "[chiffré]") : s;
}

/**
 * Champs texte d'une annonce (traduction, import) : seules les cles de
 * texte d'annonce sortent ; une cle qui designe une personne est retiree.
 * Le contenu n'est pas modifie (une annonce est un texte public).
 */
export function champsAnnonceVersIA<T extends Record<string, string | null | undefined>>(champs: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(champs)) {
    if (CHAMP_INTERDIT.test(k)) continue;
    if (typeof v === "string" && (v.startsWith("f1:") || v.startsWith("h1:"))) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/**
 * Annonce collee (import) : seuls les e-mails et les telephones sont
 * masques. L'adresse, la commune, les dates et les prix restent, car Claude
 * doit les reconnaitre (lib/import-listing/fields.ts). Une annonce publique
 * ne contient pas de donnee de client du CRM.
 */
export function texteAnnonceVersIA(texte: string): string {
  return retirerValeursChiffrees(String(texte ?? ""))
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, "[email]")
    // Numero international (+352 ou 00352...) : au moins 8 chiffres.
    .replace(/(?:\+|\b00)\d{1,3}(?:[\s.()-]*\d){7,}/g, "[téléphone]")
    // Portable luxembourgeois sans indicatif : 621 123 456, 691.123.456.
    .replace(/\b6[2-9]1[\s.]?\d{3}[\s.]?\d{3}\b/g, "[téléphone]");
}

// ---------------------------------------------------------------------------
// Garde de sortie (barriere IA, 15 dec. 2026)
// ---------------------------------------------------------------------------

export type RaisonBlocageIA = "chiffre" | "empreinte" | "piege" | "valeur_connue";

/**
 * Controle APRES masquage d'un texte destine a une IA. S'il contient encore
 * un texte chiffre (« f1: »), une empreinte (« h1: »), la fiche piege ou une
 * valeur connue du CRM, l'appel doit etre BLOQUE (pas seulement masque).
 * Renvoie la raison, ou null si le texte peut partir.
 */
export function controlerSortieIA(texte: string, connues: readonly ValeurConnue[] = []): RaisonBlocageIA | null {
  const s = String(texte ?? "");
  if (/\bf1:[A-Za-z0-9_-]{4,}/i.test(s)) return "chiffre";
  if (/\bh1:[A-Za-z0-9_-]{4,}/i.test(s)) return "empreinte";
  if (contientPiege(s, { reference: true })) return "piege";
  for (const c of connues) {
    const v = String(c.valeur ?? "").trim();
    if (v.length < 2) continue;
    if (new RegExp(`(?<![\\p{L}\\d])${echapper(v)}(?![\\p{L}\\d])`, "iu").test(s)) return "valeur_connue";
  }
  return null;
}

/**
 * Texte libre pret pour une IA, puis controle : { ok: true, texte } ou
 * { ok: false, raison } (l'appelant ne doit RIEN envoyer).
 */
export function texteVersIASur(texte: string, connues: readonly ValeurConnue[] = []): { ok: true; texte: string } | { ok: false; raison: RaisonBlocageIA } {
  const masque = texteVersIA(texte, connues);
  const raison = controlerSortieIA(masque, connues);
  return raison ? { ok: false, raison } : { ok: true, texte: masque };
}
