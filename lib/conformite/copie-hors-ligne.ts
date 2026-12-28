// Copie hors ligne des dossiers KYC (dec. 2026). Une fois par mois, Julien
// copie sur un disque externe les dossiers de conformite, les fiches utiles
// a leur reconstitution, les pieces et le journal des acces.
//
//   - les lignes sont copiees telles que stockees : les champs personnels
//     restent chiffres (« f1: », cle FIELD_ENCRYPTION_KEY) ;
//   - les pieces sont copiees octet pour octet (deja chiffrees, « MAPAF1 ») ;
//   - le tout (manifeste JSON + pieces) est compresse (gzip) puis chiffre
//     avec une cle SEPAREE, KYC_OFFLINE_KEY (AES-256-GCM, 32 octets).
//
// Format du fichier : "MAPA-KYC-HL1" (12 octets) | vecteur (12) |
// etiquette (16) | contenu chiffre. L'en-tete est lie au chiffrement : un
// en-tete modifie fait echouer la lecture comme un octet modifie.
// Contenu dechiffre puis decompresse : taille du manifeste (4 octets, gros
// boutiste) | manifeste JSON | octets des pieces, a la suite.
//
// Tout se fait en memoire : jamais de fichier intermediaire en clair.
// Les fonctions ne renvoient que des nombres a afficher, jamais une valeur.
// Serveur ou script seulement.
import { ID_PIEGE } from "@/lib/security/piege";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseBackupKey } from "@/lib/backup/crypto";
import { BUCKET_CONFORMITE } from "@/lib/conformite/fichiers";

export const FORMAT_COPIE = "MAPA-KYC-HL1";
const MAGIC = Buffer.from(FORMAT_COPIE, "ascii");
const IV_LEN = 12;
const TAG_LEN = 16;
const PAGE = 1000;
const LOT_RESTAURATION = 500;

type Ligne = Record<string, unknown>;

/**
 * Tables copiees, dans l'ordre ou on les restaure (une table apres celles
 * qu'elle reference). Ordre de lecture stable pour les pages.
 *   - reglages et compteurs de references, documents signes par le gerant ;
 *   - versions des listes de sanctions (pas les entrees : listes publiques,
 *     volumineuses, retelechargeables) : les filtrages y renvoient ;
 *   - personnes effacees (SQL 78b : empreintes et dates seulement), pour ne
 *     pas les ramener avec une copie plus ancienne ;
 *   - lots d'import (un contact y renvoie), contacts, affaires, parties : a
 *     qui et a quoi se rapporte un dossier ;
 *   - historique, fusions, doublons ecartes, demandes et leurs listes ;
 *   - dossiers KYC et questions en attente, beneficiaires effectifs, pieces,
 *     filtrages, alertes ;
 *   - controles de la fiche contact (SQL 54) et validations ;
 *   - envois de documents au client, registres (fichier 09) ;
 *   - journal des acces, en dernier.
 * Non copies : entrees des listes de sanctions, formulaires du site, criteres
 * de recherche et e-mails des contacts (ils sont dans la sauvegarde de nuit).
 * `facultative` : tant que la table n'existe pas, il n'y a rien a y perdre ;
 * son absence ne rend pas la copie incomplete.
 */
export const TABLES_COPIE: readonly { table: string; ordre: readonly string[]; facultative?: true }[] = [
  { table: "conformite_reglages", ordre: ["id"] },
  { table: "conformite_compteurs", ordre: ["prefixe", "annee"] },
  { table: "conformite_documents_signes", ordre: ["id"] },
  { table: "sanctions_listes", ordre: ["id"] },
  { table: "effacements", ordre: ["empreinte"], facultative: true },
  { table: "crm_imports", ordre: ["id"] },
  { table: "crm_contacts", ordre: ["id"] },
  { table: "crm_historique", ordre: ["id"] },
  { table: "crm_fusions", ordre: ["id"] },
  { table: "crm_doublons_ecartes", ordre: ["contact_a", "contact_b"] },
  { table: "crm_demandes_valeurs", ordre: ["id"] },
  { table: "crm_demandes", ordre: ["id"] },
  { table: "crm_affaires", ordre: ["id"] },
  { table: "crm_parties", ordre: ["id"] },
  { table: "kyc_dossiers", ordre: ["id"] },
  { table: "kyc_parcours_attentes", ordre: ["id"] },
  { table: "kyc_beneficiaires", ordre: ["id"] },
  { table: "kyc_pieces", ordre: ["id"] },
  { table: "kyc_filtrages", ordre: ["id"] },
  { table: "kyc_alertes", ordre: ["id"] },
  { table: "crm_controles", ordre: ["id"] },
  { table: "crm_sanctions_revues", ordre: ["id"] },
  { table: "crm_controles_manuels", ordre: ["id"] },
  { table: "crm_validations", ordre: ["id"] },
  { table: "envois_documents_client", ordre: ["id"] },
  { table: "registre_formations", ordre: ["id"] },
  { table: "registre_controles_internes", ordre: ["id"] },
  { table: "registre_demandes_autorites", ordre: ["id"] },
  { table: "registre_incidents_donnees", ordre: ["id"] },
  { table: "registre_veille", ordre: ["id"] },
  { table: "registre_reprise_dossiers", ordre: ["id"] },
  { table: "journal_acces_conformite", ordre: ["id"] },
];

/** Colonnes qui designent un fichier de l'espace prive « conformite ». */
export const COLONNES_FICHIERS: Readonly<Record<string, readonly string[]>> = {
  conformite_documents_signes: ["fichier_chemin"],
  crm_contacts: ["rbe_fichier_chemin"],
  kyc_dossiers: ["ppe_preuve_chemin"],
  kyc_pieces: ["fichier_chemin"],
  kyc_filtrages: ["preuve_chemin"],
};

/** Colonnes qui renvoient a une ligne de la meme table : remplies apres coup a la restauration. */
const AUTO_REFERENCES: Readonly<Record<string, readonly string[]>> = {
  crm_contacts: ["fusionne_dans"],
};

/** Colonnes qui designent un contact : une ligne de la fiche piege n'est jamais copiee. */
const COLONNES_CONTACT = ["contact_id", "garde_id", "absorbe_id", "contact_a", "contact_b"] as const;

const CHEMIN_VALIDE =/^[A-Za-z0-9][A-Za-z0-9/_.-]{0,250}\.enc$/;

export type PieceCopie = { chemin: string; octets: number };

export type Manifeste = {
  format: typeof FORMAT_COPIE;
  faite_le: string;
  tables: Record<string, Ligne[]>;
  tables_absentes: string[];
  pieces: PieceCopie[];
  pieces_introuvables: string[];
};

export type ArchiveKyc = { manifeste: Manifeste; contenus: Buffer[] };

export type Comptes = {
  tables: Record<string, number>;
  tables_absentes: string[];
  pieces: number;
  pieces_octets: number;
  pieces_introuvables: number;
};

export class CopieKycError extends Error {
  constructor(code: string) {
    super(code);
    this.name = "CopieKycError";
  }
}

// ---------------------------------------------------------------------------
// Cle separee
// ---------------------------------------------------------------------------

function memeCle(a: Buffer, autre: string | undefined): boolean {
  if (!autre || !autre.trim()) return false;
  try {
    return parseBackupKey(autre).equals(a);
  } catch {
    return false;
  }
}

/**
 * Cle de la copie depuis KYC_OFFLINE_KEY (memes formats que la cle des
 * sauvegardes). Refuse une cle identique a FIELD_ENCRYPTION_KEY ou a
 * BACKUP_ENCRYPTION_KEY : la copie doit avoir sa propre cle. Le message
 * d'erreur ne contient jamais la cle ni un de ses caracteres.
 */
export function cleCopie(env: Record<string, string | undefined>): { cle: Buffer } | { erreur: string } {
  const brut = env.KYC_OFFLINE_KEY;
  if (!brut || !brut.trim()) return { erreur: "Variable manquante : KYC_OFFLINE_KEY." };
  let cle: Buffer;
  try {
    cle = parseBackupKey(brut);
  } catch (e) {
    const diag = e instanceof Error ? e.message.replace(/^backup_key_invalid\s*/, "").replace(/^backup_key_missing$/, "") : "";
    return { erreur: `KYC_OFFLINE_KEY mal formee ${diag}`.trim() };
  }
  if (memeCle(cle, env.FIELD_ENCRYPTION_KEY) || memeCle(cle, env.BACKUP_ENCRYPTION_KEY)) {
    return { erreur: "KYC_OFFLINE_KEY doit etre une cle separee : elle est identique a FIELD_ENCRYPTION_KEY ou a BACKUP_ENCRYPTION_KEY." };
  }
  return { cle };
}

// ---------------------------------------------------------------------------
// Construction depuis la base
// ---------------------------------------------------------------------------

function tableAbsente(code: string | undefined): boolean {
  return code === "PGRST205" || code === "42P01";
}

async function lireTable(svc: SupabaseClient, table: string, ordre: readonly string[], taillePage: number): Promise<Ligne[] | null> {
  const lignes: Ligne[] = [];
  for (let de = 0; ; de += taillePage) {
    let q = svc.from(table).select("*");
    // Fiche piege (SQL 56) : jamais copiee, elle ne doit figurer dans aucun export.
    if (table === "crm_contacts") q = q.neq("id", ID_PIEGE);
    for (const col of ordre) q = q.order(col, { ascending: true });
    const { data, error } = await q.range(de, de + taillePage - 1);
    if (error) {
      if (tableAbsente(error.code)) return null;
      throw new CopieKycError(`lecture_impossible_${table}${error.code ? `_${error.code}` : ""}`);
    }
    const page = (data as Ligne[] | null) ?? [];
    lignes.push(...page.filter((l) => !COLONNES_CONTACT.some((c) => l[c] === ID_PIEGE)));
    if (page.length < taillePage) break;
  }
  return lignes;
}

/** Chemins de fichiers cites par les lignes copiees, sans doublon, dans un ordre stable. */
export function cheminsCites(tables: Record<string, Ligne[]>): string[] {
  const vus = new Set<string>();
  for (const [table, colonnes] of Object.entries(COLONNES_FICHIERS)) {
    for (const ligne of tables[table] ?? []) {
      for (const col of colonnes) {
        const v = ligne[col];
        if (typeof v === "string" && CHEMIN_VALIDE.test(v) && !v.includes("..")) vus.add(v);
      }
    }
  }
  return [...vus].sort();
}

/**
 * Lit toutes les tables par pages, puis telecharge chaque fichier cite.
 * Table absente (SQL pas encore execute) : notee, la copie continue.
 * Fichier introuvable : note, la copie continue (le compte est affiche).
 */
export async function construireArchive(
  svc: SupabaseClient,
  opts: { taillePage?: number; maintenant?: () => Date } = {},
): Promise<ArchiveKyc> {
  const taillePage = opts.taillePage ?? PAGE;
  const manifeste: Manifeste = {
    format: FORMAT_COPIE,
    faite_le: (opts.maintenant?.() ?? new Date()).toISOString(),
    tables: {},
    tables_absentes: [],
    pieces: [],
    pieces_introuvables: [],
  };
  for (const { table, ordre } of TABLES_COPIE) {
    const lignes = await lireTable(svc, table, ordre, taillePage);
    if (lignes === null) manifeste.tables_absentes.push(table);
    else manifeste.tables[table] = lignes;
  }
  const contenus: Buffer[] = [];
  for (const chemin of cheminsCites(manifeste.tables)) {
    const { data, error } = await svc.storage.from(BUCKET_CONFORMITE).download(chemin);
    if (error || !data) {
      manifeste.pieces_introuvables.push(chemin);
      continue;
    }
    const contenu = Buffer.from(await data.arrayBuffer());
    manifeste.pieces.push({ chemin, octets: contenu.length });
    contenus.push(contenu);
  }
  return { manifeste, contenus };
}

// ---------------------------------------------------------------------------
// Comptes (seulement des nombres)
// ---------------------------------------------------------------------------

export function compter(archive: ArchiveKyc): Comptes {
  const m = archive.manifeste;
  return {
    tables: Object.fromEntries(TABLES_COPIE.filter(({ table }) => m.tables[table]).map(({ table }) => [table, m.tables[table].length])),
    tables_absentes: [...m.tables_absentes],
    pieces: m.pieces.length,
    pieces_octets: m.pieces.reduce((s, p) => s + p.octets, 0),
    pieces_introuvables: m.pieces_introuvables.length,
  };
}

/** Tables obligatoires absentes : avec les pieces introuvables, elles rendent la copie incomplete. */
export function tablesManquantes(c: Comptes): string[] {
  return c.tables_absentes.filter((t) => !TABLES_COPIE.some((x) => x.table === t && x.facultative));
}

/** Compteurs notes dans la base: uniquement des nombres, par table, plus les pieces. */
export function compteursPourBase(c: Comptes): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [t, n] of Object.entries(c.tables)) if (Number.isFinite(n)) out[t] = n;
  out.pieces = c.pieces;
  out.pieces_octets = c.pieces_octets;
  out.pieces_introuvables = c.pieces_introuvables;
  return out;
}

/** Lignes a afficher : noms de tables et nombres, jamais une valeur. */
export function lignesComptes(c: Comptes): string[] {
  const largeur = Math.max(...Object.keys(c.tables).map((t) => t.length), 10);
  return [
    ...Object.entries(c.tables).map(([t, n]) => `  ${t.padEnd(largeur)} : ${n} ligne${n > 1 ? "s" : ""}`),
    `  tables absentes : ${c.tables_absentes.length}${c.tables_absentes.length ? ` (${c.tables_absentes.join(", ")})` : ""}`,
    `  pieces : ${c.pieces} (${c.pieces_octets} octets)`,
    `  pieces introuvables : ${c.pieces_introuvables}`,
  ];
}

// ---------------------------------------------------------------------------
// Chiffrement (en memoire)
// ---------------------------------------------------------------------------

function serialiser(archive: ArchiveKyc): Buffer {
  const json = Buffer.from(JSON.stringify(archive.manifeste), "utf8");
  const taille = Buffer.alloc(4);
  taille.writeUInt32BE(json.length, 0);
  return Buffer.concat([taille, json, ...archive.contenus]);
}

function deserialiser(brut: Buffer): ArchiveKyc {
  if (brut.length < 4) throw new CopieKycError("archive_invalide");
  const n = brut.readUInt32BE(0);
  if (4 + n > brut.length) throw new CopieKycError("archive_invalide");
  const manifeste = JSON.parse(brut.subarray(4, 4 + n).toString("utf8")) as Manifeste;
  if (manifeste?.format !== FORMAT_COPIE || typeof manifeste.tables !== "object" || !Array.isArray(manifeste.pieces)) throw new CopieKycError("archive_invalide");
  const contenus: Buffer[] = [];
  let pos = 4 + n;
  for (const p of manifeste.pieces) {
    if (!Number.isInteger(p.octets) || p.octets < 0 || pos + p.octets > brut.length) throw new CopieKycError("archive_invalide");
    contenus.push(Buffer.from(brut.subarray(pos, pos + p.octets)));
    pos += p.octets;
  }
  if (pos !== brut.length) throw new CopieKycError("archive_invalide");
  return { manifeste, contenus };
}

/** Archive -> fichier chiffre (gzip puis AES-256-GCM, en-tete lie). */
export function chiffrerCopie(archive: ArchiveKyc, cle: Buffer): Buffer {
  if (cle.length !== 32) throw new CopieKycError("cle_invalide");
  const iv = randomBytes(IV_LEN);
  const c = createCipheriv("aes-256-gcm", cle, iv);
  c.setAAD(MAGIC);
  const corps = Buffer.concat([c.update(gzipSync(serialiser(archive))), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), corps]);
}

/**
 * Fichier chiffre -> archive. Mauvaise cle, fichier modifie ou tronque :
 * CopieKycError("cle_ou_copie") sans autre detail.
 */
export function dechiffrerCopie(fichier: Buffer, cle: Buffer): ArchiveKyc {
  if (cle.length !== 32 || fichier.length < MAGIC.length + IV_LEN + TAG_LEN || !fichier.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new CopieKycError("cle_ou_copie");
  }
  try {
    const iv = fichier.subarray(MAGIC.length, MAGIC.length + IV_LEN);
    const tag = fichier.subarray(MAGIC.length + IV_LEN, MAGIC.length + IV_LEN + TAG_LEN);
    const d = createDecipheriv("aes-256-gcm", cle, iv);
    d.setAAD(MAGIC);
    d.setAuthTag(tag);
    const clair = Buffer.concat([d.update(fichier.subarray(MAGIC.length + IV_LEN + TAG_LEN)), d.final()]);
    return deserialiser(gunzipSync(clair));
  } catch {
    throw new CopieKycError("cle_ou_copie");
  }
}

// ---------------------------------------------------------------------------
// Empreinte de controle (compatible « shasum -a 256 -c »)
// ---------------------------------------------------------------------------

export function empreinteSha256(fichier: Buffer): string {
  return createHash("sha256").update(fichier).digest("hex");
}

export function ligneSha256(empreinte: string, nomFichier: string): string {
  return `${empreinte}  ${nomFichier}\n`;
}

/** Empreinte lue dans un fichier .sha256 (premier mot, 64 caracteres hexadecimaux), sinon null. */
export function lireLigneSha256(texte: string): string | null {
  const m = /^([0-9a-fA-F]{64})\s/.exec(texte.trim() + " ");
  return m ? m[1].toLowerCase() : null;
}

/** Nom du fichier date : mapa-kyc-AAAA-MM-JJ.hl1 (date locale). */
export function nomCopie(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `mapa-kyc-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.hl1`;
}

// ---------------------------------------------------------------------------
// Restauration de TEST (le controle de l'adresse est fait par le script)
// ---------------------------------------------------------------------------

/** Adresse acceptee pour une restauration : machine locale ou fausse base des tests. */
export function adresseDeTest(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    if (u.origin === "http://fake-supabase.test") return true;
    return (u.protocol === "http:" || u.protocol === "https:") && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

/**
 * Remet les lignes (dans l'ordre des references) et les pieces dans la base
 * donnee. Les colonnes qui renvoient a la meme table sont remplies apres
 * l'insertion de toute la table. Renvoie les nombres remis.
 */
export async function restaurer(svc: SupabaseClient, archive: ArchiveKyc): Promise<{ tables: Record<string, number>; pieces: number }> {
  const remis: Record<string, number> = {};
  for (const { table } of TABLES_COPIE) {
    const lignes = archive.manifeste.tables[table];
    if (!lignes) continue;
    const auto = AUTO_REFERENCES[table] ?? [];
    const differees: { id: unknown; valeurs: Ligne }[] = [];
    const aInserer = lignes.map((l) => {
      const valeurs: Ligne = {};
      for (const col of auto) if (l[col] !== null && l[col] !== undefined) valeurs[col] = l[col];
      if (Object.keys(valeurs).length === 0) return l;
      differees.push({ id: l.id, valeurs });
      return { ...l, ...Object.fromEntries(Object.keys(valeurs).map((k) => [k, null])) };
    });
    for (let i = 0; i < aInserer.length; i += LOT_RESTAURATION) {
      const { error } = await svc.from(table).insert(aInserer.slice(i, i + LOT_RESTAURATION));
      if (error) throw new CopieKycError(`restauration_impossible_${table}${error.code ? `_${error.code}` : ""}`);
    }
    for (const d of differees) {
      const { error } = await svc.from(table).update(d.valeurs).eq("id", d.id as string);
      if (error) throw new CopieKycError(`restauration_impossible_${table}${error.code ? `_${error.code}` : ""}`);
    }
    remis[table] = aInserer.length;
  }
  return { tables: remis, pieces: await deposerPieces(svc, archive) };
}

/** Depose les pieces (toujours chiffrees) dans l'espace prive. Relancer remet les memes octets. */
export async function deposerPieces(svc: SupabaseClient, archive: ArchiveKyc): Promise<number> {
  let pieces = 0;
  for (let i = 0; i < archive.manifeste.pieces.length; i++) {
    const { chemin } = archive.manifeste.pieces[i];
    const { error } = await svc.storage.from(BUCKET_CONFORMITE).upload(chemin, archive.contenus[i], { contentType: "application/octet-stream", upsert: true });
    if (error) throw new CopieKycError("restauration_impossible_pieces");
    pieces++;
  }
  return pieces;
}

// ---------------------------------------------------------------------------
// Reprise reelle (audit du 28 dec. 2026, E18) : un NOUVEAU projet, vide, dont
// la structure est deja prete (SQL du projet passes). Le site depose les
// pieces ; les lignes passent par un fichier SQL, parce que la base attribue
// elle-meme les references (C-, A-, KYC-, AL-) a chaque ajout : par le site,
// chaque dossier changerait de numero.
// ---------------------------------------------------------------------------

/** Base du site : jamais la cible d'une reprise. */
const PROJET_PRODUCTION = "dutfkblygfvhhwpzxmfz";

/** Reference du projet Supabase vise, ou null (adresse inconnue, ou base du site). */
export function projetDeReprise(url: string | undefined): string | null {
  const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url ?? "")?.[1] ?? null;
  return ref === PROJET_PRODUCTION ? null : ref;
}

/** Tables que les SQL du projet remplissent deja : remplacees ou completees, pas un signe de base utilisee. */
const PREREMPLIES = new Set(["conformite_reglages", "conformite_compteurs", "registre_veille", "effacements"]);

/** Le nouveau projet a toutes les tables et aucune ligne (hors fiche piege). Sinon, le nom de la table et la raison. */
export async function projetVide(svc: SupabaseClient, archive: ArchiveKyc): Promise<{ ok: true } | { ok: false; table: string; raison: "absente" | "lecture" | "remplie" }> {
  for (const { table, ordre } of TABLES_COPIE) {
    if (table === "effacements" || !archive.manifeste.tables[table]) continue;
    let q = svc.from(table).select(ordre[0]);
    if (table === "crm_contacts") q = q.neq("id", ID_PIEGE);
    const { data, error } = await q.limit(1);
    if (error) return { ok: false, table, raison: tableAbsente(error.code) ? "absente" : "lecture" };
    if (data?.length && !PREREMPLIES.has(table)) return { ok: false, table, raison: "remplie" };
  }
  return { ok: true };
}

export type Effacement = { empreinte: string; efface_le: string };

/** Personnes effacees notees dans la base (SQL 78b). Table absente : null. */
export async function lireEffacements(svc: SupabaseClient): Promise<Effacement[] | null> {
  return (await lireTable(svc, "effacements", ["empreinte"], PAGE)) as Effacement[] | null;
}

/** Colonnes videes comme par l'effacement d'une fiche (lib/crm/effacement.ts). */
const PERSONNE_VIDE: Ligne = {
  nom: null, prenom: null, telephone: null, email: null, adresse: null, date_naissance: null, lieu_naissance: null, nationalite: null, prochaine_action: null,
  adresse_rue: null, adresse_code_postal: null, adresse_ville: null, adresse_pays: null, fiche_complete: null,
  empreinte_telephone: null, empreinte_email: null, empreinte_controle: null, reference_externe: null, reference_apimo: null,
  origine_table: null, origine_id: null, vend_commune: null, vend_prix: null, prochaine_action_le: null, saluer_prenom: false, connu_personnellement: false,
};
const TEXTES_LIES: Readonly<Record<string, Ligne>> = {
  crm_historique: { texte: null },
  crm_demandes: { message: null, demande: null },
  crm_controles_manuels: { note: null },
};
/** Une personne citee ici est gardee : operation ou conformite (meme regle que l'effacement). */
const TIENT: readonly (readonly [string, string])[] = [
  ["crm_parties", "contact_id"], ["crm_parties", "societe_representee_id"], ["kyc_beneficiaires", "personne_id"], ["kyc_beneficiaires", "societe_id"],
  ["kyc_filtrages", "contact_id"], ["crm_validations", "contact_id"],
];
const vider = (l: Ligne, par: Ligne): Ligne => ({ ...l, ...Object.fromEntries(Object.entries(par).filter(([k]) => k in l)) });

/**
 * A32 : une personne effacee APRES la copie ne revient pas avec elle. Sa fiche
 * garde sa reference, vide, comme apres l'effacement. Une personne qui a une
 * operation ou un dossier est gardee et comptee : a regarder a la main.
 */
export function retirerEffaces(archive: ArchiveKyc, effacements: readonly Effacement[]): { archive: ArchiveKyc; retirees: number; gardees: number } {
  const { tables, faite_le } = archive.manifeste;
  const apres = new Map(effacements.filter((e) => !(Date.parse(e.efface_le) <= Date.parse(faite_le))).map((e) => [e.empreinte, e.efface_le]));
  const contacts = tables.crm_contacts ?? [];
  const parId = new Map(contacts.map((c) => [String(c.id), c]));
  // Une fiche et celles qu'elle a absorbees sont la meme personne.
  const racine = (id: string): string => {
    for (let i = 0; i < 50; i++) {
      const suite = parId.get(id)?.fusionne_dans;
      if (typeof suite !== "string" || !parId.has(suite)) break;
      id = suite;
    }
    return id;
  };
  const vises = new Map<string, string>();
  for (const c of contacts) {
    const le = apres.get(String(c.empreinte_email)) ?? apres.get(String(c.empreinte_telephone));
    if (le) vises.set(racine(String(c.id)), le);
  }
  const tenus = new Set(TIENT.flatMap(([t, col]) => (tables[t] ?? []).map((l) => l[col])).filter((v): v is string => typeof v === "string").map(racine));
  const gardees = [...vises.keys()].filter((id) => tenus.has(id)).length;
  const date = (id: unknown): string | undefined => {
    const r = typeof id === "string" ? racine(id) : "";
    return tenus.has(r) ? undefined : vises.get(r);
  };
  const out: Record<string, Ligne[]> = { ...tables };
  out.crm_contacts = contacts.map((c) => (date(c.id) ? vider(c, { ...PERSONNE_VIDE, anonymise_le: date(c.id), anonymise_par: "reprise" }) : c));
  for (const [t, par] of Object.entries(TEXTES_LIES)) if (tables[t]) out[t] = tables[t].map((l) => (date(l.contact_id) ? vider(l, par) : l));
  if (tables.crm_fusions) out.crm_fusions = tables.crm_fusions.map((l) => (date(l.garde_id) || date(l.absorbe_id) ? vider(l, { avant_garde: {}, avant_absorbe: {}, annulable_jusqu: faite_le }) : l));
  if (!tables.crm_contacts) delete out.crm_contacts;
  return { archive: { ...archive, manifeste: { ...archive.manifeste, tables: out } }, retirees: vises.size - gardees, gardees };
}

const pub = (nom: string) => `public."${nom.replace(/"/g, '""')}"`;
/** Liens vers un bien : le bien peut manquer dans le nouveau projet. */
const LIENS_BIENS: Readonly<Record<string, string>> = { crm_affaires: "property_id", crm_demandes: "bien_id" };

/**
 * SQL de reprise : une seule operation (une erreur annule tout), refus si une
 * table contient deja des lignes, declencheurs suspendus pour garder les
 * references et les dates, nombres verifies avant la fin.
 */
export function sqlReprise(archive: ArchiveKyc): string {
  const { tables, faite_le } = archive.manifeste;
  const presentes = TABLES_COPIE.map((t) => t.table).filter((t) => tables[t]);
  const sql = [
    `-- Reprise des dossiers KYC, copie du ${faite_le}. A executer UNE fois, dans le nouveau projet seulement.`,
    "BEGIN;",
    "SET LOCAL statement_timeout = 0;",
  ];
  const sauf = (t: string) => (t === "crm_contacts" ? ` WHERE id <> '${ID_PIEGE}'` : "");
  for (const t of presentes) {
    if (PREREMPLIES.has(t)) continue;
    sql.push(`DO $bloc$ BEGIN IF EXISTS (SELECT 1 FROM ${pub(t)}${sauf(t)}) THEN RAISE EXCEPTION 'la table ${t} contient deja des lignes : rien n''a ete repris'; END IF; END $bloc$;`);
  }
  for (const t of presentes) sql.push(`ALTER TABLE ${pub(t)} DISABLE TRIGGER USER;`);
  // Lignes de depart posees par les SQL du projet : remplacees par celles de la copie.
  for (const t of ["conformite_reglages", "registre_veille"]) if (tables[t]) sql.push(`DELETE FROM ${pub(t)};`);
  for (const t of presentes) {
    const lignes = tables[t];
    if (!lignes.length) continue;
    const colonnes = [...new Set(lignes.flatMap((l) => Object.keys(l)))];
    const json = JSON.stringify(lignes);
    let marque = "mapa_json";
    while (json.includes(`$${marque}$`)) marque += "_x";
    const valeurs = colonnes.map((c) => (LIENS_BIENS[t] === c ? `CASE WHEN EXISTS (SELECT 1 FROM public.properties p WHERE p.id = x."${c}") THEN x."${c}" END` : `x."${c.replace(/"/g, '""')}"`)).join(", ");
    const conflit = t === "conformite_compteurs" ? " ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = GREATEST(public.conformite_compteurs.dernier, EXCLUDED.dernier)" : t === "effacements" ? " ON CONFLICT DO NOTHING" : "";
    sql.push(`INSERT INTO ${pub(t)} (${colonnes.map((c) => `"${c.replace(/"/g, '""')}"`).join(", ")}) SELECT ${valeurs} FROM jsonb_populate_recordset(NULL::${pub(t)}, $${marque}$${json}$${marque}$::jsonb) AS x${conflit};`);
    if (!conflit) sql.push(`DO $bloc$ BEGIN IF (SELECT count(*) FROM ${pub(t)}${sauf(t)}) <> ${lignes.length} THEN RAISE EXCEPTION 'la table ${t} n''a pas toutes ses lignes : rien n''a ete repris'; END IF; END $bloc$;`);
  }
  const avecBien = (tables.crm_affaires ?? []).filter((l) => l.property_id).length;
  if (avecBien) sql.push(`DO $bloc$ DECLARE n bigint; BEGIN SELECT ${avecBien} - count(*) INTO n FROM public.crm_affaires WHERE property_id IS NOT NULL; IF n > 0 THEN RAISE WARNING '% affaire(s) reprise(s) sans leur bien : le bien n''est pas dans ce projet', n; END IF; END $bloc$;`);
  // Numeros automatiques : le prochain vient apres le plus grand repris.
  if (tables.journal_acces_conformite) sql.push("SELECT setval(pg_get_serial_sequence('public.journal_acces_conformite', 'id'), COALESCE((SELECT max(id) FROM public.journal_acces_conformite), 0) + 1, false);");
  if (tables.crm_imports) sql.push("SELECT setval('public.crm_imports_numero', COALESCE((SELECT max(split_part(numero, '-', 3)::bigint) FROM public.crm_imports), 0) + 1, false);");
  for (const t of presentes) sql.push(`ALTER TABLE ${pub(t)} ENABLE TRIGGER USER;`);
  sql.push("COMMIT;", "NOTIFY pgrst, 'reload schema';");
  return `${sql.join("\n")}\n`;
}
