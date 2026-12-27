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
import { lireVisite, type Parcours } from "@/lib/estimation/tarifs-visite";
import { ajouterJours, type Lieu, type Modele } from "@/lib/reseaux/catalogue";
import { chargerPublications } from "@/lib/reseaux/publications";
import { chargerSemaine, expireLe, resultatANoter, type Etape, type PublicationSemaine } from "@/lib/reseaux/semaine";
import type { FormatPublication, LangueQuiz } from "@/lib/quiz/quiz";
import { decryptField, encryptField, isFieldCryptoConfigured } from "@/lib/security/field-crypto";
import { isRowId } from "@/lib/validators/input";

const CONTEXTE = { context: "admin_taches.libelle" };
/** Cle d'une tache automatique : genre et ligne, jamais un nom. Meme regle que le SQL 71. */
export const CLE_TACHE = /^(avis|affaire|kyc|publi|story):[A-Za-z0-9_-]{1,80}$/;

export type DetailTache =
  | { genre: "avis"; type: string; commune: string; statut: StatutAvis; parcours: Parcours | null; visite: "gratuite" | "payante" | "devis" | null }
  /** Demande sans projet de vente dont la visite est sur devis : fermee par « Devis envoye » dans la demande. */
  | { genre: "devis"; type: string; commune: string }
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

export async function chargerJournee(sb: SupabaseClient, maintenant = new Date()): Promise<Journee> {
  const jour = luxembourgIsoDate(maintenant);
  const debut = instantLux(jour).toISOString();
  const hier = instantLux(ajouterJours(jour, -1)).toISOString();
  const finDuJour = instantLux(ajouterJours(jour, 1)).toISOString();
  const compter = (table: string) => sb.from(table).select("id", { count: "exact", head: true });

  const [demandes, leads, avisRestants, avisFaits, nbAffaires, affaires, nbKyc, kyc, semaine, catalogue, quiz, main, coches] = await Promise.all([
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
  ]);

  const cochees = new Set(((coches.data ?? []) as { cle: string }[]).map((c) => c.cle));
  const taches: Tache[] = [];
  const ajouter = (cle: string, detail: DetailTache, href: string | null, echeance: string | null, fermee = false) => taches.push({ cle, detail, href, echeance, faite: fermee || (detail.genre !== "avis" && cochees.has(cle)), fermee });

  // Demande supprimee dans l'admin : son avis n'est plus a faire.
  const lus = [...((avisRestants.data ?? []) as LigneAvisJour[]), ...((avisFaits.data ?? []) as LigneAvisJour[])];
  // Raison et visite de chaque demande : aucun champ personnel n'est lu ici.
  const [demandesLues, surDevis] = await Promise.all([
    lus.length ? sb.from("estimation_requests").select("id,status,inputs").in("id", lus.map((a) => a.estimation_id)) : null,
    sb.from("estimation_requests").select("id,status,inputs").eq("inputs->>visiteSurDevis", "true").neq("status", "deleted").order("created_at", { ascending: true }).limit(100),
  ]);
  const parId = new Map(((demandesLues?.data ?? []) as LigneDemande[]).map((d) => [d.id, d]));
  const retirees = new Set([...parId.values()].filter((d) => d.status === "deleted").map((d) => d.id));
  const visiteDe = (id: string) => {
    const v = lireVisite(parId.get(id)?.inputs);
    return { parcours: v.parcours, visite: !v.demandee ? null : v.surDevis ? ("devis" as const) : v.parcours === "vente" ? ("gratuite" as const) : ("payante" as const) };
  };
  const avisDuJour = lus.filter((a) => !retirees.has(a.estimation_id));
  const aEnvoyer = avisDuJour.filter((a) => a.statut !== "envoye");
  for (const a of avisDuJour)
    ajouter(`avis:${a.estimation_id}`, { genre: "avis", type: a.avis?.type ?? "", commune: a.avis?.commune ?? "", statut: a.statut, ...visiteDe(a.estimation_id) }, `/admin/estimations/${a.estimation_id}`, a.echeance, a.statut === "envoye");
  const devis = ((surDevis.data ?? []) as LigneDemande[]).filter((d) => d.status !== "closed");
  const faits = devis.length ? await sb.from("estimation_visite_journal").select("estimation_id").eq("evenement", "devis_envoye").in("estimation_id", devis.map((d) => d.id)) : null;
  const devisFaits = new Set(((faits?.data ?? []) as { estimation_id: string }[]).map((l) => l.estimation_id));
  for (const d of devis.filter((x) => !devisFaits.has(x.id))) {
    const texte = (v: unknown) => (typeof v === "string" ? v : "");
    ajouter(`devis:${d.id}`, { genre: "devis", type: texte(d.inputs?.type), commune: texte(d.inputs?.commune) }, `/admin/estimations/${d.id}`, null);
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
    incomplete: [avisRestants, affaires, kyc, surDevis].some((x) => x.error) || !semaine.disponible,
  };
}

export type ResultatTache = { ok: true } | { ok: false; erreur: "texte" | "sql71" | "chiffrement" | "enregistrement" | "introuvable" | "avis" };
const echec = (error: { code?: string } | null): ResultatTache => ({ ok: false, erreur: sqlAbsent(error) ? "sql71" : "enregistrement" });

export async function cocherAutomatique(sb: SupabaseClient, cle: string, faite: boolean, maintenant = new Date()): Promise<ResultatTache> {
  if (!CLE_TACHE.test(cle)) return { ok: false, erreur: "introuvable" };
  // Un avis est fait quand il est envoye, jamais par une simple coche.
  if (cle.startsWith("avis:")) return { ok: false, erreur: "avis" };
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
