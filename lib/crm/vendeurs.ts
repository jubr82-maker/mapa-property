// Vendeurs venus de l'estimateur (25 dec. 2026) : qui rappeler, relances a
// valider, vendeurs partis ailleurs. Lit estimation_requests ; le suivi est
// dans vendeurs_suivi et vendeurs_relances (SQL 65). Une relance n'est JAMAIS
// envoyee seule : Julien la relit et la valide, et la personne doit avoir
// donne son accord. Serveur seulement, apres la garde admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { empreinteEmail } from "@/lib/conformite/chiffrement";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { toutesPages } from "@/lib/crm/pages";
import { estDelai } from "@/lib/crm/vendeurs-projet";
import type { DelaiVente } from "@/components/forms/estimate-questionnaire-logic";
import { lirePreference } from "@/lib/email/preferences";
import { sendMail } from "@/lib/email/smtp";
import { envoyerUneFois, lireEnvois, vueEnvoi, type Envoi, type GenreEnvoi, type VueEnvoi } from "@/lib/estimation/envoi-unique";
import { parcoursDe } from "@/lib/estimation/tarifs-visite";
import { ouvrirFormulaires } from "@/lib/security/formulaires-crypto";
import { safeError } from "@/lib/security/safe-log";

export const STATUTS_VENDEUR = ["a_rappeler", "rappele", "parti_ailleurs", "clos"] as const;
export type StatutVendeur = (typeof STATUTS_VENDEUR)[number];
export const estStatutVendeur = (v: unknown): v is StatutVendeur => (STATUTS_VENDEUR as readonly unknown[]).includes(v);

export const PALIERS = ["annee_3m", "plus_tard_6m", "valeur_6m", "parti_3m", "parti_6m"] as const;
export type Palier = (typeof PALIERS)[number];

export type Vendeur = {
  id: string; nom: string; email: string | null; telephone: string | null; langue: "fr" | "en" | "de"; commune: string | null;
  delai: DelaiVente | null; cree_le: string; statut: StatutVendeur; statut_le: string; accord_le: string | null;
};
export type RelanceAValider = { vendeur: Vendeur; palier: Palier; prevue_le: string };

type Ligne = { id: string; inputs: Record<string, unknown> | null; contact_name: string | null; contact_email: string | null; contact_phone: string | null; locale: string | null; created_at: string };
type Suivi = { estimation_id: string; statut: StatutVendeur; statut_le: string };

/** Ajoute des mois sans deborder (31 mars + 3 mois = 30 juin). */
export function plusMois(iso: string, mois: number): string {
  const d = new Date(iso);
  const jour = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + mois);
  d.setUTCDate(Math.min(jour, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.toISOString();
}

/**
 * Paliers prevus pour un vendeur, dans l'ordre. Meme regle pour les deux
 * parcours : aucun sans l'accord date pour etre recontacte (la case « nouvelle
 * estimation tous les 6 mois » n'est pas cet accord), ni pour un vendeur clos
 * ou deja en discussion.
 */
export function paliersDe(v: Pick<Vendeur, "statut" | "statut_le" | "delai" | "cree_le" | "accord_le">): { palier: Palier; le: string }[] {
  if (!v.accord_le) return [];
  if (v.statut === "parti_ailleurs") return [{ palier: "parti_3m", le: plusMois(v.statut_le, 3) }, { palier: "parti_6m", le: plusMois(v.statut_le, 6) }];
  if (v.statut !== "a_rappeler") return [];
  // « Dans 6 mois » (27 dec. 2026) : meme relance a 3 mois que « dans l'annee ».
  if (v.delai === "annee" || v.delai === "6_mois") return [{ palier: "annee_3m", le: plusMois(v.cree_le, 3) }];
  if (v.delai === "plus_tard") return [{ palier: "plus_tard_6m", le: plusMois(v.cree_le, 6) }];
  // Convenance (succession, separation, banque, simple valeur) : une relance a 6 mois (decision de Julien, 27 dec. 2026).
  if (parcoursDe(v.delai) === "convenance") return [{ palier: "valeur_6m", le: plusMois(v.cree_le, 6) }];
  return [];
}

/** Relance a proposer aujourd'hui : la plus recente due, si aucune decision n'a ete prise dessus. */
export function relanceDue(v: Vendeur, faites: ReadonlySet<string>, now: Date): RelanceAValider | null {
  const dues = paliersDe(v).filter((p) => Date.parse(p.le) <= now.getTime());
  const d = dues.at(-1);
  return d && !faites.has(`${v.id}|${d.palier}`) ? { vendeur: v, palier: d.palier, prevue_le: d.le } : null;
}

/** Relance dont l'envoi n'est pas confirme : Julien la tranche avec les deux boutons (EnvoiNonConfirme). */
export type RelanceATrancher = { id: string; genre: GenreEnvoi; envoi: NonNullable<VueEnvoi> };
export const relancesATrancher = (envois: Map<string, Envoi>): RelanceATrancher[] =>
  [...envois].flatMap(([cle, e]) => {
    const v = vueEnvoi(e);
    const [id, genre] = cle.split("|") as [string, GenreEnvoi];
    return v && (v.etat === "non_confirme" || v.interrompu) ? [{ id, genre, envoi: v }] : [];
  });
const GENRES_RELANCE = PALIERS.map((p) => `relance_${p}` as const);

/**
 * Demandes, suivi et relances lus en entier, page par page (I155). Une lecture
 * en panne donne `erreur`, et rien n'est propose : sans le suivi, un vendeur
 * deja rappele redeviendrait « a rappeler » (I178, G36).
 */
export async function chargerVendeurs(svc: SupabaseClient, now = new Date()): Promise<{ sql65: boolean; sql74: boolean; erreur: boolean; vendeurs: Vendeur[]; aRappeler: Vendeur[]; relances: RelanceAValider[]; aTrancher: RelanceATrancher[] }> {
  const [est, suivi, relances, envois] = await Promise.all([
    toutesPages((de, a) => svc.from("estimation_requests").select("id,inputs,contact_name,contact_email,contact_phone,locale,created_at").neq("status", "deleted").gte("created_at", plusMois(now.toISOString(), -24)).order("created_at", { ascending: false }).order("id").range(de, a)),
    toutesPages((de, a) => svc.from("vendeurs_suivi").select("estimation_id,statut,statut_le").order("estimation_id").range(de, a)),
    toutesPages((de, a) => svc.from("vendeurs_relances").select("estimation_id,palier").order("estimation_id").order("palier").range(de, a)),
    lireEnvois(svc, "estimation", GENRES_RELANCE),
  ]);
  const panne = (e: { code?: string } | null) => Boolean(e) && !sqlAbsent(e);
  const suiviIllisible = panne(suivi.error);
  if (suiviIllisible || panne(relances.error)) console.error("[vendeurs] suivi ou relances illisibles", safeError(suivi.error ?? relances.error));
  const suivis = new Map((suivi.data as unknown as Suivi[]).map((s) => [s.estimation_id, s]));
  const vus = new Set<string>();
  const vendeurs: Vendeur[] = [];
  for (const r of (ouvrirFormulaires("estimation_requests", (suiviIllisible ? [] : est.data) as unknown as Ligne[]) ?? []) as Ligne[]) {
    const i = r.inputs ?? {};
    if (!estDelai(i.delaiVente)) continue;
    // Plusieurs estimations de la meme personne pour le meme lieu : la plus recente.
    const cle = `${(r.contact_email ?? r.id).trim().toLowerCase()}|${String(i.commune ?? "")}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    const s = suivis.get(r.id);
    vendeurs.push({
      id: r.id, nom: r.contact_name ?? "", email: r.contact_email, telephone: r.contact_phone,
      langue: r.locale === "en" || r.locale === "de" ? r.locale : "fr",
      commune: typeof i.locality === "string" ? i.locality : typeof i.commune === "string" ? i.commune : null,
      delai: i.delaiVente, cree_le: r.created_at, statut: s?.statut ?? "a_rappeler", statut_le: s?.statut_le ?? r.created_at,
      accord_le: typeof i.relanceAccordLe === "string" ? i.relanceAccordLe : null,
    });
  }
  const sql65 = !suivi.error && !relances.error;
  // Decidee (envoyee ou ecartee), ou envoi parti, en cours ou non confirme : plus jamais proposee. Un envoi rouvert (« pret ») revient.
  const faites = new Set([
    ...(relances.data as { estimation_id: string; palier: string }[]).map((x) => `${x.estimation_id}|${x.palier}`),
    ...[...(envois?.keys() ?? [])].map((cle) => cle.replace("|relance_", "|")),
  ]);
  return {
    sql74: envois !== null,
    aTrancher: relancesATrancher(envois ?? new Map()),
    sql65: sql65 || !(sqlAbsent(suivi.error) || sqlAbsent(relances.error)),
    erreur: Boolean(est.error) || suiviIllisible || panne(relances.error),
    vendeurs,
    aRappeler: vendeurs.filter((v) => v.delai === "3_mois" && v.statut === "a_rappeler"),
    // Sans le SQL 65, une relance deja envoyee ne pourrait pas etre notee : rien n'est propose.
    relances: sql65 ? vendeurs.flatMap((v) => relanceDue(v, faites, now) ?? []) : [],
  };
}

// Le modele d'e-mail client (lib/email/layout.ts, emailClient) ajoute deja
// la salutation, la formule de fin et la signature : un texte qui les
// contient enverrait deux « Bonjour » et deux formules de fin.
const SALUTATION = /^\s*(?:bonjour|bonsoir|madame|monsieur|ch[eè]re?s?|salut|hello|hi|dear|good (?:morning|afternoon|evening)|guten (?:tag|morgen|abend)|hallo|sehr geehrte|liebe[rs]?|moien)\b/i;
const FORMULE_FIN = /\b(?:cordialement|salutations|bien [àa] vous|regards|sincerely|best wishes|yours (?:faithfully|truly)|gr[üu](?:ß|ss)en?|gr[üu](?:ß|ss)e|mat beschte|gr[ée]iss)\b|^mapa property[.,]?$/im;

export type DefautRelance = "texte" | "salutation" | "formule_fin" | "variable";

/** Relance mal formee : code du defaut, ou null si elle peut etre proposee et envoyee. */
export function defautRelance(objet: string, corps: string): DefautRelance | null {
  const o = objet.replace(/\s+/g, " ").trim();
  const c = corps.replace(/\r\n/g, "\n").trim();
  if (o.length < 3 || o.length > 150 || c.length < 20 || c.length > 3000) return "texte";
  // Variable non remplie (« {commune} ») : texte incomplet.
  if (/[{}]/.test(o) || /[{}]/.test(c)) return "variable";
  if (SALUTATION.test(c)) return "salutation";
  // Formule de fin : cherchee dans les deux dernieres lignes.
  const fin = c.split("\n").map((l) => l.trim()).filter(Boolean).slice(-2).join("\n");
  if (FORMULE_FIN.test(fin)) return "formule_fin";
  return null;
}

export async function texteRelance(palier: Palier, langue: Vendeur["langue"], commune: string | null): Promise<{ objet: string; corps: string }> {
  const t = await getTranslations({ locale: langue, namespace: "vendeur_relances" });
  const famille = palier.startsWith("parti") ? "parti" : "projet";
  return { objet: t(`${famille}_objet`), corps: t(`${famille}_corps`, { commune: commune ?? t("commune_defaut") }) };
}

export async function changerStatut(svc: SupabaseClient, id: string, statut: StatutVendeur, qui: string, now = new Date()): Promise<"ok" | "sql65" | "echec"> {
  const { error } = await svc.from("vendeurs_suivi").upsert({ estimation_id: id, statut, statut_le: now.toISOString(), par: qui }, { onConflict: "estimation_id" });
  return !error ? "ok" : sqlAbsent(error) ? "sql65" : "echec";
}

/** Refus enregistre ailleurs : page de preferences des e-mails ou fiche du contact. */
export async function aRefuse(svc: SupabaseClient, email: string, empreinteDe: (e: string) => string | null): Promise<boolean | "illisible"> {
  // En clair ou par empreinte (SQL 81). Lecture impossible : dans le doute, pas d'envoi.
  const pref = await lirePreference(svc, email);
  if (pref === "illisible") return "illisible";
  if (pref.desinscrit) return true;
  let empreinte: string | null;
  try { empreinte = empreinteDe(email); } catch { return "illisible"; }
  if (!empreinte) return "illisible";
  const contact = await svc.from("crm_contacts").select("consentement_offres").eq("empreinte_email", empreinte).limit(20);
  if (contact.error) return "illisible";
  return ((contact.data ?? []) as { consentement_offres: boolean | null }[]).some((c) => c.consentement_offres === false);
}

export type ResultatRelance = "ok" | "introuvable" | "deja" | "refus" | DefautRelance | "sql65" | "sql74" | "echec" | "non_confirme" | "envoi_en_cours" | "parti_non_note";
const RESULTATS = new Map<string, ResultatRelance>([["deja_envoye", "deja"], ["non_confirme", "non_confirme"], ["interrompu", "non_confirme"], ["envoi_en_cours", "envoi_en_cours"], ["sql74", "sql74"], ["parti_non_note", "parti_non_note"]]);
/** Envoi unique d'une relance (SQL 74), puis la decision « envoyee ». Si elle ne s'ecrit pas, l'envoi note « envoye » suffit a ne plus la proposer. */
export async function envoyerRelanceUneFois(svc: SupabaseClient, id: string, genre: GenreEnvoi, envoyer: Parameters<typeof envoyerUneFois>[3], noter: () => PromiseLike<{ error: { code?: string } | null }>): Promise<ResultatRelance> {
  const r = await envoyerUneFois(svc, id, genre, envoyer);
  if (!r.ok) return RESULTATS.get(r.erreur) ?? "echec";
  const { error } = await noter();
  if (error) console.error("[relances] decision non notee", { code: error.code });
  return "ok";
}

/** Envoi valide par Julien, reserve en base AVANT l'e-mail : jamais deux fois. */
export async function envoyerRelance(svc: SupabaseClient, a: { id: string; palier: Palier; objet: string; corps: string; qui: string }, now = new Date(), envoyer: typeof sendMail = sendMail, empreinteDe: (e: string) => string | null = empreinteEmail): Promise<ResultatRelance> {
  const objet = a.objet.replace(/\s+/g, " ").trim();
  const corps = a.corps.replace(/\r\n/g, "\n").trim();
  const defaut = defautRelance(objet, corps);
  if (defaut) return defaut;
  const e = await chargerVendeurs(svc, now);
  if (!e.sql65) return "sql65";
  if (e.erreur) return "echec";
  const r = e.relances.find((x) => x.vendeur.id === a.id && x.palier === a.palier);
  if (!r || !r.vendeur.email) return "introuvable";
  const refus = await aRefuse(svc, r.vendeur.email, empreinteDe);
  if (refus) return refus === "illisible" ? "echec" : "refus";
  const { email, langue } = r.vendeur;
  return envoyerRelanceUneFois(
    svc, a.id, `relance_${a.palier}`,
    () => envoyer({ to: email, subject: objet, text: corps, corpsClient: corps, locale: langue, kind: "estimation_refinement", unique: true }),
    () => svc.from("vendeurs_relances").insert({ estimation_id: a.id, palier: a.palier, decision: "envoyee", decidee_le: now.toISOString(), par: a.qui }),
  );
}

export async function ecarterRelance(svc: SupabaseClient, id: string, palier: Palier, qui: string, now = new Date()): Promise<boolean> {
  const { error } = await svc.from("vendeurs_relances").insert({ estimation_id: id, palier, decision: "ecartee", decidee_le: now.toISOString(), par: qui });
  return !error;
}
