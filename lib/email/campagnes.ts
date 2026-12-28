// E-mails clients (16 dec. 2026) : modeles modifiables, envois un par un,
// brouillons des fetes. Serveur seulement, TOUJOURS appele apres une garde
// administrateur (requireAdmin / requireAdminPage) dans la meme fonction
// que supabaseService().
//   - textes : le JSON valide (lib/email/modeles-emails.json) est la
//     version de depart ; une version modifiee par Julien est gardee en base
//     (SQL 60, non chiffree : ce sont des textes de l'agence) ; un clic
//     revient a la version validee ;
//   - envoi : un modele et une liste de contacts ; un e-mail par contact,
//     jamais en copie visible ; cadence reglable (20 par minute par
//     defaut) ; reprise apres une interruption ; chaque envoi note sur la
//     fiche du contact (modele, langue, date) ;
//   - journaux techniques : seulement des codes (jamais un nom, une adresse
//     ni un contenu d'e-mail).
// Aucune donnee ne part vers une IA : ce fichier n'importe ni
// lib/claude/client.ts ni lib/conformite/versia.ts. Les noms sont inseres
// par le code (lib/email/publipostage.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { empreinteEmail } from "@/lib/conformite/chiffrement";
import { journaliser } from "@/lib/conformite/journal";
import { sqlAbsent, estUuid } from "@/lib/crm/contacts-outils";
import { aRefuse } from "@/lib/crm/vendeurs";
import { chargerContactsEnrichis, chargerListeEnrichie, donneesContact, faitsEnvoi, type ListeEnrichie } from "@/lib/crm/liste-enrichie";
import { aTrancher, ECHECS_A_TRANCHER } from "@/lib/email/destinataires-vue";
import { marquerClientMapa } from "@/lib/email/marquages";
import type { LigneListe } from "@/lib/crm/liste-filtres";
import { fetesDuJour, jourLux } from "@/lib/email/fetes";
import { baseSite, liensChoix, localePage, nouveauJeton } from "@/lib/email/jetons";
import { apercuFictif } from "@/lib/email/apercu-fictif";
import {
  CHAMPS_LIBRES, champsDe, estLangueEmail, estModele, estVersionEmail, langueEmailDe, modele as modeleDe, modifieAvantRemplacement, sujetDuModele, texteValide, versionDuContact,
  type LangueEmail, type TexteModele, type VersionEmail,
} from "@/lib/email/modeles-clients";
import { composerEmail, type BienSelection, type EmailCompose, type RaisonEcart } from "@/lib/email/publipostage";
import { lireDesinscrits, sujetRefuse } from "@/lib/email/preferences";
import { peutRecevoir, type RaisonRegle } from "@/lib/email/regles-envoi";
import { SMTP_REPLY_TO, sendMail } from "@/lib/email/smtp";
import { formatPrice } from "@/lib/format/numbers";
import { propertyPathFor } from "@/lib/listing/property-paths-core";
import { safeError } from "@/lib/security/safe-log";

type Brut = Record<string, unknown>;
const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

export type Resultat<T = true> = { ok: true; valeur: T } | { ok: false; erreur: string };

// ---------------------------------------------------------------------------
// Textes des modeles
// ---------------------------------------------------------------------------

export const MAX_OBJET = 300;
export const MAX_PARAGRAPHE = 3000;
export const MAX_PARAGRAPHES = 12;

export type TexteEnBase = TexteModele & { modifie_le: string | null };

/** Table des textes modifies : « general » (SQL 60), « personnel » (SQL 61). */
const TABLE_TEXTES: Record<VersionEmail, string> = { general: "email_modeles_textes", personnel: "email_modeles_textes_personnel" };
/** Cle d'un texte modifie : « modele:langue » (general) ou « modele:langue:personnel ». */
export const cleTexte = (id: string, l: LangueEmail, v: VersionEmail = "general") => (v === "general" ? `${id}:${l}` : `${id}:${l}:personnel`);

const texteDeLigne = (r: Brut): TexteEnBase | null => {
  const p = Array.isArray(r.paragraphes) ? r.paragraphes.filter((x): x is string => typeof x === "string") : [];
  return typeof r.objet === "string" && p.length ? { objet: r.objet, paragraphes: p, modifie_le: txt(r.modifie_le) } : null;
};

/**
 * Textes modifies par Julien. Un texte general modifie avant le
 * remplacement du texte valide (Joyeux Noel fr, en, de) ne compte plus.
 * SQL 60 absent : aucun. SQL 61 absent : aucun texte « personnel ».
 */
export async function lireTextesModifies(svc: SupabaseClient): Promise<{ sql60: boolean; sql61: boolean; textes: Map<string, TexteEnBase> }> {
  const { data, error } = await svc.from(TABLE_TEXTES.general).select("modele,langue,objet,paragraphes,modifie_le").limit(200);
  if (error) {
    if (!sqlAbsent(error)) console.error("[email/campagnes] textes illisibles", { code: error.code });
    return { sql60: !sqlAbsent(error), sql61: false, textes: new Map() };
  }
  const textes = new Map<string, TexteEnBase>();
  for (const r of (data as Brut[] | null) ?? []) {
    const t = texteDeLigne(r);
    const l = langueEmailDe(r.langue);
    if (t && !modifieAvantRemplacement(String(r.modele), l, t.modifie_le)) textes.set(cleTexte(String(r.modele), l), t);
  }
  const perso = await svc.from(TABLE_TEXTES.personnel).select("modele,langue,objet,paragraphes,modifie_le").limit(200);
  if (perso.error && !sqlAbsent(perso.error)) console.error("[email/campagnes] textes personnels illisibles", { code: perso.error.code });
  for (const r of (perso.data as Brut[] | null) ?? []) {
    const t = texteDeLigne(r);
    if (t) textes.set(cleTexte(String(r.modele), langueEmailDe(r.langue), "personnel"), t);
  }
  return { sql60: true, sql61: !perso.error, textes };
}

/** Texte modifie en base d'une version (null : aucun, ou plus valable ; « illisible » : lecture en panne). */
async function texteEnBase(svc: SupabaseClient, id: string, l: LangueEmail, v: VersionEmail): Promise<TexteEnBase | null | "illisible"> {
  const { data, error } = await svc.from(TABLE_TEXTES[v]).select("objet,paragraphes,modifie_le").eq("modele", id).eq("langue", l).maybeSingle();
  if (error && !sqlAbsent(error)) return "illisible";
  if (error || !data) return null;
  const t = texteDeLigne(data as Brut);
  if (!t || (v === "general" && modifieAvantRemplacement(id, l, t.modifie_le))) return null;
  return t;
}

/**
 * Texte propre d'une version, sans repli (editeur) : modifie en base, sinon
 * valide, sinon rien (« personnel » vide). illisible : lecture en panne, le
 * texte de Julien existe peut-etre et ne doit pas etre remplace par un autre.
 */
export async function texteDeVersion(svc: SupabaseClient, id: string, l: LangueEmail, v: VersionEmail): Promise<{ texte: TexteModele | null; modifie: boolean; illisible?: true }> {
  const base = await texteEnBase(svc, id, l, v);
  if (base === "illisible") return { texte: null, modifie: false, illisible: true };
  if (base) return { texte: { objet: base.objet, paragraphes: base.paragraphes }, modifie: true };
  return { texte: texteValide(id, l, v), modifie: false };
}

/**
 * Texte utilise pour un envoi : la version demandee (modifiee, sinon
 * validee) ; « personnel » pas rempli : le texte « general » (repli). null :
 * modele inconnu ou lecture en panne (jamais un autre texte a la place).
 */
export async function texteDuModele(svc: SupabaseClient, id: string, l: LangueEmail, v: VersionEmail = "general"): Promise<{ texte: TexteModele; modifie: boolean; version: VersionEmail; repli: boolean } | null> {
  if (!texteValide(id, l)) return null;
  if (v === "personnel") {
    const p = await texteDeVersion(svc, id, l, "personnel");
    if (p.illisible) return null;
    if (p.texte) return { texte: p.texte, modifie: p.modifie, version: "personnel", repli: false };
  }
  const g = await texteDeVersion(svc, id, l, "general");
  if (!g.texte) return null;
  return { texte: g.texte, modifie: g.modifie, version: "general", repli: v === "personnel" };
}

/**
 * Un texte modifie garde les passages entre crochets des textes valides
 * du modele (le code les remplit), plus les champs libres [prénom] et
 * [commune du bien] : un passage nouveau ou change est refuse.
 */
export function validerTexte(id: string, l: LangueEmail, t: { objet: unknown; paragraphes: unknown }): Resultat<TexteModele> {
  const valide = texteValide(id, l);
  if (!valide) return { ok: false, erreur: "modele" };
  if (typeof t.objet !== "string" || !t.objet.trim() || t.objet.length > MAX_OBJET || /[\r\n]/.test(t.objet)) return { ok: false, erreur: "objet" };
  if (!Array.isArray(t.paragraphes)) return { ok: false, erreur: "paragraphes" };
  const p = t.paragraphes.filter((x): x is string => typeof x === "string").map((x) => x.replace(/\r\n?/g, "\n").trim()).filter(Boolean);
  if (!p.length || p.length > MAX_PARAGRAPHES || p.some((x) => x.length > MAX_PARAGRAPHE)) return { ok: false, erreur: "paragraphes" };
  const perso = texteValide(id, l, "personnel");
  const permis = new Set([...CHAMPS_LIBRES, ...[valide.objet, ...valide.paragraphes, ...(perso ? [perso.objet, ...perso.paragraphes] : [])].flatMap(champsDe)]);
  if ([t.objet, ...p].flatMap(champsDe).some((c) => !permis.has(c))) return { ok: false, erreur: "champ_inconnu" };
  return { ok: true, valeur: { objet: t.objet.trim(), paragraphes: p } };
}

const erreurTable = (v: VersionEmail, e: { code?: string }) => (sqlAbsent(e) ? (v === "personnel" ? "sql61" : "sql60") : "ecriture");

export async function enregistrerTexte(svc: SupabaseClient, qui: string, id: string, l: LangueEmail, t: { objet: unknown; paragraphes: unknown }, v: VersionEmail = "general"): Promise<Resultat> {
  const r = validerTexte(id, l, t);
  if (!r.ok) return r;
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "modification", detail: v === "general" ? `${id}:${l}` : `${id}:${l}:personnel` }))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from(TABLE_TEXTES[v]).upsert({ modele: id, langue: l, objet: r.valeur.objet, paragraphes: r.valeur.paragraphes, modifie_le: new Date().toISOString(), modifie_par: qui.slice(0, 200) }, { onConflict: "modele,langue" });
  if (error) return { ok: false, erreur: erreurTable(v, error) };
  // Texte change : les brouillons de ce modele demandent un nouveau test.
  await svc.from("email_envois").update({ test_le: null }).eq("modele", id).eq("statut", "brouillon");
  return { ok: true, valeur: true };
}

/** Retour a la version validee (la version modifiee est retiree ; « personnel » valide vide : le general s'applique). */
export async function revenirAuValide(svc: SupabaseClient, qui: string, id: string, l: LangueEmail, v: VersionEmail = "general"): Promise<Resultat> {
  if (!estModele(id) || !estLangueEmail(l) || !estVersionEmail(v)) return { ok: false, erreur: "modele" };
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "modification", detail: v === "general" ? `${id}:${l}:version_validee` : `${id}:${l}:personnel:version_validee` }))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from(TABLE_TEXTES[v]).delete().eq("modele", id).eq("langue", l);
  if (error) return { ok: false, erreur: erreurTable(v, error) };
  await svc.from("email_envois").update({ test_le: null }).eq("modele", id).eq("statut", "brouillon");
  return { ok: true, valeur: true };
}

// ---------------------------------------------------------------------------
// Reglages : cadence
// ---------------------------------------------------------------------------

export const CADENCE_DEFAUT = 20;
export const estCadence = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 60;

export async function lireCadence(svc: SupabaseClient): Promise<number> {
  const { data, error } = await svc.from("email_reglages").select("cadence_par_minute").eq("id", 1).maybeSingle();
  const n = Number((data as Brut | null)?.cadence_par_minute);
  return !error && estCadence(n) ? n : CADENCE_DEFAUT;
}

export async function enregistrerCadence(svc: SupabaseClient, qui: string, n: number): Promise<Resultat> {
  if (!estCadence(n)) return { ok: false, erreur: "cadence" };
  const { error } = await svc.from("email_reglages").upsert({ id: 1, cadence_par_minute: n, modifie_le: new Date().toISOString(), modifie_par: qui.slice(0, 200) }, { onConflict: "id" });
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql60" : "ecriture" };
  return { ok: true, valeur: true };
}

/** Delai minimal entre deux e-mails (ms) pour une cadence par minute. */
export const intervalleMs = (cadence: number): number => Math.ceil(60_000 / Math.max(1, Math.min(60, cadence)));

// ---------------------------------------------------------------------------
// Envois
// ---------------------------------------------------------------------------

export type StatutEnvoi = "brouillon" | "en_cours" | "termine" | "annule";
export type OrigineEnvoi = "manuel" | "fete" | "bien" | "avant_premiere";
export type Envoi = {
  id: string;
  modele: string;
  statut: StatutEnvoi;
  origine: OrigineEnvoi;
  fete_cle: string | null;
  bien_ids: string[];
  cree_le: string;
  test_le: string | null;
  lance_le: string | null;
  termine_le: string | null;
  dernier_envoi_le: string | null;
};
export type EtatDestinataire = "a_envoyer" | "en_cours" | "envoye" | "echec" | "ecarte";
export type Raison = RaisonRegle | RaisonEcart | "interrompu";

const COLS_ENVOI = "id,modele,statut,origine,fete_cle,bien_ids,cree_le,test_le,lance_le,termine_le,dernier_envoi_le";
const envoiDe = (r: Brut): Envoi => ({
  id: String(r.id),
  modele: String(r.modele),
  statut: (["brouillon", "en_cours", "termine", "annule"].includes(String(r.statut)) ? r.statut : "brouillon") as StatutEnvoi,
  origine: (["manuel", "fete", "bien", "avant_premiere"].includes(String(r.origine)) ? r.origine : "manuel") as OrigineEnvoi,
  fete_cle: txt(r.fete_cle),
  bien_ids: Array.isArray(r.bien_ids) ? r.bien_ids.filter((x): x is string => typeof x === "string") : [],
  cree_le: String(r.cree_le ?? ""),
  test_le: txt(r.test_le),
  lance_le: txt(r.lance_le),
  termine_le: txt(r.termine_le),
  dernier_envoi_le: txt(r.dernier_envoi_le),
});

/** comptes null : lecture en panne (jamais montres comme zero). */
export async function listerEnvois(svc: SupabaseClient): Promise<{ sql60: boolean; illisible?: true; envois: (Envoi & { comptes: Record<EtatDestinataire, number> | null })[] }> {
  const { data, error } = await svc.from("email_envois").select(COLS_ENVOI).order("cree_le", { ascending: false }).limit(60);
  if (error) return sqlAbsent(error) ? { sql60: false, envois: [] } : { sql60: true, illisible: true, envois: [] };
  const envois = ((data as Brut[] | null) ?? []).map(envoiDe);
  const out = [];
  for (const e of envois) out.push({ ...e, comptes: await comptes(svc, e.id) });
  return { sql60: true, envois: out };
}

async function compter(svc: SupabaseClient, envoiId: string, etat: EtatDestinataire): Promise<number | null> {
  const { count, error } = await svc.from("email_envoi_destinataires").select("id", { count: "exact", head: true }).eq("envoi_id", envoiId).eq("etat", etat);
  return error ? null : (count ?? 0);
}

async function comptes(svc: SupabaseClient, envoiId: string): Promise<Record<EtatDestinataire, number> | null> {
  const c: Record<EtatDestinataire, number> = { a_envoyer: 0, en_cours: 0, envoye: 0, echec: 0, ecarte: 0 };
  for (const etat of Object.keys(c) as EtatDestinataire[]) {
    const n = await compter(svc, envoiId, etat);
    if (n === null) return null;
    c[etat] = n;
  }
  return c;
}

export async function lireEnvoi(svc: SupabaseClient, id: string): Promise<Envoi | null> {
  if (!estUuid(id)) return null;
  const { data, error } = await svc.from("email_envois").select(COLS_ENVOI).eq("id", id).maybeSingle();
  return error || !data ? null : envoiDe(data as Brut);
}

export async function creerEnvoi(svc: SupabaseClient, qui: string, x: { modele: string; origine: OrigineEnvoi; bien_ids?: string[]; fete_cle?: string }): Promise<Resultat<string>> {
  if (!estModele(x.modele)) return { ok: false, erreur: "modele" };
  const bienIds = (x.bien_ids ?? []).filter(estUuid).slice(0, 12);
  const { data, error } = await svc.from("email_envois").insert({ modele: x.modele, origine: x.origine, bien_ids: bienIds, fete_cle: x.fete_cle ?? null, cree_par: qui.slice(0, 200) || "inconnu" }).select("id").single();
  if (error || !data) return { ok: false, erreur: error && sqlAbsent(error) ? "sql60" : "ecriture" };
  return { ok: true, valeur: String((data as Brut).id) };
}

export async function annulerEnvoi(svc: SupabaseClient, qui: string, id: string): Promise<Resultat> {
  const e = await lireEnvoi(svc, id);
  if (!e) return { ok: false, erreur: "introuvable" };
  if (e.statut === "termine" || e.statut === "annule") return { ok: false, erreur: "statut" };
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "modification", detail: `envoi:${id}:annule` }))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("email_envois").update({ statut: "annule", termine_le: new Date().toISOString() }).eq("id", id);
  return error ? { ok: false, erreur: "ecriture" } : { ok: true, valeur: true };
}

// ---------------------------------------------------------------------------
// Biens de la selection ([LISTE_BIENS])
// ---------------------------------------------------------------------------

type BienDetail = Brut & { id: string };
const COLS_BIEN_SELECTION = "id,slug,reference,title_fr,title_en,title_de,property_type,transaction,bedrooms,surface,living_surface,city,price,price_on_demand,property_images(url,sort)";

/** null : lecture en panne (un bien publie ne doit pas passer pour retire). */
export async function chargerBiensSelection(svc: SupabaseClient, ids: readonly string[]): Promise<Map<string, BienDetail> | null> {
  const ok = [...new Set(ids.filter(estUuid))];
  const out = new Map<string, BienDetail>();
  for (let i = 0; i < ok.length; i += 100) {
    const { data, error } = await svc.from("properties").select(COLS_BIEN_SELECTION).in("id", ok.slice(i, i + 100)).eq("is_published", true);
    if (error) {
      console.error("[email/campagnes] biens illisibles", { code: error.code });
      return null;
    }
    for (const r of (data as Brut[] | null) ?? []) out.set(String(r.id), { ...r, id: String(r.id) });
  }
  return out;
}

/** Un bien dans la langue du contact : photo, titre, prix et lien vers sa page. */
export function bienSelection(b: BienDetail, l: LangueEmail, base = baseSite()): BienSelection | null {
  const loc = localePage(l);
  const titre = txt(b[`title_${loc}`]) ?? txt(b.title_fr);
  if (!titre || !txt(b.slug)) return null;
  let chemin: string;
  try {
    chemin = propertyPathFor(b as unknown as Parameters<typeof propertyPathFor>[0], loc);
  } catch {
    return null;
  }
  const prix = b.price_on_demand === true || !(Number(b.price) > 0) ? "" : formatPrice(Number(b.price), loc);
  const imgs = Array.isArray(b.property_images) ? (b.property_images as Brut[]).slice().sort((x, y) => Number(x.sort ?? 0) - Number(y.sort ?? 0)) : [];
  const url = txt(imgs[0]?.url);
  const photo = url ? (/^https:\/\//.test(url) ? url : url.startsWith("/") ? `${base}${url}` : null) : null;
  return { titre, prix, lien: `${base}/${loc}${chemin}`, photo };
}

/** Biens proposes a un contact : ceux de l'envoi (proposer un bien), sinon ses 3 meilleurs biens compatibles. */
export function biensPour(l: LigneListe, envoi: Pick<Envoi, "bien_ids">, details: ReadonlyMap<string, BienDetail>, langue: LangueEmail): BienSelection[] {
  const ids = envoi.bien_ids.length ? envoi.bien_ids : l.compatibles.slice(0, 3);
  return ids.map((id) => details.get(id)).filter((x): x is BienDetail => !!x).map((b) => bienSelection(b, langue)).filter((x): x is BienSelection => !!x);
}

// ---------------------------------------------------------------------------
// Composition d'un e-mail pour un contact
// ---------------------------------------------------------------------------

export type Composition = { ok: true; email: EmailCompose; langue: LangueEmail } | { ok: false; raison: Raison };

export function composerPour(
  e: ListeEnrichie,
  l: LigneListe,
  envoi: Pick<Envoi, "modele" | "bien_ids">,
  texte: TexteModele,
  liens: { oui: string; non: string },
  details: ReadonlyMap<string, BienDetail>,
): Composition {
  const langue = langueEmailDe(l.langue);
  const d = donneesContact(e, l);
  const biens = envoi.modele === "selection" ? biensPour(l, envoi, details, langue) : [];
  const r = composerEmail(envoi.modele, langue, texte, d, liens, { biens });
  return r.ok ? { ok: true, email: r.email, langue } : { ok: false, raison: r.raison };
}

const LIENS_APERCU = { oui: "https://mapaproperty.lu/fr/garder-contact/apercu?choix=oui", non: "https://mapaproperty.lu/fr/garder-contact/apercu?choix=non" };

export type Preparation = { a_envoyer: number; ecartes: Partial<Record<Raison, number>>; premier: { reference: string; langue: LangueEmail; version: VersionEmail; email: EmailCompose } | null };

/** Cache des textes d'un envoi, par langue et version demandee (null : lecture en panne). */
function cacheTextes(svc: SupabaseClient, modeleId: string) {
  const cache = new Map<string, Promise<TexteModele | null>>();
  return (l: LangueEmail, v: VersionEmail): Promise<TexteModele | null> => {
    const k = `${l}:${v}`;
    if (!cache.has(k)) cache.set(k, texteDuModele(svc, modeleId, l, v).then((x) => x?.texte ?? null));
    return cache.get(k)!;
  };
}

const memeAdresse = (e: string | null | undefined) => (e ?? "").trim().toLowerCase();

/**
 * Refus donnes ailleurs que sur la fiche choisie (G3) : page de preferences
 * (tout, ou le sujet de ce modele : G4), ou une autre fiche de la meme adresse. null : lecture impossible.
 */
async function refusAilleurs(svc: SupabaseClient, e: ListeEnrichie, envoi: Pick<Envoi, "modele" | "origine">): Promise<((l: LigneListe) => boolean) | null> {
  const desinscrit = await lireDesinscrits(svc, sujetDuModele(envoi.modele, envoi.origine));
  if (!desinscrit) return null;
  const refus = new Set(e.lignes.filter((l) => l.accord === "non" && l.email).map((l) => memeAdresse(l.email)));
  return (l) => !!l.email && (refus.has(memeAdresse(l.email)) || desinscrit(l.email));
}

/**
 * Destinataires d'un envoi encore en brouillon : chaque contact choisi est
 * accepte (a envoyer) ou ecarte avec sa raison. Remplace la liste
 * precedente du brouillon. Le premier e-mail reel est compose pour
 * l'apercu (liens d'apercu, sans effet).
 */
export async function preparerDestinataires(svc: SupabaseClient, qui: string, envoi: Envoi, e: ListeEnrichie, choisies: readonly LigneListe[], maintenant = new Date()): Promise<Resultat<Preparation>> {
  if (envoi.statut !== "brouillon") return { ok: false, erreur: "statut" };
  // Liste ou faits illisibles : la liste precedente du brouillon reste, rien n'est decide sur des donnees partielles.
  if (e.erreur || e.incomplet) return { ok: false, erreur: "lecture" };
  const refuse = await refusAilleurs(svc, e, envoi);
  if (!refuse) return { ok: false, erreur: "refus_illisible" };
  const texte = cacheTextes(svc, envoi.modele);
  const details = envoi.modele === "selection" ? await chargerBiensSelection(svc, envoi.bien_ids.length ? envoi.bien_ids : choisies.flatMap((l) => l.compatibles.slice(0, 3))) : new Map<string, BienDetail>();
  if (!details) return { ok: false, erreur: "lecture" };
  const lignes: Brut[] = [];
  const ecartes: Partial<Record<Raison, number>> = {};
  let premier: Preparation["premier"] = null;
  for (const l of choisies.slice(0, 5000)) {
    const langue = langueEmailDe(l.langue);
    const v = peutRecevoir(envoi.modele, faitsEnvoi(l, envoi.modele === "acquereurs-secteur" ? e.lignes : undefined), maintenant);
    let raison: Raison | null = refuse(l) ? "refus" : v.ok ? null : v.raison;
    // Version : « personnel » si « Je le connais personnellement » (choix a la main possible ensuite, contact par contact).
    const version = versionDuContact(!!l.connu_perso, null);
    if (!raison) {
      const tx = await texte(langue, version);
      if (!tx) return { ok: false, erreur: "lecture" };
      const c = composerPour(e, l, envoi, tx, LIENS_APERCU, details);
      if (!c.ok) raison = c.raison;
      else if (!premier) premier = { reference: l.reference, langue, version, email: c.email };
    }
    if (raison) ecartes[raison] = (ecartes[raison] ?? 0) + 1;
    lignes.push({ envoi_id: envoi.id, contact_id: l.id, langue, etat: raison ? "ecarte" : "a_envoyer", raison });
  }
  const del = await svc.from("email_envoi_destinataires").delete().eq("envoi_id", envoi.id).in("etat", ["a_envoyer", "ecarte"]);
  if (del.error) return { ok: false, erreur: sqlAbsent(del.error) ? "sql60" : "ecriture" };
  // Liste refaite : le test d'avant ne vaut plus, un nouveau test est demande.
  await svc.from("email_envois").update({ test_le: null }).eq("id", envoi.id).eq("statut", "brouillon");
  for (let i = 0; i < lignes.length; i += 500) {
    const { error } = await svc.from("email_envoi_destinataires").upsert(lignes.slice(i, i + 500), { onConflict: "envoi_id,contact_id", ignoreDuplicates: true });
    if (error) return { ok: false, erreur: "ecriture" };
  }
  await journaliser(svc, { qui, objet: "email_modele", action: "modification", detail: `envoi:${envoi.id}:destinataires:${lignes.length}` });
  return { ok: true, valeur: { a_envoyer: lignes.filter((x) => x.etat === "a_envoyer").length, ecartes, premier } };
}

/** version : choix fait a la main pour ce contact (SQL 61), null = selon « Je le connais personnellement ». */
export type Destinataire = { id: string; contact_id: string; langue: LangueEmail; etat: EtatDestinataire; raison: string | null; envoye_le: string | null; choix: "oui" | "non" | null; echec_code: string | null; version: VersionEmail | null };

const COLS_DEST = "id,contact_id,langue,etat,raison,envoye_le,choix,echec_code";

/** Lecture avec la colonne « version » (SQL 61), sinon sans (lecture degradee). */
async function avecVersion(lire: (cols: string) => PromiseLike<{ data: unknown; error: { code?: string } | null }>, cols: string): Promise<{ data: Brut[]; error: { code?: string } | null; sql61: boolean }> {
  const a = await lire(`${cols},version`);
  if (!a.error) return { data: (a.data as Brut[] | null) ?? [], error: null, sql61: true };
  if (!sqlAbsent(a.error)) return { data: [], error: a.error, sql61: true };
  const b = await lire(cols);
  return { data: (b.data as Brut[] | null) ?? [], error: b.error, sql61: false };
}

/** null : lecture en panne (une liste partielle ne doit pas passer pour la liste entiere). */
export async function lireDestinataires(svc: SupabaseClient, envoiId: string): Promise<Destinataire[] | null> {
  const out: Destinataire[] = [];
  for (let de = 0; de < 10000; de += 1000) {
    const { data, error } = await avecVersion((cols) => svc.from("email_envoi_destinataires").select(cols).eq("envoi_id", envoiId).order("id").range(de, de + 999), COLS_DEST);
    if (error) return null;
    for (const r of data) {
      out.push({
        id: String(r.id), contact_id: String(r.contact_id), langue: langueEmailDe(r.langue), etat: String(r.etat) as EtatDestinataire, raison: txt(r.raison), envoye_le: txt(r.envoye_le),
        choix: r.choix === "oui" || r.choix === "non" ? r.choix : null, echec_code: txt(r.echec_code), version: estVersionEmail(r.version) ? r.version : null,
      });
    }
    if (data.length < 1000) break;
  }
  return out;
}

/** null : fiche effacee ou fusionnee. « illisible » : lecture en panne. */
async function referenceDe(svc: SupabaseClient, contactId: string): Promise<string | null | "illisible"> {
  const { data, error } = await svc.from("crm_contacts").select("reference,fusionne_dans").eq("id", contactId).maybeSingle();
  if (error) return "illisible";
  const r = data as Brut | null;
  return r && !r.fusionne_dans ? txt(r.reference) : null;
}

/** E-mail reel du premier destinataire a envoyer (apercu ou essai), liens donnes. */
async function premierEmail(svc: SupabaseClient, envoi: Envoi, liens: (l: LangueEmail) => { oui: string; non: string }, maintenant: Date): Promise<{ email: EmailCompose; langue: LangueEmail; reference: string; version: VersionEmail } | null> {
  const { data } = await avecVersion((cols) => svc.from("email_envoi_destinataires").select(cols).eq("envoi_id", envoi.id).eq("etat", "a_envoyer").order("id").limit(1), "contact_id");
  const choisie = estVersionEmail(data[0]?.version) ? (data[0].version as VersionEmail) : null;
  const cid = txt(data[0]?.contact_id);
  const ref = cid ? await referenceDe(svc, cid) : null;
  if (!ref || ref === "illisible") return null;
  const e = await chargerContactsEnrichis(svc, [ref], maintenant);
  const l = e.lignes[0];
  if (!l) return null;
  const langue = langueEmailDe(l.langue);
  const t = await texteDuModele(svc, envoi.modele, langue, versionDuContact(!!l.connu_perso, choisie));
  if (!t) return null;
  const details = envoi.modele === "selection" ? await chargerBiensSelection(svc, envoi.bien_ids.length ? envoi.bien_ids : l.compatibles.slice(0, 3)) : new Map<string, BienDetail>();
  if (!details) return null;
  const c = composerPour(e, l, envoi, t.texte, liens(langue), details);
  return c.ok ? { email: c.email, langue, reference: l.reference, version: t.version } : null;
}

export async function apercuPremier(svc: SupabaseClient, envoi: Envoi, maintenant = new Date()) {
  return premierEmail(svc, envoi, () => LIENS_APERCU, maintenant);
}

/**
 * « M'envoyer un test » : le premier e-mail reel, a l'adresse de Julien
 * seulement (j.brebion@mapagroup.org). Liens d'essai : un jeton jamais
 * garde en base, donc sans effet.
 */
export async function envoyerTest(svc: SupabaseClient, qui: string, envoiId: string, maintenant = new Date()): Promise<Resultat> {
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi) return { ok: false, erreur: "introuvable" };
  if (envoi.statut !== "brouillon" && envoi.statut !== "en_cours") return { ok: false, erreur: "statut" };
  const essai = nouveauJeton(maintenant).jeton;
  // Aucun destinataire a envoyer : le test part quand meme, avec un contact fictif (« Client Exemple »).
  const p = (await premierEmail(svc, envoi, (l) => liensChoix(baseSite(), l, essai), maintenant)) ?? (await testFictif(svc, envoi.modele, liensChoix(baseSite(), "fr", essai)));
  if (!p) return { ok: false, erreur: "modele" };
  const res = await sendMail({ to: SMTP_REPLY_TO, subject: p.email.objet, text: p.email.text, html: p.email.html, kind: "campagne_client", locale: localePage(p.langue) });
  if (!res.ok) return { ok: false, erreur: res.error === "smtp_not_configured" ? "smtp_absent" : "envoi" };
  await journaliser(svc, { qui, objet: "email_modele", action: "envoi", detail: `envoi:${envoiId}:test` });
  await svc.from("email_envois").update({ test_le: maintenant.toISOString() }).eq("id", envoiId);
  return { ok: true, valeur: true };
}

// ---------------------------------------------------------------------------
// Liste d'envoi : marquer des ecartes comme clients, choisir la version
// ---------------------------------------------------------------------------

export const MAX_MARQUAGE = 500;

/** Un ecarte peut etre marque client seulement s'il est ecarte « pas d'accord et pas client ». */
export const marquable = (d: Pick<Destinataire, "etat" | "raison">) => d.etat === "ecarte" && d.raison === "sans_accord";

/**
 * « Marquer comme clients (transaction conclue avec MAPA Property) » :
 * seulement des contacts de CET envoi ecartes « pas d'accord et pas
 * client », jamais un refus ni un contact anonymise (tout est verifie
 * AVANT la premiere ecriture). Chaque contact : une ligne datee au journal
 * (qui, quand), le marquage sur sa fiche, puis les regles d'envoi revues
 * (il passe « a envoyer » s'il remplit toutes les autres conditions).
 */
export async function marquerClients(svc: SupabaseClient, qui: string, envoiId: string, contactIds: unknown, maintenant = new Date()): Promise<Resultat<{ marques: number; a_envoyer: number }>> {
  if (!Array.isArray(contactIds) || !contactIds.length || contactIds.length > MAX_MARQUAGE || !contactIds.every(estUuid)) return { ok: false, erreur: "saisie" };
  const ids = [...new Set(contactIds as string[])];
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi) return { ok: false, erreur: "introuvable" };
  if (envoi.statut !== "brouillon" && envoi.statut !== "en_cours") return { ok: false, erreur: "statut" };
  const dest = new Map<string, Destinataire>();
  const liste = await lireDestinataires(svc, envoiId);
  if (!liste) return { ok: false, erreur: "lecture" };
  for (const d of liste) dest.set(d.contact_id, d);
  if (ids.some((id) => !dest.has(id) || !marquable(dest.get(id)!))) return { ok: false, erreur: "pas_selectionnable" };
  const e = await chargerListeEnrichie(svc, maintenant);
  if (e.erreur || e.incomplet) return { ok: false, erreur: "lecture" };
  if (!e.sql61) return { ok: false, erreur: "sql61" };
  const refuse = await refusAilleurs(svc, e, envoi);
  if (!refuse) return { ok: false, erreur: "refus_illisible" };
  const parId = new Map(e.lignes.map((l) => [l.id, l]));
  const lignes = ids.map((id) => parId.get(id));
  if (lignes.some((l) => !l)) return { ok: false, erreur: "introuvable" };
  // Un refus des envois reste toujours bloquant, meme pour un client.
  if (lignes.some((l) => l!.accord === "non" || l!.anonymise || refuse(l!))) return { ok: false, erreur: "pas_selectionnable" };
  const texte = cacheTextes(svc, envoi.modele);
  let marques = 0;
  let aEnvoyer = 0;
  for (const l0 of lignes as LigneListe[]) {
    const r = await marquerClientMapa(svc, qui, { id: l0.id, reference: l0.reference }, true, maintenant, `envoi:${envoiId}`);
    if (!r.ok) return marques ? { ok: false, erreur: `${r.erreur}_partiel` } : r;
    marques++;
    const l: LigneListe = { ...l0, client: true, client_mapa: true };
    const d = dest.get(l.id)!;
    const v = peutRecevoir(envoi.modele, faitsEnvoi(l, envoi.modele === "acquereurs-secteur" ? e.lignes : undefined), maintenant);
    let raison: Raison | null = v.ok ? null : v.raison;
    if (!raison) {
      const details = envoi.modele === "selection" ? await chargerBiensSelection(svc, envoi.bien_ids.length ? envoi.bien_ids : l.compatibles.slice(0, 3)) : new Map<string, BienDetail>();
      const tx = await texte(langueEmailDe(l.langue), versionDuContact(!!l.connu_perso, d.version));
      if (!tx || !details) return { ok: false, erreur: "lecture_partiel" };
      const c = composerPour(e, l, envoi, tx, LIENS_APERCU, details);
      if (!c.ok) raison = c.raison;
    }
    const maj = await svc.from("email_envoi_destinataires").update({ etat: raison ? "ecarte" : "a_envoyer", raison }).eq("id", d.id).eq("etat", "ecarte");
    if (maj.error) return { ok: false, erreur: "ecriture_partiel" };
    if (!raison) aEnvoyer++;
  }
  return { ok: true, valeur: { marques, a_envoyer: aEnvoyer } };
}

/** Version d'un destinataire choisie a la main (un clic dans la liste d'envoi). */
export async function choisirVersion(svc: SupabaseClient, envoiId: string, destId: string, version: unknown): Promise<Resultat> {
  if (!estUuid(destId) || !estVersionEmail(version)) return { ok: false, erreur: "saisie" };
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi) return { ok: false, erreur: "introuvable" };
  if (envoi.statut !== "brouillon" && envoi.statut !== "en_cours") return { ok: false, erreur: "statut" };
  const { data, error } = await svc.from("email_envoi_destinataires").update({ version }).eq("id", destId).eq("envoi_id", envoiId).in("etat", ["a_envoyer", "ecarte"]).select("id");
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql61" : "ecriture" };
  if (!((data as Brut[] | null) ?? []).length) return { ok: false, erreur: "statut" };
  return { ok: true, valeur: true };
}

/** E-mail de test avec le contact fictif (texte general en francais, tel qu'il partira). */
export async function testFictif(svc: SupabaseClient, modeleId: string, liens: { oui: string; non: string }): Promise<{ email: EmailCompose; langue: LangueEmail } | null> {
  const t = await texteDuModele(svc, modeleId, "fr", "general");
  if (!t) return null;
  const r = apercuFictif(modeleId, "fr", t.texte, liens);
  return r.ok ? { email: r.email, langue: "fr" } : null;
}

/**
 * « Envoyer a N contacts » apres confirmation : le test doit avoir ete fait.
 * confirmes : nombre affiche au moment de la confirmation ; si la liste a
 * change depuis, rien ne part (IA30).
 */
export async function lancerEnvoi(svc: SupabaseClient, qui: string, envoiId: string, confirmes: unknown, maintenant = new Date()): Promise<Resultat<number>> {
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi) return { ok: false, erreur: "introuvable" };
  if (envoi.statut !== "en_cours" && envoi.statut !== "brouillon") return { ok: false, erreur: "statut" };
  if (envoi.statut === "brouillon" && !envoi.test_le) return { ok: false, erreur: "test_requis" };
  const n = await compter(svc, envoiId, "a_envoyer");
  if (n === null) return { ok: false, erreur: "lecture" };
  if (envoi.statut === "en_cours") return { ok: true, valeur: n };
  if (!n) return { ok: false, erreur: "aucun_destinataire" };
  if (confirmes !== n) return { ok: false, erreur: "nombre_change" };
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "envoi", detail: `envoi:${envoiId}:lance:${n}` }))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("email_envois").update({ statut: "en_cours", lance_le: maintenant.toISOString(), lance_par: qui.slice(0, 200) }).eq("id", envoiId).eq("statut", "brouillon");
  return error ? { ok: false, erreur: "ecriture" } : { ok: true, valeur: n };
}

/** restants null : nombre illisible, l'ecran garde le precedent. */
export type Pas =
  | { etat: "envoye" | "ecarte" | "echec"; restants: number | null }
  | { etat: "attente"; attente_ms: number; restants: number | null }
  | { etat: "termine"; restants: 0 }
  | { etat: "arrete"; code: string; restants: number | null };

/** Au-dela, un e-mail reserve et jamais note est celui d'une page fermee ou d'un serveur coupe (G25). */
export const DELAI_INTERROMPU_MS = 5 * 60_000;
/** Rien n'est parti et le prochain e-mail aurait la meme panne : l'envoi s'arrete avec ce code. */
const ARRETS_SERVEUR: Readonly<Record<string, string>> = { rate_limit_exceeded: "limite_horaire", smtp_not_configured: "smtp_absent", preview: "preversion", EAUTH: "envoi", ENOAUTH: "envoi", EDNS: "envoi" };
const SANS_JETON = { jeton_empreinte: null, jeton_expire_le: null };

/**
 * Un pas de l'envoi : au plus un e-mail, a la cadence reglee. Appele en
 * boucle par la page de l'envoi (reprise possible apres une interruption :
 * on repart des contacts « a envoyer »). Le creneau est pris en base
 * (dernier_envoi_le) : deux onglets ouverts ne doublent pas la cadence.
 */
export async function envoyerSuivant(svc: SupabaseClient, envoiId: string, maintenant = new Date()): Promise<Pas> {
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi) return { etat: "arrete", code: "introuvable", restants: 0 };
  const restants = () => compter(svc, envoiId, "a_envoyer");
  const arret = async (code: string): Promise<Pas> => ({ etat: "arrete", code, restants: await restants() });
  if (envoi.statut !== "en_cours") return { etat: "arrete", code: envoi.statut, restants: await restants() };
  const pas = intervalleMs(await lireCadence(svc));
  const seuil = new Date(maintenant.getTime() - pas).toISOString();
  const pris = await svc.from("email_envois").update({ dernier_envoi_le: maintenant.toISOString() }).eq("id", envoiId).eq("statut", "en_cours").or(`dernier_envoi_le.is.null,dernier_envoi_le.lte.${seuil}`).select("id");
  if (pris.error) return { etat: "arrete", code: "ecriture", restants: await restants() };
  if (!((pris.data as Brut[] | null) ?? []).length) {
    const dernier = envoi.dernier_envoi_le ? Date.parse(envoi.dernier_envoi_le) : maintenant.getTime();
    return { etat: "attente", attente_ms: Math.max(250, dernier + pas - maintenant.getTime()), restants: await restants() };
  }

  // Un destinataire « a envoyer », reserve avec son jeton (empreinte seulement).
  let dest: { id: string; contact_id: string; langue: LangueEmail; version: VersionEmail | null } | null = null;
  let jeton = "";
  let plusRien = false;
  for (let essai = 0; essai < 5 && !dest; essai++) {
    const { data, error } = await avecVersion((cols) => svc.from("email_envoi_destinataires").select(cols).eq("envoi_id", envoiId).eq("etat", "a_envoyer").order("id").limit(1), "id,contact_id,langue");
    if (error) return arret("lecture");
    const r = data[0];
    if (!r) {
      plusRien = true;
      break;
    }
    const j = nouveauJeton(maintenant);
    const res = await svc.from("email_envoi_destinataires").update({ etat: "en_cours", jeton_empreinte: j.empreinte, jeton_expire_le: j.expire_le }).eq("id", String(r.id)).eq("etat", "a_envoyer").select("id");
    if (res.error) return arret("ecriture");
    if (((res.data as Brut[] | null) ?? []).length) {
      dest = { id: String(r.id), contact_id: String(r.contact_id), langue: langueEmailDe(r.langue), version: estVersionEmail(r.version) ? r.version : null };
      jeton = j.jeton;
    }
  }
  // D'autres onglets ont pris les memes lignes : ce n'est pas la fin de l'envoi.
  if (!dest && !plusRien) return { etat: "attente", attente_ms: 1000, restants: await restants() };
  if (!dest) {
    // Plus rien a envoyer. Un e-mail « en cours » depuis plus de 5 minutes est
    // celui d'un pas coupe : il est peut-etre parti, son lien garde sa valeur
    // et Julien tranche. Plus recent : un autre onglet l'envoie, on attend.
    const vieux = nouveauJeton(new Date(maintenant.getTime() - DELAI_INTERROMPU_MS)).expire_le;
    const coupes = await svc.from("email_envoi_destinataires").update({ etat: "echec", echec_code: "interrompu" }).eq("envoi_id", envoiId).eq("etat", "en_cours").or(`jeton_expire_le.is.null,jeton_expire_le.lte.${vieux}`);
    if (coupes.error) return arret("ecriture");
    const enCours = await compter(svc, envoiId, "en_cours");
    if (enCours === null) return arret("lecture");
    if (enCours) return { etat: "attente", attente_ms: 15_000, restants: await restants() };
    const fin = await svc.from("email_envois").update({ statut: "termine", termine_le: maintenant.toISOString() }).eq("id", envoiId).eq("statut", "en_cours");
    if (fin.error) return arret("ecriture");
    return { etat: "termine", restants: 0 };
  }

  const destId = dest.id;
  const finir = async (maj: Brut): Promise<boolean> => !(await svc.from("email_envoi_destinataires").update(maj).eq("id", destId)).error;
  /** Rien n'est parti : le contact reste « a envoyer » et l'envoi s'arrete (reprise plus tard). */
  const rendre = async (code: string) => arret((await finir({ etat: "a_envoyer", ...SANS_JETON })) ? code : "ecriture");
  const ecarter = async (raison: Raison): Promise<Pas> => ((await finir({ etat: "ecarte", raison, ...SANS_JETON })) ? { etat: "ecarte", restants: await restants() } : arret("ecriture"));

  const ref = await referenceDe(svc, dest.contact_id);
  if (ref === "illisible") return rendre("lecture");
  if (!ref) return ecarter("sans_email");
  // Acquereurs du secteur : recomptes maintenant, sur toute la liste (G24).
  const secteur = envoi.modele === "acquereurs-secteur";
  const e = secteur ? await chargerListeEnrichie(svc, maintenant) : await chargerContactsEnrichis(svc, [ref], maintenant);
  if (!e.cle) return rendre("cle");
  const l = e.lignes.find((x) => x.reference === ref);
  if (!l || e.erreur || e.incomplet || !e.sql60) return rendre("lecture");
  // Les regles sont revues au moment d'envoyer (un refus arrive entre-temps l'emporte).
  const v = peutRecevoir(envoi.modele, faitsEnvoi(l, secteur ? e.lignes : undefined), maintenant);
  if (!v.ok) return ecarter(v.raison);
  // Refus donne ailleurs : page de preferences, ou autre fiche de la meme adresse (G3).
  // Puis le sujet de ce modele, s'il l'a decoche (G4).
  const refus = (await aRefuse(svc, l.email!, empreinteEmail)) || (await sujetRefuse(svc, l.email!, sujetDuModele(envoi.modele, envoi.origine) ?? null));
  if (refus === "illisible") return rendre("refus_illisible");
  if (refus) return ecarter("refus");
  const t = await texteDuModele(svc, envoi.modele, dest.langue, versionDuContact(!!l.connu_perso, dest.version));
  const details = envoi.modele === "selection" ? await chargerBiensSelection(svc, envoi.bien_ids.length ? envoi.bien_ids : l.compatibles.slice(0, 3)) : new Map<string, BienDetail>();
  if (!t || !details) return rendre("lecture");
  const liens = liensChoix(baseSite(), dest.langue, jeton);
  const c = composerPour(e, { ...l, langue: dest.langue }, envoi, t.texte, liens, details);
  if (!c.ok) return ecarter(c.raison);
  const res = await sendMail({
    to: l.email!,
    subject: c.email.objet,
    text: c.email.text,
    html: c.email.html,
    kind: "campagne_client",
    locale: localePage(dest.langue),
    listUnsubscribe: liens.non,
    listUnsubscribeUnClic: liens.unClic,
    unique: true,
  });
  if (res.ok) {
    // Parti mais pas note : la ligne reste « en cours » (jamais renvoyee toute seule) et l'envoi s'arrete.
    return (await finir({ etat: "envoye", envoye_le: new Date().toISOString() })) ? { etat: "envoye", restants: await restants() } : arret("ecriture");
  }
  // Reponse du serveur perdue : l'e-mail est peut-etre arrive, son lien garde sa valeur.
  if (res.incertain) return (await finir({ etat: "echec", echec_code: "non_confirme" })) ? { etat: "echec", restants: await restants() } : arret("ecriture");
  // Limite horaire, serveur absent ou qui refuse le compte, preversion.
  const code = ARRETS_SERVEUR[res.error ?? ""];
  if (code) return rendre(code);
  return (await finir({ etat: "echec", echec_code: String(res.error ?? "echec").slice(0, 100), ...SANS_JETON })) ? { etat: "echec", restants: await restants() } : arret("ecriture");
}

/**
 * E-mail non confirme ou interrompu : il est peut-etre arrive. Julien verifie
 * et tranche : « bien parti » (note envoye) ou « renvoyer » (a envoyer).
 */
export async function trancher(svc: SupabaseClient, qui: string, envoiId: string, destId: string, choix: unknown, maintenant = new Date()): Promise<Resultat> {
  if (typeof destId !== "string" || !destId || (choix !== "parti" && choix !== "renvoyer")) return { ok: false, erreur: "saisie" };
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi || envoi.statut === "annule" || envoi.statut === "brouillon") return { ok: false, erreur: "statut" };
  const { data, error } = await svc.from("email_envoi_destinataires").select("etat,echec_code").eq("id", destId).eq("envoi_id", envoiId).maybeSingle();
  if (error) return { ok: false, erreur: "lecture" };
  if (!data || !aTrancher(data as Pick<Destinataire, "etat" | "echec_code">)) return { ok: false, erreur: "statut" };
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "modification", detail: `envoi:${envoiId}:tranche_${choix}` }))) return { ok: false, erreur: "journal" };
  const maj = choix === "parti" ? { etat: "envoye", envoye_le: maintenant.toISOString(), echec_code: null } : { etat: "a_envoyer", echec_code: null, ...SANS_JETON };
  const r = await svc.from("email_envoi_destinataires").update(maj).eq("id", destId).eq("etat", "echec").in("echec_code", [...ECHECS_A_TRANCHER]).select("id");
  if (r.error) return { ok: false, erreur: "ecriture" };
  if (!((r.data as Brut[] | null) ?? []).length) return { ok: false, erreur: "statut" };
  return choix === "renvoyer" ? rouvrir(svc, envoi) : { ok: true, valeur: true };
}

/** Un envoi termine qui a de nouveau des e-mails a envoyer reprend. */
async function rouvrir(svc: SupabaseClient, envoi: Envoi): Promise<Resultat> {
  if (envoi.statut !== "termine") return { ok: true, valeur: true };
  const { error } = await svc.from("email_envois").update({ statut: "en_cours", termine_le: null }).eq("id", envoi.id).eq("statut", "termine");
  return error ? { ok: false, erreur: "ecriture" } : { ok: true, valeur: true };
}

/** Les refus du serveur repassent « a envoyer » (bouton « Renvoyer les echecs »), jamais un e-mail peut-etre arrive. */
export async function renvoyerEchecs(svc: SupabaseClient, qui: string, envoiId: string): Promise<Resultat<number>> {
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi || envoi.statut === "annule") return { ok: false, erreur: "statut" };
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "modification", detail: `envoi:${envoiId}:renvoi_echecs` }))) return { ok: false, erreur: "journal" };
  const { data, error } = await svc.from("email_envoi_destinataires").update({ etat: "a_envoyer", echec_code: null }).eq("envoi_id", envoiId).eq("etat", "echec").or(`echec_code.is.null,echec_code.not.in.(${ECHECS_A_TRANCHER.join(",")})`).select("id");
  if (error) return { ok: false, erreur: "ecriture" };
  const n = ((data as Brut[] | null) ?? []).length;
  if (n) {
    const r = await rouvrir(svc, envoi);
    if (!r.ok) return r;
  }
  return { ok: true, valeur: n };
}

// ---------------------------------------------------------------------------
// Fiche du contact : historique des e-mails envoyes
// ---------------------------------------------------------------------------

export type EmailEnvoye = { envoi_id: string; modele: string; langue: LangueEmail; envoye_le: string; choix: "oui" | "non" | null; choix_le: string | null };

export async function emailsDuContact(svc: SupabaseClient, contactId: string): Promise<{ sql60: boolean; emails: EmailEnvoye[] }> {
  if (!estUuid(contactId)) return { sql60: true, emails: [] };
  const { data, error } = await svc.from("email_envoi_destinataires").select("envoi_id,langue,envoye_le,choix,choix_le").eq("contact_id", contactId).eq("etat", "envoye").order("envoye_le", { ascending: false }).limit(100);
  if (error) return { sql60: !sqlAbsent(error), emails: [] };
  const lignes = (data as Brut[] | null) ?? [];
  const ids = [...new Set(lignes.map((r) => String(r.envoi_id)))];
  const modeles = new Map<string, string>();
  if (ids.length) {
    const { data: es } = await svc.from("email_envois").select("id,modele").in("id", ids);
    for (const x of (es as Brut[] | null) ?? []) modeles.set(String(x.id), String(x.modele));
  }
  return {
    sql60: true,
    emails: lignes.map((r) => ({ envoi_id: String(r.envoi_id), modele: modeles.get(String(r.envoi_id)) ?? "", langue: langueEmailDe(r.langue), envoye_le: String(r.envoye_le ?? ""), choix: r.choix === "oui" || r.choix === "non" ? r.choix : null, choix_le: txt(r.choix_le) })),
  };
}

// ---------------------------------------------------------------------------
// Fetes : brouillons prepares automatiquement a leurs dates
// ---------------------------------------------------------------------------

/**
 * Prepare le brouillon de chaque fete dont la fenetre a commence (une seule
 * fois par fete et par annee). Rien ne part sans le clic de Julien.
 * Renvoie les brouillons de fete encore ouverts ; `illisible` : lecture en
 * panne, a ne pas prendre pour « aucun brouillon ».
 */
export async function preparerFetes(svc: SupabaseClient, maintenant = new Date()): Promise<{ sql60: boolean; illisible: boolean; brouillons: Envoi[] }> {
  const echec = (error: { code?: string; message?: string }) => {
    const absent = sqlAbsent(error);
    if (!absent) console.error("[email/campagnes] brouillons de fete illisibles", safeError(error));
    return { sql60: !absent, illisible: !absent, brouillons: [] };
  };
  for (const f of fetesDuJour(jourLux(maintenant))) {
    if (!modeleDe(f.modele)) continue;
    const { data, error } = await svc.from("email_envois").select("id").eq("fete_cle", f.cle).limit(1);
    if (error) return echec(error);
    if (((data as Brut[] | null) ?? []).length) continue;
    const ins = await svc.from("email_envois").insert({ modele: f.modele, origine: "fete", fete_cle: f.cle, cree_par: "preparation_automatique" });
    // 23505 : prepare en meme temps ailleurs (index unique), rien a faire.
    if (ins.error && ins.error.code !== "23505") console.error("[email/campagnes] brouillon de fete non prepare", { code: ins.error.code });
  }
  const { data, error } = await svc.from("email_envois").select(COLS_ENVOI).eq("origine", "fete").eq("statut", "brouillon").order("cree_le", { ascending: false }).limit(10);
  if (error) return echec(error);
  return { sql60: true, illisible: false, brouillons: ((data as Brut[] | null) ?? []).map(envoiDe) };
}
