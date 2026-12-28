// Noms des personnes de la base pour la barriere 2 (serie 4, 26 dec. 2026 ;
// audit du 28 dec. 2026, defauts B7, B8, B9, A25).
// SERVEUR SEULEMENT. Lit uniquement les colonnes de NOMS de chaque table qui
// en garde (SOURCES), jamais un e-mail, un telephone ou une adresse.
// Les noms restent en memoire de l'instance quelques minutes, sous forme
// d'index (lib/ia/barrieres.ts) : ils ne sont ni envoyes a une IA, ni ecrits
// dans un journal, ni renvoyes au navigateur.
//
// Au moindre doute, { ok: false } et la passerelle bloque l'envoi : base non
// configuree (audit B8 : on ne sait pas qui est client), base illisible, cle
// de dechiffrement absente, liste incomplete.
import { supabaseService } from "@/lib/supabase-service";
import { indexerContacts, type IndexContacts, type NomContact } from "@/lib/ia/barrieres";
import { decryptField, FieldCryptoError, fieldKey, isEncryptedField } from "@/lib/security/field-crypto";

/**
 * Serie 4, controle neutre : les noms sont CHIFFRES (« f1:... »,
 * lib/conformite/chiffrement.ts et lib/security/formulaires-crypto.ts,
 * contexte « table.champ »). Ils sont dechiffres ici, en memoire, sans passer
 * par ouvrir() (qui signalerait la fiche piege a chaque relecture). Cle
 * absente ou valeur illisible : exception, donc { ok: false } et la
 * passerelle bloque (jamais un index incomplet).
 */
class NomIllisible extends Error {}
let cleChamps: Buffer | undefined;
function enClair(ctx: string, v: unknown, cleDonnee?: Buffer): string | null {
  if (typeof v !== "string") return null;
  if (!isEncryptedField(v)) return v;
  try {
    const key = cleDonnee ?? (cleChamps ??= fieldKey());
    return decryptField(v, { key, context: ctx });
  } catch (e) {
    // « f1:... » tape par un visiteur dans une ligne en clair : ce n'est pas un texte chiffre.
    if (e instanceof FieldCryptoError && e.message === "format_invalid") return v;
    throw new NomIllisible();
  }
}

const DUREE_CACHE_MS = 5 * 60_000;
const PAGE = 1000;
// Serie 5 : 50 000 contacts exactement remplissaient la limite et
// bloquaient tout envoi (liste jugee incomplete). Limite relevee, meme regle :
// au-dela, la liste serait incomplete et rien ne part.
const LIGNES_MAX = 200_000;

type Ligne = Record<string, unknown>;
type Source = {
  table: string;
  /** Cle de tri : sans elle, une page peut sauter ou repeter des lignes (audit B9). */
  cle: string;
  colonnes: string;
  /** Prenom et nom separes. */
  separes?: [string, string][];
  /** Nom complet dans une seule colonne. */
  complets?: string[];
  /** Colonne JSON : meme chose, a l'interieur. */
  json?: { colonne: string; separes: [string, string][]; complets: string[] };
  /** Sans cette table, la barriere n'a pas de sens : son absence, ou celle d'une de ses colonnes, bloque. */
  indispensable?: boolean;
  /** Colonne en plus d'une table deja lue par une autre source : son absence est signalee sans bloquer. */
  enPlus?: boolean;
};

/** Toutes les tables qui gardent le nom d'une personne. */
export const SOURCES: readonly Source[] = [
  { table: "crm_contacts", cle: "id", colonnes: "prenom,nom", separes: [["prenom", "nom"]], indispensable: true },
  { table: "leads", cle: "id", colonnes: "first_name,last_name", separes: [["first_name", "last_name"]], indispensable: true },
  { table: "leads", cle: "id", colonnes: "name", complets: ["name"], enPlus: true },
  {
    table: "estimation_requests", cle: "id", colonnes: "contact_name,first_name,last_name,inputs", separes: [["first_name", "last_name"]], complets: ["contact_name"],
    json: { colonne: "inputs", separes: [["contactFirstName", "contactLastName"]], complets: ["contactName"] },
  },
  { table: "offmarket_requests", cle: "id", colonnes: "prenom,nom", separes: [["prenom", "nom"]] },
  { table: "nda_requests", cle: "id", colonnes: "full_name", complets: ["full_name"] },
  { table: "arcova_waitlist", cle: "id", colonnes: "full_name,first_name,last_name", separes: [["first_name", "last_name"]], complets: ["full_name"] },
  { table: "mandats", cle: "id", colonnes: "client_name", complets: ["client_name"] },
  { table: "property_search_private", cle: "search_id", colonnes: "client_name", complets: ["client_name"] },
  { table: "kyc_dossiers", cle: "id", colonnes: "compte_titulaire", complets: ["compte_titulaire"] },
];

/** Civilites et formes de societe : pas un nom. */
const PAS_UN_NOM_COMPLET = /^(?:m|mr|mrs|ms|mme|mlle|dr|me|monsieur|madame|mademoiselle|messieurs|mesdames|herr|frau|famille|familie|family|[ée]poux|[ée]pouse|soci[ée]t[ée]|sarl|sarl-?s|s[àa]rl|sa|sas|sci|sc|scs|scsp|asbl|gmbh|ag|kg|ltd|llc|spf|holding|immo|invest|group|groupe|succession|indivision|consorts|n[ée]e)$/iu;

/** « M. et Mme Kronsteg », « KRONSTEG Zed », « Kronsteg, Zed », « Zed et Ana Kronsteg » : une ou plusieurs personnes. */
export function lireNomComplet(v: string | null): NomContact[] {
  const out: NomContact[] = [];
  let enAttente: string[] = [];
  for (const partie of String(v ?? "").split(/\s+(?:et|and|und|ou|oder|or|a)\s+|[&/;+]/iu)) {
    const virgule = /^([^,]+),([^,]+)$/.exec(partie);
    const mots = (s: string) => (s.match(/\p{L}[\p{L}'’-]*/gu) ?? []).filter((x) => x.length > 1 && !PAS_UN_NOM_COMPLET.test(x));
    let nom: string[];
    let prenom: string[];
    if (virgule && mots(virgule[1]).length && mots(virgule[2]).length) {
      nom = mots(virgule[1]);
      prenom = mots(virgule[2]);
    } else {
      const l = mots(partie);
      if (!l.length) continue;
      const capitales = l.filter((x) => x === x.toUpperCase());
      nom = capitales.length && capitales.length < l.length ? capitales : [l[l.length - 1]];
      prenom = l.filter((x) => !nom.includes(x));
      // Un seul mot, suivi d'une autre personne : un prenom (« Zed et Ana Kronsteg »).
      if (l.length === 1) { enAttente.push(l[0]); continue; }
    }
    out.push({ prenom: prenom.join(" ") || null, nom: nom.join(" ") });
    for (const p of enAttente) out.push({ prenom: p, nom: nom.join(" ") });
    enAttente = [];
  }
  // Un seul mot dans la case : c'est le nom.
  for (const p of enAttente) out.push({ prenom: null, nom: p });
  return out;
}

let cache: { jusqua: number; index: IndexContacts } | null = null;

/** Vide l'index (tests, ou apres un ajout de contact si besoin). */
export function viderIndexContacts() {
  cache = null;
}

const TABLE_ABSENTE = new Set(["PGRST205", "42P01"]);
const COLONNE_ABSENTE = new Set(["42703", "PGRST204"]);

function nomsDe(ligne: Ligne, ctx: string, s: Pick<Source, "separes" | "complets">, cle?: Buffer): NomContact[] {
  const out: NomContact[] = [];
  for (const [p, n] of s.separes ?? []) {
    const prenom = enClair(`${ctx}.${p}`, ligne[p], cle);
    const nom = enClair(`${ctx}.${n}`, ligne[n], cle);
    if (prenom || nom) out.push({ prenom, nom });
  }
  for (const c of s.complets ?? []) out.push(...lireNomComplet(enClair(`${ctx}.${c}`, ligne[c], cle)));
  return out;
}

/**
 * Controle neutre (28 dec. 2026, N3) : une seule colonne absente faisait
 * refuser la lecture de toute la table, prise alors pour une table sans nom.
 * Les colonnes sont essayees une par une. Rend celles qui se lisent (vide :
 * aucune), ou null si la base est en panne. Les absentes (« table.colonne »,
 * jamais une valeur) sont ajoutees a `absentes` : la passerelle les signale.
 */
async function colonnesLisibles(s: Source, absentes: Set<string>): Promise<string[] | null> {
  const svc = supabaseService();
  const lisibles: string[] = [];
  for (const c of s.colonnes.split(",")) {
    const { error } = await svc.from(s.table).select(c).order(s.cle, { ascending: true }).range(0, 0);
    if (!error) lisibles.push(c);
    else if (COLONNE_ABSENTE.has(error.code)) absentes.add(`${s.table}.${c}`);
    else return null;
  }
  return lisibles;
}

/** Noms d'une table ; null si la lecture echoue ou serait incomplete. Table absente : aucun nom a proteger. */
async function lireTable(s: Source, absentes: Set<string>, cle?: Buffer): Promise<NomContact[] | null> {
  const svc = supabaseService();
  let { colonnes } = s;
  const out: NomContact[] = [];
  for (let debut = 0; debut < LIGNES_MAX; debut += PAGE) {
    const lire = () => svc.from(s.table).select(colonnes).order(s.cle, { ascending: true }).range(debut, debut + PAGE - 1);
    let { data, error } = await lire();
    if (error && debut === 0 && COLONNE_ABSENTE.has(error.code)) {
      const lisibles = await colonnesLisibles(s, absentes);
      if (!lisibles || s.indispensable) return null;
      if (!lisibles.length) return s.enPlus ? [] : null;
      colonnes = lisibles.join(",");
      ({ data, error } = await lire());
    }
    if (error) return debut === 0 && !s.indispensable && TABLE_ABSENTE.has(error.code) ? [] : null;
    const lignes = (data ?? []) as unknown as Ligne[];
    for (const r of lignes) {
      out.push(...nomsDe(r, s.table, s, cle));
      const j = s.json ? r[s.json.colonne] : null;
      if (s.json && j && typeof j === "object" && !Array.isArray(j)) out.push(...nomsDe(j as Ligne, `${s.table}.${s.json.colonne}`, s.json, cle));
    }
    if (lignes.length < PAGE) return out;
  }
  // Plus de lignes que prevu : la liste serait incomplete, donc pas sure.
  return null;
}

/** `absentes` : colonnes de noms qui manquent dans la base (« table.colonne »), a signaler. */
export type ContactsBase = ({ ok: true; index: IndexContacts } | { ok: false }) & { absentes?: string[] };

/** `o.cle` : cle de dechiffrement creee en memoire par un test ; absente en production (cle du serveur). */
export async function indexDesContacts(now = Date.now(), o: { cle?: Buffer } = {}): Promise<ContactsBase> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false };
  if (cache && cache.jusqua > now) return { ok: true, index: cache.index };
  try {
    const absentes = new Set<string>();
    const listes = await Promise.all(SOURCES.map((s) => lireTable(s, absentes, o.cle)));
    const signal = absentes.size ? { absentes: [...absentes] } : {};
    const noms: NomContact[] = [];
    for (const l of listes) {
      if (!l) return { ok: false, ...signal };
      for (const n of l) noms.push(n);
    }
    const index = indexerContacts(noms);
    cache = { jusqua: now + DUREE_CACHE_MS, index };
    return { ok: true, index, ...signal };
  } catch {
    return { ok: false };
  }
}
