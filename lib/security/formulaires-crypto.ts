// Barriere IA (15 dec. 2026) : chiffrement des donnees personnelles des
// formulaires du site, avec le mecanisme existant (lib/security/field-crypto.ts :
// AES-256-GCM, cle FIELD_ENCRYPTION_KEY, prefixe « f1: », contexte
// « table.champ » : une valeur copiee dans un autre champ ne se dechiffre pas).
//
// Tables couvertes : demandes (leads, liste d'attente comprise : type
// « waitlist »), demandes d'estimation, demandes off-market, demandes NDA,
// liste ARCOVA, et, ecrites seulement par l'admin, mandats et donnees
// privees des recherches (audit du 28 dec. 2026). Les tables du CRM et du KYC restent dans
// lib/conformite/chiffrement.ts (CHAMPS_CHIFFRES).
//
//   - scellerFormulaire : avant CHAQUE ecriture (API publiques, actions de
//     l'admin, imports). Calcule aussi les empreintes « h1: » de l'e-mail
//     et du telephone (meme cle et meme calcul que empreinte_email et
//     empreinte_telephone du CRM : le rapprochement se fait sans dechiffrer).
//     Sans cle, la ligne est rendue telle quelle : un formulaire du site ne
//     perd jamais une demande (regle du projet : jamais d'echec si une cle
//     manque). La reprise (scripts/chiffrer-existant.mts) chiffre ensuite.
//   - ouvrirFormulaire : apres CHAQUE lecture, cote serveur, seulement apres
//     la verification de l'acces admin. Une ancienne ligne en clair et une
//     ligne chiffree s'affichent pareil. Les empreintes sont retirees du
//     resultat (inutiles a l'ecran et dans les exports).
// Toujours dechiffrer AVANT de chercher ou de filtrer sur ces champs.
// Serveur seulement. Jamais de valeur dechiffree dans un journal.
import { decryptField, encryptField, fieldKey, FieldCryptoError, isEncryptedField } from "@/lib/security/field-crypto";
import { empreinteEmail, empreinteTelephone } from "@/lib/conformite/chiffrement";

/** Champs chiffres, par table (colonnes texte). */
export const CHAMPS_FORMULAIRES = {
  // Demandes du site et liste d'attente (type « waitlist »).
  leads: ["name", "first_name", "last_name", "email", "phone", "message", "notes", "admin_notes"],
  // Demandes d'estimation : coordonnees et message. L'adresse exacte du bien
  // (25 dec. 2026) est dans inputs, chiffree aussi (CHAMPS_JSON_FORMULAIRES).
  estimation_requests: ["contact_name", "first_name", "last_name", "contact_email", "contact_phone", "message", "notes", "admin_notes"],
  // Demandes d'acces off-market : la zone recherchee (ville_quartier,
  // pays_recherche) n'est pas une donnee personnelle.
  offmarket_requests: ["prenom", "nom", "email", "telephone", "criteres_precis", "notes_admin", "admin_notes"],
  // Demandes NDA off-market (zones, capacite et delai : pas personnels).
  nda_requests: ["full_name", "email", "phone"],
  // Liste ARCOVA : nom, coordonnees, societe et textes libres.
  arcova_waitlist: ["full_name", "first_name", "last_name", "email", "phone", "company", "reason", "message", "admin_notes"],
  // Mandats et donnees privees des recherches (audit du 28 dec. 2026, SQL 78
  // et 79). Restent en clair pour les filtres : statuts, types, dates,
  // budgets, zones, pays.
  mandats: ["client_name", "client_email", "client_phone", "client_city", "bien_adresse", "notes", "admin_notes"],
  property_search_private: ["client_name", "client_email", "client_phone", "current_address", "notes"],
} as const;

export type TableFormulaire = keyof typeof CHAMPS_FORMULAIRES;
export const TABLES_FORMULAIRES = Object.keys(CHAMPS_FORMULAIRES) as TableFormulaire[];

/** Colonnes de l'e-mail et du telephone, d'ou sont tirees les empreintes. */
export const SOURCES_EMPREINTE: Record<TableFormulaire, { email: string; telephone: string | null }> = {
  leads: { email: "email", telephone: "phone" },
  estimation_requests: { email: "contact_email", telephone: "contact_phone" },
  offmarket_requests: { email: "email", telephone: "telephone" },
  nda_requests: { email: "email", telephone: "phone" },
  arcova_waitlist: { email: "email", telephone: "phone" },
  mandats: { email: "client_email", telephone: "client_phone" },
  property_search_private: { email: "client_email", telephone: "client_phone" },
};

/** Colonne qui identifie une ligne (cle primaire). */
export const cleFormulaire = (table: TableFormulaire): "id" | "search_id" => (table === "property_search_private" ? "search_id" : "id");

/**
 * Champs personnels a l'interieur d'une colonne JSON : l'instantane de la
 * demande d'estimation (inputs) reprend le formulaire entier, coordonnees
 * comprises. Chaque valeur est chiffree a sa place (contexte
 * « estimation_requests.inputs.<cle> ») : rien n'est retire.
 */
export const CHAMPS_JSON_FORMULAIRES: Partial<Record<TableFormulaire, Record<string, readonly string[]>>> = {
  estimation_requests: { inputs: ["contactEmail", "contactPhone", "contactName", "contactFirstName", "contactLastName", "message", "adresseBien"] },
};

/** Journal de suivi de l'admin : chaque note et chaque motif libres sont chiffres. */
const HISTORIQUE = "workflow_history";
const TEXTES_HISTORIQUE = ["note", "reason"] as const;

/** Texte affiche si la cle manque ou a change : jamais le texte chiffre. */
export const DONNEE_ILLISIBLE = "Donnée chiffrée illisible : vérifier la variable FIELD_ENCRYPTION_KEY";

/**
 * Saisie qui contient ce texte : un formulaire ouvert sans la bonne cle, puis
 * enregistre. A refuser, sinon il remplacerait la vraie valeur chiffree.
 */
export const saisieIllisible = (...valeurs: unknown[]): boolean => valeurs.some((v) => typeof v === "string" && v.includes(DONNEE_ILLISIBLE));

/** Ecriture refusee parce que les colonnes d'empreinte n'existent pas encore (SQL pas lance). */
export const empreinteAbsente = (e: { code?: string; message?: string } | null): boolean => !!e && (e.code === "42703" || e.code === "PGRST204") && /empreinte_/.test(e.message ?? "");

/** Meme ligne sans les empreintes, pour reessayer apres empreinteAbsente. */
export function sansEmpreintes<R extends object>(ligne: R): R {
  const out = { ...ligne } as Record<string, unknown>;
  delete out.empreinte_email;
  delete out.empreinte_telephone;
  return out as R;
}

export function estTableFormulaire(t: string): t is TableFormulaire {
  return Object.prototype.hasOwnProperty.call(CHAMPS_FORMULAIRES, t);
}

function cleOuNull(key?: Buffer): Buffer | null {
  if (key) return key;
  try {
    return fieldKey();
  } catch {
    return null;
  }
}

/**
 * Valeur reellement chiffree pour ce champ (elle se dechiffre avec la cle et
 * le contexte). Un texte tape par un visiteur qui commence par « f1: » n'en
 * est pas une : il est chiffre comme le reste.
 */
function vraimentChiffre(v: unknown, key: Buffer, ctx: string): boolean {
  if (!isEncryptedField(v)) return false;
  try {
    decryptField(v, { key, context: ctx });
    return true;
  } catch {
    return false;
  }
}

/** Format du texte chiffre (sans cle) : « f1: » suivi d'au moins vecteur et etiquette en base64url. */
const FORMAT_CHIFFRE = /^f1:[A-Za-z0-9_-]{38,}$/;
const formatChiffre = (v: unknown): boolean => typeof v === "string" && FORMAT_CHIFFRE.test(v);

const chiffrer = (v: unknown, key: Buffer, ctx: string): unknown =>
  typeof v === "string" && v.trim() !== "" && !vraimentChiffre(v, key, ctx) ? encryptField(v, { key, context: ctx }) : v;

function dechiffrer(v: unknown, key: Buffer | null, ctx: string): unknown {
  if (!isEncryptedField(v)) return v;
  if (!key) return DONNEE_ILLISIBLE;
  try {
    return decryptField(v, { key, context: ctx });
  } catch (e) {
    // « f1:... » tape par un visiteur dans une ligne en clair : rendu tel quel.
    return e instanceof FieldCryptoError && e.message === "format_invalid" ? v : DONNEE_ILLISIBLE;
  }
}

function historique(v: unknown, f: (texte: unknown, champ: string) => unknown): unknown {
  if (!Array.isArray(v)) return v;
  return v.map((e) => {
    if (!e || typeof e !== "object") return e;
    const out = { ...(e as Record<string, unknown>) };
    for (const c of TEXTES_HISTORIQUE) if (c in out) out[c] = f(out[c], c);
    return out;
  });
}

/**
 * Ligne prete a ecrire : champs personnels chiffres et empreintes de
 * l'e-mail et du telephone calculees (seulement si ces colonnes sont dans
 * la ligne). Valeur deja chiffree : laissee telle quelle. Sans cle : ligne
 * rendue telle quelle.
 */
export function scellerFormulaire<R extends object>(table: TableFormulaire, ligne: R, opts: { key?: Buffer } = {}): R {
  const key = cleOuNull(opts.key);
  if (!key) return ligne;
  const out = { ...ligne } as Record<string, unknown>;
  const src = SOURCES_EMPREINTE[table];
  if (src.email in out && !vraimentChiffre(out[src.email], key, `${table}.${src.email}`)) out.empreinte_email = empreinteEmail(out[src.email] as string, { key });
  if (src.telephone && src.telephone in out && !vraimentChiffre(out[src.telephone], key, `${table}.${src.telephone}`)) out.empreinte_telephone = empreinteTelephone(out[src.telephone] as string, { key });
  for (const champ of CHAMPS_FORMULAIRES[table]) if (champ in out) out[champ] = chiffrer(out[champ], key, `${table}.${champ}`);
  for (const [col, cles] of Object.entries(CHAMPS_JSON_FORMULAIRES[table] ?? {})) {
    const j = out[col];
    if (!j || typeof j !== "object" || Array.isArray(j)) continue;
    const copie = { ...(j as Record<string, unknown>) };
    for (const c of cles) if (c in copie) copie[c] = chiffrer(copie[c], key, `${table}.${col}.${c}`);
    out[col] = copie;
  }
  if (HISTORIQUE in out) out[HISTORIQUE] = historique(out[HISTORIQUE], (n, c) => chiffrer(n, key, `${table}.${HISTORIQUE}.${c}`));
  return out as R;
}

/**
 * Ligne lue, dechiffree pour l'admin. A n'appeler qu'apres la verification
 * de l'acces admin. Valeur illisible : DONNEE_ILLISIBLE, jamais le texte
 * chiffre.
 */
export function ouvrirFormulaire<R extends object>(table: TableFormulaire, ligne: R, opts: { key?: Buffer } = {}): R {
  if (!ligne || typeof ligne !== "object") return ligne;
  const key = cleOuNull(opts.key);
  const out = { ...ligne } as Record<string, unknown>;
  delete out.empreinte_email;
  delete out.empreinte_telephone;
  for (const champ of CHAMPS_FORMULAIRES[table]) if (champ in out) out[champ] = dechiffrer(out[champ], key, `${table}.${champ}`);
  for (const [col, cles] of Object.entries(CHAMPS_JSON_FORMULAIRES[table] ?? {})) {
    const j = out[col];
    if (!j || typeof j !== "object" || Array.isArray(j)) continue;
    const copie = { ...(j as Record<string, unknown>) };
    for (const c of cles) if (c in copie) copie[c] = dechiffrer(copie[c], key, `${table}.${col}.${c}`);
    out[col] = copie;
  }
  if (HISTORIQUE in out) out[HISTORIQUE] = historique(out[HISTORIQUE], (n, c) => dechiffrer(n, key, `${table}.${HISTORIQUE}.${c}`));
  return out as R;
}

export function ouvrirFormulaires<R extends object>(table: TableFormulaire, lignes: readonly R[] | null | undefined, opts: { key?: Buffer } = {}): R[] {
  const key = opts.key ?? cleOuNull() ?? undefined;
  return (lignes ?? []).map((l) => ouvrirFormulaire(table, l, { key }));
}

/** Ligne encore en clair (au moins un champ personnel rempli et non chiffre). */
export function ligneEnClair(table: TableFormulaire, ligne: Record<string, unknown>): boolean {
  for (const champ of CHAMPS_FORMULAIRES[table]) {
    const v = ligne[champ];
    if (typeof v === "string" && v.trim() !== "" && !formatChiffre(v)) return true;
  }
  for (const [col, cles] of Object.entries(CHAMPS_JSON_FORMULAIRES[table] ?? {})) {
    const j = ligne[col];
    if (j && typeof j === "object" && !Array.isArray(j)) for (const c of cles) {
      const v = (j as Record<string, unknown>)[c];
      if (typeof v === "string" && v.trim() !== "" && !formatChiffre(v)) return true;
    }
  }
  const h = ligne[HISTORIQUE];
  if (Array.isArray(h)) for (const e of h) {
    for (const c of TEXTES_HISTORIQUE) {
      const n = e && typeof e === "object" ? (e as Record<string, unknown>)[c] : null;
      if (typeof n === "string" && n.trim() !== "" && !formatChiffre(n)) return true;
    }
  }
  const src = SOURCES_EMPREINTE[table];
  const e = ligne[src.email];
  if (typeof e === "string" && e.trim() && !ligne.empreinte_email && !formatChiffre(e)) return true;
  return false;
}

/** Empreintes de recherche exacte (e-mail ou telephone saisi dans l'admin). */
export function empreintesRecherche(texte: string, opts: { key?: Buffer } = {}): { email: string | null; telephone: string | null } {
  const key = cleOuNull(opts.key);
  if (!key) return { email: null, telephone: null };
  const t = String(texte ?? "").trim();
  return {
    email: t.includes("@") ? empreinteEmail(t, { key }) : null,
    telephone: /^[+\d\s().-]{6,}$/.test(t) ? empreinteTelephone(t, { key }) : null,
  };
}
