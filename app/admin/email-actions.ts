"use server";

// Actions admin des e-mails (etape 0, dec. 2026) : e-mail de test a la
// demande et "j'ai traite les demandes recues pendant la panne".
// Admin seulement (liste + session aal2). Jamais declenchees a l'ouverture.
import { revalidatePath } from "next/cache";
import { assertAdminAction } from "@/lib/admin/require-admin";
import { logAdminAction } from "@/lib/pilotage/audit";
import { sendMail, INTERNAL_NOTIFICATION_RECIPIENTS, maskEmail } from "@/lib/email/smtp";
import { EMAIL_OUTAGE_ACK_KEY } from "@/lib/email/outage-store";
import { supabaseService } from "@/lib/supabase-service";

export type TestEmailResult = { ok: boolean; code: string | null; to: string };

/**
 * Envoie un message court a l'adresse admin (destinataires internes) et
 * renvoie le resultat : le code technique est traduit en clair par le
 * bouton (admin_email_outage.reason_*). Aucun contenu client.
 */
export async function sendTestEmailAction(): Promise<TestEmailResult> {
  const { user } = await assertAdminAction();
  const to = INTERNAL_NOTIFICATION_RECIPIENTS;
  const sentAt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Luxembourg" }).format(new Date());
  const r = await sendMail({
    to,
    subject: "Test d'envoi du site",
    text: `Ceci est un e-mail de test envoye depuis l'admin le ${sentAt}.\n\nS'il est arrive, les e-mails du site partent normalement.`,
    kind: "test",
  });
  await logAdminAction({ actorEmail: user.email, action: "email_test_sent", diff: { ok: r.ok, code: r.error ?? null } });
  revalidatePath("/admin");
  revalidatePath("/admin/sante");
  return { ok: r.ok, code: r.error ?? null, to: to.map(maskEmail).join(", ") };
}

/** Les demandes recues pendant la panne ont ete traitees : le compteur repart de zero. */
export async function acknowledgeOutageRequestsAction(): Promise<{ ok: boolean }> {
  const { user } = await assertAdminAction();
  const { error } = await supabaseService()
    .from("admin_alert_acks")
    .upsert({ key: EMAIL_OUTAGE_ACK_KEY, acknowledged_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) {
    console.warn("[email-actions] accuse de traitement indisponible", { code: error.code });
    return { ok: false };
  }
  await logAdminAction({ actorEmail: user.email, action: "email_outage_acknowledged" });
  revalidatePath("/admin");
  return { ok: true };
}
