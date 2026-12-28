"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { logoutAction } from "@/app/admin/auth-actions";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFermeCompte";

export function AdminLogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [echec, setEchec] = useState(false);
  const t = useTranslations("admin_security");

  const logout = async () => {
    setBusy(true);
    setEchec(false);
    // Cote serveur : deconnexion + journal des connexions.
    const fait = await logoutAction().then(() => true, () => false);
    if (!fait) {
      setBusy(false);
      setEchec(true);
      return;
    }
    router.replace("/admin/login");
    router.refresh();
  };

  return (
    <>
    {echec ? <p role="alert" className="max-w-64 text-xs text-bg"><TexteEntier texte={t("reseau_coupe")} /></p> : null}
    <BoutonFerme enCours={busy}>
      <button
        type="button"
        onClick={logout}
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-full border border-bg/30 px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-bg transition-colors hover:border-gold hover:text-gold disabled:opacity-50"
      >
        {busy ? "…" : t("logout")}
      </button>
    </BoutonFerme>
    </>
  );
}
