"use client";

// Bouton « Envoyer un e-mail de test » (etape 0, dec. 2026). Manuel
// uniquement : envoie un message a l'adresse admin et affiche le resultat
// en clair (le code technique est traduit, admin_email_outage.reason_*).
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { sendTestEmailAction } from "@/app/admin/email-actions";
import { outageReasonKey } from "@/lib/email/outage";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { Etat } from "@/components/admin/Etat";
import { TexteEntier } from "@/components/ui/NomPropre";

export function TestEmailButton() {
  const t = useTranslations("admin_email_outage");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = () =>
    start(async () => {
      setMsg(null);
      try {
        const r = await sendTestEmailAction();
        setMsg(r.ok ? { ok: true, text: t("test_ok", { to: r.to }) } : { ok: false, text: t("test_failed", { reason: t(outageReasonKey(r.code)), code: r.code ?? "" }) });
      } catch {
        setMsg({ ok: false, text: t("test_error") });
      }
      router.refresh();
    });
  return (
    <div className="space-y-2" data-test-email>
      <p className="text-sm text-ink-mid"><TexteEntier texte={t("test_intro")} /></p>
      <div className="flex flex-wrap items-center gap-3">
        <BoutonFerme enCours={pending}>
          <button
            type="button"
            onClick={run}
            disabled={pending}
            className="rounded-md bg-ink px-4 py-2 font-mono text-xs uppercase tracking-[0.2em] text-bg transition-opacity hover:opacity-90 disabled:opacity-75"
          >
            {pending ? t("test_running") : t("test_button")}
          </button>
        </BoutonFerme>
        {msg ? (
          <Etat ok={msg.ok} role="status" className="text-sm">{msg.text}</Etat>
        ) : null}
      </div>
    </div>
  );
}
