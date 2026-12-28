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

/** Rend faux si l'e-mail n'est pas parti, apres deux essais (audit G19). */
export async function sendAdminAlert(
  kind: AdminAlertKind,
  facts: Record<string, string | number | null | undefined>,
  /** suivie : l'alerte du telephone est deja ouverte par l'appelant. */
  options: { suivie?: boolean } = {},
): Promise<boolean> {
  let parti = false;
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
    const envoyer = () =>
      sendMail({
        to: INTERNAL_NOTIFICATION_RECIPIENTS,
        subject: t(`${kind}_subject`),
        text: corps,
        corpsClient: corps,
        kind: "security_alert",
      });
    parti = (await envoyer()).ok || (await envoyer()).ok;
  } catch {
    parti = false;
  }
  if (!parti) console.error("[admin-alert] envoi impossible", { kind });
  await suivi;
  return parti;
}

const PREFIXE_RAFALE = "rafale_connexions:";

/**
 * Rafale d'echecs de connexion : une alerte quand le nombre d'echecs
 * (mot de passe, code, Passkey) des LOGIN_BURST_WINDOW_MINUTES dernieres
 * minutes atteint LOGIN_BURST_THRESHOLD ou le depasse. Deux echecs au meme
 * instant sautaient l'ancien « exactement 5 » (audit I142). Une seule alerte par
 * quart d'heure : la marque est dans admin_alerts (cle unique), et elle est
 * retiree si l'e-mail n'est pas parti, pour que l'echec suivant reessaie.
 */
export async function maybeAlertLoginBurst(): Promise<void> {
  try {
    const fenetre = LOGIN_BURST_WINDOW_MINUTES * 60_000;
    const maintenant = Date.now();
    const since = new Date(maintenant - fenetre).toISOString();
    const svc = supabaseService();
    const { count, error } = await svc
      .from("admin_auth_log")
      .select("id", { count: "exact", head: true })
      .eq("success", false)
      .in("event", ["login", "mfa", "passkey_login"])
      .gte("created_at", since);
    if (error) {
      console.error("[admin-alert] controle de rafale impossible", { code: error.code });
      return;
    }
    if ((count ?? 0) < LOGIN_BURST_THRESHOLD) return;
    const { data: deja } = await svc.from("admin_alerts").select("key").like("key", `${PREFIXE_RAFALE}%`).gte("created_at", since).limit(1);
    if (deja?.length) return;
    const key = `${PREFIXE_RAFALE}${Math.floor(maintenant / fenetre)}`;
    const vu = new Date(maintenant).toISOString();
    const { error: prise } = await svc.from("admin_alerts").insert({ key, created_at: vu, acknowledged_at: vu, detail: { total: count } });
    if (prise?.code === "23505") return;
    // Table des marques absente ou en panne : l'ancienne regle, une alerte au seuil exact.
    if (prise && count !== LOGIN_BURST_THRESHOLD) return;
    const parti = await sendAdminAlert("login_burst", { failures: count, window: `${LOGIN_BURST_WINDOW_MINUTES} min` });
    if (!parti && !prise) await svc.from("admin_alerts").delete().eq("key", key);
  } catch {
    console.warn("[admin-alert] controle de rafale impossible");
  }
}
