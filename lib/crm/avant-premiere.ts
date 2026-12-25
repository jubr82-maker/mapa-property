// Avant-premiere de 24 h (25 dec. 2026) : attente avant publication,
// annulation, creation du contact depuis une inscription, et desinscription
// du site reportee sur la fiche contact. Serveur seulement.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminLuPlaces } from "@/lib/admin/property-location";
import { empreinteEmail } from "@/lib/conformite/chiffrement";
import { enregistrerContact } from "@/lib/crm/contacts";
import { communesDe, criteresDuMessage } from "@/lib/crm/recherche-acquereur";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { openLead } from "@/lib/security/lead-crypto";

const JOUR_MS = 86_400_000;
export type Attente = { etat: "libre" } | { etat: "a_envoyer" } | { etat: "en_cours" } | { etat: "attente"; jusqua: string } | { etat: "illisible" };

/**
 * Un bien en avant-premiere ne se publie que 24 h apres le DEPART DU DERNIER
 * e-mail (pas apres la preparation ni le lancement) : tant que l'envoi n'est
 * pas termine, le bien attend. Pas d'avant-premiere ou SQL 60 absent : libre.
 */
export async function attenteAvantPremiere(svc: SupabaseClient, bienId: string, now = new Date()): Promise<Attente> {
  const { data, error } = await svc.from("bien_avant_premiere").select("envoi_id,publier_apres").eq("bien_id", bienId).eq("statut", "en_attente").limit(1);
  if (error) return sqlAbsent(error) ? { etat: "libre" } : { etat: "illisible" };
  const ap = ((data ?? []) as { envoi_id: string | null; publier_apres: string }[])[0];
  if (!ap) return { etat: "libre" };
  let fin = Date.parse(ap.publier_apres);
  if (ap.envoi_id) {
    const e = await svc.from("email_envois").select("lance_le,statut,dernier_envoi_le,termine_le").eq("id", ap.envoi_id).limit(1);
    if (e.error) return { etat: "illisible" };
    const envoi = ((e.data ?? []) as { lance_le: string | null; statut: string; dernier_envoi_le: string | null; termine_le: string | null }[])[0];
    // E-mail annule : plus personne n'attend, l'avant-premiere n'a pas lieu.
    if (envoi?.statut === "annule") return { etat: "libre" };
    if (!envoi?.lance_le) return { etat: "a_envoyer" };
    // Envoi commence mais pas fini (page fermee au milieu, cadence) : les
    // derniers destinataires n'ont pas encore leur e-mail.
    if (envoi.statut !== "termine") return { etat: "en_cours" };
    const dates = [envoi.lance_le, envoi.dernier_envoi_le, envoi.termine_le].map((x) => (x ? Date.parse(x) : NaN)).filter((x) => Number.isFinite(x));
    fin = Math.max(...dates) + JOUR_MS;
  }
  return fin > now.getTime() ? { etat: "attente", jusqua: new Date(fin).toISOString() } : { etat: "libre" };
}

export async function annulerAvantPremiere(svc: SupabaseClient, bienId: string): Promise<boolean> {
  const { error } = await svc.from("bien_avant_premiere").update({ statut: "annule" }).eq("bien_id", bienId).eq("statut", "en_attente");
  return !error;
}

/** Village lisible : « Belair (Luxembourg) », ou la commune seule. */
export const villageLu = (l: { name: string; commune: string }) => (l.name === l.commune ? l.name : `${l.name} (${l.commune})`);

export type RechercheDetail = { delai: string | null; villages: string[] };

/** Delai et villages precis d'un acquereur venu de l'avant-premiere ; rien ou SQL 68 absent : null. */
export async function rechercheDetail(svc: SupabaseClient, contactId: string): Promise<RechercheDetail | null> {
  const { data, error } = await svc.from("crm_recherche_details").select("delai,villages").eq("contact_id", contactId).limit(1);
  const x = ((data ?? []) as { delai: string | null; villages: string[] | null }[])[0];
  return error || !x ? null : { delai: x.delai, villages: x.villages ?? [] };
}

export type Conversion = { ok: true; reference: string } | { ok: false; erreur: "introuvable" | "sans_criteres" | "desinscrit" | "doublon" | "echec"; doublons?: string[] };

/** Cree le contact d'une inscription : recherche et accord date repris tels quels. Jamais de fiche ecrasee. */
export async function contactDepuisInscription(svc: SupabaseClient, qui: string, leadId: string, enregistrer: typeof enregistrerContact = enregistrerContact): Promise<Conversion> {
  const { data, error } = await svc.from("leads").select("id,email,first_name,last_name,message,lang,rgpd_consent_at").eq("id", leadId).eq("type", "waitlist").limit(1);
  const brut = ((data ?? []) as Record<string, string | null>[])[0];
  if (error || !brut) return { ok: false, erreur: "introuvable" };
  const l = openLead(brut);
  const r = criteresDuMessage(l.message, adminLuPlaces());
  if (!r) return { ok: false, erreur: "sans_criteres" };
  const pref = await svc.from("email_preferences").select("unsubscribed_all").eq("email", String(l.email ?? "").trim().toLowerCase()).limit(1);
  if (pref.error) return { ok: false, erreur: "echec" };
  if (((pref.data ?? []) as { unsubscribed_all: boolean }[])[0]?.unsubscribed_all) return { ok: false, erreur: "desinscrit" };
  const accord = /^\[AVANT_PREMIERE\] accord donné le (\S+)$/m.exec(l.message ?? "")?.[1] ?? null;
  const c = await enregistrer(svc, qui, {
    type_contact: "personne_physique", nom: l.last_name ?? "", prenom: l.first_name ?? "", email: l.email ?? "", langue: l.lang === "en" || l.lang === "de" ? l.lang : "fr",
    roles: [r.projet === "achat" ? "acheteur" : "locataire"], projet: r.projet, types_bien: r.types, communes: communesDe(r), chambres_min: r.chambres || null, budget_max: r.budget,
    ...(accord ? { consentement_offres: true } : {}),
  });
  if (!c.ok) return c.erreur === "doublon" ? { ok: false, erreur: "doublon", doublons: c.doublons } : { ok: false, erreur: "echec" };
  // Delai et villages precis (D2, 26 dec. 2026) : la fiche contact ne
  // connait que les communes ; ils sont gardes a cote (SQL 68) et montres
  // sur la fiche. Sans le SQL 68 : la fiche est creee quand meme.
  const d = await svc.from("crm_recherche_details").upsert({ contact_id: c.valeur.id, delai: r.delai, villages: r.lieux.map(villageLu), source: "avant_premiere" }, { onConflict: "contact_id" });
  if (d.error) console.warn("[avant-premiere] delai et villages", { code: d.error.code });
  // Date de l'accord : celle de l'inscription, pas celle de la creation de la fiche.
  if (accord && !Number.isNaN(Date.parse(accord))) {
    const { error: e } = await svc.from("crm_contacts").update({ consentement_le: accord.slice(0, 10) }).eq("reference", c.valeur.reference);
    if (e) console.warn("[avant-premiere] date de l'accord", { code: e.code });
  }
  return { ok: true, reference: c.valeur.reference };
}

/**
 * Desinscription du site : le meme refus sur la fiche contact, pour qu'aucun
 * envoi du CRM ne parte. L'adresse est relue par le jeton, jamais fournie par
 * le visiteur. Un echec est journalise sans donnee et n'annule pas la
 * desinscription deja enregistree.
 */
export async function reporterRefus(svc: SupabaseClient, jeton: string, empreinteDe: (e: string) => string | null = empreinteEmail): Promise<boolean> {
  try {
    const p = await svc.from("email_preferences").select("email,unsubscribed_all").eq("token", jeton).limit(1);
    const l = ((p.data ?? []) as { email: string; unsubscribed_all: boolean }[])[0];
    if (p.error || !l?.unsubscribed_all) return false;
    const empreinte = empreinteDe(l.email);
    if (!empreinte) return false;
    const { error } = await svc.from("crm_contacts").update({ consentement_offres: false, consentement_le: null }).eq("empreinte_email", empreinte);
    if (error) console.warn("[desinscription] fiche contact", { code: error.code });
    return !error;
  } catch {
    console.warn("[desinscription] fiche contact non mise a jour");
    return false;
  }
}
