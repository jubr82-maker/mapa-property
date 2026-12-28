// Suivi des alertes de securite (25 dec. 2026, SQL 63) : une anomalie ouvre
// une alerte, notifiee tout de suite puis toutes les 10 minutes tant qu'elle
// n'est pas marquee « Vu » ; sans reponse au bout d'une heure, elle part aussi
// chez le relais (MAPA_ALERTE_RELAIS_EMAIL). La repetition est lancee par Supabase (SQL 64),
// qui appelle /api/cron/alertes. Aucune donnee de client : type, codes et
// nombres. Sans le SQL 63 : seuls les e-mails d'alerte partent, comme avant.
import { getTranslations } from "next-intl/server";
import { TACHE_FICHIERS } from "@/lib/backup/fichiers";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { sendMail } from "@/lib/email/smtp";
import { sendAdminAlert, type AdminAlertKind } from "@/lib/pilotage/alerts";
import { notifier } from "@/lib/push/envoi";
import { detailSur } from "@/lib/security/alertes-securite";
import { maskPii } from "@/lib/security/mask-pii";
import { supabaseService } from "@/lib/supabase-service";

/** Alertes suivies sur le telephone. Les autres (export normal, passkey ajoutee...) restent en e-mail seulement. */
export const ALERTES_SUIVIES = ["leak_detected", "export_unusual", "mass_access", "login_burst", "new_device", "trap_touched", "ai_blocked", "backup_failed", "daily_missing"] as const satisfies readonly AdminAlertKind[];
export type TypeAlerte = (typeof ALERTES_SUIVIES)[number] | "essai";
export const estSuivie = (k: string): k is TypeAlerte => (ALERTES_SUIVIES as readonly string[]).includes(k);

export const PAGE_ALERTES = "/admin/alertes-securite";
const MIN = 60_000;
/** Un peu moins de 10 minutes : la tache planifiee ne tombe pas a la seconde pres. */
const REPETITION_MS = 9 * MIN;
export const RELAIS_MS = 60 * MIN;
/** Les taches de Vercel Hobby partent a n'importe quel moment de l'heure prevue. */
export const TACHE_ABSENTE_MS = 26 * 60 * MIN;

export type Alerte = {
  id: string; type: TypeAlerte; ouverte_le: string; detail: Record<string, string | number | boolean | null>; occurrences: number;
  derniere_notification_le: string | null; notifications: number;
  relais_le: string | null; relais_mode: string | null;
  vu_le: string | null; vu_par: string | null; resolu_le: string | null; resolu_par: string | null; note: string | null;
};
const COLONNES = "id,type,ouverte_le,detail,occurrences,derniere_notification_le,notifications,relais_le,relais_mode,vu_le,vu_par,resolu_le,resolu_par,note";

export const relaisEmail = (): string | null => {
  const v = process.env.MAPA_ALERTE_RELAIS_EMAIL?.trim();
  return v && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v) ? v : null;
};
const sauf = () => ({ sauf: relaisEmail() ?? undefined });

export type Ouverture = { id: string | null; appareils: number };

/**
 * Ouvre une alerte et notifie. Meme type deja ouvert et non vu : l'alerte
 * compte une occurrence de plus, et sonne de nouveau si la derniere
 * notification date de 9 minutes ou plus (les rappels marchent ainsi meme
 * avant le SQL 64). Une alerte d'essai sonne a chaque essai. Retourne
 * l'identifiant (null : SQL 63 absent) et le nombre d'appareils atteints.
 * Jamais d'exception.
 */
export async function ouvrirAlerteDetail(type: TypeAlerte, faits: Record<string, unknown> = {}, now = new Date()): Promise<Ouverture> {
  try {
    const svc = supabaseService();
    const detail = detailSur(Object.fromEntries(Object.entries(faits).map(([k, v]) => [k, typeof v === "string" ? v.replace(/^t:/, "") : v])));
    type EnCours = { id: string; occurrences: number; notifications: number; derniere_notification_le: string | null };
    const enCours = async () => {
      const { data, error } = await svc.from("securite_alertes").select("id,occurrences,notifications,derniere_notification_le").eq("type", type).is("vu_le", null).limit(1);
      if (error) return undefined;
      return ((data ?? []) as EnCours[])[0] ?? null;
    };
    const sonner = (id: string) => notifier("securite", `${PAGE_ALERTES}/${id}`, sauf());
    const plusUne = async (a: EnCours): Promise<Ouverture> => {
      const due = type === "essai" || !a.derniere_notification_le || now.getTime() - Date.parse(a.derniere_notification_le) >= REPETITION_MS;
      if (!due) {
        await svc.from("securite_alertes").update({ occurrences: a.occurrences + 1, detail }).eq("id", a.id);
        return { id: a.id, appareils: 0 };
      }
      // Reservee par le numero de rappel : deux ouvertures simultanees ne sonnent qu'une fois.
      const { data } = await svc.from("securite_alertes").update({ occurrences: a.occurrences + 1, detail, notifications: a.notifications + 1, derniere_notification_le: now.toISOString() }).eq("id", a.id).eq("notifications", a.notifications).select("id");
      return { id: a.id, appareils: (data ?? []).length ? await sonner(a.id) : 0 };
    };
    const deja = await enCours();
    if (deja === undefined) return { id: null, appareils: 0 };
    if (deja) return await plusUne(deja);
    const iso = now.toISOString();
    const { data, error } = await svc.from("securite_alertes").insert({ type, detail, ouverte_le: iso, occurrences: 1, notifications: 1, derniere_notification_le: iso, vu_le: null, relais_le: null }).select("id").single();
    if (error || !data) {
      // Deux anomalies au meme instant : l'index unique n'en garde qu'une.
      const autre = error?.code === "23505" ? await enCours() : null;
      return autre ? await plusUne(autre) : { id: null, appareils: 0 };
    }
    const id = String((data as { id: string }).id);
    return { id, appareils: await sonner(id) };
  } catch {
    console.warn("[alertes] ouverture impossible", { type });
    return { id: null, appareils: 0 };
  }
}

/** Comme ouvrirAlerteDetail, identifiant seulement (null : SQL 63 absent). */
export async function ouvrirAlerte(type: TypeAlerte, faits: Record<string, unknown> = {}, now = new Date()): Promise<string | null> {
  return (await ouvrirAlerteDetail(type, faits, now)).id;
}

/** Derniere alerte de ce type ouverte apres `depuis` ? (undefined : base illisible) */
async function dejaSignalee(type: TypeAlerte, depuis: string): Promise<boolean | undefined> {
  const { data, error } = await supabaseService().from("securite_alertes").select("id").eq("type", type).gte("ouverte_le", depuis).limit(1);
  return error ? undefined : (data ?? []).length > 0;
}

/** Sauvegarde en echec ou absente, controle quotidien qui n'a pas tourne. */
async function surveillerTaches(now: Date): Promise<string[]> {
  const ouvertes: string[] = [];
  const derniere = async (tache: string) => {
    const { data, error } = await supabaseService().from("cron_runs").select("created_at,ok,detail").eq("task", tache).order("created_at", { ascending: false }).limit(1);
    return error ? undefined : ((data ?? []) as { created_at: string; ok: boolean; detail: string | null }[])[0] ?? null;
  };
  const verifier = async (type: "backup_failed" | "daily_missing", tache: string, enEchec: (r: { ok: boolean; detail: string | null }) => boolean, dejaTournee = false) => {
    const r = await derniere(tache);
    if (r === undefined || (dejaTournee && !r)) return;
    const absente = !r || now.getTime() - Date.parse(r.created_at) > TACHE_ABSENTE_MS;
    if (!absente && !enEchec(r)) return;
    // Un seul signalement par echec, ou par jour d'absence.
    const depuis = absente ? new Date(now.getTime() - 24 * 60 * MIN).toISOString() : r!.created_at;
    if ((await dejaSignalee(type, depuis)) !== false) return;
    if (await ouvrirAlerte(type, { tache, raison: absente ? "absente" : "echec" }, now)) {
      ouvertes.push(type);
      await sendAdminAlert(type, {}, { suivie: true });
    }
  };
  await verifier("backup_failed", "backup", (r) => !r.ok);
  // Copie des fichiers (28 dec. 2026) : surveillee des sa premiere nuit, pas avant.
  await verifier("backup_failed", TACHE_FICHIERS, (r) => !r.ok, true);
  // Le controle de fuite note « ok » ou « rouge » quand il a tourne (une fuite a deja sa propre alerte) ; autre chose : il s'est arrete.
  await verifier("daily_missing", "controle_fuite", (r) => !r.ok && !String(r.detail ?? "").startsWith("rouge"));
  return ouvertes;
}

async function relayer(a: Alerte, envoyer: typeof sendMail): Promise<"notification" | "email" | null> {
  const email = relaisEmail();
  if (!email) return null;
  if ((await notifier("securite", `${PAGE_ALERTES}/${a.id}`, { seulement: email })) > 0) return "notification";
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_alertes_secu" });
  const corps = [t("relais_corps_1"), "", t("relais_corps_2"), "", t("relais_corps_3")].join("\n");
  const r = await envoyer({ to: [email], subject: t("relais_objet"), text: corps, corpsClient: corps, kind: "security_alert" });
  return r.ok ? "email" : null;
}

/** Passage de la tache planifiee : surveille, repete, relaie. */
export async function traiterAlertes(now = new Date(), envoyer: typeof sendMail = sendMail): Promise<{ disponible: boolean; ouvertes: string[]; rappels: number; relais: number }> {
  const svc = supabaseService();
  const bilan = { disponible: true, ouvertes: [] as string[], rappels: 0, relais: 0 };
  const lire = async () => {
    const { data, error } = await svc.from("securite_alertes").select(COLONNES).is("vu_le", null).order("ouverte_le", { ascending: true }).limit(50);
    return error ? null : ((data ?? []) as Alerte[]);
  };
  if (!(await lire())) return { ...bilan, disponible: false };
  bilan.ouvertes = await surveillerTaches(now);
  const aRappeler: Alerte[] = [];
  for (const a of (await lire()) ?? []) {
    const age = now.getTime() - Date.parse(a.ouverte_le);
    // Une alerte d'essai s'arrete seule au bout d'une heure et ne derange pas le relais.
    if (a.type === "essai" && age >= RELAIS_MS) continue;
    if (!a.derniere_notification_le || now.getTime() - Date.parse(a.derniere_notification_le) >= REPETITION_MS) {
      // Reservee par le numero de rappel : deux passages simultanes n'en envoient qu'un.
      const { data } = await svc.from("securite_alertes").update({ derniere_notification_le: now.toISOString(), notifications: a.notifications + 1 }).eq("id", a.id).eq("notifications", a.notifications).is("vu_le", null).select("id");
      if ((data ?? []).length) aRappeler.push(a);
    }
    if (a.type !== "essai" && !a.relais_le && age >= RELAIS_MS) {
      const { data } = await svc.from("securite_alertes").update({ relais_le: now.toISOString() }).eq("id", a.id).is("relais_le", null).select("id");
      if (!(data ?? []).length) continue;
      const mode = await relayer(a, envoyer).catch(() => null);
      // Echec ou adresse absente : a refaire au prochain passage.
      await svc.from("securite_alertes").update(mode ? { relais_mode: mode } : { relais_le: null, relais_mode: "echec" }).eq("id", a.id);
      if (mode) bilan.relais += 1;
    }
  }
  if (aRappeler.length) {
    // Une seule notification par passage, meme avec plusieurs alertes.
    const lien = aRappeler.length === 1 ? `${PAGE_ALERTES}/${aRappeler[0].id}` : PAGE_ALERTES;
    const relayee = aRappeler.some((a) => a.relais_mode === "notification");
    bilan.rappels = await notifier("securite", lien, relayee ? {} : sauf());
  }
  return bilan;
}

export async function listerAlertes(limite = 60): Promise<{ disponible: boolean; alertes: Alerte[] }> {
  const { data, error } = await supabaseService().from("securite_alertes").select(COLONNES).order("ouverte_le", { ascending: false }).limit(limite);
  return { disponible: !error, alertes: (data ?? []) as Alerte[] };
}

export async function lireAlerte(id: string): Promise<Alerte | null> {
  const { data } = await supabaseService().from("securite_alertes").select(COLONNES).eq("id", id).limit(1);
  return ((data ?? []) as Alerte[])[0] ?? null;
}

/** « Vu » : qui et quand, une seule fois (le premier compte). */
export async function marquerVu(id: string, qui: string, now = new Date()): Promise<boolean> {
  const { error } = await supabaseService().from("securite_alertes").update({ vu_le: now.toISOString(), vu_par: qui }).eq("id", id).is("vu_le", null);
  return !error;
}

/** « Resolu » : courte note obligatoire ; coordonnees masquees par precaution. */
export async function marquerResolu(id: string, qui: string, note: string, now = new Date()): Promise<"ok" | "note" | "echec"> {
  const propre = maskPii(String(note ?? "")).replace(/\s+/g, " ").trim().slice(0, 300);
  if (propre.length < 3) return "note";
  await marquerVu(id, qui, now);
  const { error } = await supabaseService().from("securite_alertes").update({ resolu_le: now.toISOString(), resolu_par: qui, note: propre }).eq("id", id).is("resolu_le", null);
  return error ? "echec" : "ok";
}
