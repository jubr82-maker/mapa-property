"use client";

// Bouton « Rafraichir le site » (30 dec. 2026), dans Questions frequentes et
// dans Contenu du site : demande au site de reconstruire toutes ses pages
// publiques. Garde admin, controle d'origine et ligne au journal : cote
// serveur, app/api/admin/cms/revalidate/route.ts.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export function RafraichirSite() {
  const t = useTranslations("admin_cms");
  const tn = useTranslations("admin_notices");
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function rafraichir() {
    setEnCours(true);
    setMessage(null);
    try {
      const r = await fetch("/api/admin/cms/revalidate", { method: "POST" });
      if (r.ok) setMessage(t("refresh_ok"));
      else {
        const json = (await r.json().catch(() => ({}))) as { error?: unknown };
        setMessage(r.status === 401 || r.status === 403 ? tn("err_session") : typeof json.error === "string" ? json.error : tn("err_http", { status: r.status }));
      }
    } catch {
      setMessage(tn("err_network"));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3" data-rafraichir-site>
      <span role="status" className="text-sm text-[#3D4F63]">
        {message}
      </span>
      <BoutonFerme enCours={enCours}>
        <button
          type="button"
          onClick={rafraichir}
          disabled={enCours}
          className="rounded-full border border-[#3D4F63]/30 bg-white px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-[#3D4F63] hover:bg-[#3D4F63]/5 disabled:opacity-50"
        >
          {enCours ? t("busy") : t("refresh")}
        </button>
      </BoutonFerme>
    </div>
  );
}
