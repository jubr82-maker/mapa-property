// Alerte de surconsommation Claude par e-mail (etape 0, dec. 2026). Le
// bandeau rouge de l'accueil de l'admin est calcule a l'ouverture (il ne
// depend pas de cet e-mail, cf. panne des e-mails de novembre 2026).
// Appelee apres chaque enregistrement d'un appel ; au plus une verification
// toutes les 10 minutes par instance, au plus UN e-mail par jour : la ligne
// admin_alerts "claude_overuse:<jour>" (SQL 44) sert de verrou.
// Best effort : n'echoue jamais. Aucun contenu de message, seulement des montants.
import { supabaseService } from "@/lib/supabase-service";
import { sendMail, INTERNAL_NOTIFICATION_RECIPIENTS } from "@/lib/email/smtp";
import { overuseCheck, OVERUSE_DAYS, OVERUSE_RATIO, spendByUsage, type Overuse, type SpendRow } from "@/lib/claude/spend";
import { formatUsd } from "@/lib/claude/budget";
import { lireLignesUsage } from "@/lib/claude/usage";

const CHECK_EVERY_MS = 10 * 60_000;
let lastCheck = 0;

export function overuseEmail(o: Overuse, rows: SpendRow[], now: Date): { subject: string; text: string } {
  const by = spendByUsage(rows, now).today;
  const lines = [
    `La dépense Claude d'aujourd'hui (${o.day}) atteint ${formatUsd(o.todayUsd)}, soit plus de ${OVERUSE_RATIO} fois la moyenne des ${OVERUSE_DAYS} derniers jours (${formatUsd(o.averageUsd)} par jour).`,
    "",
    "Détail du jour par usage :",
    `Eléna : ${formatUsd(by.elena)}`,
    `Traduction : ${formatUsd(by.traduction)}`,
    `Import d'annonces : ${formatUsd(by.import)}`,
    `Recherche intelligente : ${formatUsd(by.recherche)}`,
    "",
    "Le même bandeau rouge est affiché sur l'accueil de l'admin.",
  ];
  return { subject: `Alerte : dépense Claude inhabituelle (${formatUsd(o.todayUsd)} aujourd'hui)`, text: lines.join("\n") };
}

export async function maybeSendOveruseAlert(now: Date = new Date(), opts: { force?: boolean } = {}): Promise<"sent" | "none" | "already" | "skipped" | "failed"> {
  if (!opts.force && Date.now() - lastCheck < CHECK_EVERY_MS) return "skipped";
  lastCheck = Date.now();
  try {
    const db = supabaseService();
    const { lignes: rows, error } = await lireLignesUsage(db, { depuis: new Date(now.getTime() - (OVERUSE_DAYS + 2) * 86_400_000) });
    if (error) {
      console.error("[claude/overuse] depense illisible, alerte non verifiee", { code: error.code });
      return "failed";
    }
    const o = overuseCheck(rows, now);
    if (!o.alert) return "none";
    // Verrou du jour : une seule ligne par jour, un seul e-mail.
    const key = `claude_overuse:${o.day}`;
    const { error: lockError } = await db.from("admin_alerts").insert({ key, detail: { today_usd: Math.round(o.todayUsd * 100) / 100, average_usd: Math.round(o.averageUsd * 100) / 100 } });
    if (lockError?.code === "23505") return "already";
    if (lockError) {
      // Sans verrou, l'e-mail partirait toutes les 10 minutes. Le bandeau de l'admin reste.
      console.error("[claude/overuse] verrou impossible, e-mail non envoye", { code: lockError.code });
      return "failed";
    }
    const mail = overuseEmail(o, rows, now);
    const envoi = await sendMail({ to: INTERNAL_NOTIFICATION_RECIPIENTS, subject: mail.subject, text: mail.text, kind: "claude_overuse" });
    if (envoi.ok || envoi.incertain) return "sent";
    // E-mail non parti : le verrou est rendu, le prochain passage reessaie (I93).
    const { error: rendu } = await db.from("admin_alerts").delete().eq("key", key);
    console.error("[claude/overuse] e-mail non parti", { code: envoi.error, nouvelEssai: !rendu });
    return "failed";
  } catch {
    console.error("[claude/overuse] verification impossible");
    return "failed";
  }
}
