// Liste des contacts enrichie et faits des envois (16 dec. 2026). Serveur
// seulement, TOUJOURS appele apres une garde administrateur
// (requireAdminPage / requireAdmin) dans la meme fonction que
// supabaseService(). Noms dechiffres en memoire (chargerListe), jamais
// ecrits dans un journal technique.
//   - projet : fiche, roles, puis demandes (Apimo : type, categorie) ;
//   - derniere demande, etape, accord, KYC, biens compatibles (8 km, score
//     50 % et plus : meme regle que la fiche) ;
//   - faits des regles d'envoi (client, demande, dernier contact venant de
//     lui, suivi deja envoye, anonymise).
// SQL 59 ou 60 absent : lecture degradee, jamais d'exception.
// Aucune donnee ne part vers une IA : ce fichier n'importe ni
// lib/claude/client.ts ni lib/conformite/versia.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { biensCorrespondants, chargerBiens, chargerListe, cleDisponible, contactLu, lireContactOuPanne, type ContactLu } from "@/lib/crm/contacts";
import { lieuCherche, verdictLieu, situerBien } from "@/lib/crm/biens-proximite";
import { sqlAbsent, typeBienDeSlug, type BienCandidat } from "@/lib/crm/contacts-outils";
import { etapeDuContact, projetDuContact, type KycListe, type LigneListe } from "@/lib/crm/liste-filtres";
import { aAnonymiser, etatAccord, type FaitsEnvoi } from "@/lib/email/regles-envoi";
import type { AffaireConclue, DonneesContact } from "@/lib/email/publipostage";
import { langueEmailDe } from "@/lib/email/modeles-clients";

type Brut = Record<string, unknown>;
type Erreur = { code?: string; message?: string } | null;
const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** Lecture par tranches de 1000 lignes (limite du serveur), jusqu'a `max`. */
async function toutes(fabrique: (de: number, a: number) => PromiseLike<{ data: unknown; error: Erreur }>, max = 60000): Promise<{ lignes: Brut[]; erreur: Erreur }> {
  const lignes: Brut[] = [];
  for (let de = 0; de < max; de += 1000) {
    const { data, error } = await fabrique(de, de + 999);
    if (error) return { lignes, erreur: error };
    const l = (data as Brut[] | null) ?? [];
    lignes.push(...l);
    if (l.length < 1000) break;
  }
  return { lignes, erreur: null };
}

/** Identifiants en paquets (filtre « in » borne). Une panne est signalee a `verifier` (I153). */
async function parPaquets(ids: readonly string[], lire: (paquet: string[]) => PromiseLike<{ data: unknown; error: Erreur }>, verifier: (e: Erreur) => void): Promise<Brut[]> {
  const out: Brut[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await lire(ids.slice(i, i + 200));
    verifier(error);
    if (!error) out.push(...((data as Brut[] | null) ?? []));
  }
  return out;
}

/**
 * Contacts lies a la conformite sans etre eux-memes partie (I154) : societe
 * representee par un mandataire, beneficiaire effectif, representant ou
 * beneficiaire cite dans la fiche d'une societe cliente. Jamais a anonymiser.
 * parReference : reference d'un contact (ou d'une fiche qu'il a absorbee) vers son identifiant.
 * null : reponse impossible (panne ou fiche illisible), rien n'est propose.
 */
async function liesALaConformite(svc: SupabaseClient, parReference: ReadonlyMap<string, string>, seulement: string[] | null): Promise<Set<string> | null> {
  const lies = new Set<string>();
  let panne = false;
  const verifier = (e: Erreur) => { if (e && !sqlAbsent(e)) panne = true; };
  const colonne = async (table: string, col: string) => {
    const r = await toutes((de, a) => {
      const q = svc.from(table).select(`id,${col}`);
      return (seulement ? q.in(col, seulement) : q.not(col, "is", null)).order("id").range(de, a);
    });
    verifier(r.erreur);
    for (const x of r.lignes) lies.add(String(x[col]));
  };
  await Promise.all([colonne("crm_parties", "societe_representee_id"), colonne("kyc_beneficiaires", "personne_id"), colonne("kyc_beneficiaires", "societe_id")]);

  const societes = await toutes((de, a) => svc.from("crm_contacts").select("id,fiche_complete").eq("type_contact", "societe").not("fiche_complete", "is", null).order("id").range(de, a));
  verifier(societes.erreur);
  const cites = new Map<string, string[]>();
  for (const s of societes.lignes) {
    const c = contactLu(s);
    if (c.illisibles.length) panne = true;
    const ids = [...(c.fiche.representants ?? []), ...(c.fiche.beneficiaires ?? []).map((b) => b.reference)].map((r) => parReference.get(r)).filter((x): x is string => !!x);
    if (ids.length) cites.set(c.id, ids);
  }
  for (const col of ["contact_id", "societe_representee_id"]) {
    for (const p of await parPaquets([...cites.keys()], (l) => svc.from("crm_parties").select(col).in(col, l), verifier)) for (const id of cites.get(String(p[col])) ?? []) lies.add(id);
  }
  return panne ? null : lies;
}

const TYPES_VENANT_DE_LUI = ["email_recu", "demande", "visite", "rendez_vous"];
const plusRecent = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);

export type DemandeCourte = { id: string; le: string | null; origine: string | null; type: string | null; categorie: string | null; etape: string | null; ville: string | null; produit: string | null; bien_id: string | null };

export type ListeEnrichie = {
  sql50: boolean;
  sql59: boolean;
  sql60: boolean;
  /** SQL 61 : client marque a la main, « Je le connais personnellement », versions des e-mails. */
  sql61: boolean;
  cle: boolean;
  erreur: string | null;
  /** Une lecture qui date le dernier contact a echoue : rien de definitif ne doit etre decide (IA30). */
  incomplet: boolean;
  lignes: LigneListe[];
  /** Serveur seulement (jamais envoye tel quel au navigateur). */
  contacts: Map<string, ContactLu>;
  biens: BienCandidat[];
  demandes: Map<string, DemandeCourte[]>;
  affaires: Map<string, AffaireConclue>;
  biensInfos: Map<string, { reference: string | null; titre: string | null; type: string | null; commune: string | null }>;
  /** Paires de doublons possibles (liste complete seulement). */
  paires: number;
};

/** Le SQL 60 a-t-il ete execute ? (table des reglages lisible) */
export async function sql60Present(svc: SupabaseClient): Promise<boolean> {
  const { error } = await svc.from("email_reglages").select("id").limit(1);
  if (!error) return true;
  if (!sqlAbsent(error)) console.error("[crm/liste-enrichie] reglages illisibles", { code: error.code });
  return false;
}

/** Tous les contacts actifs (liste, vues, preparation d'un envoi). */
export async function chargerListeEnrichie(svc: SupabaseClient, maintenant = new Date()): Promise<ListeEnrichie> {
  return enrichir(svc, await chargerListe(svc), maintenant, false);
}

/** Quelques contacts seulement, par reference (envoi un par un, apercu). */
export async function chargerContactsEnrichis(svc: SupabaseClient, refs: readonly string[], maintenant = new Date()): Promise<ListeEnrichie> {
  const lus = await Promise.all(refs.slice(0, 50).map((r) => lireContactOuPanne(svc, r)));
  const contacts = lus.flatMap((x) => (x.ok && !x.valeur.contact.fusionne_dans ? [x.valeur.contact] : []));
  // Un contact qu'une panne empeche de lire n'est pas un contact absent.
  const panne = lus.some((x) => !x.ok && x.erreur === "lecture");
  const e = await enrichir(svc, { sql50: true, cle: cleDisponible(), erreur: panne ? "lecture" : null, contacts }, maintenant, true);
  return panne ? { ...e, incomplet: true, lignes: e.lignes.map((l) => ({ ...l, a_anonymiser: false })) } : e;
}

async function enrichir(
  svc: SupabaseClient,
  liste: { sql50: boolean; cle: boolean; erreur: string | null; contacts: ContactLu[]; paires?: unknown[] },
  maintenant: Date,
  restreint: boolean,
): Promise<ListeEnrichie> {
  const contacts = new Map(liste.contacts.map((c) => [c.id, c]));
  const ids = [...contacts.keys()];

  // Panne d'une lecture (une table pas encore creee n'est pas une panne).
  let incomplet = false;
  const verifier = (erreur: Erreur) => { if (erreur && !sqlAbsent(erreur)) incomplet = true; };

  // Fiches absorbees par une fusion : leurs demandes, envois et liens restent a leur nom, ils comptent pour la fiche gardee.
  const absorbees = new Map<string, { dans: string; reference: string }>();
  for (let suite: string[] | null = restreint ? ids : null; !suite || suite.length; ) {
    const de: string[] | null = suite;
    const r = await toutes((d, a) => {
      const q = svc.from("crm_contacts").select("id,reference,fusionne_dans");
      return (de ? q.in("fusionne_dans", de) : q.not("fusionne_dans", "is", null)).order("id").range(d, a);
    });
    verifier(r.erreur);
    suite = r.lignes.map((x) => String(x.id)).filter((id) => !absorbees.has(id));
    for (const x of r.lignes) absorbees.set(String(x.id), { dans: String(x.fusionne_dans), reference: String(x.reference) });
    if (!de) break;
  }
  const garde = (v: unknown): string => {
    let id = String(v);
    // Borne : une boucle dans les donnees ne bloque pas la page.
    for (let i = 0; i < 50 && absorbees.has(id); i++) id = absorbees.get(id)!.dans;
    return id;
  };

  // Restreint : seulement les lignes de ces contacts (sinon toute la table).
  const filtreIds = ids.length ? [...ids, ...absorbees.keys()] : ["00000000-0000-0000-0000-000000000000"];
  function seul<Q>(q: Q, col = "contact_id"): Q {
    return restreint ? (q as unknown as { in: (c: string, v: string[]) => Q }).in(col, filtreIds) : q;
  }

  // SQL 60 : saluer par le prenom, anonymisation. SQL 61 : client marque a la main, connu personnellement.
  let sql60 = true;
  let sql61 = true;
  const extra = new Map<string, { saluer: boolean; anonymise: boolean; clientMapa: boolean; connu: boolean }>();
  {
    let r = await toutes((de, a) => seul(svc.from("crm_contacts").select("id,saluer_prenom,anonymise_le,client_mapa,connu_personnellement"), "id").order("id").range(de, a));
    if (r.erreur && sqlAbsent(r.erreur)) {
      sql61 = false;
      r = await toutes((de, a) => seul(svc.from("crm_contacts").select("id,saluer_prenom,anonymise_le"), "id").order("id").range(de, a));
    }
    if (r.erreur) sql60 = !sqlAbsent(r.erreur);
    verifier(r.erreur);
    for (const x of r.lignes) extra.set(String(x.id), { saluer: x.saluer_prenom === true, anonymise: !!txt(x.anonymise_le), clientMapa: x.client_mapa === true, connu: x.connu_personnellement === true });
  }

  // Demandes (SQL 59), sans message (lu seulement a l'apercu).
  let sql59 = true;
  const demandes = new Map<string, DemandeCourte[]>();
  {
    const r = await toutes((de, a) => seul(svc.from("crm_demandes").select("id,contact_id,recue_le,creee_le,origine,type,categorie,etape,ville,produit,bien_id")).order("id").range(de, a));
    if (r.erreur) sql59 = !sqlAbsent(r.erreur);
    verifier(r.erreur);
    for (const x of r.lignes) {
      const cid = garde(x.contact_id);
      const l = demandes.get(cid) ?? [];
      l.push({ id: String(x.id), le: txt(x.recue_le) ?? txt(x.creee_le), origine: txt(x.origine), type: txt(x.type), categorie: txt(x.categorie), etape: txt(x.etape), ville: txt(x.ville), produit: txt(x.produit), bien_id: txt(x.bien_id) });
      demandes.set(cid, l);
    }
    for (const l of demandes.values()) l.sort((a, b) => (b.le ?? "").localeCompare(a.le ?? ""));
  }

  // Affaires et parties : clients (affaire conclue), etape, KYC.
  const parties = await toutes((de, a) => seul(svc.from("crm_parties").select("id,affaire_id,contact_id,role")).order("id").range(de, a));
  verifier(parties.erreur);
  const affIds = [...new Set(parties.lignes.map((p) => String(p.affaire_id)))];
  const affairesBrut = await parPaquets(affIds, (p) => svc.from("crm_affaires").select("id,statut,type_affaire,property_id").in("id", p), verifier);
  const affaireDe = new Map(affairesBrut.map((a) => [String(a.id), a]));
  const partIds = parties.lignes.map((p) => String(p.id));
  const dossiers = await parPaquets(partIds, (p) => svc.from("kyc_dossiers").select("partie_id,decision,valide_le").in("partie_id", p), verifier);
  const references = new Map([...[...absorbees].map(([id, x]) => [x.reference, garde(id)] as const), ...[...contacts.values()].map((c) => [c.reference, c.id] as const)]);
  const liens = await liesALaConformite(svc, references, restreint ? filtreIds : null);
  const lies = liens && new Set([...liens].map(garde));
  if (!lies) incomplet = true;
  const dossierDe = new Map<string, Brut[]>();
  for (const d of dossiers) dossierDe.set(String(d.partie_id), [...(dossierDe.get(String(d.partie_id)) ?? []), d]);

  // Biens lies (demandes et affaires) : titre, type, commune.
  const biensLies = [...new Set([...[...demandes.values()].flat().map((d) => d.bien_id), ...affairesBrut.map((a) => txt(a.property_id))].filter((x): x is string => !!x))];
  const biensInfos = new Map<string, { reference: string | null; titre: string | null; type: string | null; commune: string | null }>();
  for (const b of await parPaquets(biensLies, (p) => svc.from("properties").select("id,reference,title_fr,property_type,city").in("id", p), verifier)) {
    biensInfos.set(String(b.id), { reference: txt(b.reference), titre: txt(b.title_fr), type: typeBienDeSlug(txt(b.property_type)), commune: txt(b.city) });
  }

  const parContact = new Map<string, { statuts: string[]; affaire: AffaireConclue | null; kyc: KycListe }>();
  for (const p of parties.lignes) {
    const cid = garde(p.contact_id);
    const a = affaireDe.get(String(p.affaire_id));
    const cur = parContact.get(cid) ?? { statuts: [], affaire: null, kyc: "pas_commence" as KycListe };
    const statut = String(a?.statut ?? "");
    cur.statuts.push(statut);
    if ((statut === "acte_signe" || statut === "bail_signe") && !cur.affaire) {
      const bien = txt(a?.property_id) ? biensInfos.get(String(a?.property_id)) : undefined;
      const role = String(p.role);
      cur.affaire = {
        type: a?.type_affaire === "vente" ? "vente" : "location",
        role: (["vendeur", "acquereur", "bailleur", "locataire", "mandataire"].includes(role) ? role : "mandataire") as AffaireConclue["role"],
        typeBien: bien?.type ?? null,
        commune: bien?.commune ?? null,
      };
    }
    const ds = dossierDe.get(String(p.id)) ?? [];
    const decisions = ds.map((d) => (d.valide_le ? String(d.decision ?? "") : ""));
    const k: KycListe = decisions.some((d) => d === "accepter" || d === "sous_conditions") ? "verifie" : decisions.some((d) => d === "refuser") ? "refuse" : ds.length ? "en_cours" : cur.kyc;
    const ordre: KycListe[] = ["pas_commence", "en_cours", "refuse", "verifie"];
    if (ordre.indexOf(k) > ordre.indexOf(cur.kyc)) cur.kyc = k;
    parContact.set(cid, cur);
  }

  // Dernier contact venant de lui : historique (demande, e-mail recu, visite, rendez-vous).
  const venant = new Map<string, string>();
  const visites = new Set<string>();
  {
    const r = await toutes((de, a) => seul(svc.from("crm_historique").select("contact_id,le,type_echange").in("type_echange", TYPES_VENANT_DE_LUI)).order("id").range(de, a), 100000);
    verifier(r.erreur);
    for (const x of r.lignes) {
      const cid = garde(x.contact_id);
      const le = txt(x.le);
      if (le) venant.set(cid, plusRecent(venant.get(cid) ?? null, le) as string);
      if (x.type_echange === "visite") visites.add(cid);
    }
  }

  // Envois deja faits (SQL 60) : suivi-demande envoye, date du dernier choix.
  const suiviEnvoye = new Set<string>();
  const choixLe = new Map<string, string>();
  if (sql60) {
    const envois = await toutes((de, a) => svc.from("email_envois").select("id,modele").order("id").range(de, a));
    verifier(envois.erreur);
    const suivis = new Set(envois.lignes.filter((e) => e.modele === "suivi-demande").map((e) => String(e.id)));
    const r = await toutes((de, a) => seul(svc.from("email_envoi_destinataires").select("envoi_id,contact_id,etat,choix_le").or("etat.eq.envoye,choix_le.not.is.null")).order("envoi_id").order("contact_id").range(de, a), 200000);
    verifier(r.erreur);
    for (const x of r.lignes) {
      const cid = garde(x.contact_id);
      if (x.etat === "envoye" && suivis.has(String(x.envoi_id))) suiviEnvoye.add(cid);
      const c = txt(x.choix_le);
      if (c) choixLe.set(cid, plusRecent(choixLe.get(cid) ?? null, c) as string);
    }
  }

  const biens = liste.sql50 ? await chargerBiens(svc) : [];
  const maintenantIso = maintenant.toISOString();

  const lignes: LigneListe[] = ids.map((id) => {
    const c = contacts.get(id)!;
    const ds = demandes.get(id) ?? [];
    const d0 = ds[0] ?? null;
    const pc = parContact.get(id);
    const ex = extra.get(id);
    const { projet, deduit } = projetDuContact(c, ds);
    // Creation de la fiche seulement a defaut (un import recent ne rajeunit pas un contact ancien).
    const dernier = [venant.get(id) ?? null, d0?.le ?? null, choixLe.get(id) ?? null, c.consentement_le].reduce<string | null>((a, b) => plusRecent(a, b), null) ?? c.cree_le;
    // Client : affaire conclue dans le CRM, ou marque a la main par Julien (transaction conclue avec MAPA Property).
    const clientMapa = extra.get(id)?.clientMapa ?? false;
    const client = !!pc?.affaire || clientMapa;
    const anonymise = ex?.anonymise ?? false;
    const bienDemande = d0?.bien_id ? biensInfos.get(d0.bien_id) : undefined;
    const compatibles = c.projet === "achat" || c.projet === "location" || c.types_bien.length || c.communes.length
      ? biensCorrespondants(c, biens, { memePays: true, max: 50 }).biens.map((b) => b.id).filter((x): x is string => !!x)
      : [];
    return {
      id,
      reference: c.reference,
      nom: c.nom,
      prenom: c.prenom,
      type_contact: c.type_contact,
      langue: c.langue,
      roles: c.roles,
      projet,
      projet_deduit: deduit,
      telephone: c.telephone,
      email: c.email,
      recherche: { types: c.types_bien, communes: c.communes, chambres_min: c.chambres_min, budget_min: c.budget_min, budget_max: c.budget_max },
      vend: { types: c.vend_types_bien, commune: c.vend_commune, prix: c.vend_prix },
      demande: d0 ? { le: d0.le, origine: d0.origine, bien: bienDemande?.titre ?? d0.produit } : null,
      nb_demandes: ds.length,
      etape: etapeDuContact({ statutsAffaires: pc?.statuts ?? [], etapeDemande: d0?.etape ?? null, visite: visites.has(id), ouvert: !!c.premiere_ouverture_le }),
      accord: etatAccord(c.consentement_offres),
      kyc: pc ? pc.kyc : "sans_objet",
      compatibles: anonymise ? [] : compatibles,
      prochaine_action: c.prochaine_action,
      prochaine_action_le: c.prochaine_action_le,
      retard: !!c.prochaine_action && !!c.prochaine_action_le && Date.parse(c.prochaine_action_le) < Date.parse(maintenantIso),
      client,
      client_mapa: clientMapa,
      connu_perso: ex?.connu ?? false,
      anonymise,
      // Une panne de lecture, ou un lien avec la conformite : jamais propose a l'anonymisation (I153, I154).
      a_anonymiser: !incomplet && !lies?.has(id) && aAnonymiser({ client: client || !!pc, anonymise, dernierContactLe: dernier }, maintenant),
      de_demande: ds.length > 0 || c.origine_table === "leads" || c.origine_table === "estimations",
      suivi_envoye: suiviEnvoye.has(id),
      dernier_contact_le: dernier,
      cree_le: c.cree_le,
      saluer_prenom: ex?.saluer ?? false,
      empreinte_telephone: c.empreinte_telephone,
    };
  });

  const affaires = new Map<string, AffaireConclue>();
  for (const [cid, v] of parContact) if (v.affaire) affaires.set(cid, v.affaire);
  return { sql50: liste.sql50, sql59, sql60, sql61: sql60 && sql61, cle: liste.cle, erreur: liste.erreur, incomplet, lignes, contacts, biens, demandes, affaires, biensInfos, paires: liste.paires?.length ?? 0 };
}

// ---------------------------------------------------------------------------
// Faits des regles d'envoi et donnees du publipostage
// ---------------------------------------------------------------------------

/**
 * Acquereurs du secteur (acquereurs-secteur) : contacts en recherche active
 * d'achat (pas en refus, pas anonymises) dont un lieu cherche est a 8 km
 * au plus de la commune du bien vendu, et dont le type cherche correspond
 * (quand les deux sont connus).
 */
export function acquereursDuSecteur(l: LigneListe, toutes: readonly LigneListe[]): number {
  const commune = l.vend.commune;
  if (!commune) return 0;
  const bien = situerBien({ ville: commune, commune, pays: "LU" });
  const types = l.vend.types;
  let n = 0;
  for (const x of toutes) {
    if (x.id === l.id || x.projet !== "achat" || x.accord === "non" || x.anonymise || x.a_anonymiser || !x.recherche.communes.length) continue;
    if (types.length && x.recherche.types.length && !x.recherche.types.some((t) => types.includes(t))) continue;
    const v = verdictLieu(x.recherche.communes.map(lieuCherche), bien, { memePays: true });
    if (v.retenu) n++;
  }
  return n;
}

export function faitsEnvoi(l: LigneListe, toutes?: readonly LigneListe[]): FaitsEnvoi {
  return {
    email: !!l.email,
    consentement: l.accord === "oui" ? true : l.accord === "non" ? false : null,
    client: l.client,
    deDemande: l.de_demande,
    suiviDemandeEnvoye: l.suivi_envoye,
    dernierContactLe: l.dernier_contact_le,
    anonymise: l.anonymise,
    acquereursSecteur: toutes ? acquereursDuSecteur(l, toutes) : undefined,
  };
}

/** Donnees du publipostage d'un contact (noms inseres par le code, jamais par une IA). */
export function donneesContact(e: ListeEnrichie, l: LigneListe): DonneesContact {
  const c = e.contacts.get(l.id);
  const d0 = (e.demandes.get(l.id) ?? [])[0] ?? null;
  const bien = d0?.bien_id ? e.biensInfos.get(d0.bien_id) : undefined;
  const civ = c?.fiche?.civilite;
  return {
    civilite: civ === "madame" || civ === "monsieur" ? civ : null,
    nom: l.nom,
    prenom: l.prenom,
    saluerPrenom: l.saluer_prenom,
    typeContact: l.type_contact,
    langue: langueEmailDe(l.langue),
    recherche: { type: l.recherche.types[0] ?? null, commune: l.recherche.communes[0] ?? null },
    vend: { type: l.vend.types[0] ?? null, commune: l.vend.commune },
    demande: d0 ? { type: bien?.type ?? typeDeTexte(d0.produit), commune: d0.ville ?? bien?.commune ?? null, reference: bien?.reference ?? null } : null,
    affaire: e.affaires.get(l.id) ?? null,
    communeAdresse: c?.adresse4?.ville ?? null,
  };
}

/** Type de bien d'un libelle libre (Apimo) : maison ou appartement reconnus, sinon null (mot generique). */
export function typeDeTexte(v: string | null): string | null {
  const t = (v ?? "").toLowerCase();
  if (/\b(maison|house|haus|villa)\b/.test(t)) return "maison";
  if (/\b(appartement|apartment|flat|wohnung|studio|duplex|penthouse)\b/.test(t)) return "appartement";
  return null;
}
