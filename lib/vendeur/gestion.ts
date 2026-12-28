// Espace vendeur, cote admin (25 dec. 2026) : liens, visites, avis a relire,
// releve Immotop, prochaine etape, demandes. Serveur seulement, TOUJOURS
// apres la garde administrateur. Chaque ecriture est limitee au bien ouvert.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { estUuid, sqlAbsent } from "@/lib/crm/contacts-outils";
import { baseSite, nouveauJeton } from "@/lib/email/jetons";
import { sendMail } from "@/lib/email/smtp";
import { plusMois } from "@/lib/crm/vendeurs";
import { chercherAcces, contactParId, couperPourMandat, type ContactVendeur, type Outils } from "@/lib/vendeur/espace";
import { etatLien, mandatsDuBien } from "@/lib/vendeur/mandat";
import type { ActionVendeur } from "@/lib/vendeur/actions-possibles";

/** Duree d'un lien ; au-dela, il faut en creer un nouveau. */
export const MOIS_ACCES = 6;
export const AVIS_MAX = 1000;
export const ETAPE_MAX = 300;

export type Resultat = { ok: true } | { ok: false; erreur: string };
const echec = (e: { code?: string } | null): Resultat => ({ ok: false, erreur: sqlAbsent(e) ? "sql67" : "echec" });
const fini = (e: { code?: string } | null): Resultat => (e ? echec(e) : { ok: true });
/** Modification d'une ligne precise (avec .select("id")) : aucune ligne touchee n'est pas « enregistre ». */
const change = (r: { data: unknown[] | null; error: { code?: string } | null }): Resultat => (r.error ? echec(r.error) : r.data?.length ? { ok: true } : { ok: false, erreur: "absent" });
/** Trace technique d'une lecture ratee : le code seulement. */
const lectureRatee = (quoi: string, e: { code?: string } | null) => { if (e) console.warn("[espace-vendeur] lecture impossible", { quoi, code: e.code }); };

export type LigneAcces = { id: string; contact: string | null; affaire_id?: string | null; cree_le: string; expire_le: string; revoque_le: string | null; dernier_acces_le: string | null };
export type LigneVisite = { id: string; visite_le: string; statut: "prevue" | "faite" | "annulee"; avis: string | null; avis_montre_le: string | null };
export type LigneDemande = { id: string; action: ActionVendeur; confirmee_le: string };
/** illisible : une lecture au moins a echoue ; une liste vide ne veut alors rien dire. */
export type Gestion = { sql67: boolean; illisible: boolean; acces: LigneAcces[]; visites: LigneVisite[]; immotop: { vues: number; releve_le: string }[]; etape: { texte: string; prevue_le: string | null } | null; demandes: LigneDemande[] };

export async function chargerGestion(svc: SupabaseClient, bienId: string): Promise<Gestion> {
  const [a, v, i, e] = await Promise.all([
    svc.from("vendeur_acces").select("id,contact_id,cree_le,expire_le,revoque_le,dernier_acces_le").eq("property_id", bienId).order("cree_le", { ascending: false }).limit(50),
    svc.from("vendeur_visites").select("id,visite_le,statut,avis,avis_montre_le").eq("property_id", bienId).order("visite_le", { ascending: false }).limit(200),
    svc.from("vendeur_vues_immotop").select("vues,releve_le").eq("property_id", bienId).order("releve_le", { ascending: false }).limit(12),
    svc.from("vendeur_etapes").select("texte,prevue_le").eq("property_id", bienId).limit(1),
  ]);
  const acces = (a.data ?? []) as (LigneAcces & { contact_id: string })[];
  const refs = new Map<string, string>();
  let erreurContacts: { code?: string } | null = null;
  if (acces.length) {
    const c = await svc.from("crm_contacts").select("id,reference").in("id", [...new Set(acces.map((x) => x.contact_id))]);
    erreurContacts = c.error;
    for (const x of (c.data ?? []) as { id: string; reference: string }[]) refs.set(x.id, x.reference);
  }
  const d = acces.length ? await svc.from("vendeur_demandes").select("id,action,confirmee_le,traitee_le").in("acces_id", acces.map((x) => x.id)).not("confirmee_le", "is", null).is("traitee_le", null).order("confirmee_le", { ascending: false }).limit(50) : null;
  const erreurs = { acces: a.error, visites: v.error, immotop: i.error, etape: e.error, contacts: erreurContacts, demandes: d?.error ?? null };
  const ratees = Object.entries(erreurs).filter(([, x]) => x && !sqlAbsent(x));
  for (const [quoi, x] of ratees) lectureRatee(quoi, x);
  return {
    sql67: ![a, v, i, e].some((x) => sqlAbsent(x.error)),
    illisible: ratees.length > 0,
    acces: acces.map(({ contact_id, ...x }) => ({ ...x, contact: refs.get(contact_id) ?? null })),
    visites: (v.data ?? []) as LigneVisite[],
    immotop: (i.data ?? []) as { vues: number; releve_le: string }[],
    etape: ((e.data ?? []) as { texte: string; prevue_le: string | null }[])[0] ?? null,
    demandes: (d?.data ?? []) as LigneDemande[],
  };
}

export type Destinataire = { contactId: string; reference: string; nom: string; email: string | null; utilisable: boolean; raison?: "email" | "contact" | "doute" };
export type ChoixAffaire = { id: string; reference: string; type_affaire: string; statut: string; vendeurs: Destinataire[] };
export type Choix =
  | { ok: true; bien: { titre: string | null; reference: string | null }; mandat: string; affaires: ChoixAffaire[] }
  | { ok: false; erreur: "doute" | "sans_mandat" | "sans_affaire" | "sans_vendeur" };

const nomDe = (c: ContactVendeur) => [c.prenom, c.nom].filter((v) => v && v.trim()).join(" ").trim() || c.reference;

/**
 * Etape 1 (B du 26 dec. 2026) : les seules personnes qui peuvent recevoir le
 * lien de CE bien, c'est-a-dire les vendeurs (ou bailleurs) parties d'une
 * affaire en cours du bien. Aucun choix par defaut. Rien de certain : un
 * code dit quoi completer.
 */
export async function choixDestinataires(svc: SupabaseClient, bienId: string, o: Outils = {}): Promise<Choix> {
  const m = await mandatsDuBien(svc, bienId);
  if (!m.ok) return { ok: false, erreur: "doute" };
  if (!m.mandat) return { ok: false, erreur: "sans_mandat" };
  if (!m.affaires.length) return { ok: false, erreur: "sans_affaire" };
  if (!m.affaires.some((a) => a.vendeurs.length)) return { ok: false, erreur: "sans_vendeur" };
  const b = await svc.from("properties").select("reference,title_fr").eq("id", bienId).limit(1);
  const bien = ((b.data ?? []) as { reference: string | null; title_fr: string | null }[])[0];
  const lire = o.contact ?? contactParId;
  const affaires: ChoixAffaire[] = [];
  for (const a of m.affaires) {
    const vendeurs: Destinataire[] = [];
    for (const id of a.vendeurs) {
      const c = await lire(svc, id);
      if (c === undefined) vendeurs.push({ contactId: id, reference: "", nom: "", email: null, utilisable: false, raison: "doute" });
      else if (!c || c.fusionne_dans || c.id !== id) vendeurs.push({ contactId: id, reference: c?.reference ?? "", nom: "", email: null, utilisable: false, raison: "contact" });
      else vendeurs.push({ contactId: id, reference: c.reference, nom: nomDe(c), email: c.email, utilisable: Boolean(c.email), ...(c.email ? {} : { raison: "email" as const }) });
    }
    affaires.push({ id: a.id, reference: a.reference, type_affaire: a.type_affaire, statut: a.statut, vendeurs });
  }
  return { ok: true, bien: { titre: bien?.title_fr ?? null, reference: bien?.reference ?? null }, mandat: m.mandat, affaires };
}

export type Creation = { ok: true; lien: string; jeton: string; nom: string; email: string; reference: string; affaire: string; mandat: string } | { ok: false; erreur: string };

/**
 * Etape 2 : cree le lien pour la personne CHOISIE (affaire et contact), tout
 * reverifie cote serveur : affaire en cours de ce bien, contact partie
 * vendeur de cette affaire, type de mandat, fiche lisible avec e-mail. Le
 * jeton n'est rendu qu'une fois ; l'ancien lien du meme vendeur est coupe.
 */
export async function creerAcces(svc: SupabaseClient, a: { bienId: string; affaireId: string; contactId: string; qui: string }, now = new Date(), o: Outils = {}): Promise<Creation> {
  if (!estUuid(a?.affaireId) || !estUuid(a?.contactId)) return { ok: false, erreur: "destinataire" };
  const e = etatLien(await mandatsDuBien(svc, a.bienId), { affaireId: a.affaireId, contactId: a.contactId });
  if (!e.ok) return { ok: false, erreur: e.erreur };
  const c = await (o.contact ?? contactParId)(svc, a.contactId);
  if (c === undefined) return { ok: false, erreur: "doute" };
  if (!c || c.fusionne_dans || c.id !== a.contactId) return { ok: false, erreur: "contact" };
  if (!c.email) return { ok: false, erreur: "email" };
  const n = nouveauJeton(now);
  const cree = await svc.from("vendeur_acces").insert({ property_id: a.bienId, contact_id: a.contactId, affaire_id: a.affaireId, mandat: e.mandat, empreinte: n.empreinte, cree_le: now.toISOString(), cree_par: a.qui, expire_le: plusMois(now.toISOString(), MOIS_ACCES) });
  if (cree.error) return { ok: false, erreur: sqlAbsent(cree.error) ? "sql67" : "echec" };
  const coupe = await svc.from("vendeur_acces").update({ revoque_le: now.toISOString(), revoque_par: a.qui, revoque_raison: "remplace" }).eq("property_id", a.bienId).eq("contact_id", a.contactId).neq("empreinte", n.empreinte).is("revoque_le", null);
  if (coupe.error) {
    // L'ancien lien n'a pas pu etre coupe : le nouveau n'est pas donne.
    await svc.from("vendeur_acces").update({ revoque_le: now.toISOString(), revoque_par: a.qui, revoque_raison: "remplace" }).eq("empreinte", n.empreinte);
    return { ok: false, erreur: "echec" };
  }
  const langue = c.langue === "en" || c.langue === "de" ? c.langue : "fr";
  return { ok: true, jeton: n.jeton, lien: `${baseSite()}/${langue}/espace-vendeur/${n.jeton}`, nom: nomDe(c), email: c.email, reference: c.reference, affaire: e.affaire.reference, mandat: e.mandat };
}

/**
 * Envoie son lien au vendeur. Tout est reverifie AU MOMENT DE L'ENVOI : lien
 * valable et de ce bien, affaire et mandat toujours en cours, vendeur
 * toujours partie (accesDuJeton), et destinataire identique a celui que
 * Julien a vu (affaire ET contact). Au moindre doute, rien ne part.
 */
export async function envoyerLien(svc: SupabaseClient, a: { bienId: string; jeton: string; affaireId: string; contactId: string; emailVu: string }, now = new Date(), o: Outils = {}): Promise<Resultat> {
  if (!a || typeof a.bienId !== "string" || typeof a.jeton !== "string" || typeof a.emailVu !== "string" || !estUuid(a.affaireId) || !estUuid(a.contactId)) return { ok: false, erreur: "destinataire" };
  const acces = await chercherAcces(svc, a.jeton, now);
  if (acces === undefined) return { ok: false, erreur: "doute" };
  if (!acces || acces.property_id !== a.bienId) return { ok: false, erreur: "lien" };
  if (acces.contact_id !== a.contactId || acces.affaire_id !== a.affaireId) return { ok: false, erreur: "destinataire" };
  const c = await (o.contact ?? contactParId)(svc, acces.contact_id);
  if (c === undefined) return { ok: false, erreur: "doute" };
  if (!c || c.fusionne_dans || c.id !== acces.contact_id) return { ok: false, erreur: "destinataire" };
  if (!c.email) return { ok: false, erreur: "email" };
  // L'adresse a change depuis le recapitulatif montre a Julien : rien ne part (B-1 du controle).
  if (c.email.trim().toLowerCase() !== a.emailVu.trim().toLowerCase()) return { ok: false, erreur: "email_change" };
  const langue = c.langue === "en" || c.langue === "de" ? c.langue : "fr";
  const t = await getTranslations({ locale: langue, namespace: "espace_vendeur" });
  const corps = t("mail_lien_corps", { lien: `${baseSite()}/${langue}/espace-vendeur/${a.jeton}`, mois: MOIS_ACCES });
  const m = await (o.envoyer ?? sendMail)({ to: c.email, subject: t("mail_lien_objet"), text: corps, corpsClient: corps, locale: langue, kind: "espace_vendeur" }).catch(() => ({ ok: false }));
  return m.ok ? { ok: true } : { ok: false, erreur: "envoi" };
}

/**
 * Controle de tous les liens en cours (B4) : mandat change ou termine,
 * affaire close, vendeur retire de l'affaire : le lien est coupe et une
 * alerte attend Julien. Lecture impossible : rien n'est coupe (doute).
 */
export async function controlerLiens(svc: SupabaseClient, now = new Date()): Promise<number> {
  const { data, error } = await svc.from("vendeur_acces").select("id,property_id,contact_id,affaire_id,mandat,expire_le").is("revoque_le", null).gt("expire_le", now.toISOString()).limit(500);
  lectureRatee("controle des liens", error);
  if (error) return 0;
  const l = (data ?? []) as { id: string; property_id: string; contact_id: string; affaire_id: string | null; mandat: string }[];
  const parBien = new Map<string, Awaited<ReturnType<typeof mandatsDuBien>>>();
  const couper: string[] = [];
  for (const x of l) {
    if (!parBien.has(x.property_id)) parBien.set(x.property_id, await mandatsDuBien(svc, x.property_id));
    const e = etatLien(parBien.get(x.property_id)!, { affaireId: x.affaire_id, contactId: x.contact_id, mandat: x.mandat });
    if (!e.ok && e.erreur !== "doute") couper.push(x.id);
  }
  return couper.length && (await couperPourMandat(svc, couper, now)) ? couper.length : 0;
}

export type LienCoupe = { id: string; bienId: string; coupe_le: string };

/** Alertes de l'admin : liens coupes parce que le mandat a change ou s'est termine, pas encore vus. null : lecture impossible, jamais « aucun lien coupe ». */
export async function liensCoupes(svc: SupabaseClient): Promise<LienCoupe[] | null> {
  const { data, error } = await svc.from("vendeur_acces").select("id,property_id,revoque_le").eq("revoque_raison", "mandat").is("alerte_vue_le", null).order("revoque_le", { ascending: false }).limit(50);
  // SQL 67 absent : aucun lien n'existe encore.
  if (sqlAbsent(error)) return [];
  lectureRatee("liens coupes", error);
  if (error) return null;
  return ((data ?? []) as { id: string; property_id: string; revoque_le: string }[]).map((x) => ({ id: x.id, bienId: x.property_id, coupe_le: x.revoque_le }));
}

export async function alerteVue(svc: SupabaseClient, bienId: string, id: string, qui: string, now = new Date()): Promise<Resultat> {
  return change(await svc.from("vendeur_acces").update({ alerte_vue_le: now.toISOString(), alerte_vue_par: qui }).eq("id", id).eq("property_id", bienId).eq("revoque_raison", "mandat").select("id"));
}

export async function revoquerAcces(svc: SupabaseClient, bienId: string, id: string, qui: string, now = new Date()): Promise<Resultat> {
  return change(await svc.from("vendeur_acces").update({ revoque_le: now.toISOString(), revoque_par: qui, revoque_raison: "manuel" }).eq("id", id).eq("property_id", bienId).is("revoque_le", null).select("id"));
}

export async function ajouterVisite(svc: SupabaseClient, bienId: string, le: string, qui: string): Promise<Resultat> {
  if (Number.isNaN(Date.parse(le))) return { ok: false, erreur: "date" };
  return fini((await svc.from("vendeur_visites").insert({ property_id: bienId, visite_le: new Date(le).toISOString(), statut: "prevue", par: qui })).error);
}

export async function statutVisite(svc: SupabaseClient, bienId: string, id: string, statut: LigneVisite["statut"]): Promise<Resultat> {
  return change(await svc.from("vendeur_visites").update({ statut }).eq("id", id).eq("property_id", bienId).select("id"));
}

/** Un e-mail, un lien ou un numero dans un avis ferait reconnaitre le visiteur. */
export const contientCoordonnees = (s: string): boolean => /\S@\S|https?:|www\.|\+\s?\d|\b00[1-9]|\d(?:[\s./-]?\d){7,}|\b\d{2}[\s./-]\d{2}[\s./-]\d{2}\b/i.test(s);

/** Avis enregistre (cache) ou montre au vendeur ; toute correction doit etre montree a nouveau. */
export async function enregistrerAvis(svc: SupabaseClient, bienId: string, id: string, texte: string, montrer: boolean, qui: string, now = new Date()): Promise<Resultat> {
  const avis = texte.replace(/\r\n/g, "\n").trim();
  if (avis.length > AVIS_MAX || (montrer && avis.length < 3)) return { ok: false, erreur: "avis" };
  // Montre ou garde (A30) : cette table n'est pas chiffree, aucune coordonnee n'y entre.
  if (contientCoordonnees(avis)) return { ok: false, erreur: "coordonnees" };
  return change(await svc.from("vendeur_visites").update({ avis: avis || null, avis_montre_le: montrer ? now.toISOString() : null, avis_montre_par: montrer ? qui : null }).eq("id", id).eq("property_id", bienId).select("id"));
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
  return change(await svc.from("vendeur_demandes").update({ traitee_le: now.toISOString(), traitee_par: qui }).eq("id", id).in("acces_id", ((a.data ?? []) as { id: string }[]).map((x) => x.id)).select("id"));
}

/** Demandes confirmees et non traitees, tous biens (bandeau de l'admin). null : lecture impossible, jamais « aucune demande ». */
export async function demandesOuvertes(svc: SupabaseClient): Promise<{ id: string; action: ActionVendeur; bienId: string }[] | null> {
  const d = await svc.from("vendeur_demandes").select("id,action,acces_id").not("confirmee_le", "is", null).is("traitee_le", null).limit(50);
  const l = (d.data ?? []) as { id: string; action: ActionVendeur; acces_id: string }[];
  // SQL 67 absent : aucune demande n'existe encore.
  if (sqlAbsent(d.error)) return [];
  lectureRatee("demandes ouvertes", d.error);
  if (d.error) return null;
  if (!l.length) return [];
  const a = await svc.from("vendeur_acces").select("id,property_id").in("id", [...new Set(l.map((x) => x.acces_id))]);
  lectureRatee("biens des demandes", a.error);
  // Demandes lues, biens illisibles : une demande ne disparait pas en silence.
  if (a.error) return null;
  const biens = new Map(((a.data ?? []) as { id: string; property_id: string }[]).map((x) => [x.id, x.property_id]));
  return l.flatMap((x) => { const b = biens.get(x.acces_id); return b ? [{ id: x.id, action: x.action, bienId: b }] : []; });
}
