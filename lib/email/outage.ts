// Panne des e-mails (etape 0, dec. 2026). Le 25/11/2026, IONOS a refuse
// l'identifiant de la boite d'envoi (EAUTH) et personne n'a ete prevenu
// pendant 12 jours : l'alerte passait elle-meme par e-mail. Desormais la
// panne se lit dans le journal des envois (email_log) et s'affiche dans
// l'admin, sans dependre de l'e-mail.
//
// Fonctions pures, sans reseau : testees par scripts/test-etape0-emails.mts.

export type EmailLogEntry = {
  created_at: string;
  success: boolean;
  failure_reason: string | null;
  kind?: string | null;
  /** D'ou part l'envoi (SQL 46) : production, preview, local ; absent sur les anciennes lignes. */
  source?: string | null;
};

/** Nombre d'echecs consecutifs qui declenche l'alerte. */
export const OUTAGE_MIN_CONSECUTIVE = 2;
/** Un seul echec suffit s'il dure depuis plus de 24 h (aucun succes depuis). */
export const OUTAGE_MIN_HOURS = 24;

export type EmailOutage = {
  active: boolean;
  /** Premier echec de la serie en cours (ISO). */
  since: string | null;
  /** Code technique le plus recent (EAUTH, ETIMEDOUT...). */
  reason: string | null;
  /** Nombre d'echecs consecutifs depuis le dernier envoi reussi. */
  failures: number;
  /** Envoi isole note reussi pendant la panne (il n'y met pas fin), ISO. */
  isolatedSuccess: string | null;
};

const DAY_MS = 24 * 3_600_000;
const time = (iso: string) => new Date(iso).getTime();

/** Refus decides par le site pour un seul destinataire : la messagerie, elle, marche. */
const HORS_PANNE = new Set(["recipient_limit", "no_preferences_link", "preview"]);

/**
 * Journal utile, du plus ancien au plus recent (etape 1B, dec. 2026). Le
 * 07/12/2026, tous les envois echouaient depuis le 25/11 mais le bandeau ne
 * s'affichait pas : un seul envoi note "reussi" suffisait a declarer la panne
 * finie, meme suivi de nouveaux echecs, et meme s'il venait d'ailleurs que du
 * site en ligne. Desormais :
 *   - un envoi d'une preversion ou d'un essai local ne compte pas ;
 *   - un envoi reussi compte tout de suite s'il vient du site en ligne (le
 *     bouton "Envoyer un e-mail de test" de l'admin en fait partie) ;
 *   - un envoi reussi d'origine inconnue (anciennes lignes) ne compte que s'il
 *     est confirme : un autre succes juste avant ou juste apres, ou 24 h sans
 *     nouvel echec.
 */
export function reliableLog(rows: EmailLogEntry[], now: Date = new Date()): { rows: EmailLogEntry[]; ignoredSuccesses: string[] } {
  const asc = rows.filter((r) => (!r.source || r.source === "production") && (r.success || !HORS_PANNE.has(r.failure_reason ?? ""))).sort((a, b) => time(a.created_at) - time(b.created_at));
  const ignoredSuccesses: string[] = [];
  const kept = asc.filter((r, i) => {
    if (!r.success || r.source === "production") return true;
    const next = asc[i + 1];
    const confirmed = asc[i - 1]?.success || next?.success || (next ? time(next.created_at) : now.getTime()) - time(r.created_at) > DAY_MS;
    if (!confirmed) ignoredSuccesses.push(r.created_at);
    return confirmed;
  });
  return { rows: kept, ignoredSuccesses };
}

/**
 * Panne en cours : au moins 2 echecs consecutifs (les plus recents), ou un
 * echec sans aucun succes depuis plus de 24 h (succes au sens de reliableLog).
 */
export function detectEmailOutage(rows: EmailLogEntry[], now: Date = new Date()): EmailOutage {
  const log = reliableLog(rows, now);
  const streak: EmailLogEntry[] = [];
  for (const r of [...log.rows].reverse()) {
    if (r.success) break;
    streak.push(r);
  }
  if (streak.length === 0) return { active: false, since: null, reason: null, failures: 0, isolatedSuccess: null };
  const since = streak[streak.length - 1].created_at;
  const hours = (now.getTime() - new Date(since).getTime()) / 3_600_000;
  const active = streak.length >= OUTAGE_MIN_CONSECUTIVE || hours > OUTAGE_MIN_HOURS;
  const isolated = log.ignoredSuccesses.filter((d) => time(d) > time(since));
  return { active, since, reason: streak[0].failure_reason ?? "unknown_error", failures: streak.length, isolatedSuccess: isolated[isolated.length - 1] ?? null };
}

export type OutageWindow = { from: string; to: string | null };

/**
 * Periodes de panne du journal : chaque suite d'echecs qui remplit la regle
 * ci-dessus, du premier echec jusqu'au premier envoi reussi qui suit (ou
 * jusqu'a maintenant si la panne dure encore, to = null).
 */
export function outageWindows(rows: EmailLogEntry[], now: Date = new Date()): OutageWindow[] {
  const asc = reliableLog(rows, now).rows;
  const windows: OutageWindow[] = [];
  let run: EmailLogEntry[] = [];
  const close = (endedBy: string | null) => {
    if (run.length === 0) return;
    const from = run[0].created_at;
    const last = endedBy ? new Date(endedBy) : now;
    const hours = (last.getTime() - new Date(from).getTime()) / 3_600_000;
    if (run.length >= OUTAGE_MIN_CONSECUTIVE || hours > OUTAGE_MIN_HOURS) windows.push({ from, to: endedBy });
    run = [];
  };
  for (const r of asc) {
    if (r.success) close(r.created_at);
    else run.push(r);
  }
  close(null);
  return windows;
}

/**
 * Marge avant le premier echec : la demande est enregistree juste AVANT
 * l'envoi de son e-mail (quelques secondes, nouvelle tentative comprise).
 */
export const OUTAGE_REQUEST_MARGIN_MS = 5 * 60_000;

/** Une demande a-t-elle ete recue pendant une des periodes de panne ? */
export function inOutage(createdAt: string, windows: OutageWindow[]): boolean {
  const t = new Date(createdAt).getTime();
  return windows.some((w) => t >= new Date(w.from).getTime() - OUTAGE_REQUEST_MARGIN_MS && (w.to === null || t < new Date(w.to).getTime()));
}

/**
 * Cle de l'explication en clair (messages admin_email_outage.reason_*).
 * Codes de nodemailer et codes internes de lib/email/smtp.ts.
 */
export function outageReasonKey(code: string | null): string {
  const c = (code ?? "").trim();
  if (c === "EAUTH" || c === "smtp_535" || c === "smtp_534") return "reason_eauth";
  if (c === "ETIMEDOUT" || c === "ECONNECTION" || c === "ESOCKET" || c === "ECONNREFUSED" || c === "ECONNRESET") return "reason_connection";
  if (c === "EDNS" || c === "ENOTFOUND") return "reason_dns";
  if (c === "ETLS") return "reason_tls";
  if (c === "EENVELOPE" || c === "smtp_550" || c === "smtp_553") return "reason_envelope";
  if (c === "EMESSAGE" || c === "smtp_552" || c === "smtp_554") return "reason_message";
  if (c === "smtp_not_configured") return "reason_not_configured";
  if (c === "rate_limit_exceeded") return "reason_rate_limit";
  if (/^smtp_4\d\d$/.test(c)) return "reason_temporary";
  return "reason_unknown";
}

// ------------------------------------------------------------- sauvegarde

/** Au-dela, la derniere sauvegarde reussie est trop ancienne (bandeau rouge). */
export const BACKUP_ALERT_HOURS = 36;

export type BackupRunEntry = { created_at: string; ok: boolean; detail?: string | null };

/**
 * Derniere sauvegarde de la nuit reussie (journal cron_runs, tache
 * "backup"). Les lancements a la demande sont notes "manuelle : ..." par
 * lib/backup/run.ts et ne comptent pas.
 */
export function lastBackupSuccess(rows: BackupRunEntry[]): string | null {
  const ok = rows.filter((r) => r.ok && !String(r.detail ?? "").startsWith("manuelle")).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return ok[0]?.created_at ?? null;
}

export function backupTooOld(lastOk: string | null, now: Date = new Date()): boolean {
  if (!lastOk) return true;
  return (now.getTime() - new Date(lastOk).getTime()) / 3_600_000 > BACKUP_ALERT_HOURS;
}
