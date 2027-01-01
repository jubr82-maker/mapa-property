"use client";

// Passer au nouveau tableau de bord ou revenir a l'ancien (janv. 2027). Le
// choix est retenu par le serveur, apres controle de la session, et seulement
// sur cet appareil. La page est rechargee entiere : le menu change aussi.
import { useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { activerA27Action } from "@/app/admin/apparence-actions";
import { TexteEntier } from "@/components/ui/NomPropre";

export function BasculerA27({ actif }: { actif: boolean }) {
  const t = useTranslations("admin_2027");
  const [erreur, setErreur] = useState<string | null>(null);
  const occupe = useRef(false);
  const basculer = async () => {
    if (occupe.current) return;
    occupe.current = true;
    const r = await activerA27Action(!actif).catch(() => null);
    if (r?.ok) return window.location.assign("/admin");
    occupe.current = false;
    setErreur(r?.erreur === "session" ? t("remise_session") : t("remise_echec"));
  };
  return (
    <>
      <button type="button" className="a27-btn" onClick={() => void basculer()}>{actif ? t("revenir") : t("essayer")}</button>
      {erreur ? <span role="alert">{erreur}</span> : null}
    </>
  );
}

/** Bandeau discret de l'ancien tableau de bord. */
export function BandeauEssai() {
  const t = useTranslations("admin_2027");
  return (
    <div className="a27-essai" data-a27-essai>
      <p><TexteEntier texte={t("essai_texte")} /></p>
      <Link href="/admin/apercu-2027" className="a27-lien">{t("essai_apercu")}</Link>
      <BasculerA27 actif={false} />
    </div>
  );
}
