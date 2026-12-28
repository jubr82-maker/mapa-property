// Alertes de securite par e-mail (oct. 2026), via la couche d'envoi IONOS
// existante (lib/email/smtp.ts) et ses destinataires internes. Textes en
// traductions (namespace admin_alerts). Best effort : jamais bloquant.
import { getTranslations } from "next-intl/server";
import { sendMail, INTERNAL_NOTIFICATION_RECIPIENTS } from "@/lib/email/smtp";
import { supabaseService } from "@/lib/supabase-service";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { LOGIN_BURST_THRESHOLD, LOGIN_BURST_WINDOW_MINUTES } from "@/lib/pilotage/config";

export type AdminAlertKind =
  | "login_burst"
  | "factor_added"
  | "passkey_added"
  | "property_deleted"
  | "new_device"
  | "mass_access"
  // Barriere IA (15 dec. 2026) : lib/security/alertes-securite.ts.
  | "export_done"
  | "export_unusual"
  | "trap_touched"
  | "ai_blocked"
  | "leak_detected"
  // Suivi sur le telephone (25 dec. 2026) : lib/security/alertes-suivi.ts.
  | "backup_failed"
  | "daily_missing"
  // Audit F3 (28 dec. 2026) : anti-robots non regle sur le site en ligne.
  | "captcha_absent";

export async function sendAdminAlert(
  kind: AdminAlertKind,
  facts: Record<string, string | number | null | undefined>,
  /** suivie : l'alerte du telephone est deja ouverte par l'appelant. */
  options: { suivie?: boolean } = {},
): Promise<void> {
  // Anomalie : en plus de l'e-mail, une alerte a marquer « Vu », repetee sur
  // le telephone (import differe : les deux modules s'utilisent l'un l'autre).
  const suivi = options.suivie
    ? Promise.resolve(null)
    : import("@/lib/security/alertes-suivi").then((m) => (m.estSuivie(kind) ? m.ouvrirAlerte(kind, facts) : null)).catch(() => null);
  try {
    const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_alerts" });
    const lines = [
      t(`${kind}_body`),
      "",
      ...Object.entries(facts)
        .filter(([, v]) => v !== null && v !== undefined && v !== "")
        // Valeur « t:cle » : libelle traduit (code de l'evenement), jamais une donnee.
        .map(([k, v]) => `${t(`fact_${k}`)} : ${typeof v === "string" && v.startsWith("t:") ? t(v.slice(2)) : v}`),
      `${t("fact_date")} : ${formatDateTime(new Date())}`,
      "",
      t("footer"),
    ];
    // Format e-mail MAPA Property valide (fond blanc, signature) :
    // lib/email/layout.ts emailClient, par corpsClient.
    const corps = lines.join("\n");
    await sendMail({
      to: INTERNAL_NOTIFICATION_RECIPIENTS,
      subject: t(`${kind}_subject`),
      text: corps,
      corpsClient: corps,
      kind: "security_alert",
    });
  } catch {
    console.warn("[admin-alert] envoi impossible", { kind });
  }
  await suivi;
}

/**
 * Rafale d'echecs de connexion : une alerte quand le nombre d'echecs
 * (mot de passe, code, Passkey) des LOGIN_BURST_WINDOW_MINUTES dernieres
 * minutes atteint exactement LOGIN_BURST_THRESHOLD (une seule alerte par
 * rafale, pas une par tentative).
 */
export async function maybeAlertLoginBurst(): Promise<void> {
  try {
    const since = new Date(Date.now() - LOGIN_BURST_WINDOW_MINUTES * 60_000).toISOString();
    const { count, error } = await supabaseService()
      .from("admin_auth_log")
      .select("id", { count: "exact", head: true })
      .eq("success", false)
      .in("event", ["login", "mfa", "passkey_login"])
      .gte("created_at", since);
    if (error || count !== LOGIN_BURST_THRESHOLD) return;
    await sendAdminAlert("login_burst", {
      failures: count,
      window: `${LOGIN_BURST_WINDOW_MINUTES} min`,
    });
  } catch {
    console.warn("[admin-alert] controle de rafale impossible");
  }
}
