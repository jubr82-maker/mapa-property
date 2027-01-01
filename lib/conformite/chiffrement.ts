// Chantier 2A (dec. 2026) : chiffrement des champs personnels du CRM et de
// la conformite, avec lib/security/field-crypto.ts (AES-256-GCM, cle
// FIELD_ENCRYPTION_KEY). Un contexte par champ ("crm_contacts.nom",
// "kyc_dossiers.piece_numero"...) : une valeur copiee dans un autre champ ne
// se dechiffre pas.
//
// Empreintes de recherche : HMAC-SHA256 du telephone normalise (format
// international) et de l'e-mail en minuscules, avec une cle DERIVEE de
// FIELD_ENCRYPTION_KEY (HKDF, usage "empreinte") : on detecte un doublon sans
// rien dechiffrer, et l'empreinte ne permet pas de retrouver la valeur.
//
// Regles : jamais de cle ni de valeur en clair dans un journal ; sans cle,
// on REFUSE d'ecrire (jamais de donnee personnelle stockee en clair).
// Serveur seulement.
import { createHmac, hkdfSync } from "node:crypto";
// Version « core » avec les metadonnees passees explicitement : independante
// de la facon dont l'outil de test charge le paquet (ESM ou CommonJS).
import { parsePhoneNumberFromString } from "libphonenumber-js/core";
import metadata from "libphonenumber-js/min/metadata";
import { decryptField, encryptField, fieldKey, FieldCryptoError, isEncryptedField } from "@/lib/security/field-crypto";
import { estFichePiege } from "@/lib/security/piege";
import { notifierLecturePiege } from "@/lib/security/piege-lecture";

/** Champs chiffres, par table. Toute autre colonne reste en clair (codes, dates techniques, references). */
export const CHAMPS_CHIFFRES = {
  crm_contacts: [
    "nom", "prenom", "telephone", "email", "adresse", "date_naissance", "lieu_naissance", "nationalite", "prochaine_action",
    // Contact complet (SQL 53 et 54) : adresse en 4 champs, fiche complete (JSON).
    "adresse_rue", "adresse_code_postal", "adresse_ville", "adresse_pays", "fiche_complete",
  ],
  // Documents exacts (SQL 55) : titulaire du compte et raison quand le compte n'est pas au nom du client.
  // Audit A16 : textes libres de la decision, qui peuvent porter un nom (SQL 82).
  kyc_dossiers: ["piece_numero", "piece_expiration", "ppe_reponse_detail", "compte_titulaire", "compte_raison", "justification_risque", "conditions_decision"],
  registre_incidents_donnees: ["description"],
  registre_demandes_autorites: ["objet"],
  kyc_alertes: ["faits", "operation_montant", "analyse", "motifs", "instructions_crf", "suite"],
  // Documents exacts (SQL 55) : adresse exacte du bien en 4 champs.
  crm_affaires: ["notaire", "bien_rue", "bien_code_postal", "bien_localite", "bien_pays"],
  // Chantier 2B (SQL 50) : texte des echanges d'un contact.
  crm_historique: ["texte"],
  // Contact complet (SQL 54) : note du controle de presse.
  crm_controles_manuels: ["note"],
  // Import Apimo (SQL 57) : nom du fichier importe (peut porter un nom de client).
  crm_imports: ["fichier_nom"],
  // Import Apimo complet (SQL 59) : texte libre d'une demande (peut porter des donnees personnelles).
  crm_demandes: ["message", "demande"],
  // E-mails clients (SQL 60) : filtres d'une vue enregistree (la recherche peut porter un nom).
  crm_vues_contacts: ["filtres"],
  // Agenda (SQL 94) : lieu et note courte (peuvent porter une adresse ou un nom).
  rendez_vous: ["lieu", "note"],
} as const;

/** Table dont un champ au moins est chiffre (nom venu d'une liste fermee, comme celle des registres). */
export function estTableChiffree(table: string): table is TableChiffree {
  return Object.hasOwn(CHAMPS_CHIFFRES, table);
}

export type TableChiffree = keyof typeof CHAMPS_CHIFFRES;
export type ChampChiffre<T extends TableChiffree> = (typeof CHAMPS_CHIFFRES)[T][number];

/** Contexte lie au texte chiffre : "<table>.<champ>". */
export function contexte(table: TableChiffree, champ: string): string {
  return `${table}.${champ}`;
}

export class ConformiteCryptoError extends Error {
  constructor(code: "cle_absente" | "valeur_illisible") {
    super(code);
    this.name = "ConformiteCryptoError";
  }
}

function cle(key?: Buffer): Buffer {
  if (key) return key;
  try {
    return fieldKey();
  } catch {
    throw new ConformiteCryptoError("cle_absente");
  }
}

/**
 * Chiffre les champs personnels d'une ligne avant ecriture. Valeur vide :
 * NULL. Valeur deja chiffree : laissee telle quelle. Sans cle : erreur
 * (rien n'est ecrit en clair).
 */
export function sceller<T extends TableChiffree, R extends Record<string, unknown>>(table: T, ligne: R, opts: { key?: Buffer } = {}): R {
  const key = cle(opts.key);
  const out: Record<string, unknown> = { ...ligne };
  for (const champ of CHAMPS_CHIFFRES[table]) {
    if (!(champ in out)) continue;
    const v = out[champ];
    if (v === null || v === undefined || String(v).trim() === "") {
      out[champ] = null;
      continue;
    }
    if (isEncryptedField(v)) continue;
    out[champ] = encryptField(String(v).trim(), { key, context: contexte(table, champ) });
  }
  return out as R;
}

/**
 * Dechiffre les champs personnels d'une ligne lue. Une valeur illisible
 * (mauvaise cle, valeur copiee d'un autre champ) devient null et le champ
 * est note dans `illisibles` : jamais le texte chiffre affiche.
 */
export function ouvrir<T extends TableChiffree, R extends Record<string, unknown>>(
  table: T,
  ligne: R,
  opts: { key?: Buffer } = {},
): R & { illisibles?: string[] } {
  const out: Record<string, unknown> = { ...ligne };
  const illisibles: string[] = [];
  let key: Buffer | undefined = opts.key;
  for (const champ of CHAMPS_CHIFFRES[table]) {
    const v = out[champ];
    if (!isEncryptedField(v)) continue;
    try {
      key ??= cle();
      out[champ] = decryptField(v, { key, context: contexte(table, champ) });
    } catch (e) {
      if (e instanceof FieldCryptoError || e instanceof ConformiteCryptoError) {
        out[champ] = null;
        illisibles.push(champ);
      } else throw e;
    }
  }
  if (illisibles.length) out.illisibles = illisibles;
  // Barriere IA (15 dec. 2026) : fiche piege lue hors de la page de controle.
  if (table === "crm_contacts" && estFichePiege(out)) notifierLecturePiege("crm_contacts");
  return out as R & { illisibles?: string[] };
}

// ---------------------------------------------------------------------------
// Empreintes de recherche (doublons sans dechiffrer)
// ---------------------------------------------------------------------------

const EMPREINTE_PREFIXE = "h1:";

/** Cle HMAC derivee de la cle des champs : jamais la meme que celle du chiffrement. */
export function cleEmpreinte(key?: Buffer): Buffer {
  return Buffer.from(hkdfSync("sha256", cle(key), Buffer.from("mapa-crm", "utf8"), Buffer.from("empreinte.v1", "utf8"), 32));
}

/** Telephone au format international (+352...), sinon chiffres seuls ; vide : null. */
export function normaliserTelephone(brut: string | null | undefined, paysParDefaut: "LU" | "FR" | "BE" | "DE" = "LU"): string | null {
  const v = String(brut ?? "").trim();
  if (!v) return null;
  const tel = parsePhoneNumberFromString(v.replace(/^00/, "+"), paysParDefaut, metadata);
  if (tel && tel.isPossible()) return tel.number;
  const chiffres = v.replace(/\D/g, "");
  return chiffres.length >= 6 ? chiffres : null;
}

/** E-mail en minuscules, sans espaces ; invalide : null. */
export function normaliserEmail(brut: string | null | undefined): string | null {
  const v = String(brut ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
}

function hmac(type: "tel" | "email" | "controle" | "identite" | "import", valeur: string, key?: Buffer): string {
  return EMPREINTE_PREFIXE + createHmac("sha256", cleEmpreinte(key)).update(`${type}:${valeur}`, "utf8").digest("base64url");
}

export function empreinteTelephone(brut: string | null | undefined, opts: { key?: Buffer } = {}): string | null {
  const n = normaliserTelephone(brut);
  return n ? hmac("tel", n, opts.key) : null;
}

export function empreinteEmail(brut: string | null | undefined, opts: { key?: Buffer } = {}): string | null {
  const n = normaliserEmail(brut);
  return n ? hmac("email", n, opts.key) : null;
}

/**
 * Contact complet (dec. 2026) : empreinte des champs utiles aux controles
 * (lib/crm/fiche.ts valeursUtiles). Change des qu'une valeur change, sans
 * permettre de la retrouver.
 */
export function empreinteControle(valeurs: string, opts: { key?: Buffer } = {}): string {
  return hmac("controle", valeurs, opts.key);
}

/**
 * Import Apimo (15 dec. 2026) : empreinte de l'identite (nom, prenom, date de
 * naissance, sans accents ni majuscules) pour reconnaitre un doublon sans
 * telephone ni e-mail. Un des trois manque : null.
 */
export function empreinteIdentite(nom: string | null | undefined, prenom: string | null | undefined, dateNaissance: string | null | undefined, opts: { key?: Buffer } = {}): string | null {
  const simple = (v: string | null | undefined) =>
    String(v ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").sort().join(" ");
  const n = simple(nom);
  const p = simple(prenom);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(dateNaissance ?? "")) ? String(dateNaissance) : "";
  return n && p && d ? hmac("identite", `${n}|${p}|${d}`, opts.key) : null;
}

/** Import Apimo : empreinte d'une valeur (origine d'une ligne, valeur ajoutee a une fiche), sans permettre de la retrouver. */
export function empreinteImport(valeur: string, opts: { key?: Buffer } = {}): string {
  return hmac("import", valeur, opts.key);
}

/** Ligne de contact prete a ecrire : champs chiffres et empreintes calculees. */
export function preparerContact<R extends Record<string, unknown>>(ligne: R, opts: { key?: Buffer } = {}): R & { empreinte_telephone?: string | null; empreinte_email?: string | null } {
  const out: Record<string, unknown> = { ...ligne };
  if ("telephone" in ligne && !isEncryptedField(ligne.telephone)) out.empreinte_telephone = empreinteTelephone(ligne.telephone as string, opts);
  if ("email" in ligne && !isEncryptedField(ligne.email)) out.empreinte_email = empreinteEmail(ligne.email as string, opts);
  return sceller("crm_contacts", out, opts) as R & { empreinte_telephone?: string | null; empreinte_email?: string | null };
}
