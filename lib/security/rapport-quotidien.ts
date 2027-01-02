// Barriere IA (15 dec. 2026) : rapport du jour. Chaque matin (tache
// /api/cron/daily, 7 h a Luxembourg), un e-mail « Rapport du jour, MAPA
// Property » aux destinataires internes existants, et la meme page dans
// l'admin (historique de 30 jours, table rapports_quotidiens, SQL 56).
//
// REGLE : JAMAIS de donnee de client. Seulement des references (C-, B-, A-,
// KYC-, AL-), des nombres, des dates, des codes et des liens vers l'admin.
// Le rapport est verifie avant chaque envoi (rapportSansDonnee) : un texte
// qui ressemble a un e-mail, un telephone, un nom ou a la fiche piege
// bloque l'envoi.
//
// Blocs, dans cet ordre : Securite, IA, KYC et conformite, Sauvegardes,
// Site. Chaque ligne a un etat vert, orange ou rouge ; le bloc prend le
// pire etat de ses lignes, le rapport le pire etat de ses blocs.
// Serveur seulement.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseService } from "@/lib/supabase-service";
import { derniersControlesFuite, type DernierControle } from "@/lib/security/controle-fuite";
import { contientPiege } from "@/lib/security/piege";
import { loadClaudeBudget } from "@/lib/claude/usage";
import { toutesPages } from "@/lib/crm/pages";
import { ADMIN_LOCALE, luxembourgIsoDate } from "@/lib/datetime";
import { formatDecimal } from "@/lib/format/numbers";
import { baseSite } from "@/lib/email/adresse-site";
import { escapeHtml } from "@/lib/email/layout";
import { chargerListeDossiers, rappelsDossiers, aujourdhuiLux, ajouterJours, TOTAL_PARTIES } from "@/lib/conformite/ecrans/dossier";
import { PARTIES_DOSSIER } from "@/lib/conformite/listes";
import { isMissingRelation } from "@/lib/pilotage/controle-core";
import { loadBackupStatus } from "@/lib/pilotage/site-facts";

export type Etat = "vert" | "orange" | "rouge";
export type CleBloc = "securite" | "ia" | "kyc" | "sauvegardes" | "site" | "emails";
/** Valeurs d'une ligne : nombres, dates (AAAA-MM-JJ), references et codes. */
export type Valeurs = Record<string, number | string | null>;
export type LigneRapport = { cle: string; etat: Etat; valeurs: Valeurs; lien: string; refs?: string[] };
export type BlocRapport = { cle: CleBloc; etat: Etat; lignes: LigneRapport[] };
export type Rapport = { jour: string; genere_le: string; etat: Etat; blocs: BlocRapport[] };

export const JOURS_HISTORIQUE = 30;
export const JOURS_RAPPEL_COPIE = 31;
/** Au-dela, un resultat vert ne prouve plus rien : la ligne devient orange (I148). */
export const HEURES_CONTROLE_FUITE = 36; // controle de chaque jour
export const JOURS_CONTROLE_SITE = 31; // controle lance a la main
const tropAncien = (date: string | null | undefined, heures: number, now: Date) => !date || !(now.getTime() - new Date(date).getTime() <= heures * 3_600_000);
const ORDRE: Etat[] = ["vert", "orange", "rouge"];
export const pire = (etats: Etat[]): Etat => etats.reduce<Etat>((a, b) => (ORDRE.indexOf(b) > ORDRE.indexOf(a) ? b : a), "vert");

// ---------------------------------------------------------------------------
// Lectures (chacune isolee : une table absente donne une ligne orange)
// ---------------------------------------------------------------------------

type Compte = number | null;
async function compter(q: PromiseLike<{ count: number | null; error: unknown }>): Promise<Compte> {
  try {
    const { count, error } = await q;
    return error ? null : (count ?? 0);
  } catch {
    return null;
  }
}

const REF = /^(C|B|A|KYC|AL)-\d{4}-\d{3,}$/;
const refsSures = (xs: unknown[]): string[] => xs.map((x) => String(x ?? "")).filter((x) => REF.test(x));

async function blocSecurite(svc: SupabaseClient, depuis: string, controles: DernierControle[], now: Date): Promise<BlocRapport> {
  const head = { count: "exact" as const, head: true };
  const [rouges, oranges, nouveauxAppareils, echecs, exportsN, inhabituels, piegeEvts] = await Promise.all([
    compter(svc.from("securite_evenements").select("id", head).eq("gravite", "rouge").gte("cree_le", depuis)),
    compter(svc.from("securite_evenements").select("id", head).eq("gravite", "orange").gte("cree_le", depuis)),
    compter(svc.from("admin_connections").select("id", head).eq("new_device", true).gte("created_at", depuis)),
    compter(svc.from("admin_auth_log").select("id", head).eq("success", false).gte("created_at", depuis)),
    compter(svc.from("security_journal").select("id", head).eq("action", "export").gte("created_at", depuis)),
    compter(svc.from("securite_evenements").select("id", head).eq("type", "export_inhabituel").gte("cree_le", depuis)),
    compter(svc.from("securite_evenements").select("id", head).like("type", "piege%").gte("cree_le", depuis)),
  ]);
  const etatDe = (c: string) => controles.find((x) => x.controle === c);
  const piege = etatDe("fiche_piege");
  const fuite = ["tables_publiques", "espace_conformite", "pages_publiques", "fichiers_sensibles"].map(etatDe);
  const cles = etatDe("cles_publiques");
  const etatControle = (x: DernierControle | undefined): Etat => pire([x?.etat ?? "orange", tropAncien(x?.fait_le, HEURES_CONTROLE_FUITE, now) ? "orange" : "vert"]);
  /** Nombre non lu : orange, jamais compte comme zero. */
  const siNonLu = (...n: Compte[]): Etat => (n.includes(null) ? "orange" : "vert");
  return {
    cle: "securite",
    etat: "vert",
    lignes: [
      { cle: "alertes", etat: rouges ? "rouge" : oranges ? "orange" : siNonLu(rouges, oranges), valeurs: { rouges, oranges }, lien: "/admin/securite#controle-fuite" },
      { cle: "connexions", etat: (nouveauxAppareils ?? 0) > 0 || (echecs ?? 0) >= 3 ? "orange" : siNonLu(nouveauxAppareils, echecs), valeurs: { nouveaux_appareils: nouveauxAppareils, echecs }, lien: "/admin/connexions" },
      { cle: "exports", etat: (inhabituels ?? 0) > 0 ? "rouge" : siNonLu(exportsN, inhabituels), valeurs: { exports: exportsN, inhabituels }, lien: "/admin/journal" },
      { cle: "fiche_piege", etat: (piegeEvts ?? 0) > 0 ? "rouge" : pire([etatControle(piege), siNonLu(piegeEvts)]), valeurs: { evenements: piegeEvts, controle: piege?.fait_le?.slice(0, 10) ?? null }, lien: "/admin/securite#controle-fuite" },
      { cle: "controle_fuite", etat: pire(fuite.map(etatControle)), valeurs: { rouges: fuite.filter((f) => f?.etat === "rouge").length, controle: fuite.map((f) => f?.fait_le ?? "").sort()[0]?.slice(0, 10) || null }, lien: "/admin/securite#controle-fuite" },
      { cle: "cles_code", etat: etatControle(cles), valeurs: { controle: cles?.fait_le?.slice(0, 10) ?? null }, lien: "/admin/securite#controle-fuite" },
    ],
  };
}

async function blocIA(svc: SupabaseClient, depuis: string, now: Date): Promise<BlocRapport> {
  const jour = luxembourgIsoDate(now);
  let appels: Compte = null;
  let jourUsd: number | null = null;
  let moisUsd: number | null = null;
  try {
    const debutMois = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 86_400_000).toISOString();
    const { data, error } = await toutesPages((de, a) => svc.from("claude_usage").select("created_at,cost_usd").gte("created_at", debutMois).order("id").range(de, a));
    if (!error) {
      const lignes = data as { created_at: string; cost_usd: number | string | null }[];
      const mois = jour.slice(0, 7);
      const duJour = lignes.filter((l) => luxembourgIsoDate(l.created_at) === jour);
      appels = duJour.length;
      jourUsd = Math.round(duJour.reduce((s, l) => s + (Number(l.cost_usd) || 0), 0) * 100) / 100;
      moisUsd = Math.round(lignes.filter((l) => luxembourgIsoDate(l.created_at).startsWith(mois)).reduce((s, l) => s + (Number(l.cost_usd) || 0), 0) * 100) / 100;
    }
  } catch {
    appels = null;
  }
  const bloques = await compter(svc.from("securite_evenements").select("id", { count: "exact", head: true }).eq("type", "ia_bloquee").gte("cree_le", depuis));
  const budget = await loadClaudeBudget(svc).catch(() => ({ usd: 200, ready: false }));
  const ratio = moisUsd === null || !budget.usd ? null : moisUsd / budget.usd;
  return {
    cle: "ia",
    etat: "vert",
    lignes: [
      { cle: "appels", etat: appels === null ? "orange" : "vert", valeurs: { appels }, lien: "/admin/performance" },
      { cle: "bloques", etat: bloques === null ? "orange" : bloques ? "rouge" : "vert", valeurs: { bloques }, lien: "/admin/securite#controle-fuite" },
      { cle: "cout", etat: ratio === null ? "orange" : ratio >= 1 ? "rouge" : ratio >= 0.8 ? "orange" : "vert", valeurs: { jour: jourUsd, mois: moisUsd, budget: budget.usd }, lien: "/admin/performance" },
    ],
  };
}

async function blocKyc(svc: SupabaseClient, depuis: string, now: Date): Promise<BlocRapport> {
  const aujourdhui = aujourdhuiLux(now);
  const lien = "/admin/conformite/dossiers";
  // Dossiers a finir : etats des parties A a H (codes en clair, rien a dechiffrer).
  let aFinir: { ref: string; manque: string }[] | null = null;
  try {
    const cols = PARTIES_DOSSIER.map((p) => p.colonne).join(",");
    const { data, error } = await toutesPages((de, a) => svc.from("kyc_dossiers").select(`reference,${cols}`).order("reference").range(de, a));
    if (!error) {
      aFinir = data
        .map((d) => ({ ref: String(d.reference ?? ""), manque: PARTIES_DOSSIER.filter((p) => d[p.colonne] !== "fait" && d[p.colonne] !== "sans_objet").map((p) => p.lettre).join(" ") }))
        .filter((d) => REF.test(d.ref) && d.manque && d.manque.split(" ").length <= TOTAL_PARTIES);
    }
  } catch {
    aFinir = null;
  }
  // Rappels de la liste des dossiers (memes regles que l'ecran) : seulement references et dates.
  let rappels: ReturnType<typeof rappelsDossiers> | null = null;
  try {
    const { lignes } = await chargerListeDossiers(svc);
    rappels = rappelsDossiers(lignes, aujourdhui);
  } catch {
    rappels = null;
  }
  const expirations = rappels?.filter((r) => r.type === "expiration") ?? [];
  const revues = rappels?.filter((r) => r.type === "revue") ?? [];
  const filtrages = rappels?.filter((r) => r.type === "filtrage") ?? [];
  const aEffacer = rappels?.filter((r) => r.type === "conservation") ?? [];
  // Listes de sanctions : derniere version telechargee et resultat de la tache du jour.
  let listes: { liste: string; telecharge_le: string; nb_entrees: number }[] | null = null;
  try {
    const { data, error } = await svc.from("sanctions_listes").select("liste,telecharge_le,nb_entrees").eq("active", true).limit(10);
    listes = error ? null : ((data ?? []) as { liste: string; telecharge_le: string; nb_entrees: number }[]);
  } catch {
    listes = null;
  }
  let sanctionsOk: boolean | null = null;
  try {
    const { data } = await svc.from("cron_runs").select("task,ok,created_at").like("task", "sanctions_%").gte("created_at", depuis).order("created_at", { ascending: false }).limit(10);
    const runs = (data ?? []) as { task: string; ok: boolean }[];
    sanctionsOk = runs.length ? runs.every((r) => r.ok) : null;
  } catch {
    sanctionsOk = null;
  }
  const nouvelles = listes?.filter((l) => l.telecharge_le >= depuis).length ?? null;
  let alertesOuvertes: string[] | null = null;
  try {
    const { data, error } = await svc.from("kyc_alertes").select("reference").eq("statut", "ouverte").limit(200);
    alertesOuvertes = error ? null : refsSures(((data ?? []) as { reference: string }[]).map((a) => a.reference));
  } catch {
    alertesOuvertes = null;
  }
  const ue = listes?.find((l) => l.liste === "ue");
  const onu = listes?.find((l) => l.liste === "onu");
  return {
    cle: "kyc",
    etat: "vert",
    lignes: [
      { cle: "a_finir", etat: aFinir === null ? "orange" : aFinir.length ? "orange" : "vert", valeurs: { nombre: aFinir?.length ?? null }, lien: `${lien}?filtre=incomplets`, refs: (aFinir ?? []).slice(0, 20).map((d) => `${d.ref} : ${d.manque}`) },
      { cle: "expirations", etat: rappels === null ? "orange" : expirations.some((r) => r.date <= aujourdhui) ? "rouge" : expirations.length ? "orange" : "vert", valeurs: { nombre: rappels === null ? null : expirations.length }, lien, refs: expirations.slice(0, 20).map((r) => `${r.dossier} : ${r.date}`) },
      { cle: "revues", etat: rappels === null ? "orange" : revues.some((r) => r.date <= aujourdhui) ? "rouge" : revues.length ? "orange" : "vert", valeurs: { nombre: rappels === null ? null : revues.length }, lien: `${lien}?filtre=revue`, refs: revues.slice(0, 20).map((r) => `${r.dossier} : ${r.date}`) },
      { cle: "avant_acte", etat: rappels === null ? "orange" : filtrages.length ? "orange" : "vert", valeurs: { nombre: rappels === null ? null : filtrages.length }, lien: `${lien}?filtre=sans_filtrage`, refs: filtrages.slice(0, 20).map((r) => `${r.dossier} : ${r.source}`) },
      { cle: "a_effacer", etat: rappels === null || aEffacer.length ? "orange" : "vert", valeurs: { nombre: rappels === null ? null : aEffacer.length }, lien: `${lien}?filtre=a_effacer`, refs: aEffacer.slice(0, 20).map((r) => `${r.dossier} : ${r.date}`) },
      { cle: "sanctions", etat: listes === null || sanctionsOk === null ? "orange" : sanctionsOk ? "vert" : "rouge", valeurs: { nouvelles, ue: ue?.telecharge_le?.slice(0, 10) ?? null, onu: onu?.telecharge_le?.slice(0, 10) ?? null, filtrage: sanctionsOk === null ? null : sanctionsOk ? "ok" : "echec" }, lien: "/admin/conformite" },
      { cle: "alertes_internes", etat: alertesOuvertes === null ? "orange" : alertesOuvertes.length ? "orange" : "vert", valeurs: { nombre: alertesOuvertes?.length ?? null }, lien: "/admin/conformite/alertes", refs: (alertesOuvertes ?? []).slice(0, 20) },
    ],
  };
}

async function blocSauvegardes(svc: SupabaseClient, now: Date): Promise<BlocRapport> {
  const s = await loadBackupStatus().catch(() => ({ status: "error" as const, code: "lecture" }));
  const sauvegarde: LigneRapport =
    s.status === "ok" || s.status === "late"
      ? { cle: "sauvegarde", etat: s.status === "ok" ? "vert" : "rouge", valeurs: { date: s.lastAt.slice(0, 10), taille_mo: s.sizeBytes === null ? null : Math.round((s.sizeBytes / 1_048_576) * 10) / 10, etat: s.status }, lien: "/admin/sante" }
      : { cle: "sauvegarde", etat: s.status === "not_configured" ? "orange" : "rouge", valeurs: { date: null, taille_mo: null, etat: s.status }, lien: "/admin/sante" };
  let derniere: string | null = null;
  let lue = true;
  try {
    const { data, error } = await svc.from("kyc_copies_hors_ligne").select("faite_le").order("faite_le", { ascending: false }).limit(1);
    if (error) lue = false;
    derniere = ((data ?? []) as { faite_le: string }[])[0]?.faite_le ?? null;
  } catch {
    lue = false;
  }
  const jours = derniere ? Math.floor((now.getTime() - new Date(derniere).getTime()) / 86_400_000) : null;
  return {
    cle: "sauvegardes",
    etat: "vert",
    lignes: [
      sauvegarde,
      { cle: "copie_hors_ligne", etat: !lue ? "orange" : jours === null || jours > JOURS_RAPPEL_COPIE ? "orange" : "vert", valeurs: { date: derniere?.slice(0, 10) ?? null, jours, rappel: jours === null || jours > JOURS_RAPPEL_COPIE ? 1 : 0 }, lien: "/admin/securite#controle-fuite" },
    ],
  };
}

async function blocSite(svc: SupabaseClient, now: Date): Promise<BlocRapport> {
  const ligne = async (kind: "site" | "google"): Promise<LigneRapport> => {
    try {
      const { data, error } = await svc.from("controle_runs").select("state,finished_at,counters").eq("kind", kind).eq("state", "done").order("started_at", { ascending: false }).limit(1);
      const r = ((data ?? []) as { finished_at: string | null; counters: Record<string, number> | null }[])[0];
      if (error || !r) return { cle: `controle_${kind}`, etat: "orange", valeurs: { date: null, a_corriger: null }, lien: "/admin/controle-google" };
      const aCorriger = Number(r.counters?.aCorriger ?? 0);
      return { cle: `controle_${kind}`, etat: aCorriger || tropAncien(r.finished_at, JOURS_CONTROLE_SITE * 24, now) ? "orange" : "vert", valeurs: { date: r.finished_at?.slice(0, 10) ?? null, a_corriger: aCorriger }, lien: "/admin/controle-google" };
    } catch {
      return { cle: `controle_${kind}`, etat: "orange", valeurs: { date: null, a_corriger: null }, lien: "/admin/controle-google" };
    }
  };
  return { cle: "site", etat: "vert", lignes: [await ligne("site"), await ligne("google")] };
}

/**
 * E-mails clients (16 dec. 2026) : brouillons des fetes (prepares ici, a
 * leur date ; rien ne part sans le clic de Julien) et biens publies dont
 * des contacts correspondent. Nombres, references de biens et liens
 * seulement. Lecture ratee ou SQL 60 absent : « non disponible », en orange.
 */
async function blocEmails(svc: SupabaseClient, now: Date): Promise<BlocRapport> {
  const lignes: LigneRapport[] = [];
  try {
    const { preparerFetes } = await import("@/lib/email/campagnes");
    const f = await preparerFetes(svc, now);
    // La liste s'arrete a dix brouillons : le nombre exact est compte ici.
    const n = f.sql60 && !f.illisible ? await compter(svc.from("email_envois").select("id", { count: "exact", head: true }).eq("origine", "fete").eq("statut", "brouillon")) : null;
    lignes.push({ cle: "fetes_brouillon", etat: n === 0 ? "vert" : "orange", valeurs: { nombre: n }, lien: "/admin/emails" });
  } catch {
    lignes.push({ cle: "fetes_brouillon", etat: "orange", valeurs: { nombre: null }, lien: "/admin/emails" });
  }
  try {
    const { biensPubliesAvecContacts } = await import("@/lib/crm/croisements");
    const b = await biensPubliesAvecContacts(svc, now);
    // Journal, contacts ou bien illisible : le nombre n'est pas sur, il n'est pas donne.
    const lu = b.disponible && !b.erreur;
    lignes.push({ cle: "biens_contacts", etat: b.biens.length || !lu ? "orange" : "vert", valeurs: { biens: lu ? b.biens.length : null, contacts: lu ? b.contacts : null }, lien: "/admin/properties", refs: b.biens.slice(0, 20) });
  } catch {
    lignes.push({ cle: "biens_contacts", etat: "orange", valeurs: { biens: null, contacts: null }, lien: "/admin/properties" });
  }
  return { cle: "emails", etat: "vert", lignes };
}

/** Rapport complet du jour (Luxembourg). Seulement des references, des nombres et des liens. */
export async function construireRapport(svc: SupabaseClient = supabaseService(), now = new Date()): Promise<Rapport> {
  const depuis = new Date(now.getTime() - 86_400_000).toISOString();
  const { controles } = await derniersControlesFuite(svc);
  const blocs = [
    await blocSecurite(svc, depuis, controles, now),
    await blocIA(svc, depuis, now),
    await blocKyc(svc, depuis, now),
    await blocSauvegardes(svc, now),
    await blocSite(svc, now),
    await blocEmails(svc, now),
  ].map((b) => ({ ...b, etat: pire(b.lignes.map((l) => l.etat)) }));
  return { jour: aujourdhuiLux(now), genere_le: now.toISOString(), etat: pire(blocs.map((b) => b.etat)), blocs };
}

// ---------------------------------------------------------------------------
// Verification : aucune donnee de client
// ---------------------------------------------------------------------------

const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/;
const CODE = /^[a-z0-9_]{1,40}$/;
const REF_LIGNE = /^(C|B|A|KYC|AL)-\d{4}-\d{3,}( : ([A-H]( [A-H])*|\d{4}-\d{2}-\d{2}|[a-z_]{1,40}))?$/;

/**
 * Vrai si le rapport ne contient que des references, des nombres, des
 * dates, des codes et des liens de l'admin (jamais un nom, un e-mail, un
 * telephone, une adresse ni la fiche piege). Fonction pure.
 */
export function rapportSansDonnee(r: Rapport): boolean {
  if (contientPiege(JSON.stringify(r), { reference: true })) return false;
  if (/@/.test(JSON.stringify(r))) return false;
  for (const b of r.blocs) {
    for (const l of b.lignes) {
      if (!CODE.test(l.cle) || !/^\/admin\/[a-z0-9/_?=#-]*$/.test(l.lien)) return false;
      for (const [k, v] of Object.entries(l.valeurs)) {
        if (!CODE.test(k)) return false;
        if (v === null || typeof v === "number") continue;
        if (!(DATE.test(v) || CODE.test(v))) return false;
      }
      for (const ref of l.refs ?? []) if (!REF_LIGNE.test(ref)) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Enregistrement, historique
// ---------------------------------------------------------------------------

export async function enregistrerRapport(svc: SupabaseClient, r: Rapport, envoyeLe: string | null): Promise<boolean> {
  try {
    const { error } = await svc.from("rapports_quotidiens").upsert({ jour: r.jour, etat: r.etat, contenu: r, envoye_le: envoyeLe }, { onConflict: "jour" });
    if (error) console.warn("[rapport] non enregistre", { code: error.code });
    return !error;
  } catch {
    return false;
  }
}

export type RapportEnregistre = { jour: string; etat: Etat; contenu: Rapport; envoye_le: string | null };

/** `illisible` : la lecture a echoue, alors que la table existe (SQL 56 deja lance). */
export async function chargerHistorique(svc: SupabaseClient = supabaseService(), now = new Date()): Promise<{ disponible: boolean; illisible: boolean; rapports: RapportEnregistre[] }> {
  const depuis = ajouterJours(aujourdhuiLux(now), -JOURS_HISTORIQUE);
  const { data, error } = await svc.from("rapports_quotidiens").select("jour,etat,contenu,envoye_le").gte("jour", depuis).order("jour", { ascending: false }).limit(JOURS_HISTORIQUE + 1);
  if (error) {
    const illisible = !isMissingRelation(error.code);
    if (illisible) console.error("[rapport] historique illisible", { code: error.code });
    return { disponible: false, illisible, rapports: [] };
  }
  return { disponible: true, illisible: false, rapports: (data ?? []) as RapportEnregistre[] };
}

// ---------------------------------------------------------------------------
// Affichage (e-mail et page de l'admin, memes textes next-intl)
// ---------------------------------------------------------------------------

/** Traduction (namespace admin_rapport). */
export type Traduire = (cle: string, valeurs?: Record<string, string>) => string;
export type LigneAffichee = { cle: string; etat: Etat; texte: string; refs: string[]; lien: string; rappel: string | null };
export type BlocAffiche = { cle: CleBloc; etat: Etat; titre: string; lignes: LigneAffichee[] };
export type RapportAffiche = { titre: string; date: string; etat: Etat; rien: string | null; blocs: BlocAffiche[] };

const CODES_TRADUITS = new Set(["ok", "echec", "late", "none", "error", "not_configured"]);
const MAX_REFS = 20;

/** AAAA-MM-JJ -> JJ/MM/AAAA. */
export function dateRapport(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function valeurAffichee(v: number | string | null, t: Traduire): string {
  if (v === null) return t("nd");
  if (typeof v === "number") return formatDecimal(v, ADMIN_LOCALE);
  if (DATE.test(v)) return dateRapport(v);
  if (CODES_TRADUITS.has(v)) return t(`v_${v}`);
  return v;
}

export function afficherRapport(r: Rapport, t: Traduire): RapportAffiche {
  return {
    titre: t("titre"),
    date: dateRapport(r.jour),
    etat: r.etat,
    rien: r.etat === "vert" ? t("rien") : null,
    blocs: r.blocs.map((b) => ({
      cle: b.cle,
      etat: b.etat,
      titre: t(`bloc_${b.cle}`),
      lignes: b.lignes.map((l) => ({
        cle: l.cle,
        etat: l.etat,
        texte: t(`l_${l.cle}`, Object.fromEntries(Object.entries(l.valeurs).map(([k, v]) => [k, valeurAffichee(v, t)]))),
        refs: (l.refs ?? []).slice(0, MAX_REFS).map((x) => x.replace(/\d{4}-\d{2}-\d{2}/g, dateRapport)),
        lien: l.lien,
        rappel: l.cle === "copie_hors_ligne" && l.valeurs.rappel === 1 ? t("rappel_copie") : null,
      })),
    })),
  };
}

// Couleurs vives de l'e-mail (pastilles d'etat) : HTML d'e-mail seulement,
// les messageries ignorent les feuilles de style.
const COULEUR_EMAIL: Record<Etat, string> = { vert: "#16A34A", orange: "#EA580C", rouge: "#DC2626" };
const echapper = escapeHtml;

/** Texte et HTML du corps de l'e-mail (sans salutation ni signature : ajoutees par emailClient). */
export function corpsEmailRapport(a: RapportAffiche, t: Traduire, base = baseSite()): { texte: string; html: string } {
  const etat = (e: Etat) => t(`etat_${e}`);
  const texte: string[] = [t("intro", { date: a.date }), ""];
  if (a.rien) texte.push(a.rien, "");
  const pastille = (e: Etat) =>
    `<span style="display:inline-block;min-width:92px;padding:3px 10px;border-radius:999px;background:${COULEUR_EMAIL[e]};color:#FFFFFF;font-size:12px;font-weight:bold;text-align:center">${echapper(etat(e))}</span>`;
  let html = `<p style="margin:0 0 16px 0">${echapper(t("intro", { date: a.date }))}</p>`;
  if (a.rien) html += `<p style="margin:0 0 20px 0;padding:12px 14px;border-radius:8px;background:${COULEUR_EMAIL.vert};color:#FFFFFF;font-weight:bold">${echapper(a.rien)}</p>`;
  for (const b of a.blocs) {
    texte.push(`${b.titre.toUpperCase()} : ${etat(b.etat)}`);
    html += `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px 0;border-collapse:collapse;border:1px solid #E3E1DA;border-left:6px solid ${COULEUR_EMAIL[b.etat]}">`;
    html += `<tr><td style="padding:10px 12px;font-size:16px;font-weight:bold">${echapper(b.titre)}</td><td style="padding:10px 12px;text-align:right">${pastille(b.etat)}</td></tr>`;
    for (const l of b.lignes) {
      const lien = `${base}${l.lien}`;
      texte.push(`- [${etat(l.etat)}] ${l.texte}`);
      for (const ref of l.refs) texte.push(`    ${ref}`);
      if (l.rappel) texte.push(`    ${l.rappel}`);
      texte.push(`    ${lien}`);
      const refs = l.refs.length ? `<div style="margin-top:4px;font-family:Menlo,Consolas,monospace;font-size:12px;color:#444444">${l.refs.map(echapper).join("<br>")}</div>` : "";
      const rappel = l.rappel ? `<div style="margin-top:4px;font-weight:bold;color:${COULEUR_EMAIL.orange}">${echapper(l.rappel)}</div>` : "";
      html += `<tr><td style="padding:8px 12px;border-top:1px solid #E3E1DA;font-size:14px;line-height:1.5"><span style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${COULEUR_EMAIL[l.etat]};margin-right:8px"></span>${echapper(l.texte)}${refs}${rappel}</td>`;
      html += `<td style="padding:8px 12px;border-top:1px solid #E3E1DA;text-align:right;font-size:13px;white-space:nowrap"><a href="${echapper(lien)}" style="color:#000000;text-decoration:underline">${echapper(t("ouvrir"))}</a></td></tr>`;
    }
    html += "</table>";
    texte.push("");
  }
  return { texte: texte.join("\n").trim(), html };
}

// ---------------------------------------------------------------------------
// Tache du matin
// ---------------------------------------------------------------------------

async function traducteur(): Promise<Traduire> {
  const { getTranslations } = await import("next-intl/server");
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_rapport" });
  return (cle, valeurs) => t(cle as never, valeurs as never);
}

/**
 * Etape « rapport_du_jour » de /api/cron/daily : construit, verifie,
 * enregistre et envoie le rapport (une seule fois par jour de Luxembourg ;
 * un second passage met seulement le contenu a jour).
 */
export async function envoyerRapportDuJour(now = new Date(), deps: { svc?: SupabaseClient; t?: Traduire } = {}): Promise<{ ok: boolean; detail: string }> {
  const svc = deps.svc ?? supabaseService();
  const r = await construireRapport(svc, now);
  if (!rapportSansDonnee(r)) {
    // Jamais envoye ni enregistre : une donnee de client y serait. Alerte
    // tout de suite (controle neutre du 15 dec. 2026 : pas de refus muet).
    const { sendAdminAlert } = await import("@/lib/pilotage/alerts");
    await sendAdminAlert("leak_detected", { leak_check: "t:leak_check_rapport_du_jour", leak_count: 1 });
    return { ok: false, detail: "rapport_refuse_donnee" };
  }
  let envoyeLe: string | null = null;
  try {
    const { data } = await svc.from("rapports_quotidiens").select("envoye_le").eq("jour", r.jour).maybeSingle();
    envoyeLe = (data as { envoye_le?: string | null } | null)?.envoye_le ?? null;
  } catch {
    envoyeLe = null;
  }
  if (envoyeLe) {
    await enregistrerRapport(svc, r, envoyeLe);
    return { ok: true, detail: `deja_envoye etat=${r.etat}` };
  }
  const t = deps.t ?? (await traducteur());
  const a = afficherRapport(r, t);
  const corps = corpsEmailRapport(a, t);
  const { emailClient } = await import("@/lib/email/layout");
  const { sendMail, INTERNAL_NOTIFICATION_RECIPIENTS } = await import("@/lib/email/smtp");
  const m = emailClient({ corps: corps.texte, corpsHtmlPret: corps.html });
  const res = await sendMail({ to: INTERNAL_NOTIFICATION_RECIPIENTS, subject: t("sujet", { date: a.date }), text: m.text, html: m.html, kind: "daily_report" });
  const enregistre = await enregistrerRapport(svc, r, res.ok ? now.toISOString() : null);
  return { ok: res.ok, detail: `etat=${r.etat} envoi=${res.ok ? "ok" : (res.error ?? "echec")} enregistre=${enregistre ? "oui" : "non"}` };
}
