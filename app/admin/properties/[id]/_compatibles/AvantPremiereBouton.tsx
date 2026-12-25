"use client";

// Croisements (16 dec. 2026) : proposer l'avant-premiere de 24 h. Le clic
// prepare l'e-mail « selection » pour les contacts compatibles qui ont
// donne leur accord et note la publication prevue apres 24 h. Rien ne part
// et rien n'est publie sans un autre clic de Julien.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { annulerAvantPremiereAction, avantPremiereAction } from "@/app/admin/emails/actions";

export function AvantPremiereBouton({ bienId, n }: { bienId: string; n: number }) {
  const t = useTranslations("admin_emails");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <div className="k-box" style={{ marginTop: 16 }}>
      <p style={{ marginTop: 0 }}>{t("avant_premiere_proposition", { n })}</p>
      <button
        type="button"
        className="k-btn"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            setErreur(null);
            const r = await avantPremiereAction(bienId).catch(() => ({ ok: false as const, erreur: "inconnue" }));
            if (!r.ok) return setErreur(t.has(`erreur.${r.erreur}`) ? t(`erreur.${r.erreur}`) : t("erreur.inconnue"));
            router.push(`/admin/emails/envoi/${r.id}`);
          })
        }
      >
        {t("avant_premiere_preparer")}
      </button>
      {erreur ? <p className="k-error" role="status">{erreur}</p> : null}
    </div>
  );
}

/** Annuler l'avant-premiere : le bien peut alors etre publie sans attendre (25 dec. 2026). */
export function AnnulerAvantPremiere({ bienId }: { bienId: string }) {
  const t = useTranslations("admin_avant_premiere");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState(false);
  return (
    <>
      <button
        type="button"
        className="k-btn k-btn-ghost"
        disabled={enCours}
        onClick={() => {
          if (!window.confirm(t("annuler_confirmer"))) return;
          demarrer(async () => {
            const r = await annulerAvantPremiereAction(bienId).catch(() => ({ ok: false }));
            setErreur(!r.ok);
            if (r.ok) router.refresh();
          });
        }}
      >
        {t("annuler")}
      </button>
      {erreur ? <p className="k-error" role="status">{t("erreur_echec")}</p> : null}
    </>
  );
}
