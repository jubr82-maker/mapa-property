"use client";

// Demande « A qualifier » (27 dec. 2026) : la raison se choisit dans la meme
// liste que le formulaire public. Tant qu'elle manque, le serveur refuse tout
// envoi (avis-actions.ts, visite-actions.ts).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { choisirRaisonAction } from "../visite-actions";

export function ChoisirRaison({ id, raisons }: { id: string; raisons: [string, string][] }) {
  const t = useTranslations("admin_visite");
  const router = useRouter();
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <section className="kn-bloc" aria-labelledby="qualifier-titre" data-a-qualifier>
      <div className="kn-entete">
        <h2 className="kn-h2" id="qualifier-titre">{t("choisir_raison")}</h2>
        <span className="kn-etiquette kn-etiquette-vive">{t("parcours_inconnu")}</span>
      </div>
      <p>{t("choisir_raison_aide")}</p>
      <form
        className="kn-rang"
        onSubmit={(e) => {
          e.preventDefault();
          demarrer(async () => {
            const r = await choisirRaisonAction(id, raison).catch(() => ({ ok: false as const, erreur: "enregistrement" }));
            setErreur(r.ok ? null : t(`erreur_${r.erreur}`));
            router.refresh();
          });
        }}
      >
        <label className="kn-champ" style={{ flex: "1 1 260px" }}>
          {t("raison")}
          <select className="kn-saisie" value={raison} required onChange={(e) => setRaison(e.target.value)}>
            <option value="">{t("choisir")}</option>
            {raisons.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <button type="submit" className="kn-btn" disabled={enCours || !raison} style={{ alignSelf: "flex-end" }}>{t("raison_enregistrer")}</button>
      </form>
      {erreur ? <p className="kn-bandeau kn-bandeau-alerte" role="alert">{erreur}</p> : null}
    </section>
  );
}
