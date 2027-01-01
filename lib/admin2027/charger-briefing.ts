// Briefing du nouvel admin (janv. 2027) : lecture des vraies donnees. Serveur
// seulement, TOUJOURS apres la garde de la page (requireAdminPage). Aucune IA,
// aucune ecriture, aucun envoi. Les regles sont dans briefing.ts.
//
// Un nom n'est ouvert que pour les cartes et les lignes montrees. Une table
// pas encore creee (SQL pas lance) ne donne simplement rien ; une lecture en
// panne met `incomplet` : l'ecran le dit et n'annonce jamais « Tout est regle ».
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeEmail } from "@/lib/admin/admin-emails";
import { SALES_ALLOWED_EMAILS } from "@/lib/admin/sales-auth";
import { commissionTotals, splitBySaleDate } from "@/lib/admin/sales-summary";
import { ouvrir } from "@/lib/conformite/chiffrement";
import { datesPrevues, partiesEtat } from "@/lib/conformite/donnees";
import type { TypePiece } from "@/lib/conformite/listes";
import { DELAI_REFILTRAGE_JOURS, raisonsBlocageDetail, type PartieEtat, type RaisonBlocage } from "@/lib/conformite/regles";
import { affaireDeLaListe, COLONNES_LISTE, nomContact } from "@/lib/crm/affaires";
import { signaturePour } from "@/lib/crm/affaires-calculs";
import { clePersonneLieu, sqlAbsent } from "@/lib/crm/contacts-outils";
import { toutesPages } from "@/lib/crm/pages";
import { datesParAffaire, lireRendezVous } from "@/lib/crm/rendez-vous-donnees";
import { luxembourgInstant, luxembourgIsoDate } from "@/lib/datetime";
import { chargerReglages } from "@/lib/estimation/avis-donnees";
import { brouillonAvis, chargerDossier, manqueAvis } from "@/lib/estimation/avis-serveur";
import { estDocumentClient } from "@/lib/email/documents-client";
import { envoiDeAvis, lireEnvoi, refusEnvoi } from "@/lib/estimation/envoi-unique";
import { parcoursDe } from "@/lib/estimation/tarifs-visite";
import { loadCronRuns } from "@/lib/pilotage/health";
import { ajouterJours } from "@/lib/reseaux/catalogue";
import { chargerSemaine } from "@/lib/reseaux/semaine";
import { DONNEE_ILLISIBLE, ouvrirFormulaire, type TableFormulaire } from "@/lib/security/formulaires-crypto";
import { logSensitive } from "@/lib/security/journal";
import { openLead } from "@/lib/security/lead-crypto";
import { REF_PIEGE } from "@/lib/security/piege";
import {
  attendDepuis2h, choisirCartes, CLE_RELANCE, clesRemises, debutSignal, HREF_LISTE, JOURS_SIGNATURE, joursAvant, joursDepuis, prochaineSignature, RELANCE_JOURS_MAX, relanceDue, resumeTaches,
  seuilRelance, signalDuJour, type Alerte, type Attente, type Bien, type Candidat, type Carte, type Commissions, type DonneesBriefing, type LigneAttente, type Liste, type Manque, type Rendez, type SignatureCarte,
} from "./briefing";
import { reponsePour } from "./reponses";

type Brut = Record<string, unknown>;
type Erreur = { code?: string } | null;
/** Carte choisie d'apres sa cle et ses dates, remplie ensuite (noms, brouillon). */
type Possible = Candidat & { remplir: () => Promise<Carte> | Carte };

const LIGNES_ATTENTE = 5;
/** Demande fermee, effacee ou deja servie : plus d'avis a envoyer. */
const SANS_AVIS = new Set(["deleted", "avis_sent", "mandate_signed", "closed"]);
const SANS_RELANCE = new Set(["deleted", "mandate_signed", "closed"]);
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
/** Texte ouvert et lisible ; une valeur chiffree illisible n'est jamais montree comme un nom. */
const lisible = (v: unknown): string | null => (v === DONNEE_ILLISIBLE ? null : texte(v));
const bienDe = (inputs: unknown): Bien => ({ type: texte((inputs as Brut | null)?.type), commune: texte((inputs as Brut | null)?.commune) });
const nomPrenom = (l: Brut, prenom: string, nom: string) => [lisible(l[prenom]), lisible(l[nom])].filter(Boolean).join(" ") || null;
/** Numero tel qu'il est note ; trop court pour etre appele : rien. */
const telephone = (v: unknown): string | null => {
  const t = lisible(v);
  return t && t.replace(/\D/g, "").length >= 6 ? t : null;
};

/** Lignes dont la colonne est dans la liste, par paquets : une longue liste ne fait pas une adresse trop longue. */
async function parPaquets(ids: readonly string[], lire: (lot: string[]) => PromiseLike<{ data: unknown; error: Erreur }>): Promise<{ data: Brut[]; error: Erreur }> {
  const data: Brut[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const r = await lire(ids.slice(i, i + 100));
    if (r.error) return { data: [], error: r.error };
    data.push(...((r.data ?? []) as Brut[]));
  }
  return { data, error: null };
}

export async function chargerBriefing(o: { sb: SupabaseClient; session: SupabaseClient; email: string | null | undefined; prenom: string; maintenant?: Date }): Promise<DonneesBriefing> {
  const { sb } = o;
  const maintenant = o.maintenant ?? new Date();
  const jour = luxembourgIsoDate(maintenant);
  const debut = luxembourgInstant(jour);
  const demain = luxembourgInstant(ajouterJours(jour, 1));
  let incomplet = false;
  /** Vrai si la table n'a pas pu etre lue ; le journal technique ne garde que son nom et le code. */
  const panne = (table: string, error: Erreur): boolean => {
    if (!error) return false;
    if (!sqlAbsent(error)) {
      incomplet = true;
      console.error("[briefing] lecture impossible", { table, code: error.code });
    }
    return true;
  };
  const ilYa = (jours: number) => new Date(maintenant.getTime() - jours * 86_400_000).toISOString();

  const [reglages, coches, avisLus, partisLus, nouvelles, leads, offmarket, affaires, taches, rdvs] = await Promise.all([
    chargerReglages(sb),
    sb.from("admin_taches_cochees").select("cle").eq("jour", jour).limit(500),
    toutesPages((de, a) => sb.from("estimation_avis").select("estimation_id,avis,statut,recu_le,echeance").neq("statut", "envoye").order("echeance", { ascending: true }).order("estimation_id").range(de, a)),
    toutesPages((de, a) => sb.from("estimation_envois").select("estimation_id,le").eq("genre", "avis").eq("etat", "envoye").order("estimation_id").range(de, a)),
    toutesPages((de, a) => sb.from("estimation_requests").select("id,inputs,contact_name,contact_phone,created_at").eq("status", "new").order("created_at", { ascending: true }).order("id").range(de, a)),
    toutesPages((de, a) => sb.from("leads").select("id,type,first_name,last_name,phone,created_at").or("workflow_status.is.null,workflow_status.eq.new").order("created_at", { ascending: true }).order("id").range(de, a)),
    toutesPages((de, a) => sb.from("offmarket_requests").select("id,prenom,nom,telephone,ville_quartier,status,created_at,properties_offmarket(reference)").or("workflow_status.is.null,workflow_status.eq.new").order("created_at", { ascending: true }).order("id").range(de, a)),
    lireAffaires(sb),
    loadCronRuns(100),
    datesParAffaire(sb, maintenant),
  ]);
  // Agenda illisible : une signature proche pourrait manquer, c'est dit.
  if (reglages.panne || !rdvs.ok) incomplet = true;
  const seuil = seuilRelance(reglages.reglages.divers[CLE_RELANCE]);
  const remises = panne("admin_taches_cochees", coches.error) ? new Set<string>() : clesRemises(((coches.data ?? []) as { cle: string }[]).map((c) => c.cle));
  // Sans la liste des envois, un avis deja parti pourrait etre repropose : dit a l'ecran.
  const partis = new Map<string, string>();
  if (!panne("estimation_envois", partisLus.error)) for (const e of partisLus.data) partis.set(String(e.estimation_id), String(e.le));

  const possibles: Possible[] = [];
  const attente: (LigneAttente & { ouvrirNom: () => string | null })[] = [];
  const attendre = (liste: Liste, id: unknown, depuis: unknown, href: string, ouvrirNom: () => string | null) => {
    if (attendDepuis2h(String(depuis), maintenant)) attente.push({ cle: `${liste}-${id}`, liste, nom: null, href, depuis: String(depuis), ouvrirNom });
  };
  /** Ouvre une ligne de formulaire au moment de la montrer, une seule fois. */
  const ouvreur = (table: TableFormulaire, l: Brut) => {
    let ouverte: Brut | null = null;
    return () => (ouverte ??= table === "leads" ? openLead(l) : ouvrirFormulaire(table, l));
  };

  // 1. Avis de valeur promis, pas encore envoyes.
  const avisDe = new Set<string>();
  if (!panne("estimation_avis", avisLus.error)) {
    const restants = avisLus.data.filter((a) => !partis.has(String(a.estimation_id)));
    const demandes = await parPaquets(restants.map((a) => String(a.estimation_id)), (lot) => sb.from("estimation_requests").select("id,status,inputs").in("id", lot));
    if (!panne("estimation_requests", demandes.error)) {
      const parId = new Map(demandes.data.map((d) => [String(d.id), d]));
      for (const a of restants) {
        const id = String(a.estimation_id);
        const d = parId.get(id);
        if (!d || SANS_AVIS.has(String(d.status))) continue;
        avisDe.add(id);
        const base = { cle: `avis-${id}`, genre: "avis" as const, echeance: String(a.echeance), depuis: String(a.recu_le) };
        possibles.push({ ...base, remplir: async () => ({ ...base, href: `/admin/estimations/${id}#avis-titre`, hrefModifier: `/admin/estimations/${id}#avis-prix`, telephone: null, bien: bienDe(d.inputs), ...(await brouillonDe(sb, id)) }) });
      }
    }
  }

  // 2. Vendeurs sans reponse notee depuis l'envoi de leur avis.
  possibles.push(...(await relances({ sb, partis, seuil, maintenant, depuis: ilYa(RELANCE_JOURS_MAX + 1), panne })));

  // 3. Demandes off-market a qualifier.
  if (!panne("offmarket_requests", offmarket.error)) {
    for (const r of offmarket.data) {
      if (r.status !== null && r.status !== "pending") continue;
      const ligne = ouvreur("offmarket_requests", r);
      const nom = () => nomPrenom(ligne(), "prenom", "nom");
      const href = `/admin/offmarket/requests/${r.id}`;
      const bien = (Array.isArray(r.properties_offmarket) ? r.properties_offmarket[0] : r.properties_offmarket) as Brut | null | undefined;
      const base = { cle: `offmarket-${r.id}`, genre: "offmarket" as const, echeance: null, depuis: String(r.created_at) };
      possibles.push({ ...base, remplir: async () => ({ ...base, href, telephone: telephone(ligne().telephone), nom: nom(), objet: texte(bien?.reference) ?? texte(r.ville_quartier), reponse: await reponsePour(sb, "demande-offmarket", { source: "offmarket", id: String(r.id) }) }) });
      attendre("offmarket", r.id, r.created_at, href, nom);
    }
  }

  // 4. Ce qui bloque une signature proche.
  const alertes: Alerte[] = [];
  const signatures: Rendez[] = [];
  if (!panne("crm_affaires", affaires.error)) {
    for (const brute of affaires.data) {
      const a = affaireDeLaListe(brute);
      const reference = a.affaire.reference;
      const signature = signaturePour(a.affaire.type_affaire) === "bail" ? ("bail" as const) : ("compromis" as const);
      // Le rendez-vous de l'agenda relie a l'affaire passe avant la date prevue notee sur l'affaire.
      const rdv = rdvs.ok ? rdvs.parAffaire.get(String(brute.id)) : undefined;
      const dates = datesPrevues({ ...a, rdv });
      const s = prochaineSignature({ signature, compromisFait: a.affaire.statut !== "en_cours" || brute.compromis_etat === "signe", ...dates }, maintenant);
      const avantMandat = rdv?.mandat ? joursAvant(rdv.mandat, maintenant) : -1;
      const echeances: { signature: SignatureCarte; date: string; dans: number }[] = [
        ...(rdv?.mandat && avantMandat >= 0 && avantMandat <= JOURS_SIGNATURE ? [{ signature: "mandat" as const, date: rdv.mandat, dans: avantMandat }] : []),
        ...(s ? [s] : []),
      ].sort((x, y) => x.dans - y.dans);
      if (!echeances.length) continue;
      const fiche = `/admin/affaires/${reference}`;
      const parties = partiesEtat(a);
      const clients = new Set(parties.filter((p) => p.role === "vendeur" || p.role === "bailleur").map((p) => p.contact_reference));
      let carte = false;
      for (const e of echeances) {
        // Sans rendez-vous ce jour-la, la signature est montree sans heure ; avec, l'agenda donne la ligne et l'heure.
        if (e.dans === 0 && e.signature !== "mandat" && e.date !== (e.signature === "acte" ? rdv?.acte : rdv?.compromis)) signatures.push({ cle: `signature-${reference}`, genre: e.signature === "acte" ? "acte" : "signature", le: null, titre: reference, nom: null, signature: e.signature, href: fiche });
        // Toutes les raisons, a la date de la signature, comme dans le dossier et la fiche (signatureAVenir). Une alerte interne n'est
        // jamais lue ici (`alerteOuverte`). Mandat : memes controles, pour le vendeur ou le bailleur seulement.
        const points = raisonsBlocageDetail({ affaire: a.affaire, parties, signature: e.signature === "mandat" ? signature : e.signature, maintenant, dateSignature: new Date(`${e.date}T12:00:00Z`) }).filter((p) => e.signature !== "mandat" || ("contact" in p && clients.has(p.contact)));
        if (!points.length) continue;
        const href = lienPoints(points, parties, fiche);
        if (e.dans === 0) alertes.push({ affaire: reference, signature: e.signature, href, n: points.length });
        // Une seule carte par affaire : la signature la plus proche qui a un point ouvert.
        if (carte) continue;
        carte = true;
        const base = { cle: `piece-${reference}`, genre: "piece" as const, echeance: luxembourgInstant(e.date, "23:59").toISOString(), depuis: String(brute.cree_le ?? maintenant.toISOString()) };
        // Le premier document a demander, a la personne qui doit le donner ; les autres points restent ecrits sur la carte.
        const papier = points.flatMap((p) => (p.cle === "piece_identite_expiree" ? [{ contact: p.contact, piece: "piece_identite" }] : p.cle === "piece_manquante" && estDocumentClient(p.piece) ? [{ contact: p.contact, piece: p.piece }] : []))[0];
        possibles.push({ ...base, remplir: async () => ({ ...base, href, telephone: null, affaire: reference, signature: e.signature, date: e.date, dans: e.dans, points, filtrageJours: DELAI_REFILTRAGE_JOURS, reponse: papier ? await reponsePour(sb, "piece-manquante", { source: "contact", id: papier.contact }, papier.piece) : null }) });
      }
    }
  }

  // 5. Demandes sans reponse depuis plus de deux heures.
  if (!panne("leads", leads.error)) {
    for (const l of leads.data) {
      if (l.type === "waitlist") continue;
      const ligne = ouvreur("leads", l);
      const nom = () => nomPrenom(ligne(), "first_name", "last_name");
      const href = `/admin/leads/${l.id}`;
      attendre("leads", l.id, l.created_at, href, nom);
      if (!attendDepuis2h(String(l.created_at), maintenant)) continue;
      const base = { cle: `attente-${l.id}`, genre: "attente" as const, echeance: null, depuis: String(l.created_at) };
      possibles.push({ ...base, remplir: async () => ({ ...base, href, telephone: telephone(ligne().phone), nom: nom(), bien: null, reponse: await reponsePour(sb, "demande-en-attente", { source: "lead", id: String(l.id) }) }) });
    }
  }
  if (!panne("estimation_requests", nouvelles.error)) {
    for (const d of nouvelles.data) {
      if (partis.has(String(d.id))) continue;
      const ligne = ouvreur("estimation_requests", d);
      const nom = () => lisible(ligne().contact_name);
      const href = `/admin/estimations/${d.id}`;
      attendre("estimations", d.id, d.created_at, href, nom);
      // Son avis est deja une decision : pas deux cartes pour la meme demande.
      if (avisDe.has(String(d.id)) || !attendDepuis2h(String(d.created_at), maintenant)) continue;
      const base = { cle: `attente-${d.id}`, genre: "attente" as const, echeance: null, depuis: String(d.created_at) };
      possibles.push({ ...base, remplir: async () => ({ ...base, href, telephone: telephone(ligne().contact_phone), nom: nom(), bien: bienDe(d.inputs), reponse: await reponsePour(sb, "demande-en-attente", { source: "estimation", id: String(d.id) }) }) });
    }
  }

  const choix = choisirCartes(possibles, remises, maintenant);
  const [cartes, journee, commissions, signal] = await Promise.all([
    Promise.all(choix.choisies.map((c) => c.remplir())),
    journeeDe(sb, { jour, debut, demain, signatures, panne }),
    commissionsDe(o.session, o.email, jour, panne),
    signalDe(sb, maintenant, panne),
  ]);

  attente.sort((a, b) => Date.parse(a.depuis) - Date.parse(b.depuis) || a.cle.localeCompare(b.cle));
  const montrees: LigneAttente[] = attente.slice(0, LIGNES_ATTENTE).map(({ ouvrirNom, ...l }) => ({ ...l, nom: ouvrirNom() }));
  const listes: Attente["listes"] = (Object.keys(HREF_LISTE) as Liste[]).flatMap((liste) => {
    const n = attente.filter((a) => a.liste === liste).length;
    return n ? [{ liste, n }] : [];
  });

  await noterLecture(o.email, cartes, montrees, journee);
  return {
    maintenant: maintenant.toISOString(), prenom: o.prenom, cartes, reste: choix.reste, remises: choix.remises, seuilRelance: seuil, alertes,
    attente: { lignes: montrees, listes, total: attente.length }, journee, commissions, signal,
    nuit: { lisible: taches.available, ...resumeTaches(taches.rows, maintenant) }, incomplet,
  };
}

/** Affaires ouvertes ; colonnes du SQL 55 absentes : lues sans elles. */
async function lireAffaires(sb: SupabaseClient): Promise<{ data: Brut[]; error: Erreur }> {
  const lire = (colonnes: string) => toutesPages((de, a) => sb.from("crm_affaires").select(colonnes).in("statut", ["en_cours", "compromis_signe", "bail_signe"]).order("reference").range(de, a));
  const r = await lire(`${COLONNES_LISTE},compromis_etat,date_acte_prevue`);
  return r.error?.code === "42703" ? lire(COLONNES_LISTE) : r;
}

/** Pieces qui ont leur ligne dans l'ecran du dossier (DossierView), par partie. Les autres se lisent dans la fiche de l'affaire. */
const PIECES_DU_DOSSIER: Readonly<Record<string, readonly TypePiece[]>> = {
  B: ["piece_identite", "justificatif_domicile", "titre_sejour", "procuration_mandataire", "extrait_rcs", "statuts_coordonnes", "pouvoir_signataire"],
  E: ["questionnaire_client", "preuve_fonds_propres", "accord_pret", "justificatifs_revenus"],
};

/** Partie du dossier ou une raison se regle ; null : seulement dans la fiche de l'affaire. */
function partieDuDossier(p: RaisonBlocage, parties: readonly PartieEtat[]): string | null {
  if (!("contact" in p)) return null;
  const dossier = parties.find((x) => x.contact_reference === p.contact)?.dossier;
  if (!dossier) return null;
  const lettre =
    p.cle === "piece_manquante" ? Object.keys(PIECES_DU_DOSSIER).find((l) => PIECES_DU_DOSSIER[l].includes(p.piece))
    : p.cle === "piece_identite_expiree" ? "B"
    : p.cle.startsWith("dossier_") ? "H"
    // La partie G n'est ouverte a coup sur que pour un risque eleve.
    : p.cle.startsWith("accord_gerant_") ? (dossier.niveau_risque === "eleve" ? "G" : undefined)
    : "D";
  return lettre ? `/admin/conformite/dossiers/${dossier.reference}#kyc-${lettre}` : null;
}

/** Tout se regle dans la meme partie du meme dossier : droit a elle. Sinon la fiche de l'affaire. */
function lienPoints(points: readonly RaisonBlocage[], parties: readonly PartieEtat[], fiche: string): string {
  const [premier, ...autres] = points.map((p) => partieDuDossier(p, parties));
  return premier && autres.every((l) => l === premier) ? premier : fiche;
}

const MANQUES: Readonly<Record<NonNullable<ReturnType<typeof manqueAvis>>, Manque>> = { sql70: "indisponible", raison: "raison", sans_email: "email", sans_accord: "accord", sans_valeur: "valeur", tarifs: "tarifs" };
const ENVOIS: Readonly<Record<string, Manque>> = { brouillon_existe: "brouillon", non_confirme: "non_confirme", interrompu: "non_confirme", envoi_en_cours: "en_cours" };

/** L'e-mail modele de l'avis, rempli comme sur l'ecran d'envoi, ou ce qui empeche cet ecran de l'envoyer. */
async function brouillonDe(sb: SupabaseClient, id: string): Promise<{ brouillon: { destinataire: string; objet: string; texte: string } | null; manque: Manque | null }> {
  const sans = (manque: Manque) => ({ brouillon: null, manque });
  try {
    const [d, lu] = await Promise.all([chargerDossier(sb, id), lireEnvoi(sb, id, "avis")]);
    if (!d || !d.avis || d.panne) return sans("illisible");
    // Meme ordre que l'ecran d'envoi : la base et la raison, puis l'etat de l'envoi, puis la fiche.
    const manque = manqueAvis(d);
    if (manque === "sql70" || manque === "raison") return sans(MANQUES[manque]);
    const refus = refusEnvoi(envoiDeAvis(lu, d.statut, d.valideLe));
    if (refus) return sans(ENVOIS[refus.erreur] ?? "indisponible");
    if (manque) return sans(MANQUES[manque]);
    if (!lisible(d.demande.contact_email)) return sans("email");
    const e = brouillonAvis(d);
    return { brouillon: { destinataire: e.to, objet: e.objet, texte: e.text }, manque: null };
  } catch {
    console.error("[briefing] brouillon de l'avis impossible");
    return sans("illisible");
  }
}

type Panne = (table: string, error: Erreur) => boolean;

async function relances(o: { sb: SupabaseClient; partis: ReadonlyMap<string, string>; seuil: number; maintenant: Date; depuis: string; panne: Panne }): Promise<Possible[]> {
  const { sb, maintenant, seuil, panne } = o;
  const envois = new Map([...o.partis].filter(([, le]) => le >= o.depuis));
  // Avis note envoye sans passer par l'envoi du site (Outlook) : sa date de validation.
  const valides = await toutesPages((de, a) => sb.from("estimation_avis").select("estimation_id,valide_le").eq("statut", "envoye").gte("valide_le", o.depuis).order("estimation_id").range(de, a));
  if (!panne("estimation_avis", valides.error)) for (const v of valides.data) if (!o.partis.has(String(v.estimation_id))) envois.set(String(v.estimation_id), String(v.valide_le));
  const ids = [...envois].filter(([, le]) => relanceDue(le, [], seuil, maintenant)).map(([id]) => id);
  if (!ids.length) return [];
  const [demandes, suivis, journal] = await Promise.all([
    parPaquets(ids, (lot) => sb.from("estimation_requests").select("id,status,inputs,contact_name,contact_email,contact_phone,created_at").in("id", lot)),
    parPaquets(ids, (lot) => sb.from("vendeurs_suivi").select("estimation_id,statut,statut_le").in("estimation_id", lot)),
    parPaquets(ids, (lot) => sb.from("estimation_visite_journal").select("estimation_id,evenement,le").in("evenement", ["visite_planifiee", "visite_refusee", "facturee", "paye"]).in("estimation_id", lot).order("id", { ascending: false }).limit(1000)),
  ]);
  // Sans le suivi, un vendeur deja rappele reviendrait : aucune relance proposee.
  if ([panne("estimation_requests", demandes.error), panne("vendeurs_suivi", suivis.error), panne("estimation_visite_journal", journal.error)].some(Boolean)) return [];
  const suivi = new Map(suivis.data.map((s) => [String(s.estimation_id), s]));
  const gestes = new Map<string, string[]>();
  for (const j of journal.data) gestes.set(String(j.estimation_id), [...(gestes.get(String(j.estimation_id)) ?? []), String(j.le)]);
  const dues = demandes.data.filter((d) => {
    const id = String(d.id);
    if (SANS_RELANCE.has(String(d.status)) || parcoursDe((d.inputs as Brut | null)?.delaiVente) !== "vente") return false;
    const s = suivi.get(id);
    if (s?.statut === "parti_ailleurs" || s?.statut === "clos") return false;
    return relanceDue(envois.get(id)!, [...(gestes.get(id) ?? []), s?.statut === "rappele" ? String(s.statut_le) : null], seuil, maintenant);
  });
  if (!dues.length) return [];
  const recentes = await plusRecentes(sb, new Set(dues.map((d) => lieuDe(d))), maintenant, panne);
  return dues.flatMap((brute): Possible[] => {
    const id = String(brute.id);
    if (!recentes.has(id)) return [];
    const le = envois.get(id)!;
    const d = ouvrirFormulaire("estimation_requests", brute);
    const base = { cle: `relance-${id}`, genre: "relance" as const, echeance: null, depuis: le };
    return [{ ...base, remplir: async () => ({ ...base, href: `/admin/vendeurs#vendeur-${id}`, telephone: telephone(d.contact_phone), nom: lisible(d.contact_name), bien: bienDe(d.inputs), jours: joursDepuis(le, maintenant), seuil, reponse: await reponsePour(sb, "relance-vendeur", { source: "estimation", id }) }) }];
  });
}

const lieuDe = (d: Brut): string => String((d.inputs as Brut | null)?.commune ?? "");

/**
 * Plusieurs demandes de la meme personne pour la meme commune : seule la plus
 * recente compte, comme sur la page Vendeurs (24 mois, projet connu). Une
 * demande remplacee n'est pas relancee. Adresses ouvertes seulement pour les
 * communes concernees, et jamais montrees.
 */
async function plusRecentes(sb: SupabaseClient, lieux: ReadonlySet<string>, maintenant: Date, panne: Panne): Promise<Set<string>> {
  const debut = new Date(maintenant);
  debut.setUTCFullYear(debut.getUTCFullYear() - 2);
  const r = await toutesPages((de, a) => sb.from("estimation_requests").select("id,inputs,contact_email,created_at").neq("status", "deleted").gte("created_at", debut.toISOString()).order("created_at", { ascending: false }).order("id").range(de, a));
  if (panne("estimation_requests", r.error)) return new Set();
  const premieres = new Map<string, string>();
  for (const d of r.data) {
    if (!lieux.has(lieuDe(d)) || !parcoursDe((d.inputs as Brut | null)?.delaiVente)) continue;
    const cle = clePersonneLieu(String(d.id), lisible(ouvrirFormulaire("estimation_requests", d).contact_email), lieuDe(d));
    if (!premieres.has(cle)) premieres.set(cle, String(d.id));
  }
  return new Set(premieres.values());
}

/** Aujourd'hui seulement : rendez-vous encore prevus, publications a faire, signatures et actes sans rendez-vous, prochaines actions notees. */
async function journeeDe(sb: SupabaseClient, o: { jour: string; debut: Date; demain: Date; signatures: Rendez[]; panne: Panne }): Promise<Rendez[]> {
  const [agenda, semaine, actions] = await Promise.all([
    lireRendezVous(sb, { de: o.debut.toISOString(), a: o.demain.toISOString() }),
    chargerSemaine(sb, o.jour, o.jour),
    sb.from("crm_contacts").select("reference,nom,prenom,prochaine_action,prochaine_action_le").gte("prochaine_action_le", o.debut.toISOString()).lt("prochaine_action_le", o.demain.toISOString()).is("fusionne_dans", null).neq("reference", REF_PIEGE).order("prochaine_action_le", { ascending: true }).limit(50),
  ]);
  const publications = (o.panne("publications_semaine", semaine.erreur) ? [] : semaine.publications)
    .filter((p) => !p.publiee_le)
    .map((p): Rendez => ({ cle: `publication-${p.id}`, genre: "publication", le: luxembourgInstant(p.jour, p.heure.slice(0, 5)).toISOString(), titre: texte(p.titre), nom: null, href: `/admin/reseaux/semaine?lundi=${p.jour}` }));
  const notees = o.panne("crm_contacts", actions.error)
    ? []
    : ((actions.data ?? []) as Brut[]).map((l): Rendez => {
        const c = ouvrir("crm_contacts", l) as Brut;
        return { cle: `action-${c.reference}`, genre: "action", le: String(c.prochaine_action_le), titre: texte(c.prochaine_action), nom: nomContact(c as { nom: string | null; prenom: string | null }), href: `/admin/contacts/${c.reference}` };
      });
  // SQL 94 pas encore execute : aucun rendez-vous, rien a signaler ici (la page Agenda le dit).
  if (!agenda.ok && agenda.erreur === "lecture") o.panne("rendez_vous", { code: "lecture" });
  const rendezVous = (agenda.ok ? agenda.lignes : [])
    .filter((r) => r.etat === "prevu")
    .map((r): Rendez => ({ cle: `rdv-${r.id}`, genre: "rdv", le: r.debut, titre: r.bien?.titre ?? r.bien?.reference ?? r.affaire, nom: r.contact?.nom ?? null, rdv: { type: r.type, contact: r.contact?.nom ? r.contact.reference : null }, href: `/admin/agenda?date=${o.jour}&rdv=${r.id}#agenda-formulaire` }));
  return [...rendezVous, ...o.signatures, ...publications, ...notees];
}

/** Commissions des ventes dont l'acte est encore a venir, pour les comptes qui ouvrent la page des ventes. */
async function commissionsDe(session: SupabaseClient, email: string | null | undefined, jour: string, panne: Panne): Promise<Commissions | null> {
  if (!email || !SALES_ALLOWED_EMAILS.has(normalizeEmail(email))) return null;
  const r = await toutesPages((de, a) => session.from("mapa_historical_sales").select("id,date_acte,agent,commission_mode,commission_taux,commission_ht,tva_taux").gt("date_acte", jour).order("id").range(de, a));
  if (panne("mapa_historical_sales", r.error)) return null;
  const t = commissionTotals(splitBySaleDate(r.data as ({ agent: string; date_acte: string } & Brut)[], jour).upcoming);
  // Aucun montant en base : pas de bloc, jamais un zero qui ferait croire a un calcul.
  return t.count > t.notProvided ? { ht: t.ht, tva: t.tva, total: t.total, taux: t.taux ?? null, ventes: t.count, sansMontant: t.notProvided } : null;
}

async function signalDe(sb: SupabaseClient, maintenant: Date, panne: Panne) {
  const debut = debutSignal(maintenant).toISOString();
  const [lues, avant] = await Promise.all([
    toutesPages((de, a) => sb.from("estimation_requests").select("id,inputs,created_at").neq("status", "deleted").gte("created_at", debut).order("id").range(de, a)),
    sb.from("estimation_requests").select("id").lt("created_at", debut).limit(1),
  ]);
  if (panne("estimation_requests", lues.error ?? avant.error)) return null;
  // Moins de neuf semaines de demandes en base : la moyenne ne voudrait rien dire.
  if (!avant.data?.length) return null;
  return signalDuJour(lues.data.map((d) => ({ commune: bienDe(d.inputs).commune, le: String(d.created_at) })), maintenant);
}

/** Noms montres : notes au journal des acces, en nombre seulement, comme dans les listes. */
async function noterLecture(acteur: string | null | undefined, cartes: readonly Carte[], lignes: readonly LigneAttente[], journee: readonly Rendez[]): Promise<void> {
  const vus: Record<string, Set<string>> = { leads: new Set(), estimation_requests: new Set(), offmarket_requests: new Set(), crm_contacts: new Set() };
  const id = (cle: string) => cle.slice(cle.indexOf("-") + 1);
  for (const c of cartes) {
    if (c.genre === "offmarket") vus.offmarket_requests.add(id(c.cle));
    else if (c.genre === "attente") vus[c.href.startsWith("/admin/leads/") ? "leads" : "estimation_requests"].add(id(c.cle));
    else if (c.genre !== "piece") vus.estimation_requests.add(id(c.cle));
    else if (c.reponse?.vues.length) vus.crm_contacts.add(c.reponse.pour);
  }
  for (const l of lignes) vus[l.liste === "leads" ? "leads" : l.liste === "offmarket" ? "offmarket_requests" : "estimation_requests"].add(id(l.cle));
  for (const r of journee) {
    if (r.genre === "action") vus.crm_contacts.add(id(r.cle));
    else if (r.rdv?.contact) vus.crm_contacts.add(r.rdv.contact);
  }
  await Promise.all(Object.entries(vus).filter(([, s]) => s.size).map(([target, s]) => logSensitive({ actor: acteur, action: "list", target, count: s.size })));
}
