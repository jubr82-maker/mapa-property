"use client";

// Espace vendeur (25 dec. 2026) : bouton de confirmation d'une demande.
import { useState } from "react";
import { useTranslations } from "next-intl";

type Etat = "attente" | "envoi" | "ok" | "invalide" | "erreur";

export function ConfirmerAction({ jeton }: { jeton: string }) {
  const t = useTranslations("espace_vendeur");
  const [etat, setEtat] = useState<Etat>("attente");
  const confirmer = async () => {
    setEtat("envoi");
    const r = await fetch("/api/espace-vendeur/confirmer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jeton }) }).catch(() => null);
    setEtat(r?.ok ? "ok" : r?.status === 404 ? "invalide" : "erreur");
  };
  return (
    <div className="mt-6 space-y-6">
      {etat === "ok" || etat === "invalide" ? null : (
        <>
          <p className="text-lg text-ink-mid break-words">{t("confirmer_texte")}</p>
          <button type="button" onClick={confirmer} disabled={etat === "envoi"} className="min-h-11 rounded-full bg-ink px-6 py-3 text-base font-semibold text-bg disabled:opacity-60">{t("confirmer_bouton")}</button>
        </>
      )}
      <p role="status" aria-live="polite" className="text-lg font-semibold text-ink break-words">{etat === "ok" ? t("confirmer_ok") : etat === "invalide" ? t("confirmer_invalide") : etat === "erreur" ? t("erreur") : ""}</p>
    </div>
  );
}
