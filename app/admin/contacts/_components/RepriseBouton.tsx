"use client";

// Chantier 2B (dec. 2026) : bouton de confirmation de la reprise des
// demandes existantes. Rejouable : une seconde fois ne cree rien.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { repriseAction } from "../actions";
import { erreur } from "./format";

export function RepriseBouton({ aFaire, desactive = false }: { aFaire: number; desactive?: boolean }) {
  const t = useTranslations("admin_contacts");
  const te = useTranslations("admin_effacement");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  return (
    <div className="k-stack">
      <BoutonFerme ferme={desactive || aFaire === 0} cle={desactive ? "contacts.reglage_absent" : "contacts.reprise_rien"} enCours={enCours}>
      <button
        type="button"
        className="k-btn k-btn-lg kc-btn-plat"
        disabled={enCours || desactive || aFaire === 0}
        onClick={() =>
          demarrer(async () => {
            setMessage(null);
            const r = await repriseAction().catch(() => ({ ok: false as const, erreur: "inconnue" }));
            if (!r.ok) {
              setMessage({ ok: false, texte: r.erreur === "sql78b" ? te("sql78b") : erreur(t, r.erreur) });
              return;
            }
            setMessage({ ok: true, texte: t("reprise_faite", { crees: r.crees, rattaches: r.rattaches, deja: r.deja, echecs: r.echecs }) });
            router.refresh();
          })
        }
      >
        {enCours ? t("reprise_en_cours") : t("reprise_confirmer", { n: aFaire })}
      </button>
      </BoutonFerme>
      {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}{message.ok ? null : <ErreurExpliquee cle="commun.enregistrement" suite />}</p> : null}
    </div>
  );
}
