// Espace vendeur (25 dec. 2026) : ce que voit un vendeur avec son lien
// personnel. Serveur seulement.
//   - le bien n'est JAMAIS choisi par l'adresse de la page : il vient
//     uniquement de l'acces retrouve par l'empreinte du jeton ;
//   - lien inconnu, expire ou coupe : meme reponse, sans dire laquelle ;
//   - aucun nom, aucune coordonnee de visiteur ou d'acquereur n'est lu ici ;
//   - un avis de visite n'est lu que s'il a ete relu puis montre par l'admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { baseSite, empreinteJeton, estJeton, nouveauJeton } from "@/lib/email/jetons";
import { sendMail } from "@/lib/email/smtp";
import { lireContactOuPanne } from "@/lib/crm/contacts";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { notifier } from "@/lib/push/envoi";
import { hitLimit } from "@/lib/rate-limit";
import { estActionVendeur, type ActionVendeur } from "@/lib/vendeur/actions-possibles";
import { etatLien, mandatsDuBien } from "@/lib/vendeur/mandat";

export type Locale = "fr" | "en" | "de";
const JOUR_MS = 86_400_000;
/** Une demande non confirmee par e-mail s'annule seule apres 24 h. */
export const HEURES_CONFIRMATION = 24;

export type Acces = { id: string; property_id: string; contact_id: string; mandat: string; affaire_id: string };

export type EspaceVendeur = {
  titre: string | null;
  ville: string | null;
  enLigne: boolean;
  vuesSite: { mois: number; total: number } | null;
  immotop: { vues: number; releve_le: string } | null;
  demandes: number | null;
  prevues: string[];
  /** Visites prevues dont la date est passee, pas encore notees faites ou annulees. */
  aConfirmer: number;
  faites: number;
  avis: { le: string; texte: string }[];
  etape: { texte: string; prevue_le: string | null } | null;
  /** Lecture en echec : la page dit « Indisponible », jamais un faux zero. */
  indisponible: { visites: boolean; immotop: boolean; etape: boolean };
};

/**
 * Acces en cours de validite, retrouve par l'empreinte du jeton seulement.
 * Le lien est rattache a UN bien, a UNE affaire en cours de ce bien (le
 * mandat), au vendeur partie de cette affaire et au type de mandat du bien
 * (lib/vendeur/mandat.ts). Mandat change ou termine : le lien est COUPE
 * (raison « mandat », alerte dans l'admin). Lecture impossible : refuse,
 * sans couper (jamais d'acces dans le doute).
 */
export async function accesDuJeton(svc: SupabaseClient, jeton: unknown, now = new Date()): Promise<Acces | null> {
  return (await chercherAcces(svc, jeton, now)) ?? null;
}

/** Comme accesDuJeton, mais dit si la base n'a pas pu etre lue (undefined) : ce n'est pas un lien refuse. */
export async function chercherAcces(svc: SupabaseClient, jeton: unknown, now = new Date()): Promise<Acces | null | undefined> {
  if (!estJeton(jeton)) return null;
  const { data, error } = await svc.from("vendeur_acces").select("id,property_id,contact_id,mandat,affaire_id,expire_le,revoque_le").eq("empreinte", empreinteJeton(jeton)).limit(1);
  // SQL 67 absent : aucun lien n'existe encore.
  if (error) return sqlAbsent(error) ? null : panne("acces", error);
  const a = ((data ?? []) as (Acces & { expire_le: string; revoque_le: string | null })[])[0];
  if (!a || a.revoque_le || !(Date.parse(a.expire_le) > now.getTime()) || !a.mandat || !a.affaire_id) return null;
  const e = etatLien(await mandatsDuBien(svc, a.property_id), { affaireId: a.affaire_id, contactId: a.contact_id, mandat: a.mandat });
  if (!e.ok) {
    if (e.erreur === "doute") return undefined;
    await couperPourMandat(svc, [a.id], now);
    return null;
  }
  return { id: a.id, property_id: a.property_id, contact_id: a.contact_id, mandat: a.mandat, affaire_id: a.affaire_id };
}
/** Trace technique d'une lecture ratee : le code seulement. */
function panne(quoi: string, e: { code?: string } | null): undefined {
  console.warn("[espace-vendeur] lecture impossible", { quoi, code: e?.code });
  return undefined;
}

/** Coupe des liens dont le mandat a change ou s'est termine ; l'admin en est averti (alerte). */
export async function couperPourMandat(svc: SupabaseClient, ids: string[], now = new Date()): Promise<boolean> {
  if (!ids.length) return true;
  const { error } = await svc.from("vendeur_acces").update({ revoque_le: now.toISOString(), revoque_par: "controle_mandat", revoque_raison: "mandat" }).in("id", ids).is("revoque_le", null);
  if (error) console.warn("[espace-vendeur] coupure pour mandat", { code: error.code });
  return !error;
}

/** Roles de la fiche contact qui autorisent un espace vendeur. */
export const ROLES_ESPACE_VENDEUR = ["vendeur", "bailleur"] as const;
export const estRoleVendeur = (roles: readonly string[] | null | undefined): boolean => (roles ?? []).some((r) => (ROLES_ESPACE_VENDEUR as readonly string[]).includes(r));

export type ContactVendeur = { id: string; reference: string; prenom: string | null; nom: string | null; email: string | null; langue: string; roles: string[]; fusionne_dans: string | null };
/** Fiche relue par son identifiant. null : absente ; undefined : lecture impossible (doute). */
export async function contactParId(svc: SupabaseClient, contactId: string): Promise<ContactVendeur | null | undefined> {
  try {
    const { data, error } = await svc.from("crm_contacts").select("reference").eq("id", contactId).limit(1);
    if (error) return panne("contact", error);
    const ref = ((data ?? []) as { reference: string }[])[0]?.reference;
    if (!ref) return null;
    const lu = await lireContactOuPanne(svc, ref);
    if (!lu.ok) return lu.erreur === "introuvable" ? null : panne("contact", { code: lu.erreur });
    return lu.valeur.contact.id === contactId ? lu.valeur.contact : null;
  } catch {
    return undefined;
  }
}

type Bien = { slug: string | null; city: string | null; is_published: boolean | null; title_fr: string | null; title_en: string | null; title_de: string | null };

/** Contenu de la page pour UN bien. Une lecture en echec donne « indisponible » (null), jamais un faux zero. */
export async function contenuEspace(svc: SupabaseClient, bienId: string, locale: Locale, now = new Date()): Promise<EspaceVendeur | null> {
  const b = await svc.from("properties").select("slug,city,is_published,title_fr,title_en,title_de").eq("id", bienId).limit(1);
  const bien = ((b.data ?? []) as Bien[])[0];
  if (b.error) panne("bien", b.error);
  if (b.error || !bien) return null;
  const compte = () => svc.from("property_views").select("property_id", { count: "exact", head: true }).eq("property_id", bienId);
  const [mois, total, demandes, visites, immotop, etape] = await Promise.all([
    compte().gte("viewed_at", new Date(now.getTime() - 30 * JOUR_MS).toISOString()),
    compte(),
    bien.slug ? svc.from("leads").select("id", { count: "exact", head: true }).eq("property_ref", bien.slug) : Promise.resolve({ count: 0, error: null }),
    svc.from("vendeur_visites").select("visite_le,statut,avis,avis_montre_le").eq("property_id", bienId).neq("statut", "annulee").order("visite_le", { ascending: false }).limit(500),
    svc.from("vendeur_vues_immotop").select("vues,releve_le").eq("property_id", bienId).order("releve_le", { ascending: false }).limit(1),
    svc.from("vendeur_etapes").select("texte,prevue_le").eq("property_id", bienId).limit(1),
  ]);
  for (const [quoi, r] of Object.entries({ vues: mois.error ? mois : total, demandes, visites, immotop, etape })) if (r.error) panne(quoi, r.error);
  const v = (visites.data ?? []) as { visite_le: string; statut: string; avis: string | null; avis_montre_le: string | null }[];
  return {
    titre: bien[`title_${locale}`] ?? bien.title_fr,
    ville: bien.city,
    enLigne: bien.is_published === true,
    vuesSite: mois.error || total.error ? null : { mois: mois.count ?? 0, total: total.count ?? 0 },
    immotop: ((immotop.data ?? []) as { vues: number; releve_le: string }[])[0] ?? null,
    demandes: demandes.error ? null : (demandes.count ?? 0),
    prevues: v.filter((x) => x.statut === "prevue" && Date.parse(x.visite_le) >= now.getTime()).map((x) => x.visite_le).reverse(),
    aConfirmer: v.filter((x) => x.statut === "prevue" && Date.parse(x.visite_le) < now.getTime()).length,
    faites: v.filter((x) => x.statut === "faite").length,
    avis: v.filter((x) => x.statut === "faite" && x.avis && x.avis_montre_le).map((x) => ({ le: x.visite_le, texte: x.avis! })),
    etape: ((etape.data ?? []) as { texte: string; prevue_le: string | null }[])[0] ?? null,
    indisponible: { visites: Boolean(visites.error), immotop: Boolean(immotop.error), etape: Boolean(etape.error) },
  };
}

/** Limite de tentatives par visiteur, AVANT toute lecture de la base. */
export const limiteEspace = (ip: string) => hitLimit(ip, { windowMs: 15 * 60_000, max: 30, namespace: "espace-vendeur" });

export async function ouvrirEspace(svc: SupabaseClient, jeton: unknown, ip: string, locale: Locale, now = new Date()): Promise<{ etat: "ok"; espace: EspaceVendeur } | { etat: "invalide" | "limite" | "panne" }> {
  if (!(await limiteEspace(ip)).ok) return { etat: "limite" };
  const acces = await chercherAcces(svc, jeton, now);
  if (!acces) return { etat: acces === undefined ? "panne" : "invalide" };
  // Le bien existe (son mandat vient d'etre lu) : sans contenu, c'est une panne.
  const espace = await contenuEspace(svc, acces.property_id, locale, now);
  if (!espace) return { etat: "panne" };
  const { error } = await svc.from("vendeur_acces").update({ dernier_acces_le: now.toISOString() }).eq("id", acces.id);
  if (error) console.warn("[espace-vendeur] derniere ouverture non notee", { code: error.code });
  return { etat: "ok", espace };
}

export type Destinataire = { email: string; langue: Locale };
/** Adresse du vendeur, toujours relue dans sa fiche contact (jamais fournie par la page). */
export async function destinataireDe(svc: SupabaseClient, contactId: string): Promise<Destinataire | null> {
  const c = await contactParId(svc, contactId);
  // Fiche fusionnee ou sans adresse : rien ne part. Le droit vient de la
  // partie vendeur de l'affaire (accesDuJeton), pas du role de la fiche.
  if (!c?.email || c.fusionne_dans) return null;
  return { email: c.email, langue: c.langue === "en" || c.langue === "de" ? c.langue : "fr" };
}

export type Outils = { envoyer?: typeof sendMail; destinataire?: typeof destinataireDe; prevenir?: typeof notifier; contact?: typeof contactParId };

/** Demande d'action : rien n'est transmis avant la confirmation par l'e-mail du vendeur. */
export async function demanderAction(svc: SupabaseClient, jeton: unknown, action: unknown, now = new Date(), o: Outils = {}): Promise<"ok" | "invalide" | "limite" | "echec"> {
  if (!estActionVendeur(action)) return "invalide";
  const acces = await chercherAcces(svc, jeton, now);
  if (!acces) return acces === undefined ? "echec" : "invalide";
  if (!(await hitLimit(acces.id, { windowMs: JOUR_MS, max: 5, namespace: "espace-vendeur-demande" })).ok) return "limite";
  const d = await (o.destinataire ?? destinataireDe)(svc, acces.contact_id);
  if (!d) return "echec";
  const n = nouveauJeton(now);
  const { error } = await svc.from("vendeur_demandes").insert({ acces_id: acces.id, action, empreinte: n.empreinte, creee_le: now.toISOString(), expire_le: new Date(now.getTime() + HEURES_CONFIRMATION * 3_600_000).toISOString() });
  if (error) return "echec";
  const t = await getTranslations({ locale: d.langue, namespace: "espace_vendeur" });
  const corps = t("mail_confirmer_corps", { action: t(`action_${action}`), lien: `${baseSite()}/${d.langue}/espace-vendeur/confirmer/${n.jeton}`, heures: HEURES_CONFIRMATION });
  const m = await (o.envoyer ?? sendMail)({ to: d.email, subject: t("mail_confirmer_objet"), text: corps, corpsClient: corps, locale: d.langue, kind: "espace_vendeur" }).catch(() => ({ ok: false }));
  if (m.ok) return "ok";
  await svc.from("vendeur_demandes").delete().eq("empreinte", n.empreinte);
  return "echec";
}

/** Confirmation : une seule fois, dans les 24 h, et seulement si l'acces du vendeur est toujours ouvert. « panne » : base illisible, le lien reste bon. */
export async function confirmerDemande(svc: SupabaseClient, jeton: unknown, now = new Date(), o: Outils = {}): Promise<ActionVendeur | "panne" | null> {
  if (!estJeton(jeton)) return null;
  const lu = await svc.from("vendeur_demandes").select("id,acces_id,action,expire_le,confirmee_le").eq("empreinte", empreinteJeton(jeton)).limit(1);
  const d = ((lu.data ?? []) as { id: string; acces_id: string; action: ActionVendeur; expire_le: string; confirmee_le: string | null }[])[0];
  const arret = (quoi: string, e: { code?: string }) => { panne(quoi, e); return "panne" as const; };
  if (lu.error && !sqlAbsent(lu.error)) return arret("demande", lu.error);
  if (!d || !(Date.parse(d.expire_le) > now.getTime())) return null;
  const a = await svc.from("vendeur_acces").select("id,property_id,contact_id,affaire_id,mandat,expire_le,revoque_le").eq("id", d.acces_id).limit(1);
  if (a.error) return arret("acces", a.error);
  const acces = ((a.data ?? []) as { id: string; property_id: string; contact_id: string; affaire_id: string | null; mandat: string | null; expire_le: string; revoque_le: string | null }[])[0];
  if (!acces || acces.revoque_le || !(Date.parse(acces.expire_le) > now.getTime()) || !acces.mandat || !acces.affaire_id) return null;
  // Mandat toujours en cours au moment de la confirmation (B-2 du controle).
  const e = etatLien(await mandatsDuBien(svc, acces.property_id), { affaireId: acces.affaire_id, contactId: acces.contact_id, mandat: acces.mandat });
  if (!e.ok) {
    if (e.erreur === "doute") return "panne";
    await couperPourMandat(svc, [acces.id], now);
    return null;
  }
  if (d.confirmee_le) return d.action;
  const { data: change, error } = await svc.from("vendeur_demandes").update({ confirmee_le: now.toISOString() }).eq("id", d.id).is("confirmee_le", null).select("id");
  if (error) return arret("confirmation", error);
  // Deux clics en meme temps : l'autre a deja confirme et prevenu l'agence.
  if (!change?.length) return d.action;
  await (o.prevenir ?? notifier)("demande", `/admin/properties/${acces.property_id}/espace-vendeur`);
  return d.action;
}
