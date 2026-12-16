// E-mails clients (16 dec. 2026) : modeles modifiables, envois un par un,
// brouillons des fetes. Serveur seulement, TOUJOURS appele apres une garde
// administrateur (requireAdmin / requireAdminPage) dans la meme fonction
// que supabaseService().
//   - textes : le JSON valide (docs/emails/modeles-emails.json) est la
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
import { journaliser } from "@/lib/conformite/journal";
import { sqlAbsent, estUuid } from "@/lib/crm/contacts-outils";
import { chargerContactsEnrichis, donneesContact, faitsEnvoi, type ListeEnrichie } from "@/lib/crm/liste-enrichie";
import type { LigneListe } from "@/lib/crm/liste-filtres";
import { fetesDuJour, jourLux } from "@/lib/email/fetes";
import { baseSite, liensChoix, localePage, nouveauJeton } from "@/lib/email/jetons";
import { champsDe, estLangueEmail, estModele, langueEmailDe, modele as modeleDe, texteValide, type LangueEmail, type TexteModele } from "@/lib/email/modeles-clients";
import { composerEmail, type BienSelection, type EmailCompose, type RaisonEcart } from "@/lib/email/publipostage";
import { peutRecevoir, type RaisonRegle } from "@/lib/email/regles-envoi";
import { SMTP_REPLY_TO, sendMail } from "@/lib/email/smtp";
import { formatPrice } from "@/lib/format/numbers";
import { propertyPathFor } from "@/lib/listing/property-paths-core";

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

/** Textes modifies par Julien (cle « modele:langue »). SQL 60 absent : aucun. */
export async function lireTextesModifies(svc: SupabaseClient): Promise<{ sql60: boolean; textes: Map<string, TexteEnBase> }> {
  const { data, error } = await svc.from("email_modeles_textes").select("modele,langue,objet,paragraphes,modifie_le").limit(200);
  if (error) {
    if (!sqlAbsent(error)) console.error("[email/campagnes] textes illisibles", { code: error.code });
    return { sql60: !sqlAbsent(error), textes: new Map() };
  }
  const textes = new Map<string, TexteEnBase>();
  for (const r of (data as Brut[] | null) ?? []) {
    const p = Array.isArray(r.paragraphes) ? r.paragraphes.filter((x): x is string => typeof x === "string") : [];
    if (typeof r.objet === "string" && p.length) textes.set(`${r.modele}:${r.langue}`, { objet: r.objet, paragraphes: p, modifie_le: txt(r.modifie_le) });
  }
  return { sql60: true, textes };
}

/** Texte utilise pour un envoi : la version modifiee, sinon la version validee. */
export async function texteDuModele(svc: SupabaseClient, id: string, l: LangueEmail): Promise<{ texte: TexteModele; modifie: boolean } | null> {
  const valide = texteValide(id, l);
  if (!valide) return null;
  const { data, error } = await svc.from("email_modeles_textes").select("objet,paragraphes").eq("modele", id).eq("langue", l).maybeSingle();
  if (error || !data) return { texte: valide, modifie: false };
  const r = data as Brut;
  const p = Array.isArray(r.paragraphes) ? r.paragraphes.filter((x): x is string => typeof x === "string") : [];
  return typeof r.objet === "string" && p.length ? { texte: { objet: r.objet, paragraphes: p }, modifie: true } : { texte: valide, modifie: false };
}

/**
 * Un texte modifie garde les passages entre crochets du texte valide (le
 * code les remplit) : un passage nouveau ou change est refuse.
 */
export function validerTexte(id: string, l: LangueEmail, t: { objet: unknown; paragraphes: unknown }): Resultat<TexteModele> {
  const valide = texteValide(id, l);
  if (!valide) return { ok: false, erreur: "modele" };
  if (typeof t.objet !== "string" || !t.objet.trim() || t.objet.length > MAX_OBJET || /[\r\n]/.test(t.objet)) return { ok: false, erreur: "objet" };
  if (!Array.isArray(t.paragraphes)) return { ok: false, erreur: "paragraphes" };
  const p = t.paragraphes.filter((x): x is string => typeof x === "string").map((x) => x.replace(/\r\n?/g, "\n").trim()).filter(Boolean);
  if (!p.length || p.length > MAX_PARAGRAPHES || p.some((x) => x.length > MAX_PARAGRAPHE)) return { ok: false, erreur: "paragraphes" };
  const permis = new Set([valide.objet, ...valide.paragraphes].flatMap(champsDe));
  if ([t.objet, ...p].flatMap(champsDe).some((c) => !permis.has(c))) return { ok: false, erreur: "champ_inconnu" };
  return { ok: true, valeur: { objet: t.objet.trim(), paragraphes: p } };
}

export async function enregistrerTexte(svc: SupabaseClient, qui: string, id: string, l: LangueEmail, t: { objet: unknown; paragraphes: unknown }): Promise<Resultat> {
  const v = validerTexte(id, l, t);
  if (!v.ok) return v;
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "modification", detail: `${id}:${l}` }))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("email_modeles_textes").upsert({ modele: id, langue: l, objet: v.valeur.objet, paragraphes: v.valeur.paragraphes, modifie_le: new Date().toISOString(), modifie_par: qui.slice(0, 200) }, { onConflict: "modele,langue" });
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql60" : "ecriture" };
  // Texte change : les brouillons de ce modele demandent un nouveau test.
  await svc.from("email_envois").update({ test_le: null }).eq("modele", id).eq("statut", "brouillon");
  return { ok: true, valeur: true };
}

/** Retour a la version validee (la version modifiee est retiree). */
export async function revenirAuValide(svc: SupabaseClient, qui: string, id: string, l: LangueEmail): Promise<Resultat> {
  if (!estModele(id) || !estLangueEmail(l)) return { ok: false, erreur: "modele" };
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "modification", detail: `${id}:${l}:version_validee` }))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("email_modeles_textes").delete().eq("modele", id).eq("langue", l);
  if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql60" : "ecriture" };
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

export async function listerEnvois(svc: SupabaseClient): Promise<{ sql60: boolean; envois: (Envoi & { comptes: Record<EtatDestinataire, number> })[] }> {
  const { data, error } = await svc.from("email_envois").select(COLS_ENVOI).order("cree_le", { ascending: false }).limit(60);
  if (error) return { sql60: !sqlAbsent(error), envois: [] };
  const envois = ((data as Brut[] | null) ?? []).map(envoiDe);
  const out = [];
  for (const e of envois) out.push({ ...e, comptes: await comptes(svc, e.id) });
  return { sql60: true, envois: out };
}

async function comptes(svc: SupabaseClient, envoiId: string): Promise<Record<EtatDestinataire, number>> {
  const c: Record<EtatDestinataire, number> = { a_envoyer: 0, en_cours: 0, envoye: 0, echec: 0, ecarte: 0 };
  for (const etat of Object.keys(c) as EtatDestinataire[]) {
    const { count } = await svc.from("email_envoi_destinataires").select("id", { count: "exact", head: true }).eq("envoi_id", envoiId).eq("etat", etat);
    c[etat] = count ?? 0;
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

export async function chargerBiensSelection(svc: SupabaseClient, ids: readonly string[]): Promise<Map<string, BienDetail>> {
  const ok = [...new Set(ids.filter(estUuid))];
  const out = new Map<string, BienDetail>();
  for (let i = 0; i < ok.length; i += 100) {
    const { data, error } = await svc.from("properties").select(COLS_BIEN_SELECTION).in("id", ok.slice(i, i + 100)).eq("is_published", true);
    if (error) {
      console.error("[email/campagnes] biens illisibles", { code: error.code });
      continue;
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

export type Preparation = { a_envoyer: number; ecartes: Partial<Record<Raison, number>>; premier: { reference: string; langue: LangueEmail; email: EmailCompose } | null };

/**
 * Destinataires d'un envoi encore en brouillon : chaque contact choisi est
 * accepte (a envoyer) ou ecarte avec sa raison. Remplace la liste
 * precedente du brouillon. Le premier e-mail reel est compose pour
 * l'apercu (liens d'apercu, sans effet).
 */
export async function preparerDestinataires(svc: SupabaseClient, qui: string, envoi: Envoi, e: ListeEnrichie, choisies: readonly LigneListe[], maintenant = new Date()): Promise<Resultat<Preparation>> {
  if (envoi.statut !== "brouillon") return { ok: false, erreur: "statut" };
  const textes = new Map<LangueEmail, TexteModele>();
  const details = envoi.modele === "selection" ? await chargerBiensSelection(svc, envoi.bien_ids.length ? envoi.bien_ids : choisies.flatMap((l) => l.compatibles.slice(0, 3))) : new Map<string, BienDetail>();
  const lignes: Brut[] = [];
  const ecartes: Partial<Record<Raison, number>> = {};
  let premier: Preparation["premier"] = null;
  for (const l of choisies.slice(0, 5000)) {
    const langue = langueEmailDe(l.langue);
    const v = peutRecevoir(envoi.modele, faitsEnvoi(l, envoi.modele === "acquereurs-secteur" ? e.lignes : undefined), maintenant);
    let raison: Raison | null = v.ok ? null : v.raison;
    if (!raison) {
      if (!textes.has(langue)) textes.set(langue, (await texteDuModele(svc, envoi.modele, langue))?.texte ?? { objet: "", paragraphes: [] });
      const c = composerPour(e, l, envoi, textes.get(langue)!, LIENS_APERCU, details);
      if (!c.ok) raison = c.raison;
      else if (!premier) premier = { reference: l.reference, langue, email: c.email };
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

export type Destinataire = { id: string; contact_id: string; langue: LangueEmail; etat: EtatDestinataire; raison: string | null; envoye_le: string | null; choix: "oui" | "non" | null; echec_code: string | null };

export async function lireDestinataires(svc: SupabaseClient, envoiId: string): Promise<Destinataire[]> {
  const out: Destinataire[] = [];
  for (let de = 0; de < 10000; de += 1000) {
    const { data, error } = await svc.from("email_envoi_destinataires").select("id,contact_id,langue,etat,raison,envoye_le,choix,echec_code").eq("envoi_id", envoiId).order("id").range(de, de + 999);
    if (error) break;
    const l = (data as Brut[] | null) ?? [];
    for (const r of l) {
      out.push({ id: String(r.id), contact_id: String(r.contact_id), langue: langueEmailDe(r.langue), etat: String(r.etat) as EtatDestinataire, raison: txt(r.raison), envoye_le: txt(r.envoye_le), choix: r.choix === "oui" || r.choix === "non" ? r.choix : null, echec_code: txt(r.echec_code) });
    }
    if (l.length < 1000) break;
  }
  return out;
}

async function referenceDe(svc: SupabaseClient, contactId: string): Promise<string | null> {
  const { data } = await svc.from("crm_contacts").select("reference").eq("id", contactId).maybeSingle();
  return txt((data as Brut | null)?.reference);
}

/** E-mail reel du premier destinataire a envoyer (apercu ou essai), liens donnes. */
async function premierEmail(svc: SupabaseClient, envoi: Envoi, liens: (l: LangueEmail) => { oui: string; non: string }, maintenant: Date): Promise<{ email: EmailCompose; langue: LangueEmail; reference: string } | null> {
  const { data } = await svc.from("email_envoi_destinataires").select("contact_id").eq("envoi_id", envoi.id).eq("etat", "a_envoyer").order("id").limit(1);
  const cid = txt(((data as Brut[] | null) ?? [])[0]?.contact_id);
  const ref = cid ? await referenceDe(svc, cid) : null;
  if (!ref) return null;
  const e = await chargerContactsEnrichis(svc, [ref], maintenant);
  const l = e.lignes[0];
  if (!l) return null;
  const langue = langueEmailDe(l.langue);
  const t = await texteDuModele(svc, envoi.modele, langue);
  if (!t) return null;
  const details = envoi.modele === "selection" ? await chargerBiensSelection(svc, envoi.bien_ids.length ? envoi.bien_ids : l.compatibles.slice(0, 3)) : new Map<string, BienDetail>();
  const c = composerPour(e, l, envoi, t.texte, liens(langue), details);
  return c.ok ? { email: c.email, langue, reference: l.reference } : null;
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
  const p = await premierEmail(svc, envoi, (l) => liensChoix(baseSite(), l, essai), maintenant);
  if (!p) return { ok: false, erreur: "aucun_destinataire" };
  const res = await sendMail({ to: SMTP_REPLY_TO, subject: p.email.objet, text: p.email.text, html: p.email.html, kind: "campagne_client", locale: localePage(p.langue) });
  if (!res.ok) return { ok: false, erreur: res.error === "smtp_not_configured" ? "smtp_absent" : "envoi" };
  await journaliser(svc, { qui, objet: "email_modele", action: "envoi", detail: `envoi:${envoiId}:test` });
  await svc.from("email_envois").update({ test_le: maintenant.toISOString() }).eq("id", envoiId);
  return { ok: true, valeur: true };
}

/** « Envoyer a N contacts » apres confirmation : le test doit avoir ete fait. */
export async function lancerEnvoi(svc: SupabaseClient, qui: string, envoiId: string, maintenant = new Date()): Promise<Resultat<number>> {
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi) return { ok: false, erreur: "introuvable" };
  if (envoi.statut === "en_cours") return { ok: true, valeur: (await comptes(svc, envoiId)).a_envoyer };
  if (envoi.statut !== "brouillon") return { ok: false, erreur: "statut" };
  if (!envoi.test_le) return { ok: false, erreur: "test_requis" };
  const n = (await comptes(svc, envoiId)).a_envoyer;
  if (!n) return { ok: false, erreur: "aucun_destinataire" };
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "envoi", detail: `envoi:${envoiId}:lance:${n}` }))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("email_envois").update({ statut: "en_cours", lance_le: maintenant.toISOString(), lance_par: qui.slice(0, 200) }).eq("id", envoiId).eq("statut", "brouillon");
  return error ? { ok: false, erreur: "ecriture" } : { ok: true, valeur: n };
}

export type Pas =
  | { etat: "envoye" | "ecarte" | "echec"; restants: number }
  | { etat: "attente"; attente_ms: number; restants: number }
  | { etat: "termine"; restants: 0 }
  | { etat: "arrete"; code: string; restants: number };

/**
 * Un pas de l'envoi : au plus un e-mail, a la cadence reglee. Appele en
 * boucle par la page de l'envoi (reprise possible apres une interruption :
 * on repart des contacts « a envoyer »). Le creneau est pris en base
 * (dernier_envoi_le) : deux onglets ouverts ne doublent pas la cadence.
 */
export async function envoyerSuivant(svc: SupabaseClient, envoiId: string, maintenant = new Date()): Promise<Pas> {
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi) return { etat: "arrete", code: "introuvable", restants: 0 };
  const restants = async () => (await comptes(svc, envoiId)).a_envoyer;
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
  let dest: { id: string; contact_id: string; langue: LangueEmail } | null = null;
  let jeton = "";
  for (let essai = 0; essai < 5 && !dest; essai++) {
    const { data } = await svc.from("email_envoi_destinataires").select("id,contact_id,langue").eq("envoi_id", envoiId).eq("etat", "a_envoyer").order("id").limit(1);
    const r = ((data as Brut[] | null) ?? [])[0];
    if (!r) break;
    const j = nouveauJeton(maintenant);
    const res = await svc.from("email_envoi_destinataires").update({ etat: "en_cours", jeton_empreinte: j.empreinte, jeton_expire_le: j.expire_le }).eq("id", String(r.id)).eq("etat", "a_envoyer").select("id");
    if (((res.data as Brut[] | null) ?? []).length) {
      dest = { id: String(r.id), contact_id: String(r.contact_id), langue: langueEmailDe(r.langue) };
      jeton = j.jeton;
    }
  }
  if (!dest) {
    // Plus rien a envoyer : un e-mail reste « en cours » seulement si un pas a ete interrompu.
    await svc.from("email_envoi_destinataires").update({ etat: "echec", echec_code: "interrompu" }).eq("envoi_id", envoiId).eq("etat", "en_cours");
    await svc.from("email_envois").update({ statut: "termine", termine_le: maintenant.toISOString() }).eq("id", envoiId).eq("statut", "en_cours");
    return { etat: "termine", restants: 0 };
  }

  const finir = async (maj: Brut) => {
    await svc.from("email_envoi_destinataires").update(maj).eq("id", dest!.id);
  };
  const ref = await referenceDe(svc, dest.contact_id);
  const e = ref ? await chargerContactsEnrichis(svc, [ref], maintenant) : null;
  const l = e?.lignes[0];
  if (!e || !l) {
    await finir({ etat: "ecarte", raison: "sans_email", jeton_empreinte: null, jeton_expire_le: null });
    return { etat: "ecarte", restants: await restants() };
  }
  // Les regles sont revues au moment d'envoyer (un refus arrive entre-temps l'emporte).
  const v = peutRecevoir(envoi.modele, { ...faitsEnvoi(l), acquereursSecteur: 1 }, maintenant);
  if (!v.ok) {
    await finir({ etat: "ecarte", raison: v.raison, jeton_empreinte: null, jeton_expire_le: null });
    return { etat: "ecarte", restants: await restants() };
  }
  const t = await texteDuModele(svc, envoi.modele, dest.langue);
  const details = envoi.modele === "selection" ? await chargerBiensSelection(svc, envoi.bien_ids.length ? envoi.bien_ids : l.compatibles.slice(0, 3)) : new Map<string, BienDetail>();
  const liens = liensChoix(baseSite(), dest.langue, jeton);
  const c = t ? composerPour(e, { ...l, langue: dest.langue }, envoi, t.texte, liens, details) : ({ ok: false, raison: "champ_inconnu" } as const);
  if (!c.ok) {
    await finir({ etat: "ecarte", raison: c.raison, jeton_empreinte: null, jeton_expire_le: null });
    return { etat: "ecarte", restants: await restants() };
  }
  const res = await sendMail({
    to: l.email!,
    subject: c.email.objet,
    text: c.email.text,
    html: c.email.html,
    kind: "campagne_client",
    locale: localePage(dest.langue),
    listUnsubscribe: liens.non,
    listUnsubscribeUnClic: liens.unClic,
  });
  if (res.ok) {
    await finir({ etat: "envoye", envoye_le: new Date().toISOString() });
    return { etat: "envoye", restants: await restants() };
  }
  // Limite horaire ou SMTP absent : le contact repasse « a envoyer », l'envoi s'arrete (reprise plus tard).
  if (res.error === "rate_limit_exceeded" || res.error === "smtp_not_configured") {
    await finir({ etat: "a_envoyer", jeton_empreinte: null, jeton_expire_le: null });
    return { etat: "arrete", code: res.error === "smtp_not_configured" ? "smtp_absent" : "limite_horaire", restants: await restants() };
  }
  await finir({ etat: "echec", echec_code: String(res.error ?? "echec").slice(0, 100), jeton_empreinte: null, jeton_expire_le: null });
  return { etat: "echec", restants: await restants() };
}

/** Les e-mails en echec repassent « a envoyer » (bouton « Renvoyer les echecs »). */
export async function renvoyerEchecs(svc: SupabaseClient, qui: string, envoiId: string): Promise<Resultat<number>> {
  const envoi = await lireEnvoi(svc, envoiId);
  if (!envoi || envoi.statut === "annule") return { ok: false, erreur: "statut" };
  if (!(await journaliser(svc, { qui, objet: "email_modele", action: "modification", detail: `envoi:${envoiId}:renvoi_echecs` }))) return { ok: false, erreur: "journal" };
  const { data, error } = await svc.from("email_envoi_destinataires").update({ etat: "a_envoyer", echec_code: null }).eq("envoi_id", envoiId).eq("etat", "echec").select("id");
  if (error) return { ok: false, erreur: "ecriture" };
  if (envoi.statut === "termine") await svc.from("email_envois").update({ statut: "en_cours", termine_le: null }).eq("id", envoiId);
  return { ok: true, valeur: ((data as Brut[] | null) ?? []).length };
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
 * Renvoie les brouillons de fete encore ouverts.
 */
export async function preparerFetes(svc: SupabaseClient, maintenant = new Date()): Promise<{ sql60: boolean; brouillons: Envoi[] }> {
  for (const f of fetesDuJour(jourLux(maintenant))) {
    if (!modeleDe(f.modele)) continue;
    const { data, error } = await svc.from("email_envois").select("id").eq("fete_cle", f.cle).limit(1);
    if (error) return { sql60: !sqlAbsent(error), brouillons: [] };
    if (((data as Brut[] | null) ?? []).length) continue;
    const ins = await svc.from("email_envois").insert({ modele: f.modele, origine: "fete", fete_cle: f.cle, cree_par: "preparation_automatique" });
    // 23505 : prepare en meme temps ailleurs (index unique), rien a faire.
    if (ins.error && ins.error.code !== "23505") console.error("[email/campagnes] brouillon de fete non prepare", { code: ins.error.code });
  }
  const { data, error } = await svc.from("email_envois").select(COLS_ENVOI).eq("origine", "fete").eq("statut", "brouillon").order("cree_le", { ascending: false }).limit(10);
  if (error) return { sql60: !sqlAbsent(error), brouillons: [] };
  return { sql60: true, brouillons: ((data as Brut[] | null) ?? []).map(envoiDe) };
}
