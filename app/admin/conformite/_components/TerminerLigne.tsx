"use client";

// Audit du 28 dec. 2026 (IA23) : terminer une ligne de registre avec sa date
// (faite, corrigee, repondue, reprise le). Rien d'autre ne se modifie.
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { DateField } from "@/components/ui/DateField";
import type { SlugRegistre } from "@/lib/conformite/ecrans/espace";
import { terminerLigneRegistreAction } from "../espace-actions";

export function TerminerLigne({ slug, id, champ }: { slug: SlugRegistre; id: string; champ: string }) {
  const t = useTranslations("admin_conformite");
  const router = useRouter();
  const [date, setDate] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  const libelle = t(`registres.champs.${champ}`);

  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    demarrer(async () => {
      try {
        const r = await terminerLigneRegistreAction(slug, id, date);
        setMessage(r.ok ? { ok: true, texte: t("registres.termine") } : { ok: false, texte: t(`registres.erreurs.${r.raison}`) });
        if (r.ok) router.refresh();
      } catch {
        setMessage({ ok: false, texte: t("registres.erreurs.echec") });
      }
    });
  };

  return (
    <form className="k-wrap" onSubmit={envoyer}>
      <span className="k-lbl">{libelle}</span>
      <DateField inputClassName="k-input" ariaLabel={libelle} value={date} onChange={setDate} />
      <BoutonFerme ferme={!date} enCours={enCours} cle="conformite.date_vide">
        <button type="submit" className="k-btn k-btn-sm" disabled={enCours || !date}>
          {enCours ? t("registres.en_cours") : t("registres.terminer")}
        </button>
      </BoutonFerme>
      {message && (
        <span className={message.ok ? "k-success" : "k-error"} role={message.ok ? "status" : "alert"}>
          {message.texte}
          {message.ok ? null : <ErreurExpliquee cle="conformite.registre" suite />}
        </span>
      )}
    </form>
  );
}
