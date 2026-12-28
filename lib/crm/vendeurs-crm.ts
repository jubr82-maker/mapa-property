// « Parti ailleurs » pour les vendeurs du CRM (D3 du 26 dec. 2026, defaut
// 16). Un contact vendeur ou bailleur peut etre marque « parti ailleurs »
// sur sa fiche. Une relance est alors proposee a 3 puis a 6 mois, SEULEMENT
// si le contact a donne son accord (consentement aux offres sur sa fiche,
// sans desinscription des e-mails), et rien ne part sans la validation de
// Julien. Tables du SQL 68 ; sans lui, rien n'est propose. Serveur
// seulement, apres la garde admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { empreinteEmail } from "@/lib/conformite/chiffrement";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { toutesPages } from "@/lib/crm/pages";
import { aRefuse, defautRelance, envoyerRelanceUneFois, paliersDe, relancesATrancher, type RelanceATrancher, type ResultatRelance } from "@/lib/crm/vendeurs";
import { sendMail } from "@/lib/email/smtp";
import { lireEnvois } from "@/lib/estimation/envoi-unique";
import { contactParId, estRoleVendeur, type ContactVendeur } from "@/lib/vendeur/espace";

export const PALIERS_CRM = ["parti_3m", "parti_6m"] as const;
export type PalierCrm = (typeof PALIERS_CRM)[number];
export const estPalierCrm = (v: unknown): v is PalierCrm => (PALIERS_CRM as readonly unknown[]).includes(v);

export type PartiCrm = { contactId: string; reference: string; nom: string; email: string | null; langue: "fr" | "en" | "de"; commune: string | null; depuis_le: string; accord: boolean };
export type RelanceCrm = { parti: PartiCrm; palier: PalierCrm; prevue_le: string };
type Outils = { contact?: typeof contactParId };

const langueDe = (c: ContactVendeur): PartiCrm["langue"] => (c.langue === "en" || c.langue === "de" ? c.langue : "fr");

/** Marque (ou retire) « parti ailleurs » sur un contact vendeur ou bailleur. */
export async function marquerPartiAilleurs(svc: SupabaseClient, contactId: string, parti: boolean, qui: string, now = new Date(), o: Outils = {}): Promise<"ok" | "sql68" | "pas_vendeur" | "echec"> {
  const c = await (o.contact ?? contactParId)(svc, contactId);
  if (!c || c.fusionne_dans) return "echec";
  if (!estRoleVendeur(c.roles)) return "pas_vendeur";
  const r = parti
    ? await svc.from("crm_vendeurs_partis").upsert({ contact_id: contactId, depuis_le: now.toISOString(), par: qui }, { onConflict: "contact_id" })
    : await svc.from("crm_vendeurs_partis").delete().eq("contact_id", contactId);
  return !r.error ? "ok" : sqlAbsent(r.error) ? "sql68" : "echec";
}

/** Statut d'un contact : date depuis laquelle il est parti ailleurs, ou null ; « sql68 » si la table manque. */
export async function partiDepuis(svc: SupabaseClient, contactId: string): Promise<string | null | "sql68"> {
  const { data, error } = await svc.from("crm_vendeurs_partis").select("depuis_le").eq("contact_id", contactId).limit(1);
  if (error) return sqlAbsent(error) ? "sql68" : null;
  return ((data ?? []) as { depuis_le: string }[])[0]?.depuis_le ?? null;
}

/**
 * Contacts partis ailleurs et relances dues aujourd'hui (aucune sans accord).
 * `erreur` : une lecture est en panne, la liste est incomplete et rien n'est propose.
 */
export async function chargerPartisCrm(svc: SupabaseClient, now = new Date(), o: Outils = {}): Promise<{ sql68: boolean; erreur: boolean; partis: PartiCrm[]; relances: RelanceCrm[]; aTrancher: RelanceATrancher[] }> {
  const [p, r, envois] = await Promise.all([
    toutesPages((de, a) => svc.from("crm_vendeurs_partis").select("contact_id,depuis_le").order("contact_id").range(de, a)),
    toutesPages((de, a) => svc.from("crm_vendeurs_relances").select("contact_id,palier").order("contact_id").order("palier").range(de, a)),
    lireEnvois(svc, "crm", PALIERS_CRM.map((x) => `crm_${x}` as const)),
  ]);
  const aTrancher = relancesATrancher(envois ?? new Map());
  if (p.error || r.error) {
    const absent = sqlAbsent(p.error) || sqlAbsent(r.error);
    return { sql68: !absent, erreur: !absent, partis: [], relances: [], aTrancher };
  }
  const lignes = p.data as { contact_id: string; depuis_le: string }[];
  const accords: { id: string; consentement_offres: boolean | null; communes: string[] | null }[] = [];
  // Par paquets de 200 : l'adresse de la lecture reste courte.
  for (let i = 0; i < lignes.length; i += 200) {
    const { data, error } = await svc.from("crm_contacts").select("id,consentement_offres,communes").in("id", lignes.slice(i, i + 200).map((x) => x.contact_id));
    if (error) return { sql68: true, erreur: true, partis: [], relances: [], aTrancher };
    accords.push(...((data ?? []) as typeof accords));
  }
  const parId = new Map(accords.map((x) => [x.id, x]));
  let erreur = false;
  const faites = new Set([
    ...(r.data as { contact_id: string; palier: string }[]).map((x) => `${x.contact_id}|${x.palier}`),
    ...[...(envois?.keys() ?? [])].map((cle) => cle.replace("|crm_", "|")),
  ]);
  const partis: PartiCrm[] = [];
  for (const l of lignes) {
    const c = await (o.contact ?? contactParId)(svc, l.contact_id);
    // undefined : fiche illisible (panne), a dire ; null : fiche disparue.
    if (c === undefined) erreur = true;
    if (!c || c.fusionne_dans || !estRoleVendeur(c.roles)) continue;
    const a = parId.get(l.contact_id);
    partis.push({ contactId: c.id, reference: c.reference, nom: [c.prenom, c.nom].filter(Boolean).join(" ") || c.reference, email: c.email, langue: langueDe(c), commune: a?.communes?.[0] ?? null, depuis_le: l.depuis_le, accord: a?.consentement_offres === true });
  }
  const relances: RelanceCrm[] = [];
  for (const x of partis) {
    // Sans accord du contact : aucun palier (paliersDe ne propose rien).
    const dues = paliersDe({ statut: "parti_ailleurs", statut_le: x.depuis_le, delai: null, cree_le: x.depuis_le, accord_le: x.accord ? x.depuis_le : null }).filter((q) => Date.parse(q.le) <= now.getTime());
    const d = dues.at(-1);
    if (d && estPalierCrm(d.palier) && !faites.has(`${x.contactId}|${d.palier}`)) relances.push({ parti: x, palier: d.palier, prevue_le: d.le });
  }
  return { sql68: true, erreur, partis, relances, aTrancher };
}

/** Envoi valide par Julien, reserve en base AVANT l'e-mail : jamais deux fois. */
export async function envoyerRelanceCrm(svc: SupabaseClient, a: { contactId: string; palier: PalierCrm; objet: string; corps: string; qui: string }, now = new Date(), envoyer: typeof sendMail = sendMail, empreinteDe: (e: string) => string | null = empreinteEmail, o: Outils = {}): Promise<ResultatRelance | "sql68"> {
  const objet = a.objet.replace(/\s+/g, " ").trim();
  const corps = a.corps.replace(/\r\n/g, "\n").trim();
  const defaut = defautRelance(objet, corps);
  if (defaut) return defaut;
  const e = await chargerPartisCrm(svc, now, o);
  if (!e.sql68) return "sql68";
  const r = e.relances.find((x) => x.parti.contactId === a.contactId && x.palier === a.palier);
  if (!r && e.erreur) return "echec";
  if (!r || !r.parti.email || !r.parti.accord) return "introuvable";
  const refus = await aRefuse(svc, r.parti.email, empreinteDe);
  if (refus) return refus === "illisible" ? "echec" : "refus";
  const { email, langue } = r.parti;
  return envoyerRelanceUneFois(
    svc, a.contactId, `crm_${a.palier}`,
    () => envoyer({ to: email, subject: objet, text: corps, corpsClient: corps, locale: langue, kind: "estimation_refinement", unique: true }),
    () => svc.from("crm_vendeurs_relances").insert({ contact_id: a.contactId, palier: a.palier, decision: "envoyee", decidee_le: now.toISOString(), par: a.qui }),
  );
}

export async function ecarterRelanceCrm(svc: SupabaseClient, contactId: string, palier: PalierCrm, qui: string, now = new Date()): Promise<boolean> {
  const { error } = await svc.from("crm_vendeurs_relances").insert({ contact_id: contactId, palier, decision: "ecartee", decidee_le: now.toISOString(), par: qui });
  return !error;
}
