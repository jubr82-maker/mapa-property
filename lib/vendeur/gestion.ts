// Espace vendeur, cote admin (25 dec. 2026) : liens, visites, avis a relire,
// releve Immotop, prochaine etape, demandes. Serveur seulement, TOUJOURS
// apres la garde administrateur. Chaque ecriture est limitee au bien ouvert.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { estRefContact, sqlAbsent } from "@/lib/crm/contacts-outils";
import { lireContactParReference } from "@/lib/crm/contacts";
import { baseSite, nouveauJeton } from "@/lib/email/jetons";
import { sendMail } from "@/lib/email/smtp";
import { plusMois } from "@/lib/crm/vendeurs";
import { accesDuJeton, contactParId, estRoleVendeur, type Outils } from "@/lib/vendeur/espace";
import type { ActionVendeur } from "@/lib/vendeur/actions-possibles";

/** Duree d'un lien ; au-dela, il faut en creer un nouveau. */
export const MOIS_ACCES = 6;
export const AVIS_MAX = 1000;
export const ETAPE_MAX = 300;

export type Resultat = { ok: true } | { ok: false; erreur: string };
const echec = (e: { code?: string } | null): Resultat => ({ ok: false, erreur: sqlAbsent(e) ? "sql67" : "echec" });
const fini = (e: { code?: string } | null): Resultat => (e ? echec(e) : { ok: true });

export type LigneAcces = { id: string; contact: string | null; cree_le: string; expire_le: string; revoque_le: string | null; dernier_acces_le: string | null };
export type LigneVisite = { id: string; visite_le: string; statut: "prevue" | "faite" | "annulee"; avis: string | null; avis_montre_le: string | null };
export type LigneDemande = { id: string; action: ActionVendeur; confirmee_le: string };
export type Gestion = { sql67: boolean; acces: LigneAcces[]; visites: LigneVisite[]; immotop: { vues: number; releve_le: string }[]; etape: { texte: string; prevue_le: string | null } | null; demandes: LigneDemande[] };

export async function chargerGestion(svc: SupabaseClient, bienId: string): Promise<Gestion> {
  const [a, v, i, e] = await Promise.all([
    svc.from("vendeur_acces").select("id,contact_id,cree_le,expire_le,revoque_le,dernier_acces_le").eq("property_id", bienId).order("cree_le", { ascending: false }).limit(50),
    svc.from("vendeur_visites").select("id,visite_le,statut,avis,avis_montre_le").eq("property_id", bienId).order("visite_le", { ascending: false }).limit(200),
    svc.from("vendeur_vues_immotop").select("vues,releve_le").eq("property_id", bienId).order("releve_le", { ascending: false }).limit(12),
    svc.from("vendeur_etapes").select("texte,prevue_le").eq("property_id", bienId).limit(1),
  ]);
  const acces = (a.data ?? []) as (LigneAcces & { contact_id: string })[];
  const refs = new Map<string, string>();
  if (acces.length) {
    const c = await svc.from("crm_contacts").select("id,reference").in("id", [...new Set(acces.map((x) => x.contact_id))]);
    for (const x of (c.data ?? []) as { id: string; reference: string }[]) refs.set(x.id, x.reference);
  }
  const d = acces.length ? await svc.from("vendeur_demandes").select("id,action,confirmee_le,traitee_le").in("acces_id", acces.map((x) => x.id)).not("confirmee_le", "is", null).is("traitee_le", null).order("confirmee_le", { ascending: false }).limit(50) : null;
  return {
    sql67: ![a, v, i, e].some((x) => sqlAbsent(x.error)),
    acces: acces.map(({ contact_id, ...x }) => ({ ...x, contact: refs.get(contact_id) ?? null })),
    visites: (v.data ?? []) as LigneVisite[],
    immotop: (i.data ?? []) as { vues: number; releve_le: string }[],
    etape: ((e.data ?? []) as { texte: string; prevue_le: string | null }[])[0] ?? null,
    demandes: (d?.data ?? []) as LigneDemande[],
  };
}

/** Adresse montree a l'ecran sans etre recopiable en entier : « ex•••@domaine-test.lu ». */
export const masquerEmail = (e: string): string => {
  const [nom, domaine] = e.split("@");
  return domaine ? `${nom.slice(0, 2)}\u2022\u2022\u2022@${domaine}` : "\u2022\u2022\u2022";
};

export type Verification = { ok: true; id: string; reference: string; nom: string; email: string; mandat: string } | { ok: false; erreur: "contact" | "pas_vendeur" | "email" | "mandat" | "echec" };

/**
 * Etape 1 : qui recevra le lien ? Le nom et l'adresse masquee sont montres a
 * Julien AVANT toute creation. Refus : bien sans mandat, fiche absente ou
 * fusionnee, fiche sans role Vendeur ou Bailleur, fiche sans e-mail.
 */
export async function verifierContact(svc: SupabaseClient, bienId: string, contactRef: string, lireContact: typeof lireContactParReference = lireContactParReference): Promise<Verification> {
  if (!estRefContact(contactRef)) return { ok: false, erreur: "contact" };
  const b = await svc.from("properties").select("mandate_type").eq("id", bienId).limit(1);
  const bien = ((b.data ?? []) as { mandate_type: string | null }[])[0];
  if (b.error || !bien) return { ok: false, erreur: "echec" };
  if (!bien.mandate_type) return { ok: false, erreur: "mandat" };
  let c: Awaited<ReturnType<typeof lireContactParReference>>;
  try { c = await lireContact(svc, contactRef); } catch { return { ok: false, erreur: "echec" }; }
  const x = c?.contact;
  if (!x || x.fusionne_dans || x.reference !== contactRef) return { ok: false, erreur: "contact" };
  if (!estRoleVendeur(x.roles)) return { ok: false, erreur: "pas_vendeur" };
  if (!x.email) return { ok: false, erreur: "email" };
  const nom = [x.prenom, x.nom].filter((v) => v && v.trim()).join(" ").trim() || x.reference;
  return { ok: true, id: x.id, reference: x.reference, nom, email: masquerEmail(x.email), mandat: bien.mandate_type };
}

export type Creation = { ok: true; lien: string; jeton: string; nom: string; email: string; reference: string } | { ok: false; erreur: string };

/**
 * Etape 2 : cree le lien d'un vendeur sous mandat, rattache a CE bien et a CE
 * mandat. `confirmeId` : la personne montree a l'etape 1, confirmee par
 * Julien ; une autre fiche, ou aucune confirmation : rien n'est cree. Le
 * jeton n'est rendu qu'une fois ; l'ancien lien du meme vendeur est coupe.
 */
export async function creerAcces(svc: SupabaseClient, a: { bienId: string; contactRef: string; confirmeId?: string | null; qui: string }, now = new Date(), lireContact: typeof lireContactParReference = lireContactParReference): Promise<Creation> {
  const v = await verifierContact(svc, a.bienId, a.contactRef, lireContact);
  if (!v.ok) return v;
  if (!a.confirmeId || a.confirmeId !== v.id) return { ok: false, erreur: "confirmation" };
  const n = nouveauJeton(now);
  const cree = await svc.from("vendeur_acces").insert({ property_id: a.bienId, contact_id: v.id, mandat: v.mandat, empreinte: n.empreinte, cree_le: now.toISOString(), cree_par: a.qui, expire_le: plusMois(now.toISOString(), MOIS_ACCES) });
  if (cree.error) return { ok: false, erreur: sqlAbsent(cree.error) ? "sql67" : "echec" };
  const coupe = await svc.from("vendeur_acces").update({ revoque_le: now.toISOString(), revoque_par: a.qui }).eq("property_id", a.bienId).eq("contact_id", v.id).neq("empreinte", n.empreinte).is("revoque_le", null);
  if (coupe.error) {
    // L'ancien lien n'a pas pu etre coupe : le nouveau n'est pas donne.
    await svc.from("vendeur_acces").update({ revoque_le: now.toISOString(), revoque_par: a.qui }).eq("empreinte", n.empreinte);
    return { ok: false, erreur: "echec" };
  }
  const c = await lireContact(svc, a.contactRef).catch(() => null);
  const langue = c?.contact.langue === "en" || c?.contact.langue === "de" ? c.contact.langue : "fr";
  return { ok: true, jeton: n.jeton, lien: `${baseSite()}/${langue}/espace-vendeur/${n.jeton}`, nom: v.nom, email: v.email, reference: v.reference };
}

/**
 * Envoie son lien au vendeur. Tout est reverifie AU MOMENT DE L'ENVOI : lien
 * valable et de ce bien, mandat inchange, fiche lisible, non fusionnee,
 * toujours vendeur, et identique a celle que Julien a confirmee
 * (`contactRef`). Au moindre doute, rien ne part.
 */
export async function envoyerLien(svc: SupabaseClient, a: { bienId: string; jeton: string; contactRef: string }, now = new Date(), o: Outils = {}): Promise<Resultat> {
  if (!a || typeof a.bienId !== "string" || typeof a.jeton !== "string" || !estRefContact(a.contactRef)) return { ok: false, erreur: "destinataire" };
  const acces = await accesDuJeton(svc, a.jeton, now);
  if (!acces || acces.property_id !== a.bienId) return { ok: false, erreur: "lien" };
  const c = await (o.contact ?? contactParId)(svc, acces.contact_id);
  if (c === undefined) return { ok: false, erreur: "doute" };
  if (!c || c.fusionne_dans || c.id !== acces.contact_id || c.reference !== a.contactRef) return { ok: false, erreur: "destinataire" };
  if (!estRoleVendeur(c.roles)) return { ok: false, erreur: "pas_vendeur" };
  if (!c.email) return { ok: false, erreur: "email" };
  const langue = c.langue === "en" || c.langue === "de" ? c.langue : "fr";
  const t = await getTranslations({ locale: langue, namespace: "espace_vendeur" });
  const corps = t("mail_lien_corps", { lien: `${baseSite()}/${langue}/espace-vendeur/${a.jeton}`, mois: MOIS_ACCES });
  const m = await (o.envoyer ?? sendMail)({ to: c.email, subject: t("mail_lien_objet"), text: corps, corpsClient: corps, locale: langue, kind: "espace_vendeur" }).catch(() => ({ ok: false }));
  return m.ok ? { ok: true } : { ok: false, erreur: "envoi" };
}

export async function revoquerAcces(svc: SupabaseClient, bienId: string, id: string, qui: string, now = new Date()): Promise<Resultat> {
  return fini((await svc.from("vendeur_acces").update({ revoque_le: now.toISOString(), revoque_par: qui }).eq("id", id).eq("property_id", bienId).is("revoque_le", null)).error);
}

export async function ajouterVisite(svc: SupabaseClient, bienId: string, le: string, qui: string): Promise<Resultat> {
  if (Number.isNaN(Date.parse(le))) return { ok: false, erreur: "date" };
  return fini((await svc.from("vendeur_visites").insert({ property_id: bienId, visite_le: new Date(le).toISOString(), statut: "prevue", par: qui })).error);
}

export async function statutVisite(svc: SupabaseClient, bienId: string, id: string, statut: LigneVisite["statut"]): Promise<Resultat> {
  return fini((await svc.from("vendeur_visites").update({ statut }).eq("id", id).eq("property_id", bienId)).error);
}

/** Un e-mail, un lien ou un numero dans un avis ferait reconnaitre le visiteur. */
export const contientCoordonnees = (s: string): boolean => /\S@\S|https?:|www\.|\+\s?\d|\b00[1-9]|\d(?:[\s./-]?\d){7,}|\b\d{2}[\s./-]\d{2}[\s./-]\d{2}\b/i.test(s);

/** Avis enregistre (cache) ou montre au vendeur ; toute correction doit etre montree a nouveau. */
export async function enregistrerAvis(svc: SupabaseClient, bienId: string, id: string, texte: string, montrer: boolean, qui: string, now = new Date()): Promise<Resultat> {
  const avis = texte.replace(/\r\n/g, "\n").trim();
  if (avis.length > AVIS_MAX || (montrer && avis.length < 3)) return { ok: false, erreur: "avis" };
  if (montrer && contientCoordonnees(avis)) return { ok: false, erreur: "coordonnees" };
  return fini((await svc.from("vendeur_visites").update({ avis: avis || null, avis_montre_le: montrer ? now.toISOString() : null, avis_montre_par: montrer ? qui : null }).eq("id", id).eq("property_id", bienId)).error);
}

export async function releverImmotop(svc: SupabaseClient, bienId: string, le: string, vues: number, qui: string, now = new Date()): Promise<Resultat> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(le) || Number.isNaN(Date.parse(le)) || Date.parse(le) > now.getTime() + 86_400_000) return { ok: false, erreur: "date" };
  if (!Number.isInteger(vues) || vues < 0 || vues > 1_000_000) return { ok: false, erreur: "vues" };
  return fini((await svc.from("vendeur_vues_immotop").upsert({ property_id: bienId, releve_le: le, vues, saisi_le: now.toISOString(), par: qui }, { onConflict: "property_id,releve_le" })).error);
}

export async function definirEtape(svc: SupabaseClient, bienId: string, texte: string, le: string | null, qui: string, now = new Date()): Promise<Resultat> {
  const t = texte.replace(/\s+/g, " ").trim();
  if (t.length > ETAPE_MAX || (le && !/^\d{4}-\d{2}-\d{2}$/.test(le))) return { ok: false, erreur: "etape" };
  if (!t) return fini((await svc.from("vendeur_etapes").delete().eq("property_id", bienId)).error);
  return fini((await svc.from("vendeur_etapes").upsert({ property_id: bienId, texte: t, prevue_le: le || null, modifiee_le: now.toISOString(), par: qui }, { onConflict: "property_id" })).error);
}

/** Demande traitee : seulement si elle vient d'un acces de ce bien. */
export async function traiterDemande(svc: SupabaseClient, bienId: string, id: string, qui: string, now = new Date()): Promise<Resultat> {
  const a = await svc.from("vendeur_acces").select("id").eq("property_id", bienId).limit(200);
  if (a.error) return echec(a.error);
  return fini((await svc.from("vendeur_demandes").update({ traitee_le: now.toISOString(), traitee_par: qui }).eq("id", id).in("acces_id", ((a.data ?? []) as { id: string }[]).map((x) => x.id))).error);
}

/** Demandes confirmees et non traitees, tous biens (bandeau de l'admin). */
export async function demandesOuvertes(svc: SupabaseClient): Promise<{ id: string; action: ActionVendeur; bienId: string }[]> {
  const d = await svc.from("vendeur_demandes").select("id,action,acces_id").not("confirmee_le", "is", null).is("traitee_le", null).limit(50);
  const l = (d.data ?? []) as { id: string; action: ActionVendeur; acces_id: string }[];
  if (d.error || !l.length) return [];
  const a = await svc.from("vendeur_acces").select("id,property_id").in("id", [...new Set(l.map((x) => x.acces_id))]);
  const biens = new Map(((a.data ?? []) as { id: string; property_id: string }[]).map((x) => [x.id, x.property_id]));
  return l.flatMap((x) => { const b = biens.get(x.acces_id); return b ? [{ id: x.id, action: x.action, bienId: b }] : []; });
}
