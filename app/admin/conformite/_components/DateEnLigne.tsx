"use client";

// Espace conformite (dec. 2026) : date saisie directement dans la ligne
// (selecteur de date), sans formulaire cache : acces goAML actif depuis le,
// relecture des modeles 02 et 03. Meme action que la page des reglages
// (garde administrateur, journal, date jamais dans le futur).
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { enregistrerReglagesAction } from "../espace-actions";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

type Champ = "goaml_acces_le" | "questionnaire_societe_relu_le" | "notice_relue_le";
const ERREURS_CONNUES = ["interdit", "date", "date_future", "vide", "journal", "sql", "echec"];

export function DateEnLigne({ champ, valeur, libelle }: { champ: Champ; valeur: string | null; libelle: string }) {
  const t = useTranslations("admin_conformite");
  const router = useRouter();
  const [date, setDate] = useState(valeur ?? "");
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();

  const enregistrer = (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!date) {
      setMessage({ ok: false, texte: t("actions.date.erreurs.vide") });
      return;
    }
    demarrer(async () => {
      try {
        const r = await enregistrerReglagesAction({ [champ]: date });
        if (r.ok) {
          setMessage({ ok: true, texte: t("actions.date.ok") });
          router.refresh();
        } else setMessage({ ok: false, texte: t(`actions.date.erreurs.${ERREURS_CONNUES.includes(r.raison) ? r.raison : "echec"}`) });
      } catch {
        setMessage({ ok: false, texte: t("actions.date.erreurs.echec") });
      }
    });
  };

  return (
    <form className="k-wrap" onSubmit={enregistrer} id={`date-${champ}`}>
      <DateField inputClassName="k-input" ariaLabel={libelle} value={date} onChange={(v) => setDate(v)} />
      <BoutonFerme ferme={date === (valeur ?? "")} enCours={enCours} cle={!date ? "conformite.date_vide" : "conformite.date_identique"}>
        <button type="submit" className="k-btn k-btn-sm" disabled={enCours || date === (valeur ?? "")}>
          {enCours ? t("actions.date.en_cours") : t("actions.date.enregistrer")}
        </button>
      </BoutonFerme>
      {message && (
        <span className={message.ok ? "k-success" : "k-error"} role={message.ok ? "status" : "alert"}>
          {message.texte}
        </span>
      )}
    </form>
  );
}
