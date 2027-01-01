// Page « Aujourd'hui » (Phase B, 27 dec. 2026) : chiffres du jour et taches.
// Serveur seulement, apres controle de la session admin. Une source illisible
// (table absente, panne) donne null : la page dit « pas encore de donnees »,
// jamais un chiffre invente. Aucun nom de client dans une tache automatique.
import type { SupabaseClient } from "@supabase/supabase-js";
import { jourLuxDans } from "@/lib/admin/pending-counts";
import { sqlAbsent } from "@/lib/crm/contacts-outils";
import { luxembourgInstant as instantLux, luxembourgIsoDate } from "@/lib/datetime";
import type { StatutAvis } from "@/lib/estimation/avis-donnees";
import type { Avis } from "@/lib/estimation/avis";
import { lireVisite, parcoursDe, RAISONS, type Parcours } from "@/lib/estimation/tarifs-visite";
import { lireTarifs } from "@/lib/estimation/tarifs-visite-publics";
import { suiviDepuis } from "@/lib/estimation/visite-suivi";
import { ajouterJours, type Lieu, type Modele } from "@/lib/reseaux/catalogue";
import { chargerPublications } from "@/lib/reseaux/publications";
import { chargerSemaine, expireLe, resultatANoter, type Etape, type PublicationSemaine } from "@/lib/reseaux/semaine";
import type { FormatPublication, LangueQuiz } from "@/lib/quiz/quiz";
import { decryptField, encryptField, isFieldCryptoConfigured } from "@/lib/security/field-crypto";
import { isRowId } from "@/lib/validators/input";

const CONTEXTE = { context: "admin_taches.libelle" };
/** Cle d'une tache automatique : genre et ligne, jamais un nom. Meme regle que le SQL 71. */
export const CLE_TACHE = /^(avis|affaire|kyc|publi|story):[A-Za-z0-9_-]{1,80}$/;

/** a_confirmer : tarif accepte different du tarif en vigueur ou non verifie, ou aucun montant accepte ; ferme par « Confirmer le tarif accepte ». */
type VisiteTache = "gratuite" | "payante" | "a_confirmer" | "devis";
export type DetailTache =
  | { genre: "avis"; type: string; commune: string; statut: StatutAvis; parcours: Parcours | null; visite: VisiteTache | null }
  /** Demande sans projet de vente dont la visite est sur devis : fermee par « Devis envoye » dans la demande. */
  | { genre: "devis"; type: string; commune: string }
  /** Visite demandee : fermee seulement par « planifiee » ou « refusee » dans la demande, quel que soit l'etat de l'avis. */
  | { genre: "visite"; type: string; commune: string; visite: VisiteTache }
  /** Demande « A qualifier » : fermee par le choix de la raison dans la demande. */
  | { genre: "raison"; type: string; commune: string }
  /** Les autres demandes « A qualifier », au-dela des plus recentes. */
  | { genre: "raisons"; n: number }
  | { genre: "affaire"; reference: string; le: string }
  | { genre: "kyc"; reference: string }
  /** retard : jour prevu, si la publication n'a pas ete faite ce jour-la. */
  | { genre: "publi"; titre: string; format: FormatPublication; heure: string; id: string; etapes: Etape[]; retard: string | null }
  | { genre: "catalogue"; modele: Modele; lieu: Lieu }
  | { genre: "story"; titre: string; id: string; reponses: number }
  | { genre: "main"; id: string; libelle: string | null };
export interface Tache {
  cle: string;
  detail: DetailTache;
  href: string | null;
  /** Limite, pour l'ordre d'urgence ; null : sans limite. */
  echeance: string | null;
  faite: boolean;
  /** Faite a sa source (avis envoye, publication faite) : la coche ne se retire pas ici. */
  fermee: boolean;
}
export interface Chiffres {
  demandes: number | null;
  avis: number | null;
  avisUrgent: string | null;
  leads: number | null;
  points: number | null;
  publications: number | null;
}
export interface Journee {
  chiffres: Chiffres;
  taches: Tache[];
  /** SQL 71 lance : coches gardees et ajout rapide ouvert. */
  coches: boolean;
  /** Une source n'a pas pu etre lue : la liste peut etre incomplete. */
  incomplete: boolean;
  /** Un des quatre tarifs de visite manque ou ne se lit pas : le site ecrit « sur demande », aucun prix ne part. */
  tarifsIllisibles: boolean;
  /** E-mails partis depuis hier sans copie dans « Elements envoyes » (interrupteur allume, copie ratee). */
  copiesRatees: number;
}

/** A faire d'abord, de la limite la plus proche a la plus lointaine ; sans limite ensuite ; fait en bas. */
export const trier = (t: Tache[]): Tache[] => {
  const rang = (x: Tache) => (x.echeance ? Date.parse(x.echeance) : Number.MAX_SAFE_INTEGER);
  return [...t].sort((a, b) => Number(a.faite) - Number(b.faite) || rang(a) - rang(b));
};

type LigneAvisJour = { estimation_id: string; avis: Pick<Avis, "type" | "commune">; statut: StatutAvis; echeance: string; valide_le: string | null };
type LigneDemande = { id: string; status: string | null; inputs: Record<string, unknown> | null };
const nombre = async (q: PromiseLike<{ count: number | null; error: unknown }>): Promise<number | null> => {
  try {
    const { count, error } = await q;
    return error ? null : (count ?? 0);
  } catch {
    return null;
  }
};

const PAGE = 500;
/** Toutes les lignes, page par page : une tache ne disparait jamais parce que la liste est longue. */
async function toutLire<T>(page: (de: number, a: number) => PromiseLike<{ data: unknown; error: { code?: string } | null }>): Promise<{ lignes: T[]; error: { code?: string } | null }> {
  const lignes: T[] = [];
  for (let de = 0; ; de += PAGE) {
    const { data, error } = await page(de, de + PAGE - 1);
    if (error) return { lignes, error };
    const lot = (data ?? []) as T[];
    lignes.push(...lot);
    if (lot.length < PAGE) return { lignes, error: null };
  }
}
/** Demandes « A qualifier » montrees une par une ; les autres en une seule tache. */
const RAISONS_VISIBLES = 10;

export async function chargerJournee(sb: SupabaseClient, maintenant = new Date()): Promise<Journee> {
  const jour = luxembourgIsoDate(maintenant);
  const debut = instantLux(jour).toISOString();
  const hier = instantLux(ajouterJours(jour, -1)).toISOString();
  const finDuJour = instantLux(ajouterJours(jour, 1)).toISOString();
  const compter = (table: string) => sb.from(table).select("id", { count: "exact", head: true });

  const [demandes, leads, avisRestants, avisFaits, nbAffaires, affaires, nbKyc, kyc, semaine, catalogue, quiz, main, coches, tarifs, copiesRatees] = await Promise.all([
    nombre(compter("estimation_requests").gte("created_at", hier).neq("status", "deleted")),
    nombre(compter("leads").or("workflow_status.is.null,workflow_status.eq.new")),
    sb.from("estimation_avis").select("estimation_id,avis,statut,echeance,valide_le").neq("statut", "envoye").order("echeance", { ascending: true }).limit(200),
    sb.from("estimation_avis").select("estimation_id,avis,statut,echeance,valide_le").eq("statut", "envoye").gte("valide_le", debut).limit(30),
    nombre(compter("crm_affaires").eq("statut", "en_cours").lte("date_compromis_prevue", jourLuxDans(7, maintenant))),
    sb.from("crm_affaires").select("reference,date_compromis_prevue").eq("statut", "en_cours").lte("date_compromis_prevue", jourLuxDans(7, maintenant)).order("date_compromis_prevue", { ascending: true }).limit(20),
    nombre(compter("kyc_dossiers").is("decision", null)),
    sb.from("kyc_dossiers").select("reference").is("decision", null).order("reference", { ascending: true }).limit(20),
    // 30 jours : une story publiee en retard garde son resultat a noter.
    chargerSemaine(sb, ajouterJours(jour, -30), jour),
    chargerPublications(sb),
    sb.from("quiz").select("id,contenu").limit(200),
    sb.from("admin_taches").select("id,libelle,faite_le,cree_le").order("cree_le", { ascending: true }).limit(300),
    sb.from("admin_taches_cochees").select("cle").eq("jour", jour).limit(500),
    lireTarifs(),
    // Colonne du SQL 74 absente : null, donc aucune alerte.
    nombre(compter("email_log").eq("copie_envoyes", false).gte("created_at", hier)),
  ]);

  const cochees = new Set(((coches.data ?? []) as { cle: string }[]).map((c) => c.cle));
  const taches: Tache[] = [];
  const ajouter = (cle: string, detail: DetailTache, href: string | null, echeance: string | null, fermee = false) => taches.push({ cle, detail, href, echeance, faite: fermee || (detail.genre !== "avis" && cochees.has(cle)), fermee });

  // Demande supprimee dans l'admin : son avis n'est plus a faire.
  const lus = [...((avisRestants.data ?? []) as LigneAvisJour[]), ...((avisFaits.data ?? []) as LigneAvisJour[])];
  // Raison et visite de chaque demande : aucun champ personnel n'est lu ici.
  const connues = [...RAISONS, "plus_tard"].join(",");
  const [envoisFaits, demandesLues, visites, sansRaison, journal] = await Promise.all([
    // Avis parti dont le statut n'a pas pu etre note : l'envoi (SQL 74) fait foi, la tache se ferme quand meme.
    lus.length ? sb.from("estimation_envois").select("estimation_id,le").eq("genre", "avis").eq("etat", "envoye").in("estimation_id", lus.map((a) => a.estimation_id)) : null,
    lus.length ? sb.from("estimation_requests").select("id,status,inputs").in("id", lus.map((a) => a.estimation_id)) : null,
    toutLire<LigneDemande>((de, a) => sb.from("estimation_requests").select("id,status,inputs").eq("inputs->>visiteDemandee", "true").neq("status", "deleted").order("created_at", { ascending: true }).order("id").range(de, a)),
    toutLire<LigneDemande>((de, a) => sb.from("estimation_requests").select("id,status,inputs").neq("status", "deleted").or(`inputs->>delaiVente.is.null,inputs->>delaiVente.not.in.(${connues})`).order("created_at", { ascending: false }).order("id").range(de, a)),
    toutLire<{ estimation_id: string; evenement: string; le: string }>((de, a) => sb.from("estimation_visite_journal").select("estimation_id,evenement,le").in("evenement", ["devis_envoye", "visite_planifiee", "visite_refusee", "visite_a_planifier", "tarif_confirme"]).order("id", { ascending: false }).range(de, a)),
  ]);
  const parId = new Map(((demandesLues?.data ?? []) as LigneDemande[]).map((d) => [d.id, d]));
  const retirees = new Set([...parId.values()].filter((d) => d.status === "deleted").map((d) => d.id));
  const evenements = new Map<string, { evenement: string; le: string }[]>();
  for (const l of journal.lignes) evenements.set(l.estimation_id, [...(evenements.get(l.estimation_id) ?? []), l]);
  const suiviDe = (id: string) => suiviDepuis(evenements.get(id) ?? []);
  const visiteDe = (d: LigneDemande | undefined) => {
    const v = lireVisite(d?.inputs);
    const confirme = v.ecart && !!d && suiviDe(d.id).tarifConfirmeLe !== null;
    const visite: VisiteTache | null = !v.demandee ? null : v.surDevis ? "devis" : v.parcours === "vente" ? "gratuite" : v.aConfirmer && !confirme ? "a_confirmer" : "payante";
    return { parcours: v.parcours, visite };
  };
  const texte = (v: unknown) => (typeof v === "string" ? v : "");
  const bien = (d: LigneDemande) => ({ type: texte(d.inputs?.type), commune: texte(d.inputs?.commune) });
  const partis = new Map(((envoisFaits?.data ?? []) as { estimation_id: string; le: string }[]).map((e) => [e.estimation_id, e.le]));
  const avisDuJour = lus
    .filter((a) => !retirees.has(a.estimation_id))
    .map((a) => (partis.has(a.estimation_id) ? { ...a, statut: "envoye" as const, valide_le: a.valide_le ?? partis.get(a.estimation_id)! } : a))
    // Parti un autre jour : il quitte la liste, comme les autres avis envoyes.
    .filter((a) => a.statut !== "envoye" || !partis.has(a.estimation_id) || Date.parse(partis.get(a.estimation_id)!) >= Date.parse(debut));
  const aEnvoyer = avisDuJour.filter((a) => a.statut !== "envoye");
  for (const a of avisDuJour)
    ajouter(`avis:${a.estimation_id}`, { genre: "avis", type: a.avis?.type ?? "", commune: a.avis?.commune ?? "", statut: a.statut, ...visiteDe(parId.get(a.estimation_id)) }, `/admin/estimations/${a.estimation_id}`, a.echeance, a.statut === "envoye");
  const aQualifier = sansRaison.lignes.filter((d) => !parcoursDe(d.inputs?.delaiVente));
  for (const d of aQualifier.slice(0, RAISONS_VISIBLES)) ajouter(`raison:${d.id}`, { genre: "raison", ...bien(d) }, `/admin/estimations/${d.id}`, null);
  if (aQualifier.length > RAISONS_VISIBLES) ajouter("raison:autres", { genre: "raisons", n: aQualifier.length - RAISONS_VISIBLES }, "/admin/estimations", null);
  for (const d of visites.lignes) {
    const suivi = suiviDe(d.id);
    const { visite } = visiteDe(d);
    if (visite && suivi.visite === "a_planifier") ajouter(`visite:${d.id}`, { genre: "visite", ...bien(d), visite }, `/admin/estimations/${d.id}`, null);
    if (visite === "devis" && d.status !== "closed" && !suivi.devisLe) ajouter(`devis:${d.id}`, { genre: "devis", ...bien(d) }, `/admin/estimations/${d.id}`, null);
  }
  for (const a of (affaires.data ?? []) as { reference: string; date_compromis_prevue: string }[])
    ajouter(`affaire:${a.reference}`, { genre: "affaire", reference: a.reference, le: a.date_compromis_prevue }, `/admin/affaires/${a.reference}`, instantLux(a.date_compromis_prevue.slice(0, 10)).toISOString());
  for (const k of (kyc.data ?? []) as { reference: string }[]) ajouter(`kyc:${k.reference}`, { genre: "kyc", reference: k.reference }, `/admin/conformite/dossiers/${k.reference}`, null);

  const contenus = new Map(((quiz.data ?? []) as { id: string; contenu: Partial<Record<LangueQuiz, { question?: string; reponses?: string[] }>> }[]).map((q) => [q.id, q.contenu]));
  const titre = (p: PublicationSemaine) => p.titre || (p.quiz_id ? (contenus.get(p.quiz_id)?.fr?.question ?? "") : "");
  const duJour = semaine.publications.filter((p) => p.jour === jour);
  // Oubliee depuis 7 jours au plus : elle reste a faire, avec son jour prevu.
  const oubliees = semaine.publications.filter((p) => p.jour < jour && p.jour >= ajouterJours(jour, -7) && !p.publiee_le);
  for (const p of [...oubliees, ...duJour]) ajouter(`publi:${p.id}`, { genre: "publi", titre: titre(p), format: p.format, heure: p.heure, id: p.id, etapes: p.etapes ?? [], retard: p.jour < jour ? p.jour : null }, `/admin/reseaux/semaine?lundi=${p.jour}`, instantLux(p.jour, p.heure).toISOString(), !!p.publiee_le);
  for (const p of semaine.publications.filter((x) => resultatANoter(x, maintenant)))
    ajouter(`story:${p.id}`, { genre: "story", titre: titre(p), id: p.id, reponses: (p.quiz_id && contenus.get(p.quiz_id)?.[p.langue]?.reponses?.length) || 3 }, `/admin/reseaux/semaine?lundi=${p.jour}`, expireLe(p)!.toISOString());
  const catalogueLu = catalogue.sql66 && !catalogue.erreur;
  const duCatalogue = catalogueLu ? catalogue.publications.filter((p) => p.prevue_le === jour) : [];
  for (const p of duCatalogue) ajouter(`publi:${p.cle}`, { genre: "catalogue", modele: p.modele, lieu: p.lieu }, `/admin/reseaux/${p.cle}`, finDuJour, p.statut === "publiee");

  for (const m of (main.data ?? []) as { id: string; libelle: string; faite_le: string | null }[]) {
    // Faite un autre jour : elle quitte la liste.
    if (m.faite_le && m.faite_le < debut) continue;
    let libelle: string | null = null;
    try {
      libelle = decryptField(m.libelle, CONTEXTE);
    } catch {
      console.error("[admin_taches] texte illisible");
    }
    taches.push({ cle: `main:${m.id}`, detail: { genre: "main", id: m.id, libelle }, href: null, echeance: finDuJour, faite: !!m.faite_le, fermee: false });
  }

  return {
    chiffres: {
      demandes,
      leads,
      avis: avisRestants.error ? null : aEnvoyer.length,
      avisUrgent: aEnvoyer[0]?.echeance ?? null,
      points: nbAffaires === null || nbKyc === null ? null : nbAffaires + nbKyc,
      publications: !semaine.disponible && !catalogueLu ? null : duJour.length + duCatalogue.length,
    },
    taches: trier(taches),
    coches: !coches.error && !main.error,
    tarifsIllisibles: tarifs === null,
    copiesRatees: copiesRatees ?? 0,
    // SQL 74 pas encore lance : aucune visite n'a pu etre planifiee, toutes restent a faire.
    incomplete: [avisRestants, affaires, kyc, visites, sansRaison].some((x) => x.error) || (journal.error !== null && !sqlAbsent(journal.error)) || !semaine.disponible,
  };
}

export type ResultatTache = { ok: true } | { ok: false; erreur: "texte" | "sql71" | "chiffrement" | "enregistrement" | "introuvable" | "avis" };
const echec = (error: { code?: string } | null): ResultatTache => ({ ok: false, erreur: sqlAbsent(error) ? "sql71" : "enregistrement" });

export async function cocherAutomatique(sb: SupabaseClient, cle: string, faite: boolean, maintenant = new Date()): Promise<ResultatTache> {
  if (!CLE_TACHE.test(cle)) return { ok: false, erreur: "introuvable" };
  // Un avis est fait quand il est envoye, jamais par une simple coche.
  if (cle.startsWith("avis:")) return { ok: false, erreur: "avis" };
  return noterCoche(sb, cle, faite, maintenant);
}
/** Coche du jour, ou son retrait. Une cle sans nom, controlee par l'appelant (CLE_TACHE, ou cleCarte du briefing). */
export async function noterCoche(sb: SupabaseClient, cle: string, faite: boolean, maintenant: Date): Promise<ResultatTache> {
  const jour = luxembourgIsoDate(maintenant);
  const { error } = faite
    ? await sb.from("admin_taches_cochees").upsert({ cle, jour, coche_le: maintenant.toISOString() }, { onConflict: "cle,jour" })
    : await sb.from("admin_taches_cochees").delete().eq("cle", cle).eq("jour", jour);
  return error ? echec(error) : { ok: true };
}
export async function cocherManuelle(sb: SupabaseClient, id: string, faite: boolean, maintenant = new Date()): Promise<ResultatTache> {
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  const { error } = await sb.from("admin_taches").update({ faite_le: faite ? maintenant.toISOString() : null }).eq("id", id);
  return error ? echec(error) : { ok: true };
}
/** Le texte peut citer un client : chiffre, ou pas enregistre du tout. */
export async function ajouterManuelle(sb: SupabaseClient, texte: unknown): Promise<ResultatTache> {
  const net = typeof texte === "string" ? texte.replace(/\s+/g, " ").trim() : "";
  if (net.length < 2 || net.length > 200) return { ok: false, erreur: "texte" };
  if (!isFieldCryptoConfigured()) return { ok: false, erreur: "chiffrement" };
  const { error } = await sb.from("admin_taches").insert({ libelle: encryptField(net, CONTEXTE) });
  return error ? echec(error) : { ok: true };
}
export async function retirerManuelle(sb: SupabaseClient, id: string): Promise<ResultatTache> {
  if (!isRowId(id)) return { ok: false, erreur: "introuvable" };
  const { error } = await sb.from("admin_taches").delete().eq("id", id);
  return error ? echec(error) : { ok: true };
}

/** Prenom pour « Bonjour » : nom du profil, sinon le debut d'une adresse « prenom.nom@ », sinon rien. */
export function prenomDe(compte: string): string {
  const [debut, domaine] = compte.trim().split("@");
  const mot = domaine === undefined ? debut.split(/\s+/)[0] : /^\p{L}{2,}[.\-_]\p{L}/u.test(debut) ? debut.split(/[.\-_]/)[0] : "";
  return mot ? mot.charAt(0).toLocaleUpperCase("fr") + mot.slice(1) : "";
}
