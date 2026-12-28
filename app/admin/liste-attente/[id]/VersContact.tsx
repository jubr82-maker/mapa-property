"use client";

// Inscription a l'avant-premiere vers fiche contact (25 dec. 2026).
import Link from "next/link";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { versContactAction } from "../actions";
import { TexteEntier } from "@/components/ui/NomPropre";

export function VersContact({ id }: { id: string }) {
  const t = useTranslations("admin_avant_premiere");
  const [enCours, demarrer] = useTransition();
  const [r, setR] = useState<Awaited<ReturnType<typeof versContactAction>> | null>(null);
  const refs = r ? (r.ok ? [r.reference] : (r.doublons ?? [])) : [];
  return (
    <div className="k-box">
      <p style={{ marginTop: 0 }}><TexteEntier texte={t("vers_contact_aide")} /></p>
      {r?.ok ? null : (
        <BoutonFerme enCours={enCours}><button type="button" className="k-btn" disabled={enCours} onClick={() => demarrer(async () => setR(await versContactAction(id).catch(() => ({ ok: false as const, erreur: "echec" as const }))))}>
          {t("vers_contact")}
        </button></BoutonFerme>
      )}
      {r ? <p className={r.ok ? "k-success" : "k-error"} role="status">{r.ok ? t("vers_contact_ok") : t(`erreur_${r.erreur}`)}{!r.ok && r.erreur === "echec" ? <ErreurExpliquee cle="commun.enregistrement" suite /> : null}</p> : null}
      {refs.map((x) => <p key={x}><Link className="k-a" href={`/admin/contacts/${x}`}>{t("ouvrir_contact", { ref: x })}</Link></p>)}
    </div>
  );
}
